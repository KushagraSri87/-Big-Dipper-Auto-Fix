function calculateDiscount(cart) {
  const total = cart.items
    .map((i) => i.price * i.qty)
    .reduce((sum, v) => sum + v);

  if (total > 1000) return total * 0.1;
  if (total >= 500) return total * 0.05;
  return 0;
}

module.exports = { calculateDiscount };