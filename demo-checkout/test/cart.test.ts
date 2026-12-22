import assert from "node:assert/strict";
import test from "node:test";
import { totalCents } from "../src/cart.ts";

test("checkout rounds tax once per order", () => {
  const cart = [
    { name: "Sticker", unitCents: 35, quantity: 3 },
    { name: "Postcard", unitCents: 205, quantity: 1 },
  ];
  assert.equal(totalCents(cart, 0.08), 335);
});
