const { calculateDiscount } = require("./cart");

test("no discount under 500", () => {
  expect(calculateDiscount({ items: [{ price: 100, qty: 2 }] })).toBe(0);
});

test("5% discount at 500", () => {
  expect(calculateDiscount({ items: [{ price: 250, qty: 2 }] })).toBe(25);
});

test("10% discount above 1000", () => {
  expect(calculateDiscount({ items: [{ price: 500, qty: 4 }] })).toBe(200);
});

test("empty cart returns 0", () => {
  expect(calculateDiscount({ items: [] })).toBe(0);
});