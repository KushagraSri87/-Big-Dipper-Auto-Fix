const { sortByPrice } = require("./sort");

test("sorts cheapest first", () => {
  const out = sortByPrice([{ price: 30 }, { price: 10 }, { price: 20 }]);
  expect(out.map((i) => i.price)).toEqual([10, 20, 30]);
});
test("does not mutate the input", () => {
  const input = [{ price: 2 }, { price: 1 }];
  sortByPrice(input);
  expect(input[0].price).toBe(2);
});
test("empty list", () => expect(sortByPrice([])).toEqual([]));
test("single item", () => expect(sortByPrice([{ price: 5 }])).toEqual([{ price: 5 }]));
