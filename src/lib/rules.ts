// Pure shop rules (no database access) so they are easy to test.

export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type Fulfillment = "DELIVERY" | "PICKUP";

/** Is a seasonal product on sale in the given month (1-12)? Ranges may wrap the year end, e.g. 11 -> 2. */
export function inSeason(month: number, start: number | null, end: number | null): boolean {
  if (start == null || end == null) return true;
  return start <= end ? month >= start && month <= end : month >= start || month <= end;
}

export type Zone = { id: string; name: string; postcodes: string; feeCents: number; freeOverCents: number | null; active: boolean };

export function findZone(zones: Zone[], postcode: string): Zone | null {
  const pc = postcode.replace(/\s+/g, "");
  return zones.find((z) => z.active && z.postcodes.split(",").map((p) => p.trim()).filter(Boolean).some((p) => pc.startsWith(p))) ?? null;
}

export function deliveryFee(zone: Zone | null, fulfillment: Fulfillment, subtotalCents: number): number {
  if (fulfillment === "PICKUP" || !zone) return 0;
  return zone.freeOverCents != null && subtotalCents >= zone.freeOverCents ? 0 : zone.feeCents;
}

export function subtotal(lines: { unitPriceCents: number; quantity: number }[]): number {
  return lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
}

export type DateCheck = "OK" | "PAST" | "TOO_SOON" | "CLOSED" | "BAD_WINDOW";

/** Validates a delivery/pickup date + window against shop settings. `today` is YYYY-MM-DD. */
export function checkSlot(input: { date: string; window: string }, s: { windows: string; closedWeekdays: string; minLeadDays: number }, today: string): DateCheck {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "PAST";
  if (input.date < today) return "PAST";
  const earliest = new Date(new Date(`${today}T00:00:00.000Z`).getTime() + s.minLeadDays * 86_400_000).toISOString().slice(0, 10);
  if (input.date < earliest) return "TOO_SOON";
  const wd = new Date(`${input.date}T00:00:00.000Z`).getUTCDay();
  if (s.closedWeekdays.split(",").filter(Boolean).map(Number).includes(wd)) return "CLOSED";
  if (!s.windows.split(",").map((w) => w.trim()).includes(input.window)) return "BAD_WINDOW";
  return "OK";
}

/** Next status in the workflow. Pickup orders skip OUT_FOR_DELIVERY. */
export function nextStatus(s: OrderStatus, f: Fulfillment): OrderStatus | null {
  switch (s) {
    case "PLACED": return "ACCEPTED";
    case "ACCEPTED": return "PREPARING";
    case "PREPARING": return "READY";
    case "READY": return f === "DELIVERY" ? "OUT_FOR_DELIVERY" : "DELIVERED";
    case "OUT_FOR_DELIVERY": return "DELIVERED";
    default: return null;
  }
}

export function canTransition(from: OrderStatus, to: OrderStatus, f: Fulfillment): boolean {
  if (to === "CANCELLED") return from === "PLACED" || from === "ACCEPTED"; // not once preparation has started
  return nextStatus(from, f) === to;
}

/** Statuses that still hold stock for the order. */
export const holdsStock = (s: OrderStatus) => s !== "CANCELLED";
