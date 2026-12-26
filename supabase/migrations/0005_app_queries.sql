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
