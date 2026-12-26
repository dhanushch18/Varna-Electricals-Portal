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
