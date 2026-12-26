"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, Boxes, IndianRupee, Receipt, TrendingUp, Users, Warehouse } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/lib/store";
import { can } from "@/lib/domain/core";
import { netTotal, paymentStatus } from "@/lib/domain/sales";
import { categorySales, inventoryValue, lowStock, productSales, salesIn } from "@/lib/domain/reports";
import { dayKey, fmtDateTime, money, sum } from "@/lib/utils";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function Dashboard() {
  const { db, user, isAdmin, currency } = useApp();
  const seeAll = can(db, user, "viewAllSales");
  const data = useMemo(() => {
    const mine = seeAll ? db : { ...db, invoices: db.invoices.filter((i) => i.createdBy === user.id) };
    const today = dayKey();
    const month = today.slice(0, 7);
    const monthInvoices = salesIn(mine, `${month}-01`, today);
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - 5 + i);
      const key = dayKey(d).slice(0, 7);
      return { name: d.toLocaleDateString("en-GB", { month: "short" }), sales: sum(mine.invoices.filter((x) => dayKey(x.date).startsWith(key)), netTotal) };
    });
    return {
      today: sum(salesIn(mine, today, today), netTotal),
      month: sum(monthInvoices, netTotal),
      months,
      categories: categorySales(mine, monthInvoices).slice(0, 6),
      top: productSales(mine, salesIn(mine)).slice(0, 5),
      recent: mine.invoices.slice(0, 6),
      count: mine.invoices.filter((i) => i.status !== "cancelled").length,
    };
  }, [db, user.id, seeAll]);
  const low = lowStock(db);
  const max = data.categories[0]?.value || 1;

  return (
    <>
      <PageHeader title="Dashboard" description={seeAll ? "Shop overview" : "Your sales overview"}>
        <Button asChild><Link href="/billing"><Receipt /> New bill</Link></Button>
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales today" value={money(data.today, currency)} icon={IndianRupee} tone="green" />
        <Stat label="Sales this month" value={money(data.month, currency)} icon={TrendingUp} />
        <Stat label="Invoices" value={data.count} icon={Receipt} />
        <Stat label="Customers" value={db.customers.filter((c) => !c.archived).length} icon={Users} />
        <Stat label="Products" value={db.products.filter((p) => !p.archived).length} icon={Boxes} />
        <Stat label="Low / out of stock" value={low.length} icon={AlertTriangle} tone={low.length ? "amber" : "green"} />
        {isAdmin && <Stat label="Inventory value (cost)" value={money(inventoryValue(db), currency)} icon={Warehouse} />}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 *:min-w-0 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <h2 className="mb-3 font-semibold">Monthly sales</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.months}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis width={55} tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                <Tooltip formatter={(v) => [money(Number(v), currency), "Sales"]} cursor={{ fill: "#f1f5f9" }} />
                <Bar dataKey="sales" fill="#0f4c81" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Sales by category (this month)</h2>
          {data.categories.map((c) => (
            <div key={c.name} className="mb-3">
              <div className="flex justify-between text-sm"><span>{c.name}</span><span className="tabular-nums">{money(c.value, currency)}</span></div>
              <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${(c.value / max) * 100}%` }} /></div>
            </div>
          ))}
          {!data.categories.length && <Empty message="No sales this month yet." />}
        </Card>
        <Card className="xl:col-span-2">
          <h2 className="mb-2 font-semibold">Recent transactions</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {data.recent.map((i) => (
                  <tr key={i.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3"><Link className="font-medium text-primary hover:underline" href={`/sales/${i.id}`}>{i.number}</Link></td>
                    <td className="pr-3">{i.customerName}</td>
                    <td className="whitespace-nowrap pr-3 text-muted-foreground">{fmtDateTime(i.date)}</td>
                    <td className="pr-3"><Badge value={paymentStatus(db, i)} /></td>
                    <td className="text-right tabular-nums">{money(i.total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.recent.length && <Empty message="No bills yet." />}
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Top-selling products</h2>
          {data.top.map((p) => (
            <div key={p.id} className="flex justify-between gap-2 border-b border-border py-2 text-sm last:border-0">
              <span>{p.name}<span className="block text-xs text-muted-foreground">{p.qty} {p.unit} sold</span></span>
              <span className="tabular-nums">{money(p.amount, currency)}</span>
            </div>
          ))}
          {!data.top.length && <Empty />}
          <h2 className="mb-2 mt-5 font-semibold">Needs restocking</h2>
          {low.slice(0, 6).map((p) => (
            <div key={p.id} className="flex justify-between gap-2 py-1 text-sm">
              <span>{p.name}</span>
              <Badge value={p.stock <= 0 ? "out of stock" : "low stock"} />
            </div>
          ))}
          {!low.length && <p className="text-sm text-muted-foreground">All products are above minimum stock.</p>}
        </Card>
      </div>
    </>
  );
}
