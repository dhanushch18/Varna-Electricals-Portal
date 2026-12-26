export type Role = "admin" | "staff";
export type PaymentMethod = "cash" | "card" | "bank" | "upi" | "credit";
export type PayMode = Exclude<PaymentMethod, "credit">;

export const PAY_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  bank: "Bank transfer",
  upi: "UPI",
  credit: "Credit / Due",
};

export const UNITS = ["piece", "meter", "roll", "box", "kg", "set", "pair", "litre", "packet", "length", "bag"];

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  active: boolean;
}

export interface Category { id: string; name: string; description?: string; image?: string }

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  brand?: string;
  description?: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  minStock: number;
  unit: string;
  supplierId?: string;
  image?: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  openingBalance: number;
  archived: boolean;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson?: string;
  mobile: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  notes?: string;
  archived: boolean;
  createdAt: string;
}

export interface InvoiceLine {
  id: string;
  productId: string;
  name: string;
  sku: string;
  unit: string;
  qty: number;
  price: number;
  /** Cost per unit at the moment of sale, used for profit. */
  costPrice: number;
  discount: number;
  returnedQty: number;
  restockedQty: number;
}

export interface Refund {
  id: string;
  date: string;
  reason: string;
  amount: number;
  cashBack: number;
  method: PayMode;
  lines: { lineId: string; qty: number; restock: boolean }[];
  by: string;
}

export interface Invoice {
  id: string;
  number: string;
  requestId: string;
  date: string;
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  lines: InvoiceLine[];
  invoiceDiscount: number;
  subtotal: number;
  taxRate: number;
  taxInclusive: boolean;
  tax: number;
  total: number;
  method: PaymentMethod;
  notes?: string;
  status: "completed" | "cancelled" | "refunded";
  refunds: Refund[];
  cancelReason?: string;
  createdBy: string;
}

export interface Payment {
  id: string;
  date: string;
  /** Positive = money received (customer) or paid out (supplier). Negative = reversal. */
  amount: number;
  method: PayMode;
  invoiceId?: string;
  purchaseId?: string;
  customerId?: string;
  supplierId?: string;
  note?: string;
  by: string;
}

export interface PurchaseLine { productId: string; name: string; unit: string; qty: number; price: number; discount: number }

export interface Purchase {
  id: string;
  number: string;
  supplierId: string;
  supplierRef?: string;
  date: string;
  lines: PurchaseLine[];
  discount: number;
  taxRate: number;
  subtotal: number;
  tax: number;
  total: number;
  status: "draft" | "received" | "cancelled";
  notes?: string;
  createdBy: string;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  method: PayMode;
  description?: string;
  attachment?: string;
}

export type MovementType = "opening" | "sale" | "sale-reversal" | "return" | "purchase" | "purchase-reversal" | "stock-in" | "stock-out" | "adjustment";

export interface StockMovement {
  id: string;
  date: string;
  productId: string;
  type: MovementType;
  qty: number;
  balance: number;
  ref?: string;
  note?: string;
  by: string;
}

export interface AuditLog { id: string; date: string; by: string; action: string; detail: string }

export interface StaffPermissions {
  viewAllSales: boolean;
  giveDiscount: boolean;
  addCustomers: boolean;
}

export interface Settings {
  shopName: string;
  logo?: string;
  address: string;
  phone: string;
  email: string;
  taxNumber?: string;
  invoicePrefix: string;
  currency: string;
  taxName: string;
  taxRate: number;
  pricesIncludeTax: boolean;
  invoiceFooter: string;
  defaultPayment: PaymentMethod;
  receiptSize: "A4" | "80mm";
  allowNegativeStock: boolean;
  staff: StaffPermissions;
}

export interface DB {
  users: User[];
  categories: Category[];
  products: Product[];
  customers: Customer[];
  /** Outstanding per customer id, worked out by the database. */
  balances: Record<string, number>;
  suppliers: Supplier[];
  invoices: Invoice[];
  payments: Payment[];
  purchases: Purchase[];
  expenses: Expense[];
  movements: StockMovement[];
  audit: AuditLog[];
  settings: Settings;
}
