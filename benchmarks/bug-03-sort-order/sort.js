function sortByPrice(items) {
  return [...items].sort((a, b) => b.price - a.price);
}

module.exports = { sortByPrice };
