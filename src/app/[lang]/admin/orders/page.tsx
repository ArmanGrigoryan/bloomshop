import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { moveOrder } from "../actions";
import { db } from "@/lib/db";
import { nextStatus, type Fulfillment, type OrderStatus } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;

export default async function Orders({ params, searchParams }: PageProps<"/[lang]/admin/orders">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).trim();
  const status = one(sp.status);
  const d = await getDictionary(lang);
  const t = d.admin.orders;
  const num = /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : null;

  const rows = await db.order.findMany({
    where: {
      ...(STATUSES.includes(status as never) ? { status: status as (typeof STATUSES)[number] } : {}),
      ...(q ? { OR: [{ customerName: { contains: q, mode: "insensitive" } }, { customerEmail: { contains: q, mode: "insensitive" } }, { recipientName: { contains: q, mode: "insensitive" } }, ...(num != null ? [{ orderNo: num }] : [])] } : {}),
    },
    include: { items: true },
    orderBy: [{ date: "desc" }, { orderNo: "desc" }],
    take: 100,
  });

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <form className="mt-4 flex flex-wrap gap-3" role="search">
        <input name="q" defaultValue={q} placeholder={t.search} aria-label={t.search} className="field max-w-xs" />
        <select name="status" defaultValue={status} aria-label={t.status} className="field max-w-[220px]">
          <option value="">{t.all}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{d.order.status[s]}</option>)}
        </select>
        <button className="btn">OK</button>
      </form>

      {rows.length === 0 ? (
        <p className="mt-6 text-muted">{t.empty}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {rows.map((o) => {
            const next = nextStatus(o.status as OrderStatus, o.fulfillment as Fulfillment);
            const canCancel = o.status === "PLACED" || o.status === "ACCEPTED";
            return (
              <li key={o.id} className="card">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-bold">#{o.orderNo} · {o.customerName}</p>
                  <p className="font-semibold" data-testid="row-status">{d.order.status[o.status]}</p>
                </div>
                <p className="text-sm text-muted">{o.customerEmail} · {o.fulfillment === "DELIVERY" ? t.delivery : t.pickup} · <span className="font-mono">{o.date.toISOString().slice(0, 10)} {o.window}</span> · {formatPrice(o.totalCents, lang)}</p>
                <p className="mt-1 text-sm">{o.items.map((i) => `${i.quantity}× ${i.productName} (${i.variantName})`).join(", ")}</p>
                {o.giftMessage && <p className="mt-1 text-sm italic">“{o.giftMessage}”</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {next && (
                    <form action={moveOrder.bind(null, lang, o.id, next)}>
                      <button className="btn !min-h-[36px] !px-3">{t.advance}: {d.order.status[next]}</button>
                    </form>
                  )}
                  {canCancel && (
                    <form action={moveOrder.bind(null, lang, o.id, "CANCELLED")}>
                      <button className="btn btn-danger !min-h-[36px] !px-3">{t.cancel}</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
