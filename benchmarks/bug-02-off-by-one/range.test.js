const { sumRange } = require("./range");

test("sums 1 to 5", () => expect(sumRange(1, 5)).toBe(15));
test("single value", () => expect(sumRange(3, 3)).toBe(3));
test("zero", () => expect(sumRange(0, 0)).toBe(0));
test("one to one", () => expect(sumRange(1, 1)).toBe(1));
