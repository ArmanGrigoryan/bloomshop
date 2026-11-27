import { describe, expect, it } from "vitest";
import { canTransition, checkSlot, deliveryFee, findZone, inSeason, nextStatus, subtotal } from "./rules";

describe("seasonal availability", () => {
  it("is always on without a season", () => expect(inSeason(7, null, null)).toBe(true));
  it("handles a simple range", () => {
    expect(inSeason(4, 3, 5)).toBe(true);
    expect(inSeason(6, 3, 5)).toBe(false);
  });
  it("handles a range that wraps the year end", () => {
    expect(inSeason(12, 11, 2)).toBe(true);
    expect(inSeason(1, 11, 2)).toBe(true);
    expect(inSeason(6, 11, 2)).toBe(false);
  });
});

describe("delivery zones and fees", () => {
  const zones = [
    { id: "a", name: "City", postcodes: "9000,9030", feeCents: 495, freeOverCents: 6000, active: true },
    { id: "b", name: "Outer", postcodes: "9100", feeCents: 995, freeOverCents: null, active: true },
    { id: "c", name: "Off", postcodes: "9200", feeCents: 100, freeOverCents: null, active: false },
  ];
  it("matches by postcode prefix, ignoring spaces and inactive zones", () => {
    expect(findZone(zones, "9000")?.id).toBe("a");
    expect(findZone(zones, "9 030")?.id).toBe("a");
    expect(findZone(zones, "9100")?.id).toBe("b");
    expect(findZone(zones, "9200")).toBeNull();
    expect(findZone(zones, "1000")).toBeNull();
  });
  it("charges the fee, waives it over the threshold, and never charges for pickup", () => {
    expect(deliveryFee(zones[0], "DELIVERY", 3000)).toBe(495);
    expect(deliveryFee(zones[0], "DELIVERY", 6000)).toBe(0);
    expect(deliveryFee(zones[1], "DELIVERY", 99999)).toBe(995);
    expect(deliveryFee(zones[0], "PICKUP", 3000)).toBe(0);
  });
  it("sums line totals", () => expect(subtotal([{ unitPriceCents: 2500, quantity: 2 }, { unitPriceCents: 1000, quantity: 3 }])).toBe(8000));
});

describe("date and window validation", () => {
  const s = { windows: "09-12,12-15,15-18", closedWeekdays: "0", minLeadDays: 1 };
  const today = "2030-01-08"; // Tuesday
  it("rejects past dates and too-soon dates", () => {
    expect(checkSlot({ date: "2030-01-07", window: "09-12" }, s, today)).toBe("PAST");
    expect(checkSlot({ date: "2030-01-08", window: "09-12" }, s, today)).toBe("TOO_SOON");
  });
  it("accepts tomorrow and rejects closed days and unknown windows", () => {
    expect(checkSlot({ date: "2030-01-09", window: "09-12" }, s, today)).toBe("OK");
    expect(checkSlot({ date: "2030-01-13", window: "09-12" }, s, today)).toBe("CLOSED"); // Sunday
    expect(checkSlot({ date: "2030-01-09", window: "01-02" }, s, today)).toBe("BAD_WINDOW");
  });
});

describe("order workflow", () => {
  it("delivery goes through out for delivery", () => {
    expect(nextStatus("READY", "DELIVERY")).toBe("OUT_FOR_DELIVERY");
    expect(nextStatus("OUT_FOR_DELIVERY", "DELIVERY")).toBe("DELIVERED");
  });
  it("pickup skips out for delivery", () => expect(nextStatus("READY", "PICKUP")).toBe("DELIVERED"));
  it("cannot skip steps or cancel once preparing", () => {
    expect(canTransition("PLACED", "PREPARING", "DELIVERY")).toBe(false);
    expect(canTransition("PLACED", "CANCELLED", "DELIVERY")).toBe(true);
    expect(canTransition("ACCEPTED", "CANCELLED", "PICKUP")).toBe(true);
    expect(canTransition("PREPARING", "CANCELLED", "PICKUP")).toBe(false);
    expect(canTransition("DELIVERED", "PLACED", "PICKUP")).toBe(false);
  });
});
