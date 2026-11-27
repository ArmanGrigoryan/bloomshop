"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { cart, useCart } from "@/lib/cart";
import { cartDetails, checkoutInfo, placeOrder, quote } from "../actions";

type Dict = {
  title: string; delivery: string; pickup: string; method: string; recipient: string; recipientName: string; recipientPhone: string; address: string; postcode: string; city: string;
  zoneFound: string; zoneNone: string; when: string; date: string; window: string; gift: string; notes: string; you: string; name: string; email: string; phone: string; summary: string;
  subtotal: string; deliveryFee: string; free: string; total: string; payment: string; place: string; placing: string; privacy: string; errors: Record<string, string>;
};
type Info = Awaited<ReturnType<typeof checkoutInfo>>;
type Q = Awaited<ReturnType<typeof quote>>;

const euro = (c: number, lang: string) => new Intl.NumberFormat(`${lang}-BE`, { style: "currency", currency: "EUR" }).format(c / 100);

export function CheckoutForm({ lang, dict, cartLabels }: { lang: "en" | "nl" | "fr"; dict: Dict; cartLabels: { empty: string; shop: string; loading: string } }) {
  const router = useRouter();
  const lines = useCart();
  const [info, setInfo] = useState<Info | null>(null);
  const [fulfillment, setFulfillment] = useState<"DELIVERY" | "PICKUP">("DELIVERY");
  const [f, setF] = useState({ customerName: "", customerEmail: "", customerPhone: "", recipientName: "", recipientPhone: "", addressLine: "", postcode: "", city: "", date: "", window: "", giftMessage: "", notes: "" });
  const [q, setQ] = useState<Q | null>(null);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const key = JSON.stringify(lines);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  useEffect(() => { checkoutInfo().then(setInfo); }, []);
  useEffect(() => {
    const parsed = JSON.parse(key);
    if (parsed.length === 0) return;
    let cancelled = false;
    cartDetails(lang, parsed).then((r) => { if (!cancelled && r.gone.length) { cart.removeMany(r.gone); setGone(true); } });
    return () => { cancelled = true; };
  }, [key, lang]);
  useEffect(() => {
    const parsed = JSON.parse(key);
    if (parsed.length === 0) return;
    let cancelled = false;
    const t = setTimeout(() => quote(parsed, fulfillment, f.postcode).then((r) => !cancelled && setQ(r)), 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [key, fulfillment, f.postcode]);

  if (lines.length === 0) {
    return (
      <div>
        <p className="text-muted">{cartLabels.empty}</p>
        <Link href={`/${lang}/shop`} className="btn mt-4">{cartLabels.shop}</Link>
      </div>
    );
  }
  if (!info) return <p className="text-muted">{cartLabels.loading}</p>;

  const zoneMissing = fulfillment === "DELIVERY" && q && !q.ok && q.code === "NO_ZONE" && f.postcode.trim().length >= 4;
  const closedDay = f.date ? info.closedWeekdays.includes(new Date(`${f.date}T00:00:00Z`).getUTCDay()) : false;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (f.customerName.trim().length < 2) return setError("name");
    if (!/^\S+@\S+\.\S+$/.test(f.customerEmail.trim())) return setError("email");
    if (f.recipientName.trim().length < 2) return setError("recipient");
    if (fulfillment === "DELIVERY" && (!f.addressLine.trim() || !f.postcode.trim() || !f.city.trim())) return setError("address");
    if (!f.date) return setError("date");
    if (closedDay) return setError("closed");
    if (!f.window) return setError("window");
    start(async () => {
      const res = await placeOrder({
        cart: lines, fulfillment, ...f, customerPhone: f.customerPhone || undefined, recipientPhone: f.recipientPhone || undefined,
        addressLine: f.addressLine || undefined, postcode: f.postcode || undefined, city: f.city || undefined, giftMessage: f.giftMessage || undefined, notes: f.notes || undefined, locale: lang,
      });
      if (res.ok) {
        cart.clear();
        router.push(`/${lang}/order/${res.token}`);
      } else setError(res.error);
    });
  }

  const radio = "flex cursor-pointer items-center gap-3 rounded border border-line bg-white p-3 has-[:checked]:border-charcoal has-[:checked]:ring-2 has-[:checked]:ring-brass";
  const fieldErr = (k: string) => error === k && <p className="err" role="alert">{dict.errors[k]}</p>;
  return (
    <form onSubmit={submit} noValidate className="grid gap-8">
      {gone && <p className="err text-base" role="status">{dict.errors.unavailable}</p>}
      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.method}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup">
          {(["DELIVERY", "PICKUP"] as const).map((m) => (
            <label key={m} className={radio}>
              <input type="radio" name="fulfillment" className="size-5" checked={fulfillment === m} onChange={() => setFulfillment(m)} />
              <span className="font-semibold">{m === "DELIVERY" ? dict.delivery : dict.pickup}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.recipient}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="recipientName">{dict.recipientName}</label><input id="recipientName" className="field" value={f.recipientName} onChange={set("recipientName")} />{fieldErr("recipient")}</div>
          <div><label className="label" htmlFor="recipientPhone">{dict.recipientPhone}</label><input id="recipientPhone" type="tel" className="field" value={f.recipientPhone} onChange={set("recipientPhone")} /></div>
          {fulfillment === "DELIVERY" && (
            <>
              <div className="sm:col-span-2"><label className="label" htmlFor="addressLine">{dict.address}</label><input id="addressLine" className="field" autoComplete="street-address" value={f.addressLine} onChange={set("addressLine")} />{fieldErr("address")}</div>
              <div><label className="label" htmlFor="postcode">{dict.postcode}</label><input id="postcode" className="field" inputMode="numeric" maxLength={10} autoComplete="postal-code" value={f.postcode} onChange={set("postcode")} /></div>
              <div><label className="label" htmlFor="city">{dict.city}</label><input id="city" className="field" autoComplete="address-level2" value={f.city} onChange={set("city")} /></div>
              <p className="sm:col-span-2" role="status" aria-live="polite">
                {q && q.ok && q.zone && <span className="font-semibold text-ok">{dict.zoneFound.replace("{zone}", q.zone)}</span>}
                {zoneMissing && <span className="err">{dict.zoneNone}</span>}
              </p>
            </>
          )}
        </div>
      </fieldset>

      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.when}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="date">{dict.date}</label>
            <input id="date" type="date" className="field" min={info.minDate} value={f.date} onChange={set("date")} aria-invalid={closedDay} />
            {closedDay && <p className="err" role="alert">{dict.errors.closed}</p>}
            {fieldErr("date")}{fieldErr("past")}{fieldErr("tooSoon")}
          </div>
          <div>
            <p className="label">{dict.window}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={dict.window}>
              {info.windows.map((w) => (
                <button type="button" key={w} className="chip" aria-pressed={f.window === w} onClick={() => setF((p) => ({ ...p, window: w }))}>{w.replace("-", ":00 – ") + ":00"}</button>
              ))}
            </div>
            {fieldErr("window")}
          </div>
        </div>
        <div className="mt-4">
          <label className="label" htmlFor="gift">{dict.gift}</label>
          <textarea id="gift" className="field" rows={3} maxLength={250} value={f.giftMessage} onChange={set("giftMessage")} />
          <p className="text-right text-sm text-muted">{f.giftMessage.length}/250</p>
        </div>
        <div className="mt-2">
          <label className="label" htmlFor="notes">{dict.notes}</label>
          <textarea id="notes" className="field" rows={2} maxLength={300} value={f.notes} onChange={set("notes")} />
        </div>
      </fieldset>

      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.you}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="customerName">{dict.name}</label><input id="customerName" className="field" autoComplete="name" value={f.customerName} onChange={set("customerName")} />{fieldErr("name")}</div>
          <div><label className="label" htmlFor="customerEmail">{dict.email}</label><input id="customerEmail" type="email" className="field" autoComplete="email" value={f.customerEmail} onChange={set("customerEmail")} />{fieldErr("email")}</div>
          <div><label className="label" htmlFor="customerPhone">{dict.phone}</label><input id="customerPhone" type="tel" className="field" autoComplete="tel" value={f.customerPhone} onChange={set("customerPhone")} /></div>
        </div>
        <p className="mt-3 text-sm text-muted">{dict.privacy}</p>
      </fieldset>

      <section className="card border-2 border-charcoal" aria-label={dict.summary} aria-live="polite">
        <h2 className="text-lg font-bold">{dict.summary}</h2>
        {q && q.ok ? (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
            <dt>{dict.subtotal}</dt><dd>{euro(q.subtotalCents, lang)}</dd>
            <dt>{dict.deliveryFee}</dt><dd data-testid="delivery-fee">{q.deliveryCents === 0 ? dict.free : euro(q.deliveryCents, lang)}</dd>
            <dt className="text-xl font-bold">{dict.total}</dt><dd className="text-xl font-bold" data-testid="order-total">{euro(q.totalCents, lang)}</dd>
          </dl>
        ) : <p className="text-muted">{cartLabels.loading}</p>}
        <p className="mt-2 text-sm text-muted">{dict.payment}</p>
      </section>

      {error && !["name", "email", "recipient", "address", "date", "past", "tooSoon", "window"].includes(error) && <p className="err text-base" role="alert">{dict.errors[error] ?? dict.errors.generic}</p>}
      <button type="submit" className="btn w-full sm:w-auto" disabled={pending}>{pending ? dict.placing : dict.place}</button>
    </form>
  );
}
