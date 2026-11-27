import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { inSeason } from "@/lib/rules";
import { ShopError, cancelOrderByToken, changeOrderStatus, createOrder, priceCart } from "@/lib/shop";

// Runs against the demo database (seeded). Stock levels are restored after the run.
function futureDay(offset: number, weekday = 2) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const emailDomain = "@bloomshop-test.example";
const v: Record<string, { id: string; stock: number }> = {};
const SKUS = ["ROSE-S", "ROSE-L", "SUCC-3", "AMAR-1", "TULP-20"];
let settingsBackup: { windows: string; closedWeekdays: string; minLeadDays: number; maxPerWindow: number };

const base = (over: Record<string, unknown> = {}) => ({
  cart: [{ variantId: v["SUCC-3"].id, quantity: 1 }], fulfillment: "DELIVERY" as const, customerName: "Test Buyer", customerEmail: `buyer${emailDomain}`,
  recipientName: "Test Recipient", addressLine: "1 Test Street", postcode: "9000", city: "Demo City", date: futureDay(20), window: "09-12", locale: "en" as const, ...over,
});
const stockOf = async (sku: string) => (await db.variant.findUniqueOrThrow({ where: { sku } })).stock;
const cleanup = async () => {
  const orders = await db.order.findMany({ where: { customerEmail: { endsWith: emailDomain } }, select: { id: true } });
  await db.order.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
};

beforeAll(async () => {
  for (const sku of SKUS) {
    const row = await db.variant.findUniqueOrThrow({ where: { sku } });
    v[sku] = { id: row.id, stock: row.stock };
  }
  const s = await db.setting.findUniqueOrThrow({ where: { id: 1 } });
  settingsBackup = { windows: s.windows, closedWeekdays: s.closedWeekdays, minLeadDays: s.minLeadDays, maxPerWindow: s.maxPerWindow };
  await cleanup();
});
afterAll(async () => {
  await cleanup();
  for (const sku of SKUS) await db.variant.update({ where: { sku }, data: { stock: v[sku].stock } });
  await db.setting.update({ where: { id: 1 }, data: settingsBackup });
  await db.$disconnect();
});

describe("server-side pricing", () => {
  it("prices from the database, adds the zone fee, and waives it over the free threshold", async () => {
    const small = await priceCart([{ variantId: v["SUCC-3"].id, quantity: 1 }], "DELIVERY", "9000");
    expect(small.subtotalCents).toBe(2500);
    expect(small.deliveryCents).toBe(495);
    expect(small.totalCents).toBe(2995);
    const big = await priceCart([{ variantId: v["SUCC-3"].id, quantity: 3 }], "DELIVERY", "9000"); // 7500 >= 6000
    expect(big.deliveryCents).toBe(0);
    const outer = await priceCart([{ variantId: v["SUCC-3"].id, quantity: 3 }], "DELIVERY", "9100");
    expect(outer.deliveryCents).toBe(995);
  });
  it("charges nothing for delivery on pickup and rejects postcodes outside every zone", async () => {
    expect((await priceCart([{ variantId: v["SUCC-3"].id, quantity: 1 }], "PICKUP")).deliveryCents).toBe(0);
    await expect(priceCart([{ variantId: v["SUCC-3"].id, quantity: 1 }], "DELIVERY", "1000")).rejects.toMatchObject({ code: "NO_ZONE" });
  });
  it("ignores client supplied prices and rejects an empty cart", async () => {
    const o = await createOrder(base({ unitPrice: 1, totalCents: 1 }));
    expect(o.totalCents).toBe(2995);
    await expect(createOrder(base({ cart: [] }))).rejects.toMatchObject({ code: "INVALID" });
  });
  it("enforces seasonal availability", async () => {
    const month = new Date().getUTCMonth() + 1;
    const tulips = priceCart([{ variantId: v["TULP-20"].id, quantity: 1 }], "PICKUP");
    if (inSeason(month, 3, 5)) await expect(tulips).resolves.toBeTruthy();
    else await expect(tulips).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const amaryllis = priceCart([{ variantId: v["AMAR-1"].id, quantity: 1 }], "PICKUP");
    if (inSeason(month, 11, 2)) await expect(amaryllis).resolves.toBeTruthy();
    else await expect(amaryllis).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
});

describe("stock safety", () => {
  it("decrements stock on order and restores it on cancellation", async () => {
    await db.variant.update({ where: { sku: "ROSE-S" }, data: { stock: 10 } });
    const o = await createOrder(base({ cart: [{ variantId: v["ROSE-S"].id, quantity: 3 }], giftMessage: "Happy birthday!", date: futureDay(21), window: "12-15" }));
    expect(await stockOf("ROSE-S")).toBe(7);
    expect(o.giftMessage).toBe("Happy birthday!");
    await cancelOrderByToken(o.token);
    expect(await stockOf("ROSE-S")).toBe(10);
  });
  it("rejects more than the available stock and leaves stock untouched", async () => {
    await db.variant.update({ where: { sku: "ROSE-L" }, data: { stock: 2 } });
    await expect(createOrder(base({ cart: [{ variantId: v["ROSE-L"].id, quantity: 3 }] }))).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
    expect(await stockOf("ROSE-L")).toBe(2);
  });
  it("rolls the whole order back when one line is out of stock", async () => {
    const before = await stockOf("SUCC-3");
    await expect(createOrder(base({ cart: [{ variantId: v["SUCC-3"].id, quantity: 1 }, { variantId: v["ROSE-L"].id, quantity: 5 }] }))).rejects.toBeInstanceOf(ShopError);
    expect(await stockOf("SUCC-3")).toBe(before);
  });
  it("never oversells under simultaneous orders", async () => {
    await db.variant.update({ where: { sku: "ROSE-L" }, data: { stock: 2 } });
    const results = await Promise.allSettled([1, 2, 3, 4].map((i) => createOrder(base({ cart: [{ variantId: v["ROSE-L"].id, quantity: 1 }], customerName: `Racer ${i}`, date: futureDay(22 + i * 7), window: "15-18" }))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(await stockOf("ROSE-L")).toBe(0);
  });
});

describe("delivery date and window rules", () => {
  it("rejects past, too-soon, closed-day and unknown-window requests", async () => {
    await expect(createOrder(base({ date: "2020-01-01" }))).rejects.toMatchObject({ code: "PAST" });
    await expect(createOrder(base({ date: new Date().toISOString().slice(0, 10) }))).rejects.toMatchObject({ code: "TOO_SOON" });
    await expect(createOrder(base({ date: futureDay(20, 0) }))).rejects.toMatchObject({ code: "CLOSED" });
    await expect(createOrder(base({ window: "01-02" }))).rejects.toMatchObject({ code: "BAD_WINDOW" });
  });
  it("limits the number of orders per date and window", async () => {
    await db.setting.update({ where: { id: 1 }, data: { maxPerWindow: 1 } });
    const day = futureDay(60);
    await createOrder(base({ date: day, window: "12-15", customerName: "Window A" }));
    await expect(createOrder(base({ date: day, window: "12-15", customerName: "Window B" }))).rejects.toMatchObject({ code: "WINDOW_FULL" });
    await createOrder(base({ date: day, window: "15-18", customerName: "Window C" }));
    await db.setting.update({ where: { id: 1 }, data: { maxPerWindow: settingsBackup.maxPerWindow } });
  });
});

describe("order status workflow", () => {
  it("delivery: placed -> accepted -> preparing -> ready -> out for delivery -> delivered", async () => {
    const o = await createOrder(base({ date: futureDay(70), window: "09-12" }));
    await expect(changeOrderStatus(o.id, "READY", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    for (const s of ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED"] as const) expect((await changeOrderStatus(o.id, s, "test")).status).toBe(s);
  });
  it("pickup skips out for delivery, and cancelling is blocked once preparing", async () => {
    const o = await createOrder(base({ fulfillment: "PICKUP", date: futureDay(77), window: "09-12", addressLine: undefined, postcode: undefined, city: undefined }));
    await changeOrderStatus(o.id, "ACCEPTED", "test");
    await changeOrderStatus(o.id, "PREPARING", "test");
    await expect(changeOrderStatus(o.id, "CANCELLED", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    await changeOrderStatus(o.id, "READY", "test");
    await expect(changeOrderStatus(o.id, "OUT_FOR_DELIVERY", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    expect((await changeOrderStatus(o.id, "DELIVERED", "test")).status).toBe("DELIVERED");
  });
});
