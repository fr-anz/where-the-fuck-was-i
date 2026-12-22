type LineItem = {
  name: string;
  unitCents: number;
  quantity: number;
};

// The store applies tax to the full order and charges in whole cents.
export function totalCents(items: LineItem[], taxRate: number) {
  return items.reduce((total, item) => {
    const subtotal = item.unitCents * item.quantity;
    // Bug: each line loses its fractional cents before the order is summed.
    return total + Math.round(subtotal * (1 + taxRate));
  }, 0);
}
