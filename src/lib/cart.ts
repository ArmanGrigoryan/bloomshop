"use client";

import { useSyncExternalStore } from "react";

// Cart lives in the browser only (localStorage). Prices are never stored here; the server prices every line at checkout.
export type CartLine = { variantId: string; quantity: number };
const KEY = "bloomshop-cart-v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: CartLine[] } = { raw: null, value: [] };

function read(): CartLine[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cache.raw) return cache.value;
    const parsed = raw ? (JSON.parse(raw) as CartLine[]) : [];
    const value = Array.isArray(parsed) ? parsed.filter((l) => typeof l.variantId === "string" && Number.isInteger(l.quantity) && l.quantity > 0) : [];
    cache = { raw, value };
    return value;
  } catch {
    return [];
  }
}

function write(lines: CartLine[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    /* storage blocked: cart simply will not persist */
  }
  listeners.forEach((l) => l());
}

export const cart = {
  add(variantId: string, quantity = 1) {
    const lines = [...read()];
    const i = lines.findIndex((l) => l.variantId === variantId);
    if (i >= 0) lines[i] = { variantId, quantity: Math.min(20, lines[i].quantity + quantity) };
    else lines.push({ variantId, quantity: Math.min(20, quantity) });
    write(lines);
  },
  set(variantId: string, quantity: number) {
    write(read().flatMap((l) => (l.variantId !== variantId ? [l] : quantity > 0 ? [{ variantId, quantity: Math.min(20, quantity) }] : [])));
  },
  remove(variantId: string) {
    write(read().filter((l) => l.variantId !== variantId));
  },
  clear() {
    write([]);
  },
  removeMany(ids: string[]) {
    write(read().filter((l) => !ids.includes(l.variantId)));
  },
};

const EMPTY: CartLine[] = [];
export function useCart(): CartLine[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => EMPTY,
  );
}
