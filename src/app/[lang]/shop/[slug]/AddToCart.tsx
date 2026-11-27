"use client";

import Link from "next/link";
import { useState } from "react";
import { cart } from "@/lib/cart";

type V = { id: string; name: string; price: string; stock: number; lowAt: number };
type Labels = { variant: string; quantity: string; add: string; added: string; viewCart: string; soldOut: string; low: string };

export function AddToCart({ lang, variants, labels }: { lang: string; variants: V[]; labels: Labels }) {
  const firstAvailable = variants.find((v) => v.stock > 0)?.id ?? variants[0]?.id ?? "";
  const [variantId, setVariantId] = useState(firstAvailable);
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState(false);
  const current = variants.find((v) => v.id === variantId);
  const soldOut = !current || current.stock === 0;
  const maxQty = Math.max(1, Math.min(20, current?.stock ?? 1));

  return (
    <div className="mt-4">
      <fieldset>
        <legend className="label">{labels.variant}</legend>
        <div className="grid gap-2" role="radiogroup">
          {variants.map((v) => (
            <label key={v.id} className={`flex cursor-pointer items-center gap-3 rounded border border-line bg-white p-3 has-[:checked]:border-charcoal has-[:checked]:ring-2 has-[:checked]:ring-brass ${v.stock === 0 ? "opacity-60" : ""}`}>
              <input type="radio" name="variant" className="size-5" checked={variantId === v.id} disabled={v.stock === 0} onChange={() => { setVariantId(v.id); setQty(1); setDone(false); }} />
              <span className="flex-1 font-semibold">{v.name}</span>
              <span className="font-bold">{v.price}</span>
              <span className={`text-sm ${v.stock === 0 || v.stock <= v.lowAt ? "text-danger" : "text-muted"}`}>
                {v.stock === 0 ? labels.soldOut : v.stock <= v.lowAt ? labels.low.replace("{n}", String(v.stock)) : ""}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="qty">{labels.quantity}</label>
          <input id="qty" type="number" min={1} max={maxQty} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(maxQty, Number(e.target.value) || 1)))} className="field w-24" />
        </div>
        <button type="button" className="btn" disabled={soldOut} onClick={() => { cart.add(variantId, qty); setDone(true); }}>{labels.add}</button>
      </div>
      <p className="mt-3 min-h-6" role="status" aria-live="polite">
        {done && (<><span className="font-semibold text-ok">{labels.added}</span>{" · "}<Link href={`/${lang}/cart`} className="underline">{labels.viewCart}</Link></>)}
      </p>
    </div>
  );
}
