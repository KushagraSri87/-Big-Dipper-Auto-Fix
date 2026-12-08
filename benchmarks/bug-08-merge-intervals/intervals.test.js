const { mergeIntervals } = require("./intervals");

test("merges overlapping", () => {
  expect(mergeIntervals([[1, 3], [2, 6], [8, 10], [15, 18]])).toEqual([[1, 6], [8, 10], [15, 18]]);
});
test("keeps the larger end", () => {
  expect(mergeIntervals([[1, 4], [2, 3]])).toEqual([[1, 4]]);
});
test("sorts numerically", () => {
  expect(mergeIntervals([[10, 12], [2, 5]])).toEqual([[2, 5], [10, 12]]);
});
test("empty input", () => expect(mergeIntervals([])).toEqual([]));
