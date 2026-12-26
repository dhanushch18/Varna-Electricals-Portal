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
