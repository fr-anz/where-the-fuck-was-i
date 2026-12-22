# Checkout rounding

Run `node --test test/cart.test.ts` here with Node 26. No install is needed.

At `test/cart.test.ts:10`, `assert.equal(totalCents(cart, 0.08), 335)` fails
with `334 !== 335`. With 8% tax, $3.10 becomes $3.348 and should round to
$3.35. The early rounding at `src/cart.ts:12` adds $1.13 and $2.21 instead.
