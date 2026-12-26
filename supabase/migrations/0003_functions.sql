-- Every function runs as one transaction: any error undoes all of it.
create function require_admin() returns void language plpgsql as $$
begin if not is_admin() then raise exception 'Only an admin can do this.'; end if; end $$;

create function move_stock(p_product uuid, p_qty numeric, p_type text, p_ref text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_stock numeric; v_name text;
begin
  update products set stock = stock + p_qty where id = p_product returning stock, name into v_stock, v_name;
  if not found then raise exception 'Product not found.'; end if;
  if v_stock < 0 and p_qty < 0 and not (select allow_negative_stock from shop_settings) then
    raise exception 'Not enough stock for "%".', v_name;
  end if;
  insert into stock_movements (product_id, type, qty, balance, ref, note, created_by) values (p_product, p_type, p_qty, v_stock, p_ref, p_note, auth.uid());
end $$;

create function invoice_due(p_invoice uuid) returns numeric language sql stable set search_path = public as $$
  select case when status = 'cancelled' then 0
    else greatest(0, total - refunded - coalesce((select sum(amount) from payments where invoice_id = i.id), 0)) end
  from invoices i where id = p_invoice $$;

create function add_payment(p_amount numeric, p_method text, p_invoice uuid, p_customer uuid, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into payments (amount, method, invoice_id, customer_id, note, created_by) values (p_amount, p_method, p_invoice, p_customer, p_detail, auth.uid());
  if p_customer is not null then
    insert into customer_transactions (customer_id, invoice_id, detail, debit, credit)
    values (p_customer, p_invoice, p_detail, greatest(-p_amount, 0), greatest(p_amount, 0));
  end if;
end $$;

-- p_cost_from: keep the original cost of a product when an invoice is edited
create function write_invoice_items(p_invoice uuid, p_number text, p_items jsonb, p_old jsonb)
returns numeric language plpgsql security definer set search_path = public as $$
declare it record; p products%rowtype; v_item uuid; v_cost numeric; v_subtotal numeric := 0; v_old jsonb;
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Add at least one product to the bill.'; end if;
  -- lock in product order first, so two counters selling the same items cannot deadlock
  perform 1 from products where id in (select (e->>'product_id')::uuid from jsonb_array_elements(p_items) e) order by id for update;
  for it in select * from jsonb_to_recordset(p_items) as x(product_id uuid, qty numeric, price numeric, discount numeric) loop
    select * into p from products where id = it.product_id for update;
    if not found then raise exception 'Product not found.'; end if;
    v_old := p_old -> it.product_id::text;
    if p.archived and v_old is null then raise exception '"%" is archived.', p.name; end if;
    if not is_admin() and v_old is null and it.price <> p.selling_price then raise exception 'Only an admin can change the selling price.'; end if;
    if it.qty is null or it.qty <= 0 or it.price < 0 or coalesce(it.discount, 0) < 0 or coalesce(it.discount, 0) > round(it.qty * it.price, 2) then
      raise exception 'Check quantity, price and discount for "%".', p.name;
    end if;
    if not is_admin() and coalesce(it.discount, 0) > 0 and not (select staff_give_discount from shop_settings) then raise exception 'You are not allowed to give discounts.'; end if;
    v_cost := coalesce((v_old #>> '{}')::numeric, (select purchase_price from product_costs where product_id = p.id), 0);
    insert into invoice_items (invoice_id, product_id, product_name, sku, unit, qty, price, discount)
    values (p_invoice, p.id, p.name, p.sku, p.unit, it.qty, it.price, coalesce(it.discount, 0)) returning id into v_item;
    insert into invoice_item_costs values (v_item, v_cost);
    perform move_stock(p.id, -it.qty, 'sale', p_number);
    v_subtotal := v_subtotal + round(it.qty * it.price - coalesce(it.discount, 0), 2);
  end loop;
  return v_subtotal;
end $$;

create function set_invoice_totals(p_invoice uuid, p_subtotal numeric, p_discount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype; v_net numeric; v_tax numeric; v_total numeric;
begin
  select * into i from invoices where id = p_invoice;
  if p_discount < 0 or p_discount > p_subtotal then raise exception 'Bill discount cannot be more than the subtotal.'; end if;
  if not is_admin() and p_discount > 0 and not (select staff_give_discount from shop_settings) then raise exception 'You are not allowed to give discounts.'; end if;
  v_net := p_subtotal - p_discount;
  v_tax := round(case when i.tax_inclusive then v_net * i.tax_rate / (100 + i.tax_rate) else v_net * i.tax_rate / 100 end, 2);
  v_total := case when i.tax_inclusive then v_net else v_net + v_tax end;
  update invoices set subtotal = p_subtotal, invoice_discount = p_discount, tax = v_tax, total = v_total where id = p_invoice;
  return v_total;
end $$;

create function complete_sale(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare
  s shop_settings%rowtype; v_id uuid; v_number text; v_total numeric; v_subtotal numeric;
  v_request uuid := (p->>'request_id')::uuid;
  v_customer uuid := nullif(p->>'customer_id', '')::uuid;
  v_paid numeric := round(coalesce((p->>'paid')::numeric, 0), 2);
  v_method text := p->>'method';
  v_name text;
begin
  if not is_member() then raise exception 'Not allowed.'; end if;
  perform pg_advisory_xact_lock(hashtext(v_request::text));
  select id into v_id from invoices where request_id = v_request;
  if found then return v_id; end if; -- repeated submit

  if v_customer is not null then
    select name into v_name from customers where id = v_customer for update;
    if not found then raise exception 'Customer not found.'; end if;
  end if;
  update shop_settings set next_invoice_no = next_invoice_no + 1 where id returning * into s;
  v_number := s.invoice_prefix || lpad((s.next_invoice_no - 1)::text, 5, '0');

  insert into invoices (number, request_id, customer_id, customer_name, subtotal, tax_rate, tax_inclusive, tax, total, method, notes, created_by)
  values (v_number, v_request, v_customer, coalesce(v_name, nullif(trim(p->>'customer_name'), ''), 'Walk-in Customer'),
          0, s.tax_rate, s.prices_include_tax, 0, 0, v_method, p->>'notes', auth.uid())
  returning id into v_id;

  v_subtotal := write_invoice_items(v_id, v_number, p->'items', '{}'::jsonb);
  v_total := set_invoice_totals(v_id, v_subtotal, coalesce((p->>'invoice_discount')::numeric, 0));
  if v_paid < 0 or v_paid > v_total then raise exception 'Amount received cannot be more than the bill total.'; end if;
  if v_paid < v_total and v_customer is null then raise exception 'Select a saved customer to sell on credit.'; end if;
  if v_customer is not null then
    insert into customer_transactions (customer_id, invoice_id, detail, debit) values (v_customer, v_id, 'Invoice ' || v_number, v_total);
  end if;
  if v_paid > 0 then
    perform add_payment(v_paid, case when v_method = 'credit' then coalesce(p->>'paid_via', 'cash') else v_method end, v_id, v_customer, 'Payment ' || v_number);
  end if;
  return v_id;
end $$;

create function edit_sale(p_invoice uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare
  i invoices%rowtype; it record; v_old jsonb := '{}'::jsonb; v_subtotal numeric; v_total numeric; v_already numeric; v_diff numeric;
  v_customer uuid := nullif(p->>'customer_id', '')::uuid; v_method text := p->>'method'; v_name text;
begin
  perform require_admin();
  select * into i from invoices where id = p_invoice for update;
  if not found or i.status <> 'completed' or i.refunded > 0 or exists (select 1 from refunds where invoice_id = p_invoice) then
    raise exception 'Cancelled or refunded invoices cannot be edited.';
  end if;
  for it in select ii.product_id, ii.qty, c.cost_price from invoice_items ii join invoice_item_costs c on c.invoice_item_id = ii.id where ii.invoice_id = p_invoice order by ii.product_id loop
    perform move_stock(it.product_id, it.qty, 'sale-reversal', i.number, 'Invoice edited');
    v_old := v_old || jsonb_build_object(it.product_id::text, it.cost_price);
  end loop;
  delete from invoice_items where invoice_id = p_invoice;
  if v_customer is not null then select name into v_name from customers where id = v_customer; end if;
  update invoices set customer_id = v_customer, customer_name = coalesce(v_name, nullif(trim(p->>'customer_name'), ''), 'Walk-in Customer'),
    method = v_method, notes = p->>'notes' where id = p_invoice;
  v_subtotal := write_invoice_items(p_invoice, i.number, p->'items', v_old);
  v_total := set_invoice_totals(p_invoice, v_subtotal, coalesce((p->>'invoice_discount')::numeric, 0));
  v_already := coalesce((select sum(amount) from payments where invoice_id = p_invoice), 0);
  v_diff := least(round((p->>'paid')::numeric, 2), v_total) - v_already;
  if v_already + v_diff < v_total and v_customer is null then raise exception 'Select a saved customer to sell on credit.'; end if;

  delete from customer_transactions where invoice_id = p_invoice;
  update payments set customer_id = v_customer where invoice_id = p_invoice;
  if v_customer is not null then
    insert into customer_transactions (customer_id, invoice_id, detail, debit) values (v_customer, p_invoice, 'Invoice ' || i.number, v_total);
    insert into customer_transactions (customer_id, invoice_id, detail, debit, credit, created_at)
      select v_customer, p_invoice, 'Payment ' || i.number, greatest(-amount, 0), greatest(amount, 0), created_at from payments where invoice_id = p_invoice;
  end if;
  if v_diff <> 0 then
    perform add_payment(v_diff, case when v_method = 'credit' then coalesce(p->>'paid_via', 'cash') else v_method end, p_invoice, v_customer, 'Invoice edited ' || i.number);
  end if;
  insert into audit_logs (user_id, action, table_name, record_id, detail) values (auth.uid(), 'EDIT_SALE', 'invoices', p_invoice::text, p);
end $$;

create function cancel_sale(p_invoice uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype; it record; v_paid numeric; v_method text;
begin
  perform require_admin();
  select * into i from invoices where id = p_invoice for update;
  if not found or i.status <> 'completed' then raise exception 'This invoice is already closed.'; end if;
  if exists (select 1 from refunds where invoice_id = p_invoice) then raise exception 'This invoice has refunds. Refund the remaining items instead.'; end if;
  for it in select product_id, qty from invoice_items where invoice_id = p_invoice order by product_id loop
    perform move_stock(it.product_id, it.qty, 'sale-reversal', i.number, p_reason);
  end loop;
  select coalesce(sum(amount), 0), min(method) into v_paid, v_method from payments where invoice_id = p_invoice;
  if v_paid > 0 then perform add_payment(-v_paid, v_method, p_invoice, i.customer_id, 'Cancelled ' || i.number); end if;
  if i.customer_id is not null then
    insert into customer_transactions (customer_id, invoice_id, detail, credit) values (i.customer_id, p_invoice, 'Cancelled ' || i.number, i.total);
  end if;
  update invoices set status = 'cancelled', cancel_reason = p_reason where id = p_invoice;
  insert into audit_logs (user_id, action, table_name, record_id, detail) values (auth.uid(), 'CANCEL_SALE', 'invoices', p_invoice::text, jsonb_build_object('reason', p_reason));
end $$;

-- p_items: [{ "item_id": uuid, "qty": n, "restock": bool }]
create function refund_sale(p_invoice uuid, p_items jsonb, p_reason text, p_method text) returns numeric
language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype; it record; l invoice_items%rowtype; v_gross numeric := 0; v_amount numeric; v_back numeric; v_paid numeric;
begin
  perform require_admin();
  select * into i from invoices where id = p_invoice for update;
  if not found or i.status <> 'completed' then raise exception 'This invoice is already closed.'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Enter a quantity to refund.'; end if;
  for it in select * from jsonb_to_recordset(p_items) as x(item_id uuid, qty numeric, restock boolean) loop
    select * into l from invoice_items where id = it.item_id and invoice_id = p_invoice for update;
    if not found then raise exception 'Invoice line not found.'; end if;
    if it.qty is null or it.qty <= 0 or it.qty > l.qty - l.returned_qty then raise exception 'Refund quantity is more than what can be returned.'; end if;
    v_gross := v_gross + (l.qty * l.price - l.discount) / l.qty * it.qty;
    update invoice_items set returned_qty = returned_qty + it.qty,
      restocked_qty = restocked_qty + case when it.restock then it.qty else 0 end where id = l.id;
    if it.restock then perform move_stock(l.product_id, it.qty, 'return', i.number, p_reason); end if;
  end loop;
  -- the last return takes whatever is left, so rounding never leaves a few paise behind
  v_amount := case when not exists (select 1 from invoice_items where invoice_id = p_invoice and returned_qty < qty)
    then i.total - i.refunded else coalesce(round(v_gross / nullif(i.subtotal, 0) * i.total, 2), 0) end;
  v_paid := coalesce((select sum(amount) from payments where invoice_id = p_invoice), 0);
  v_back := greatest(0, v_paid - (i.total - i.refunded - v_amount));
  update invoices set refunded = refunded + v_amount,
    status = case when not exists (select 1 from invoice_items where invoice_id = p_invoice and returned_qty < qty) then 'refunded' else status end
    where id = p_invoice;
  insert into refunds (invoice_id, amount, cash_back, method, reason, items, created_by) values (p_invoice, v_amount, v_back, p_method, p_reason, p_items, auth.uid());
  if i.customer_id is not null then
    insert into customer_transactions (customer_id, invoice_id, detail, credit) values (i.customer_id, p_invoice, 'Return on ' || i.number, v_amount);
  end if;
  if v_back > 0 then perform add_payment(-v_back, p_method, p_invoice, i.customer_id, 'Refund ' || i.number); end if;
  return v_amount;
end $$;

create function customer_balance(p_customer uuid) returns numeric language sql stable security definer set search_path = public as $$
  select opening_balance
    - coalesce((select sum(amount) from payments where customer_id = c.id and invoice_id is null), 0)
    + coalesce((select sum(invoice_due(i.id)) from invoices i where customer_id = c.id), 0)
  from customers c where id = p_customer and is_member() $$;

create function receive_customer_payment(p_customer uuid, p_amount numeric, p_method text) returns void
language plpgsql security definer set search_path = public as $$
declare c customers%rowtype; v_left numeric := round(p_amount, 2); v_part numeric; inv record;
begin
  if not is_member() then raise exception 'Not allowed.'; end if;
  select * into c from customers where id = p_customer for update;
  if not found then raise exception 'Customer not found.'; end if;
  if v_left is null or v_left <= 0 or v_left > customer_balance(p_customer) then raise exception 'Payment must be between 0 and the outstanding balance.'; end if;
  -- opening balance first, then the oldest invoices
  v_part := least(v_left, c.opening_balance - coalesce((select sum(amount) from payments where customer_id = p_customer and invoice_id is null), 0));
  if v_part > 0 then perform add_payment(v_part, p_method, null, p_customer, 'Payment on account'); v_left := v_left - v_part; end if;
  for inv in select id from invoices where customer_id = p_customer order by created_at loop
    exit when v_left <= 0;
    v_part := least(v_left, invoice_due(inv.id));
    if v_part > 0 then perform add_payment(v_part, p_method, inv.id, p_customer, 'Payment on account'); v_left := v_left - v_part; end if;
  end loop;
end $$;

create function save_purchase(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_subtotal numeric; v_discount numeric := coalesce((p->>'discount')::numeric, 0);
  v_rate numeric := coalesce((p->>'tax_rate')::numeric, 0); v_tax numeric; v_no bigint;
begin
  perform require_admin();
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Add at least one product.'; end if;
  select sum(round(qty * price - coalesce(discount, 0), 2)) into v_subtotal from jsonb_to_recordset(p->'items') as x(qty numeric, price numeric, discount numeric);
  if v_discount < 0 or v_discount > v_subtotal then raise exception 'Discount cannot be more than the subtotal.'; end if;
  v_tax := round((v_subtotal - v_discount) * v_rate / 100, 2);
  if v_id is null then
    update shop_settings set next_purchase_no = next_purchase_no + 1 where id returning next_purchase_no - 1 into v_no;
    insert into purchases (number, supplier_id, subtotal, tax, total, created_by)
    values ('PO-' || lpad(v_no::text, 5, '0'), (p->>'supplier_id')::uuid, 0, 0, 0, auth.uid()) returning id into v_id;
  else
    perform 1 from purchases where id = v_id and status = 'draft' for update;
    if not found then raise exception 'Only draft purchases can be edited.'; end if;
    delete from purchase_items where purchase_id = v_id;
  end if;
  update purchases set supplier_id = (p->>'supplier_id')::uuid, supplier_ref = p->>'supplier_ref', purchase_date = coalesce((p->>'date')::date, current_date),
    subtotal = v_subtotal, discount = v_discount, tax_rate = v_rate, tax = v_tax, total = v_subtotal - v_discount + v_tax, notes = p->>'notes' where id = v_id;
  insert into purchase_items (purchase_id, product_id, qty, price, discount)
    select v_id, product_id, qty, price, coalesce(discount, 0) from jsonb_to_recordset(p->'items') as x(product_id uuid, qty numeric, price numeric, discount numeric);
  return v_id;
end $$;

create function confirm_purchase(p_purchase uuid) returns void language plpgsql security definer set search_path = public as $$
declare po purchases%rowtype; it record; v_stock numeric; v_cost numeric; v_net numeric;
begin
  perform require_admin();
  select * into po from purchases where id = p_purchase for update;
  if not found or po.status <> 'draft' then raise exception 'This purchase was already confirmed or cancelled.'; end if;
  for it in select * from purchase_items where purchase_id = p_purchase order by product_id loop
    select greatest(stock, 0) into v_stock from products where id = it.product_id for update;
    v_cost := coalesce((select purchase_price from product_costs where product_id = it.product_id), 0);
    v_net := it.qty * it.price - it.discount;
    v_net := v_net - coalesce(po.discount * v_net / nullif(po.subtotal, 0), 0);
    insert into product_costs (product_id, purchase_price) values (it.product_id, round((v_stock * v_cost + v_net) / (v_stock + it.qty), 2))
      on conflict (product_id) do update set purchase_price = excluded.purchase_price;
    perform move_stock(it.product_id, it.qty, 'purchase', po.number);
  end loop;
  update purchases set status = 'received' where id = p_purchase;
  insert into supplier_transactions (supplier_id, purchase_id, detail, credit) values (po.supplier_id, p_purchase, 'Purchase ' || po.number, po.total);
end $$;

create function cancel_purchase(p_purchase uuid) returns void language plpgsql security definer set search_path = public as $$
declare po purchases%rowtype; it record;
begin
  perform require_admin();
  select * into po from purchases where id = p_purchase for update;
  if not found or po.status = 'cancelled' then raise exception 'Already cancelled.'; end if;
  if exists (select 1 from payments where purchase_id = p_purchase) then raise exception 'This purchase has payments recorded and cannot be cancelled.'; end if;
  if po.status = 'received' then
    for it in select product_id, qty from purchase_items where purchase_id = p_purchase order by product_id loop
      perform move_stock(it.product_id, -it.qty, 'purchase-reversal', po.number);
    end loop;
    insert into supplier_transactions (supplier_id, purchase_id, detail, debit) values (po.supplier_id, p_purchase, 'Cancelled ' || po.number, po.total);
  end if;
  update purchases set status = 'cancelled' where id = p_purchase;
end $$;

create function pay_purchase(p_purchase uuid, p_amount numeric, p_method text) returns void language plpgsql security definer set search_path = public as $$
declare po purchases%rowtype; v_due numeric;
begin
  perform require_admin();
  select * into po from purchases where id = p_purchase for update;
  if not found or po.status <> 'received' then raise exception 'Confirm the purchase before recording payment.'; end if;
  v_due := po.total - coalesce((select sum(amount) from payments where purchase_id = p_purchase), 0);
  if p_amount is null or p_amount <= 0 or p_amount > v_due then raise exception 'Payment must be between 0 and the amount due.'; end if;
  insert into payments (amount, method, purchase_id, supplier_id, created_by) values (p_amount, p_method, p_purchase, po.supplier_id, auth.uid());
  insert into supplier_transactions (supplier_id, purchase_id, detail, debit) values (po.supplier_id, p_purchase, 'Payment ' || po.number, p_amount);
end $$;

-- mode: stock-in | stock-out | adjustment (set counted quantity) | opening
create function adjust_stock(p_product uuid, p_mode text, p_qty numeric, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_stock numeric; v_delta numeric;
begin
  perform require_admin();
  select stock into v_stock from products where id = p_product for update;
  if p_qty is null or p_qty < 0 then raise exception 'Enter a valid quantity.'; end if;
  v_delta := case p_mode when 'stock-in' then p_qty when 'opening' then p_qty when 'stock-out' then -p_qty when 'adjustment' then p_qty - v_stock end;
  if v_delta is null or v_delta = 0 then raise exception 'Nothing to change.'; end if;
  perform move_stock(p_product, v_delta, p_mode, null, p_note);
end $$;

create function set_user_access(p_user uuid, p_role text, p_active boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update profiles set role = p_role, active = p_active where id = p_user;
  if not exists (select 1 from profiles where role = 'admin' and active) then raise exception 'At least one active admin is required.'; end if;
end $$;

-- Internal helpers are not callable from the browser.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function my_role(), is_admin(), is_member(), require_admin(), customer_balance(uuid), invoice_due(uuid),
  complete_sale(jsonb), edit_sale(uuid, jsonb), cancel_sale(uuid, text), refund_sale(uuid, jsonb, text, text),
  receive_customer_payment(uuid, numeric, text), save_purchase(jsonb), confirm_purchase(uuid), cancel_purchase(uuid),
  pay_purchase(uuid, numeric, text), adjust_stock(uuid, text, numeric, text), set_user_access(uuid, text, boolean) to authenticated;
