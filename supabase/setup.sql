-- Varna Electricals and Plumbing: complete database setup.
-- Paste this whole file into Supabase > SQL Editor and press Run, once, on a new project.
-- Generated from supabase/migrations. It contains no sample products, customers or sales.
begin;
-- Varna Electricals and Plumbing: schema
create table roles (name text primary key, description text);
insert into roles values ('admin', 'Full access'), ('staff', 'Billing counter');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  phone text,
  role text not null default 'staff' references roles(name),
  active boolean not null default false, -- an admin must approve every new account
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table shop_settings (
  id boolean primary key default true check (id), -- single row
  shop_name text not null default 'Varna Electricals and Plumbing',
  logo_path text, address text, phone text, email text, tax_number text,
  invoice_prefix text not null default 'VEP-',
  currency text not null default 'INR',
  tax_name text not null default 'GST',
  tax_rate numeric(5,2) not null default 18 check (tax_rate between 0 and 100),
  prices_include_tax boolean not null default true,
  invoice_footer text,
  default_payment text not null default 'cash' check (default_payment in ('cash','card','bank','upi','credit')),
  receipt_size text not null default '80mm' check (receipt_size in ('A4','80mm')),
  allow_negative_stock boolean not null default false,
  staff_view_all_sales boolean not null default false,
  staff_give_discount boolean not null default true,
  staff_add_customers boolean not null default true,
  next_invoice_no bigint not null default 1,
  next_purchase_no bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into shop_settings default values;

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  description text, image_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index categories_name_key on categories (lower(name));

create table brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null, contact_person text, mobile text not null, email text, address text, tax_number text, notes text,
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  sku text not null,
  barcode text unique,
  category_id uuid not null references categories(id),
  brand_id uuid references brands(id),
  supplier_id uuid references suppliers(id),
  description text,
  selling_price numeric(12,2) not null default 0 check (selling_price >= 0),
  stock numeric(12,3) not null default 0, -- changed only by move_stock()
  min_stock numeric(12,3) not null default 0 check (min_stock >= 0),
  unit text not null default 'piece',
  image_path text, -- object path in the product-images bucket, never the image itself
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index products_sku_key on products (lower(sku));
create index products_name_idx on products (lower(name));
create index products_category_idx on products (category_id);
create index products_brand_idx on products (brand_id);
create index products_supplier_idx on products (supplier_id);

-- Costs live apart from products so that row level security can hide them from cashiers.
create table product_costs (
  product_id uuid primary key references products(id) on delete cascade,
  purchase_price numeric(12,2) not null default 0 check (purchase_price >= 0),
  updated_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null, mobile text not null unique, email text, address text, tax_number text,
  opening_balance numeric(12,2) not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  request_id uuid not null unique, -- stops double submission
  customer_id uuid references customers(id),
  customer_name text not null,
  subtotal numeric(12,2) not null,
  invoice_discount numeric(12,2) not null default 0,
  tax_rate numeric(5,2) not null,
  tax_inclusive boolean not null,
  tax numeric(12,2) not null,
  total numeric(12,2) not null check (total >= 0),
  refunded numeric(12,2) not null default 0 check (refunded >= 0),
  method text not null check (method in ('cash','card','bank','upi','credit')),
  notes text,
  status text not null default 'completed' check (status in ('completed','cancelled','refunded')),
  cancel_reason text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index invoices_date_idx on invoices (created_at desc);
create index invoices_customer_idx on invoices (customer_id);
create index invoices_creator_idx on invoices (created_by);

create table invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  product_id uuid not null references products(id),
  product_name text not null, sku text not null, unit text not null,
  qty numeric(12,3) not null check (qty > 0),
  price numeric(12,2) not null check (price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  returned_qty numeric(12,3) not null default 0 check (returned_qty >= 0 and returned_qty <= qty),
  restocked_qty numeric(12,3) not null default 0 check (restocked_qty >= 0 and restocked_qty <= returned_qty),
  position bigint generated always as identity,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index invoice_items_invoice_idx on invoice_items (invoice_id);
create index invoice_items_product_idx on invoice_items (product_id);

create table invoice_item_costs (
  invoice_item_id uuid primary key references invoice_items(id) on delete cascade,
  cost_price numeric(12,2) not null
);

create table purchases (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  supplier_id uuid not null references suppliers(id),
  supplier_ref text,
  purchase_date date not null default current_date,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  tax_rate numeric(5,2) not null default 0,
  tax numeric(12,2) not null,
  total numeric(12,2) not null check (total >= 0),
  status text not null default 'draft' check (status in ('draft','received','cancelled')),
  notes text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index purchases_supplier_idx on purchases (supplier_id);
create index purchases_date_idx on purchases (purchase_date desc);

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  product_id uuid not null references products(id),
  qty numeric(12,3) not null check (qty > 0),
  price numeric(12,2) not null check (price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  position bigint generated always as identity,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index purchase_items_purchase_idx on purchase_items (purchase_id);
create index purchase_items_product_idx on purchase_items (product_id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  amount numeric(12,2) not null check (amount <> 0),
  method text not null check (method in ('cash','card','bank','upi')),
  invoice_id uuid references invoices(id),
  purchase_id uuid references purchases(id),
  customer_id uuid references customers(id),
  supplier_id uuid references suppliers(id),
  note text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index payments_invoice_idx on payments (invoice_id);
create index payments_purchase_idx on payments (purchase_id);
create index payments_customer_idx on payments (customer_id);
create index payments_date_idx on payments (created_at desc);

create table refunds (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id),
  amount numeric(12,2) not null, cash_back numeric(12,2) not null, method text not null, reason text not null,
  items jsonb not null,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index refunds_invoice_idx on refunds (invoice_id);

create table customer_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  invoice_id uuid references invoices(id),
  detail text not null,
  debit numeric(12,2) not null default 0, credit numeric(12,2) not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index customer_transactions_idx on customer_transactions (customer_id, created_at);

create table supplier_transactions (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references suppliers(id),
  purchase_id uuid references purchases(id),
  detail text not null,
  debit numeric(12,2) not null default 0, credit numeric(12,2) not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index supplier_transactions_idx on supplier_transactions (supplier_id, created_at);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null, category text not null,
  amount numeric(12,2) not null check (amount > 0),
  expense_date date not null default current_date,
  method text not null check (method in ('cash','card','bank','upi')),
  description text, attachment_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index expenses_date_idx on expenses (expense_date desc);

create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  type text not null check (type in ('opening','sale','sale-reversal','return','purchase','purchase-reversal','stock-in','stock-out','adjustment')),
  qty numeric(12,3) not null,
  balance numeric(12,3) not null,
  ref text, note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index stock_movements_idx on stock_movements (product_id, created_at desc);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null, table_name text, record_id text, detail jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index audit_logs_date_idx on audit_logs (created_at desc);

create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

do $$
declare t record;
begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'updated_at' loop
    execute format('create trigger touch before update on %I for each row execute function touch_updated_at()', t.table_name);
  end loop;
end $$;
-- Row level security. Money and stock tables are read-only to clients; they change only through 0003 functions.
create function my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;
create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin', false) $$;
create function is_member() returns boolean language sql stable security definer set search_path = public as
$$ select my_role() is not null $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name) values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function log_change() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into audit_logs (user_id, action, table_name, record_id, detail) values (auth.uid(), tg_op, tg_table_name, r->>'id', r);
  return null;
end $$;


do $$
declare t text;
begin
  foreach t in array array['categories','brands','products','customers','suppliers','expenses','shop_settings','profiles'] loop
    execute format('create trigger audit after insert or update or delete on %I for each row execute function log_change()', t);
  end loop;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;

-- Admin-managed master data
grant insert, delete on categories, brands, suppliers, expenses, products, product_costs, customers to authenticated;
grant update on categories, brands, suppliers, expenses, product_costs, customers to authenticated;
-- stock is deliberately missing: it can only move through functions
grant update (name, sku, barcode, category_id, brand_id, supplier_id, description, selling_price, min_stock, unit, image_path, archived) on products to authenticated;
revoke insert on products from authenticated;
grant insert (name, sku, barcode, category_id, brand_id, supplier_id, description, selling_price, min_stock, unit, image_path) on products to authenticated;
grant update (shop_name, logo_path, address, phone, email, tax_number, invoice_prefix, currency, tax_name, tax_rate, prices_include_tax, invoice_footer,
  default_payment, receipt_size, allow_negative_stock, staff_view_all_sales, staff_give_discount, staff_add_customers) on shop_settings to authenticated;
grant update (full_name, phone) on profiles to authenticated;

create policy read_member on roles for select to authenticated using (is_member());
create policy read_member on shop_settings for select to authenticated using (is_member());
create policy read_member on categories for select to authenticated using (is_member());
create policy read_member on brands for select to authenticated using (is_member());
create policy read_member on products for select to authenticated using (is_member());
create policy read_member on customers for select to authenticated using (is_member());

create policy admin_update on shop_settings for update to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on categories for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on brands for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on products for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on product_costs for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on suppliers for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on expenses for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on customers for all to authenticated using (is_admin()) with check (is_admin());
create policy staff_add on customers for insert to authenticated
  with check (is_member() and opening_balance = 0 and (select staff_add_customers from shop_settings));

create policy read_own on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy update_own on profiles for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

create policy read_sales on invoices for select to authenticated
  using (is_admin() or (is_member() and (created_by = auth.uid() or (select staff_view_all_sales from shop_settings))));
create policy read_sales on invoice_items for select to authenticated using (exists (select 1 from invoices i where i.id = invoice_id));
create policy read_sales on refunds for select to authenticated using (exists (select 1 from invoices i where i.id = invoice_id));
create policy read_sales on payments for select to authenticated
  using (is_admin() or exists (select 1 from invoices i where i.id = invoice_id));
create policy read_ledger on customer_transactions for select to authenticated
  using (is_admin() or (is_member() and (select staff_view_all_sales from shop_settings)));

create policy admin_read on invoice_item_costs for select to authenticated using (is_admin());
create policy admin_read on purchases for select to authenticated using (is_admin());
create policy admin_read on purchase_items for select to authenticated using (is_admin());
create policy admin_read on supplier_transactions for select to authenticated using (is_admin());
create policy admin_read on stock_movements for select to authenticated using (is_admin());
create policy admin_read on audit_logs for select to authenticated using (is_admin());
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
-- Images go to Storage, not the database. The bucket rejects anything over 200 KB,
-- so the in-browser compression (about 80 KB) cannot be bypassed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 204800, array['image/webp','image/jpeg','image/png']),
       ('expense-files', 'expense-files', false, 204800, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "admin manages shop images" on storage.objects for all to authenticated
  using (bucket_id in ('product-images','expense-files') and public.is_admin())
  with check (bucket_id in ('product-images','expense-files') and public.is_admin());
-- Queries the web app uses, on top of the sale and purchase functions in 0003.

create trigger audit after insert or update on invoices for each row execute function log_change();
create trigger audit after insert or update on purchases for each row execute function log_change();

-- Add or edit a product with its brand, cost and opening stock in one transaction.
create function save_product(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_brand uuid; v_stock numeric := coalesce((p->>'stock')::numeric, 0);
  v_name text := trim(coalesce(p->>'name', '')); v_sku text := trim(coalesce(p->>'sku', '')); v_new boolean := false;
begin
  perform require_admin();
  if v_name = '' or v_sku = '' then raise exception 'Product name and SKU are required.'; end if;
  if nullif(trim(p->>'brand'), '') is not null then
    insert into brands (name) values (trim(p->>'brand')) on conflict (name) do nothing;
    select id into v_brand from brands where name = trim(p->>'brand');
  end if;
  if v_id is null then
    v_new := true;
    insert into products (name, sku, category_id) values (v_name, v_sku, (p->>'category_id')::uuid) returning id into v_id;
  end if;
  update products set name = v_name, sku = v_sku, barcode = nullif(trim(p->>'barcode'), ''), category_id = (p->>'category_id')::uuid,
    brand_id = v_brand, supplier_id = nullif(p->>'supplier_id', '')::uuid, description = nullif(p->>'description', ''),
    selling_price = coalesce((p->>'selling_price')::numeric, 0), min_stock = coalesce((p->>'min_stock')::numeric, 0),
    unit = coalesce(nullif(p->>'unit', ''), 'piece'), image_path = nullif(p->>'image_path', '') where id = v_id;
  if not found then raise exception 'Product not found.'; end if;
  insert into product_costs (product_id, purchase_price) values (v_id, coalesce((p->>'purchase_price')::numeric, 0))
    on conflict (product_id) do update set purchase_price = excluded.purchase_price;
  if v_new and v_stock > 0 then perform move_stock(v_id, v_stock, 'opening'); end if;
  return v_id;
end $$;

-- Bulk import from CSV/Excel. Existing SKUs are updated (stock untouched). One bad row cancels everything.
create function import_products(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 1; v_added int := 0; v_updated int := 0; old products%rowtype; v_cat uuid; v_catname text;
begin
  perform require_admin();
  for r in select * from jsonb_array_elements(p) loop
    n := n + 1; -- row 1 of the sheet is the header
    begin
      if nullif(trim(r->>'name'), '') is null or nullif(trim(r->>'sku'), '') is null then raise exception 'name and sku are required.'; end if;
      select * into old from products where lower(sku) = lower(trim(r->>'sku'));
      v_catname := coalesce(nullif(trim(r->>'category'), ''), (select name from categories where id = old.category_id), 'Other Items');
      select id into v_cat from categories where lower(name) = lower(v_catname);
      if v_cat is null then insert into categories (name) values (v_catname) returning id into v_cat; end if;
      perform save_product(jsonb_build_object(
        'id', old.id, 'name', trim(r->>'name'), 'sku', trim(r->>'sku'), 'category_id', v_cat,
        'barcode', coalesce(nullif(trim(r->>'barcode'), ''), old.barcode),
        'brand', coalesce(nullif(trim(r->>'brand'), ''), (select name from brands where id = old.brand_id)),
        'supplier_id', old.supplier_id, 'image_path', old.image_path,
        'description', coalesce(nullif(trim(r->>'description'), ''), old.description),
        'purchase_price', coalesce(nullif(trim(r->>'purchasePrice'), '')::numeric, (select purchase_price from product_costs where product_id = old.id), 0),
        'selling_price', coalesce(nullif(trim(r->>'sellingPrice'), '')::numeric, old.selling_price, 0),
        'min_stock', coalesce(nullif(trim(r->>'minStock'), '')::numeric, old.min_stock, 0),
        'stock', coalesce(nullif(trim(r->>'stock'), '')::numeric, 0),
        'unit', coalesce(nullif(trim(r->>'unit'), ''), old.unit, 'piece')));
      if old.id is null then v_added := v_added + 1; else v_updated := v_updated + 1; end if;
    exception when others then
      raise exception 'Row %: %', n, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('added', v_added, 'updated', v_updated);
end $$;

-- Outstanding per customer, correct even for cashiers who only see their own bills.
create function customer_balances() returns table (customer_id uuid, balance numeric)
language sql stable security definer set search_path = public as
$$ select id, customer_balance(id) from customers where is_member() $$;

revoke execute on function save_product(jsonb), import_products(jsonb), customer_balances() from public, anon;
grant execute on function save_product(jsonb), import_products(jsonb), customer_balances() to authenticated;

-- Starting categories (edit them in the app)
insert into categories (name) values
  ('Electrical Items'),('Plumbing Materials'),('Pipes & Fittings'),('Wires & Cables'),('Switches & Sockets'),('Lights & LED'),
  ('Electrical Accessories'),('Pumps & Motors'),('Sanitary Materials'),('Tools & Hardware'),('Other Items');
-- The users API route (secret key) reads and updates profiles. Newer Supabase projects do not grant this by default.
grant usage on schema public to service_role;
grant select, update on public.profiles to service_role;
commit;
