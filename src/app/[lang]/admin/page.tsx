import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;

  const todayStart = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
  const tomorrow = new Date(todayStart.getTime() + 86_400_000);
  const weekEnd = new Date(todayStart.getTime() + 8 * 86_400_000);
  const open = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] as const;

  const [placedToday, sales, pending, topItems, allVariants, workload] = await Promise.all([
    db.order.count({ where: { createdAt: { gte: todayStart, lt: tomorrow }, status: { not: "CANCELLED" } } }),
    db.order.aggregate({ where: { status: { not: "CANCELLED" } }, _sum: { totalCents: true } }),
    db.order.count({ where: { status: { in: [...open] } } }),
    db.orderItem.groupBy({ by: ["productName"], where: { order: { status: { not: "CANCELLED" } } }, _sum: { quantity: true }, orderBy: { _sum: { quantity: "desc" } }, take: 5 }),
    db.variant.findMany({ include: { product: true }, orderBy: { stock: "asc" } }),
    db.order.groupBy({ by: ["date", "window"], where: { date: { gte: todayStart, lt: weekEnd }, status: { not: "CANCELLED" } }, _count: true, orderBy: [{ date: "asc" }, { window: "asc" }] }),
  ]);
  const low = allVariants.filter((v) => v.product.active && v.stock <= v.lowStockAt);

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-2" role="alert">{d.admin.forbidden}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card"><p className="text-sm text-muted">{t.today}</p><p className="text-3xl font-bold" data-testid="today-count">{placedToday}</p></div>
        <div className="card"><p className="text-sm text-muted">{t.pending}</p><p className="text-3xl font-bold" data-testid="open-count">{pending}</p></div>
        <div className="card"><p className="text-sm text-muted">{t.sales}</p><p className="text-3xl font-bold">{formatPrice(sales._sum.totalCents ?? 0, lang)}</p></div>
      </div>

      <h2 className="mt-8 text-xl font-bold">{t.low}</h2>
      {low.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ul className="mt-2 grid gap-2" data-testid="low-stock">
          {low.map((v) => (
            <li key={v.id} className="card flex justify-between py-3"><span>{v.product.nameEn} – {v.nameEn}</span><strong className="text-danger">{v.stock} {t.left}</strong></li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-xl font-bold">{t.workload}</h2>
      {workload.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ul className="mt-2 grid gap-2">
          {workload.map((w) => (
            <li key={`${w.date.toISOString()}-${w.window}`} className="card flex justify-between py-3"><span className="font-mono">{w.date.toISOString().slice(0, 10)} · {w.window.replace("-", ":00–")}:00</span><strong>{w._count} {t.orders}</strong></li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-xl font-bold">{t.best}</h2>
      {topItems.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ol className="mt-2 grid gap-2">
          {topItems.map((r) => (
            <li key={r.productName} className="card flex justify-between py-3"><span>{r.productName}</span><strong>{r._sum.quantity}</strong></li>
          ))}
        </ol>
      )}
    </div>
  );
}
