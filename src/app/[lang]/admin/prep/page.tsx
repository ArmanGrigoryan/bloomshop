import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { PrintButton } from "@/components/PrintButton";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const tomorrowStr = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** Print-friendly preparation sheet for one date: orders grouped by time window, with gift messages. */
export default async function Prep({ params, searchParams }: PageProps<"/[lang]/admin/prep">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const raw = Array.isArray(sp.date) ? sp.date[0] : sp.date;
  const tomorrow = tomorrowStr();
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : tomorrow;
  const d = await getDictionary(lang);
  const t = d.admin.prep;

  const orders = await db.order.findMany({
    where: { date: new Date(`${date}T00:00:00.000Z`), status: { in: ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] } },
    include: { items: true },
    orderBy: [{ window: "asc" }, { orderNo: "asc" }],
  });
  const windows = [...new Set(orders.map((o) => o.window))];

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title} – {date}</h1>
      <form className="no-print mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="date">{t.date}</label>
          <input id="date" name="date" type="date" defaultValue={date} className="field" />
        </div>
        <button className="btn">{t.show}</button>
        <PrintButton label={t.print} />
      </form>

      {orders.length === 0 ? (
        <p className="mt-6 text-muted">{t.empty}</p>
      ) : (
        windows.map((w) => (
          <section key={w} className="mt-6" aria-label={`${t.window} ${w}`}>
            <h2 className="border-b-2 border-charcoal pb-1 text-xl font-bold">{t.window} {w.replace("-", ":00 – ")}:00</h2>
            <ul className="mt-2 grid gap-3">
              {orders.filter((o) => o.window === w).map((o) => (
                <li key={o.id} className="rounded border border-line bg-white p-3 [break-inside:avoid]">
                  <p className="font-bold">#{o.orderNo} · {o.fulfillment === "DELIVERY" ? d.admin.orders.delivery : d.admin.orders.pickup} · {d.order.status[o.status]}</p>
                  <ul className="mt-1">
                    {o.items.map((i) => (
                      <li key={i.id} className="flex items-center gap-2"><span aria-hidden="true" className="inline-block size-4 border border-charcoal" />{i.quantity} × {i.productName} <span className="text-muted">({i.variantName})</span></li>
                    ))}
                  </ul>
                  <p className="mt-1 text-sm"><strong>{t.recipient}:</strong> {o.recipientName}{o.recipientPhone ? ` · ${o.recipientPhone}` : ""}</p>
                  {o.fulfillment === "DELIVERY" && <p className="text-sm"><strong>{t.address}:</strong> {o.addressLine}, {o.postcode} {o.city}</p>}
                  {o.giftMessage && <p className="mt-1 text-sm"><strong>{t.gift}:</strong> <em>“{o.giftMessage}”</em></p>}
                  {o.notes && <p className="text-sm"><strong>{t.notes}:</strong> {o.notes}</p>}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
