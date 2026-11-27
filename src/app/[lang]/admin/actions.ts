"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ShopError, changeOrderStatus } from "@/lib/shop";
import type { OrderStatus } from "@/lib/rules";

// Every mutation re-checks the session on the server. Hiding buttons in the UI is not authorization.

async function log(actor: string, action: string, entity: string, entityId?: string, detail?: string) {
  await db.activityLog.create({ data: { actor, action, entity, entityId, detail } });
}

export async function moveOrder(lang: string, orderId: string, to: OrderStatus) {
  const user = await requireUser(lang); // owner and staff run the order queue
  try {
    await changeOrderStatus(orderId, to, user.email);
  } catch (e) {
    if (!(e instanceof ShopError)) throw e; // stale page: ignore invalid transitions
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

const variantSchema = z.object({ id: z.string(), priceEur: z.coerce.number().min(0).max(5000), stock: z.coerce.number().int().min(0).max(100000), lowAt: z.coerce.number().int().min(0).max(1000) });

export async function saveVariant(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const p = variantSchema.safeParse({ id: formData.get("id"), priceEur: formData.get("price"), stock: formData.get("stock"), lowAt: formData.get("lowAt") });
  if (!p.success) return;
  await db.variant.update({ where: { id: p.data.id }, data: { priceCents: Math.round(p.data.priceEur * 100), stock: p.data.stock, lowStockAt: p.data.lowAt } });
  await log(user.email, "variant.updated", "Variant", p.data.id, `stock=${p.data.stock}`);
  revalidatePath(`/${lang}`, "layout");
}

export async function setProductActive(lang: string, productId: string, active: boolean) {
  const user = await requireUser(lang, ["OWNER"]);
  await db.product.update({ where: { id: productId }, data: { active } });
  await log(user.email, active ? "product.activated" : "product.deactivated", "Product", productId);
  revalidatePath(`/${lang}`, "layout");
}

const zoneSchema = z.object({
  id: z.string(),
  postcodes: z.string().trim().min(2).max(200).regex(/^[0-9A-Za-z, ]+$/),
  feeEur: z.coerce.number().min(0).max(500),
  freeOverEur: z.coerce.number().min(0).max(5000).optional(),
});

export async function saveZone(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const free = String(formData.get("freeOver") ?? "").trim();
  const p = zoneSchema.safeParse({ id: formData.get("id"), postcodes: formData.get("postcodes"), feeEur: formData.get("fee"), freeOverEur: free === "" ? undefined : free });
  if (!p.success) return;
  await db.deliveryZone.update({
    where: { id: p.data.id },
    data: { postcodes: p.data.postcodes.replace(/\s+/g, ""), feeCents: Math.round(p.data.feeEur * 100), freeOverCents: p.data.freeOverEur == null ? null : Math.round(p.data.freeOverEur * 100), active: formData.get("active") === "on" },
  });
  await log(user.email, "zone.updated", "DeliveryZone", p.data.id);
  revalidatePath(`/${lang}`, "layout");
}
