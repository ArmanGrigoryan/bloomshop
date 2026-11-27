import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { CancelButton } from "./CancelButton";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

// Private page: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

const FLOW_DELIVERY = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
const FLOW_PICKUP = ["PLACED", "ACCEPTED", "PREPARING", "READY", "DELIVERED"] as const;

export default async function OrderPage({ params }: PageProps<"/[lang]/order/[token]">) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const o = await db.order.findUnique({ where: { token }, include: { items: true } });
  if (!o) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-3xl font-bold">{d.order.notFound}</h1>
      </div>
    );
  }
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeZone: "UTC" }).format(o.date);
  const flow = o.fulfillment === "DELIVERY" ? FLOW_DELIVERY : FLOW_PICKUP;
  const idx = (flow as readonly string[]).indexOf(o.status);
  const cancelled = o.status === "CANCELLED";
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-4xl font-bold">{d.order.title}</h1>
      <p className="mt-3 text-lg">{d.order.thanks.replace("{name}", o.customerName.split(" ")[0])}</p>
      <p className="mt-1 font-mono">{d.order.number} #{o.orderNo}</p>

      <h2 className="mt-6 text-lg font-bold">{d.order.progress}</h2>
      {cancelled ? (
        <p className="mt-2 font-semibold text-danger" data-testid="status">{d.order.status.CANCELLED}</p>
      ) : (
        <ol className="mt-2 grid gap-2" aria-label={d.order.progress}>
          {flow.map((s, i) => (
            <li key={s} aria-current={i === idx ? "step" : undefined} className={`flex items-center gap-3 rounded border p-2 ${i < idx ? "border-ok text-ok" : i === idx ? "border-charcoal bg-charcoal font-bold text-white" : "border-line text-muted"}`}>
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full border text-xs">{i < idx ? "✓" : i + 1}</span>
              <span {...(i === idx ? { "data-testid": "status" } : {})}>{d.order.status[s]}</span>
            </li>
          ))}
        </ol>
      )}

      <dl className="card mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="font-semibold">{d.order.items}</dt>
        <dd>{o.items.map((i) => `${i.quantity} × ${i.productName} (${i.variantName})`).join(", ")}</dd>
        <dt className="font-semibold">{d.order.recipient}</dt>
        <dd>{o.recipientName}</dd>
        <dt className="font-semibold">{d.order.when}</dt>
        <dd>{when}, {o.window.replace("-", ":00 – ")}:00</dd>
        <dt className="font-semibold">{o.fulfillment === "DELIVERY" ? d.order.where : d.order.pickupAt}</dt>
        <dd>{o.fulfillment === "DELIVERY" ? `${o.addressLine}, ${o.postcode} ${o.city}` : "–"}</dd>
        {o.giftMessage && (<><dt className="font-semibold">{d.order.gift}</dt><dd className="italic">“{o.giftMessage}”</dd></>)}
        <dt className="font-semibold">{d.order.total}</dt>
        <dd>{formatPrice(o.totalCents, lang)}</dd>
      </dl>
      <p className="mt-2 text-sm text-muted">{d.order.payment}</p>

      {(o.status === "PLACED" || o.status === "ACCEPTED") && <CancelButton token={token} labels={d.order} />}
      {!cancelled && <p className="mt-2 text-sm text-muted">{d.order.cancelNote}</p>}
      <p className="mt-6 text-sm text-muted">{d.order.keep} <span className="break-all font-mono">/{lang}/order/{token}</span></p>
      <p className="mt-1 text-sm text-muted">{d.order.emailNote}</p>
    </div>
  );
}
