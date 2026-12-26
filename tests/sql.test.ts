// Runs the real migrations on an in-process Postgres, with minimal stand-ins for Supabase's auth and storage.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const STUBS = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
  create table storage.objects (bucket_id text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, public to authenticated;
`;
const ADMIN = "00000000-0000-0000-0000-000000000001";
const STAFF = "00000000-0000-0000-0000-000000000002";
// Test-only records. setup.sql itself contains no sample products or customers.
const FIXTURES = `
  insert into suppliers (name, mobile) values ('Supplier', '9000000001');
  insert into customers (name, mobile) values ('Sample Interiors', '9100000002');
  with p as (insert into products (name, sku, category_id, selling_price, stock)
    select n, s, (select id from categories limit 1), 195, 60 from (values ('MCB','EL-MCB16'),('A','A'),('B','B'),('C','C'),('D','D'),('E','E')) v(n, s) returning id)
  insert into product_costs (product_id, purchase_price) select id, 135 from p;
`;
const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");

let pg: PGlite;
const one = async <T = string>(sql: string, params: unknown[] = []) => Object.values((await pg.query(sql, params)).rows[0] as object)[0] as T;
const as = async (user: string) => {
  await pg.exec(`reset role; set test.uid = '${user}'; set role authenticated;`);
};
const stock = () => one("select stock::float from products where sku = 'EL-MCB16'").then(Number);

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(STUBS);
  // the same single file the shop owner pastes into Supabase
  await pg.exec(read("setup.sql"));
  await pg.exec(FIXTURES);
  await pg.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'a@x.test'), ('${STAFF}', 's@x.test');
    update profiles set active = true; update profiles set role = 'admin' where id = '${ADMIN}';`);
});

const sale = async (qty: number, extra: object = {}) => {
  const product = await one("select id from products where sku = 'EL-MCB16'");
  return one("select complete_sale($1::jsonb)", [JSON.stringify({ request_id: crypto.randomUUID(), method: "cash", paid: qty * 195, items: [{ product_id: product, qty, price: 195, discount: 0 }], ...extra })]);
};

describe("database rules", () => {
  it("sells once per request and blocks overselling atomically", async () => {
    await as(STAFF);
    const request_id = crypto.randomUUID();
    const a = await sale(2, { request_id });
    expect(await sale(2, { request_id })).toBe(a);
    expect(await stock()).toBe(58);
    await expect(sale(999)).rejects.toThrow(/Not enough stock/);
    expect(await stock()).toBe(58);
    expect(await one("select number from invoices where id = $1", [a])).toBe("VEP-00001");
  });

  it("keeps cashiers away from costs, stock and admin actions", async () => {
    await as(STAFF);
    expect(Number(await one("select count(*) from product_costs"))).toBe(0);
    await expect(pg.exec("update products set stock = 1000")).rejects.toThrow(/permission denied/);
    await expect(pg.exec("select move_stock(gen_random_uuid(), 1, 'stock-in')")).rejects.toThrow(/permission denied/);
    await expect(pg.query("select cancel_sale((select id from invoices limit 1), 'x')")).rejects.toThrow(/admin/);
    await pg.exec("update shop_settings set tax_rate = 0");
    expect(Number(await one("select tax_rate from shop_settings"))).toBe(18);
    await expect(pg.exec("delete from products")).resolves.toBeDefined();
    expect(Number(await one("select count(*) from products"))).toBe(6);
  });

  it("refunds, cancels and tracks credit", async () => {
    await as(ADMIN);
    const customer = await one("select id from customers where name = 'Sample Interiors'");
    const credit = await sale(4, { method: "credit", paid: 180, customer_id: customer });
    expect(Number(await one("select customer_balance($1)", [customer]))).toBe(600);
    await pg.query("select receive_customer_payment($1, 400, 'upi')", [customer]);
    expect(Number(await one("select invoice_due($1)", [credit]))).toBe(200);

    const item = await one("select id from invoice_items where invoice_id = $1", [credit]);
    const before = await stock();
    await pg.query("select refund_sale($1, $2::jsonb, 'extra', 'cash')", [credit, JSON.stringify([{ item_id: item, qty: 2, restock: true }])]);
    expect(await stock()).toBe(before + 2);
    expect(Number(await one("select invoice_due($1)", [credit]))).toBe(0);
    expect(Number(await one("select sum(debit - credit) from customer_transactions where customer_id = $1", [customer]))).toBe(0);

    const cash = await sale(1);
    await pg.query("select cancel_sale($1, 'mistake')", [cash]);
    expect(await stock()).toBe(before + 2);
    await expect(pg.query("select cancel_sale($1, 'again')", [cash])).rejects.toThrow(/closed/);
  });

  it("edits an invoice by reversing and reapplying stock", async () => {
    await as(ADMIN);
    const before = await stock();
    const id = await sale(3);
    const product = await one("select id from products where sku = 'EL-MCB16'");
    await pg.query("select edit_sale($1, $2::jsonb)", [id, JSON.stringify({ method: "cash", paid: 195, items: [{ product_id: product, qty: 1, price: 195 }] })]);
    expect(await stock()).toBe(before - 1);
    expect(Number(await one("select sum(amount) from payments where invoice_id = $1", [id]))).toBe(195);
  });

  it("adds purchased stock only on confirmation, once", async () => {
    await as(ADMIN);
    const [supplier, product] = [await one("select id from suppliers limit 1"), await one("select id from products where sku = 'EL-MCB16'")];
    const before = await stock();
    const po = await one("select save_purchase($1::jsonb)", [JSON.stringify({ supplier_id: supplier, tax_rate: 18, items: [{ product_id: product, qty: 10, price: 150 }] })]);
    expect(await stock()).toBe(before);
    await pg.query("select confirm_purchase($1)", [po]);
    expect(await stock()).toBe(before + 10);
    await expect(pg.query("select confirm_purchase($1)", [po])).rejects.toThrow(/already/);
    await pg.query("select pay_purchase($1, 1000, 'bank')", [po]);
    await expect(pg.query("select cancel_purchase($1)", [po])).rejects.toThrow(/payments/);
  });

  it("saves and imports products with cost, brand and opening stock", async () => {
    await as(ADMIN);
    const category = await one("select id from categories where name = 'Sanitary Materials'");
    const id = await one("select save_product($1::jsonb)", [JSON.stringify({ name: "Tap", sku: "T-1", category_id: category, brand: "Jaquar", purchase_price: 50, selling_price: 90, stock: 7 })]);
    expect(Number(await one("select stock from products where id = $1", [id]))).toBe(7);
    expect(Number(await one("select purchase_price from product_costs where product_id = $1", [id]))).toBe(50);
    const rows = [{ name: "Tap new", sku: "t-1", sellingPrice: "95" }, { name: "Elbow", sku: "E-9", category: "Fresh Category", stock: "3" }];
    expect(await one("select import_products($1::jsonb)", [JSON.stringify(rows)])).toEqual({ added: 1, updated: 1 });
    expect(Number(await one("select stock from products where id = $1", [id]))).toBe(7);
    await expect(pg.query("select import_products($1::jsonb)", [JSON.stringify([{ name: "Ok", sku: "OK-1" }, { name: "Bad", sku: "BAD", stock: "abc" }])])).rejects.toThrow(/Row 3/);
    expect(Number(await one("select count(*) from products where sku = 'OK-1'"))).toBe(0);
    await as(STAFF);
    await expect(pg.query("select save_product($1::jsonb)", [JSON.stringify({ name: "X", sku: "X", category_id: category })])).rejects.toThrow(/admin/);
    expect((await pg.query("select * from customer_balances()")).rows.length).toBeGreaterThan(0);
  });

  it("lets the server route manage profiles", async () => {
    await pg.exec("reset role; set role service_role;");
    expect(Number(await one("select count(*) from profiles"))).toBeGreaterThan(0);
    await expect(pg.exec(`update profiles set phone = '1' where id = '${STAFF}'`)).resolves.toBeDefined();
  });

  it("gives a new, unapproved account nothing", async () => {
    await pg.exec("reset role; insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000003', 'n@x.test')");
    await as("00000000-0000-0000-0000-000000000003");
    expect(Number(await one("select count(*) from products"))).toBe(0);
    await expect(sale(1)).rejects.toThrow();
  });
});
