import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { canTransition, checkSlot, deliveryFee, findZone, inSeason, subtotal, type Fulfillment, type OrderStatus } from "@/lib/rules";

export class ShopError extends Error {
  constructor(
    public code: "INVALID" | "EMPTY_CART" | "UNAVAILABLE" | "OUT_OF_STOCK" | "NO_ZONE" | "PAST" | "TOO_SOON" | "CLOSED" | "BAD_WINDOW" | "WINDOW_FULL" | "NOT_FOUND" | "BAD_TRANSITION",
    public detail?: string,
  ) {
    super(code);
  }
}

const todayStr = () => new Date().toISOString().slice(0, 10);
const dayDate = (d: string) => new Date(`${d}T00:00:00.000Z`);

export const cartLine = z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(20) });

export async function getSettings() {
  return (await db.setting.findUnique({ where: { id: 1 } })) ?? { id: 1, windows: "09-12,12-15,15-18", closedWeekdays: "0", minLeadDays: 1, maxPerWindow: 8 };
}

/** Prices every cart line from the database. Client-side prices are never trusted. */
export async function priceCart(cart: { variantId: string; quantity: number }[], fulfillment: Fulfillment, postcode?: string) {
  const parsed = z.array(cartLine).min(1).max(30).safeParse(cart);
  if (!parsed.success) throw new ShopError(cart.length === 0 ? "EMPTY_CART" : "INVALID");
  const merged = new Map<string, number>();
  for (const l of parsed.data) merged.set(l.variantId, (merged.get(l.variantId) ?? 0) + l.quantity);
  const variants = await db.variant.findMany({ where: { id: { in: [...merged.keys()] } }, include: { product: true } });
  if (variants.length !== merged.size) throw new ShopError("UNAVAILABLE");
  const month = new Date().getUTCMonth() + 1;
  const lines = variants.map((v) => {
    if (!v.product.active || !inSeason(month, v.product.seasonStart, v.product.seasonEnd)) throw new ShopError("UNAVAILABLE", v.id);
    return { variant: v, quantity: merged.get(v.id)!, unitPriceCents: v.priceCents };
  });
  const zones = await db.deliveryZone.findMany();
  const zone = fulfillment === "DELIVERY" ? findZone(zones, postcode ?? "") : null;
  if (fulfillment === "DELIVERY" && !zone) throw new ShopError("NO_ZONE");
  const sub = subtotal(lines);
  const fee = deliveryFee(zone, fulfillment, sub);
  return { lines, zone, subtotalCents: sub, deliveryCents: fee, totalCents: sub + fee };
}

export const orderInput = z.object({
  cart: z.array(cartLine).min(1).max(30),
  fulfillment: z.enum(["DELIVERY", "PICKUP"]),
  customerName: z.string().trim().min(2).max(80),
  customerEmail: z.string().trim().email().max(120),
  customerPhone: z.string().trim().max(30).optional(),
  recipientName: z.string().trim().min(2).max(80),
  recipientPhone: z.string().trim().max(30).optional(),
  addressLine: z.string().trim().max(120).optional(),
  postcode: z.string().trim().max(10).optional(),
  city: z.string().trim().max(60).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  window: z.string().min(3).max(11),
  giftMessage: z.string().trim().max(250).optional(),
  notes: z.string().trim().max(300).optional(),
  locale: z.enum(["en", "nl", "fr"]).default("en"),
});

export async function createOrder(raw: unknown) {
  const parsed = orderInput.safeParse(raw);
  if (!parsed.success) throw new ShopError("INVALID");
  const input = parsed.data;
  if (input.fulfillment === "DELIVERY" && (!input.addressLine || !input.postcode || !input.city)) throw new ShopError("INVALID");

  const settings = await getSettings();
  const slot = checkSlot({ date: input.date, window: input.window }, settings, todayStr());
  if (slot !== "OK") throw new ShopError(slot);

  const priced = await priceCart(input.cart, input.fulfillment, input.postcode);
  const token = randomBytes(18).toString("base64url");

  return db.$transaction(async (tx) => {
    // Serialize orders for the same date so the per-window limit cannot be exceeded.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"bloomshop:" + input.date}))`;
    const inWindow = await tx.order.count({ where: { date: dayDate(input.date), window: input.window, status: { not: "CANCELLED" } } });
    if (inWindow >= settings.maxPerWindow) throw new ShopError("WINDOW_FULL");

    // Atomic stock decrement: only succeeds while enough stock remains (the CHECK constraint is a second guard).
    for (const l of priced.lines) {
      const res = await tx.variant.updateMany({ where: { id: l.variant.id, stock: { gte: l.quantity } }, data: { stock: { decrement: l.quantity } } });
      if (res.count === 0) throw new ShopError("OUT_OF_STOCK", l.variant.id);
    }
    const order = await tx.order.create({
      data: {
        token, fulfillment: input.fulfillment, customerName: input.customerName, customerEmail: input.customerEmail.toLowerCase(), customerPhone: input.customerPhone || null,
        recipientName: input.recipientName, recipientPhone: input.recipientPhone || null,
        addressLine: input.fulfillment === "DELIVERY" ? input.addressLine : null, postcode: input.fulfillment === "DELIVERY" ? input.postcode : null, city: input.fulfillment === "DELIVERY" ? input.city : null,
        zoneId: priced.zone?.id ?? null, date: dayDate(input.date), window: input.window, giftMessage: input.giftMessage || null, notes: input.notes || null,
        subtotalCents: priced.subtotalCents, deliveryCents: priced.deliveryCents, totalCents: priced.totalCents, locale: input.locale,
        items: { create: priced.lines.map((l) => ({ variantId: l.variant.id, productName: "", variantName: l.variant.nameEn, unitPriceCents: l.unitPriceCents, quantity: l.quantity })) },
      },
      include: { items: true },
    });
    // Fill snapshots (product name needs the product row).
    for (const it of order.items) {
      const l = priced.lines.find((x) => x.variant.id === it.variantId)!;
      await tx.orderItem.update({ where: { id: it.id }, data: { productName: l.variant.product.nameEn } });
    }
    await tx.activityLog.create({ data: { actor: "customer", action: "order.placed", entity: "Order", entityId: order.id, detail: `#${order.orderNo} ${input.fulfillment} ${input.date} ${input.window}` } });
    return order;
  });
}

export async function changeOrderStatus(orderId: string, to: OrderStatus, actor: string) {
  return db.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!o) throw new ShopError("NOT_FOUND");
    if (!canTransition(o.status as OrderStatus, to, o.fulfillment as Fulfillment)) throw new ShopError("BAD_TRANSITION");
    if (to === "CANCELLED") {
      for (const it of o.items) await tx.variant.update({ where: { id: it.variantId }, data: { stock: { increment: it.quantity } } });
    }
    const updated = await tx.order.update({ where: { id: orderId }, data: { status: to } });
    await tx.activityLog.create({ data: { actor, action: `order.${to.toLowerCase()}`, entity: "Order", entityId: orderId, detail: `#${o.orderNo} ${o.status} -> ${to}` } });
    return updated;
  });
}

export async function cancelOrderByToken(token: string) {
  const o = await db.order.findUnique({ where: { token } });
  if (!o) throw new ShopError("NOT_FOUND");
  if (o.status === "CANCELLED") return o;
  return changeOrderStatus(o.id, "CANCELLED", "customer");
}
