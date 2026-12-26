// Every read and write against Supabase. Pages never call the database directly.
import { AppError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { Category, Customer, DB, Expense, PayMode, PaymentMethod, Product, Settings, Supplier, User } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const PUBLIC_BUCKET = "product-images";
const PRIVATE_BUCKET = "expense-files";

export function toAppError(error: { message?: string; code?: string }): AppError {
  const message = error.message ?? "";
  if (error.code === "23505") {
    if (message.includes("products_sku")) return new AppError("This SKU is already used by another product.");
    if (message.includes("barcode")) return new AppError("This barcode is already used by another product.");
    if (message.includes("categories_name")) return new AppError("A category with this name already exists.");
    if (message.includes("mobile")) return new AppError("A customer with this mobile number already exists.");
    return new AppError("This record already exists.");
  }
  if (error.code === "23503") return new AppError("This record is used elsewhere and cannot be deleted.");
  if (error.code === "42501") return new AppError("You are not allowed to do this.");
  if (/fetch|network/i.test(message)) return new AppError("Cannot reach the server. Check the internet connection. Nothing was saved unless it appears after reload.");
  return new AppError(message || "The database rejected the request.");
}

async function run<T = any>(query: PromiseLike<{ data: unknown; error: any }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw toAppError(error);
  return data as T;
}
const rpc = <T = any>(name: string, args?: Row) => run<T>(supabase().rpc(name, args));

/** Supabase returns at most 1000 rows per request, so read in pages. */
async function all(table: string, order: string, ascending = true, max = 100000, key = "id"): Promise<Row[]> {
  const rows: Row[] = [];
  while (rows.length < max) {
    const size = Math.min(1000, max - rows.length);
    let query = supabase().from(table).select("*").order(order, { ascending });
    if (order !== key) query = query.order(key);
    const page = await run<Row[]>(query.range(rows.length, rows.length + size - 1));
    rows.push(...page);
    if (page.length < size) break;
  }
  return rows;
}

const camelKey = (k: string) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const camel = <T = any>(row: Row): T => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null).map(([k, v]) => [camelKey(k), v])) as T;
const snake = (row: object): Row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()), v === "" || v === undefined ? null : v]));
const num = (v: unknown) => Number(v ?? 0);

function group<T extends Row>(rows: T[], key: string) {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(r[key], [...(map.get(r[key]) ?? []), r]);
  return map;
}

const publicUrl = (path?: string) => (path ? supabase().storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl : undefined);

/** Everything the signed-in user is allowed to see. Cashiers get no costs, purchases or expenses. */
export async function loadDb(): Promise<DB> {
  const [settingsRows, profiles, categories, products, costs, brands, customers, balances, suppliers, invoices, items, itemCosts, refunds, payments, purchases, purchaseItems, expenses, movements, audit] =
    await Promise.all([
      run<Row[]>(supabase().from("shop_settings").select("*")),
      all("profiles", "created_at"),
      all("categories", "created_at"),
      all("products", "created_at", false),
      all("product_costs", "product_id", true, 100000, "product_id"),
      all("brands", "name"),
      all("customers", "created_at", false),
      rpc<Row[]>("customer_balances"),
      all("suppliers", "created_at", false),
      all("invoices", "created_at", false),
      all("invoice_items", "position"),
      all("invoice_item_costs", "invoice_item_id", true, 100000, "invoice_item_id"),
      all("refunds", "created_at"),
      all("payments", "created_at", false),
      all("purchases", "number", false),
      all("purchase_items", "position"),
      all("expenses", "expense_date", false),
      all("stock_movements", "created_at", false, 3000),
      all("audit_logs", "created_at", false, 200),
    ]);

  const names = new Map(profiles.map((p) => [p.id, p.full_name || p.email]));
  const by = (id?: string) => names.get(id ?? "") ?? "—";
  const cost = new Map(costs.map((c) => [c.product_id, num(c.purchase_price)]));
  const lineCost = new Map(itemCosts.map((c) => [c.invoice_item_id, num(c.cost_price)]));
  const brand = new Map(brands.map((b) => [b.id, b.name]));
  const mobile = new Map(customers.map((c) => [c.id, c.mobile]));
  const productById = new Map(products.map((p) => [p.id, p]));
  const linesOf = group(items, "invoice_id");
  const refundsOf = group(refunds, "invoice_id");
  const purchaseLinesOf = group(purchaseItems, "purchase_id");

  const paths = expenses.map((e) => e.attachment_path).filter(Boolean) as string[];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase().storage.from(PRIVATE_BUCKET).createSignedUrls(paths, 8 * 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  const s = camel<Row>(settingsRows[0] ?? {});
  const settings: Settings = {
    shopName: s.shopName, logo: publicUrl(s.logoPath), address: s.address ?? "", phone: s.phone ?? "", email: s.email ?? "", taxNumber: s.taxNumber ?? "",
    invoicePrefix: s.invoicePrefix, currency: s.currency, taxName: s.taxName, taxRate: num(s.taxRate), pricesIncludeTax: s.pricesIncludeTax,
    invoiceFooter: s.invoiceFooter ?? "", defaultPayment: s.defaultPayment, receiptSize: s.receiptSize, allowNegativeStock: s.allowNegativeStock,
    staff: { viewAllSales: s.staffViewAllSales, giveDiscount: s.staffGiveDiscount, addCustomers: s.staffAddCustomers },
  };

  return {
    settings,
    users: profiles.map((p) => ({ id: p.id, name: p.full_name || p.email, email: p.email, phone: p.phone ?? undefined, role: p.role, active: p.active })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, description: c.description ?? undefined, image: publicUrl(c.image_path) })),
    products: products.map((p) => ({
      ...camel(p), brand: brand.get(p.brand_id), image: publicUrl(p.image_path), purchasePrice: cost.get(p.id) ?? 0,
      sellingPrice: num(p.selling_price), stock: num(p.stock), minStock: num(p.min_stock),
    })),
    customers: customers.map((c) => ({ ...camel(c), openingBalance: num(c.opening_balance) })),
    balances: Object.fromEntries(balances.map((b) => [b.customer_id, num(b.balance)])),
    suppliers: suppliers.map((x) => camel(x)),
    invoices: invoices.map((i) => ({
      id: i.id, number: i.number, requestId: i.request_id, date: i.created_at, customerId: i.customer_id ?? undefined, customerName: i.customer_name,
      customerMobile: mobile.get(i.customer_id), invoiceDiscount: num(i.invoice_discount), subtotal: num(i.subtotal), taxRate: num(i.tax_rate),
      taxInclusive: i.tax_inclusive, tax: num(i.tax), total: num(i.total), method: i.method, notes: i.notes ?? undefined, status: i.status,
      cancelReason: i.cancel_reason ?? undefined, createdBy: i.created_by,
      lines: (linesOf.get(i.id) ?? []).map((l) => ({
        id: l.id, productId: l.product_id, name: l.product_name, sku: l.sku, unit: l.unit, qty: num(l.qty), price: num(l.price), discount: num(l.discount),
        returnedQty: num(l.returned_qty), restockedQty: num(l.restocked_qty), costPrice: lineCost.get(l.id) ?? 0,
      })),
      refunds: (refundsOf.get(i.id) ?? []).map((r) => ({
        id: r.id, date: r.created_at, reason: r.reason, amount: num(r.amount), cashBack: num(r.cash_back), method: r.method, by: by(r.created_by),
        lines: (r.items as Row[]).map((x) => ({ lineId: x.item_id, qty: num(x.qty), restock: !!x.restock })),
      })),
    })),
    payments: payments.map((p) => ({ ...camel(p), date: p.created_at, amount: num(p.amount), by: by(p.created_by) })),
    purchases: purchases.map((p) => ({
      id: p.id, number: p.number, supplierId: p.supplier_id, supplierRef: p.supplier_ref ?? undefined, date: p.purchase_date, subtotal: num(p.subtotal),
      discount: num(p.discount), taxRate: num(p.tax_rate), tax: num(p.tax), total: num(p.total), status: p.status, notes: p.notes ?? undefined, createdBy: p.created_by,
      lines: (purchaseLinesOf.get(p.id) ?? []).map((l) => ({
        productId: l.product_id, name: productById.get(l.product_id)?.name ?? "—", unit: productById.get(l.product_id)?.unit ?? "", qty: num(l.qty), price: num(l.price), discount: num(l.discount),
      })),
    })),
    expenses: expenses.map((e) => ({
      id: e.id, title: e.title, category: e.category, amount: num(e.amount), date: e.expense_date, method: e.method,
      description: e.description ?? undefined, attachment: e.attachment_path ? signed.get(e.attachment_path) : undefined,
    })),
    movements: movements.map((m) => ({ id: m.id, date: m.created_at, productId: m.product_id, type: m.type, qty: num(m.qty), balance: num(m.balance), ref: m.ref ?? undefined, note: m.note ?? undefined, by: by(m.created_by) })),
    audit: audit.map((a) => ({ id: a.id, date: a.created_at, by: by(a.user_id), action: `${a.action} ${String(a.table_name ?? "").replaceAll("_", " ")}`, detail: a.detail?.number ?? a.detail?.name ?? a.detail?.title ?? a.detail?.shop_name ?? a.detail?.email ?? a.detail?.reason ?? "" })),
  };
}

/* ---------- images ---------- */

const pathIn = (url: string, bucket: string) => decodeURIComponent(url.split("?")[0].split(`/${bucket}/`)[1] ?? "");

/** A new (already compressed) picture arrives as a data URL and is uploaded; an unchanged one keeps its path. */
async function storeImage(value: string | undefined, bucket: string, folder: string): Promise<string | null> {
  if (!value) return null;
  if (!value.startsWith("data:")) return pathIn(value, bucket) || null;
  const blob = await (await fetch(value)).blob();
  const path = `${folder}/${crypto.randomUUID()}.${blob.type.split("/")[1]}`;
  await run(supabase().storage.from(bucket).upload(path, blob, { contentType: blob.type, cacheControl: "31536000" }));
  return path;
}

/** Saves a record with a picture: upload first, then drop whichever file is left unused. */
async function withImage<T>(value: string | undefined, previous: string | undefined, bucket: string, folder: string, save: (path: string | null) => Promise<T>) {
  const path = await storeImage(value, bucket, folder);
  const discard = (p: string | null) => (p ? supabase().storage.from(bucket).remove([p]) : null);
  try {
    const result = await save(path);
    const old = previous ? pathIn(previous, bucket) : "";
    if (old && old !== path) await discard(old);
    return result;
  } catch (e) {
    if (value?.startsWith("data:")) await discard(path);
    throw e;
  }
}

/* ---------- catalogue ---------- */

export type ProductInput = Omit<Product, "id" | "archived" | "createdAt" | "updatedAt"> & { id?: string };

export const saveProduct = (input: ProductInput, previousImage?: string) =>
  withImage(input.image, previousImage, PUBLIC_BUCKET, "products", (image_path) => {
    const { image: _image, ...rest } = input;
    return rpc<string>("save_product", { p: { ...snake(rest), image_path } });
  });

export const importProducts = (rows: Record<string, string>[]) => rpc<{ added: number; updated: number }>("import_products", { p: rows });

export const adjustStock = (id: string, mode: string, qty: number, note: string) => rpc("adjust_stock", { p_product: id, p_mode: mode, p_qty: qty, p_note: note });

export async function setArchived(table: "products" | "customers" | "suppliers", id: string, archived: boolean) {
  await run(supabase().from(table).update({ archived }).eq("id", id));
}

/** Records with history are archived; unused ones are removed. */
export async function removeRecord(table: "products" | "customers" | "suppliers", record: { id: string; image?: string; openingBalance?: number }): Promise<"archived" | "deleted"> {
  if (!record.openingBalance) {
    const { error } = await supabase().from(table).delete().eq("id", record.id);
    if (!error) {
      if (record.image) await supabase().storage.from(PUBLIC_BUCKET).remove([pathIn(record.image, PUBLIC_BUCKET)]);
      return "deleted";
    }
    if (error.code !== "23503") throw toAppError(error);
  }
  await setArchived(table, record.id, true);
  return "archived";
}

async function insertOrUpdate(table: string, id: string | undefined, row: Row): Promise<string> {
  const query = id ? supabase().from(table).update(row).eq("id", id).select("id") : supabase().from(table).insert(row).select("id");
  const rows = await run<Row[]>(query);
  if (!rows.length) throw new AppError("You are not allowed to change this record, or it no longer exists.");
  return rows[0].id;
}

export const saveCategory = (input: Omit<Category, "id"> & { id?: string }, previousImage?: string) =>
  withImage(input.image, previousImage, PUBLIC_BUCKET, "categories", (image_path) =>
    insertOrUpdate("categories", input.id, { name: input.name.trim(), description: input.description || null, image_path }));

export async function deleteCategory(category: Category) {
  const { error } = await supabase().from("categories").delete().eq("id", category.id);
  if (error) throw error.code === "23503" ? new AppError(`"${category.name}" still has products. Move them to another category first.`) : toAppError(error);
  if (category.image) await supabase().storage.from(PUBLIC_BUCKET).remove([pathIn(category.image, PUBLIC_BUCKET)]);
}

export const saveCustomer = ({ id, ...c }: Omit<Customer, "id" | "archived" | "createdAt"> & { id?: string }) =>
  insertOrUpdate("customers", id, snake({ name: c.name, mobile: c.mobile, email: c.email, address: c.address, taxNumber: c.taxNumber, openingBalance: c.openingBalance }));

export const saveSupplier = ({ id, ...s }: Omit<Supplier, "id" | "archived" | "createdAt"> & { id?: string }) =>
  insertOrUpdate("suppliers", id, snake({ name: s.name, contactPerson: s.contactPerson, mobile: s.mobile, email: s.email, address: s.address, taxNumber: s.taxNumber, notes: s.notes }));

export const saveExpense = (e: Omit<Expense, "id"> & { id?: string }, previousAttachment?: string) =>
  withImage(e.attachment, previousAttachment, PRIVATE_BUCKET, "bills", (attachment_path) =>
    insertOrUpdate("expenses", e.id, { title: e.title, category: e.category, amount: e.amount, expense_date: e.date, method: e.method, description: e.description || null, attachment_path }));

export async function deleteExpense(expense: Expense) {
  await run(supabase().from("expenses").delete().eq("id", expense.id));
  if (expense.attachment) await supabase().storage.from(PRIVATE_BUCKET).remove([pathIn(expense.attachment, PRIVATE_BUCKET)]);
}

export const saveSettings = (s: Settings, previousLogo?: string) =>
  withImage(s.logo, previousLogo, PUBLIC_BUCKET, "shop", async (logo_path) => {
    const { staff, logo: _logo, ...rest } = s;
    const row = { ...snake(rest), logo_path, staff_view_all_sales: staff.viewAllSales, staff_give_discount: staff.giveDiscount, staff_add_customers: staff.addCustomers };
    for (const key of ["address", "phone", "email", "tax_number", "invoice_footer", "invoice_prefix"] as const) (row as Row)[key] ??= "";
    await run(supabase().from("shop_settings").update(row).eq("id", true));
  });

/* ---------- sales and purchases (one database transaction each) ---------- */

export interface SaleInput {
  requestId: string;
  customerId?: string;
  customerName?: string;
  lines: { productId: string; qty: number; price: number; discount: number }[];
  invoiceDiscount: number;
  method: PaymentMethod;
  paid: number;
  paidVia?: PayMode;
  notes?: string;
}
const salePayload = ({ lines, ...rest }: SaleInput) => ({ ...snake(rest), items: lines.map((l) => snake(l)) });

export const createSale = (input: SaleInput) => rpc<string>("complete_sale", { p: salePayload(input) });
export async function editSale(id: string, input: SaleInput) {
  await rpc("edit_sale", { p_invoice: id, p: salePayload(input) });
  return id;
}
export const cancelSale = (id: string, reason: string) => rpc("cancel_sale", { p_invoice: id, p_reason: reason });
export const refundSale = (id: string, lines: { lineId: string; qty: number; restock: boolean }[], reason: string, method: PayMode) =>
  rpc("refund_sale", { p_invoice: id, p_items: lines.map((l) => ({ item_id: l.lineId, qty: l.qty, restock: l.restock })), p_reason: reason, p_method: method });
export const receiveCustomerPayment = (customerId: string, amount: number, method: PayMode) => rpc("receive_customer_payment", { p_customer: customerId, p_amount: amount, p_method: method });

export interface PurchaseInput {
  id?: string;
  supplierId: string;
  supplierRef?: string;
  date: string;
  lines: { productId: string; qty: number; price: number; discount: number }[];
  discount: number;
  taxRate: number;
  notes?: string;
}
export const savePurchase = ({ lines, ...rest }: PurchaseInput) => rpc("save_purchase", { p: { ...snake(rest), items: lines.map((l) => snake(l)) } });
export const receivePurchase = (id: string) => rpc("confirm_purchase", { p_purchase: id });
export const cancelPurchase = (id: string) => rpc("cancel_purchase", { p_purchase: id });
export const payPurchase = (id: string, amount: number, method: PayMode) => rpc("pay_purchase", { p_purchase: id, p_amount: amount, p_method: method });

/* ---------- users ---------- */

export type UserInput = Omit<User, "id"> & { id?: string; password?: string };

/** Creating accounts and setting other people's passwords needs the secret key, so it happens on the server. */
export async function saveUser(input: UserInput) {
  const { data } = await supabase().auth.getSession();
  const response = await fetch("/api/users", {
    method: input.id ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new AppError((await response.json().catch(() => null))?.error ?? "Could not save the user.");
}

export async function saveOwnProfile(userId: string, input: { name: string; phone?: string; password?: string }) {
  await insertOrUpdate("profiles", userId, { full_name: input.name, phone: input.phone || null });
  if (input.password) await run(supabase().auth.updateUser({ password: input.password }));
}
