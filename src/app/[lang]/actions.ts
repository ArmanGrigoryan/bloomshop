"use server";

import { ShopError, cancelOrderByToken, createOrder, getSettings, priceCart } from "@/lib/shop";
import { db } from "@/lib/db";
import { pick, type Lang } from "@/lib/site";

type Line = { variantId: string; quantity: number };

/** Cart lines with current names, prices and stock. Unavailable lines are reported so the client can drop them. */
export async function cartDetails(lang: Lang, lines: Line[]) {
  const ids = lines.map((l) => l.variantId).slice(0, 30);
  const variants = await db.variant.findMany({ where: { id: { in: ids } }, include: { product: true } });
  const month = new Date().getUTCMonth() + 1;
  const { inSeason } = await import("@/lib/rules");
  const out: { variantId: string; quantity: number; name: string; variant: string; unitPriceCents: number; stock: number; hue: number }[] = [];
  const gone: string[] = [];
  for (const l of lines) {
    const v = variants.find((x) => x.id === l.variantId);
    if (!v || !v.product.active || !inSeason(month, v.product.seasonStart, v.product.seasonEnd) || v.stock === 0) {
      gone.push(l.variantId);
      continue;
    }
    out.push({ variantId: v.id, quantity: Math.min(l.quantity, v.stock), name: pick(v.product, "name", lang), variant: pick(v, "name", lang), unitPriceCents: v.priceCents, stock: v.stock, hue: v.product.hue });
  }
  return { lines: out, gone };
}

export async function checkoutInfo() {
  const s = await getSettings();
  const minDate = new Date(Date.now() + s.minLeadDays * 86_400_000).toISOString().slice(0, 10);
  return { windows: s.windows.split(",").map((w) => w.trim()), closedWeekdays: s.closedWeekdays.split(",").filter(Boolean).map(Number), minDate };
}

/** Server quote for the checkout summary (delivery zone + fee). */
export async function quote(lines: Line[], fulfillment: "DELIVERY" | "PICKUP", postcode: string) {
  try {
    const q = await priceCart(lines, fulfillment, postcode);
    return { ok: true as const, subtotalCents: q.subtotalCents, deliveryCents: q.deliveryCents, totalCents: q.totalCents, zone: q.zone?.name ?? null };
  } catch (e) {
    return { ok: false as const, code: e instanceof ShopError ? e.code : "INVALID" };
  }
}

export type PlaceError = "stock" | "unavailable" | "zone" | "past" | "tooSoon" | "closed" | "window" | "windowFull" | "empty" | "name" | "email" | "recipient" | "address" | "generic";
export type PlaceResult = { ok: true; token: string } | { ok: false; error: PlaceError };

export async function placeOrder(input: Record<string, unknown>): Promise<PlaceResult> {
  try {
    const o = await createOrder(input);
    return { ok: true, token: o.token };
  } catch (e) {
    if (e instanceof ShopError) {
      const map: Record<string, PlaceError> = {
        OUT_OF_STOCK: "stock", UNAVAILABLE: "unavailable", NO_ZONE: "zone", PAST: "past", TOO_SOON: "tooSoon", CLOSED: "closed", BAD_WINDOW: "window", WINDOW_FULL: "windowFull", EMPTY_CART: "empty",
      };
      if (map[e.code]) return { ok: false, error: map[e.code] };
      if (e.code === "INVALID") {
        const n = String(input.customerName ?? "").trim();
        const em = String(input.customerEmail ?? "").trim();
        const r = String(input.recipientName ?? "").trim();
        if (n.length < 2) return { ok: false, error: "name" };
        if (!/^\S+@\S+\.\S+$/.test(em)) return { ok: false, error: "email" };
        if (r.length < 2) return { ok: false, error: "recipient" };
        return { ok: false, error: "address" };
      }
    }
    console.error("placeOrder failed", e);
    return { ok: false, error: "generic" };
  }
}

export async function cancelOrder(token: string) {
  try {
    await cancelOrderByToken(token);
    return { ok: true as const };
  } catch {
    return { ok: false as const };
  }
}
