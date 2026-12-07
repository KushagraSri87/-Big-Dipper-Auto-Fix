const { chunk } = require("./chunk");

test("even split", () => expect(chunk([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]));
test("uneven split keeps remainder", () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
});
test("empty array", () => expect(chunk([], 3)).toEqual([]));
test("size larger than array", () => expect(chunk([1, 2], 5)).toEqual([[1, 2]]));
