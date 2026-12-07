const fs = require("fs");
const path = require("path");

const bugs = [
  {
    id: "bug-02-off-by-one",
    file: "range.js",
    description: "sumRange(start, end) should include the end value but it does not",
    files: {
      "range.js": `function sumRange(start, end) {
  let total = 0;
  for (let i = start; i < end; i++) total += i;
  return total;
}

module.exports = { sumRange };
`,
      "range.test.js": `const { sumRange } = require("./range");

test("sums 1 to 5", () => expect(sumRange(1, 5)).toBe(15));
test("single value", () => expect(sumRange(3, 3)).toBe(3));
test("zero", () => expect(sumRange(0, 0)).toBe(0));
test("one to one", () => expect(sumRange(1, 1)).toBe(1));
`,
    },
  },
  {
    id: "bug-03-sort-order",
    file: "sort.js",
    description: "sortByPrice returns the cheapest items last, but it should sort cheapest first",
    files: {
      "sort.js": `function sortByPrice(items) {
  return [...items].sort((a, b) => b.price - a.price);
}

module.exports = { sortByPrice };
`,
      "sort.test.js": `const { sortByPrice } = require("./sort");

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
`,
    },
  },
  {
    id: "bug-04-null-check",
    file: "user.js",
    description: "getDisplayName crashes when the user has no profile or the user is null",
    files: {
      "user.js": `function getDisplayName(user) {
  return user.profile.name;
}

module.exports = { getDisplayName };
`,
      "user.test.js": `const { getDisplayName } = require("./user");

test("returns the profile name", () => {
  expect(getDisplayName({ profile: { name: "Asha" } })).toBe("Asha");
});
test("guest when profile is missing", () => {
  expect(getDisplayName({})).toBe("Guest");
});
test("guest when user is null", () => {
  expect(getDisplayName(null)).toBe("Guest");
});
`,
    },
  },
  {
    id: "bug-05-wrong-condition",
    file: "leap.js",
    description: "isLeapYear gives the wrong answer for some century years",
    files: {
      "leap.js": `function isLeapYear(year) {
  return year % 4 === 0 && year % 100 !== 0;
}

module.exports = { isLeapYear };
`,
      "leap.test.js": `const { isLeapYear } = require("./leap");

test("2024 is a leap year", () => expect(isLeapYear(2024)).toBe(true));
test("2023 is not", () => expect(isLeapYear(2023)).toBe(false));
test("1900 is not", () => expect(isLeapYear(1900)).toBe(false));
test("2000 is a leap year", () => expect(isLeapYear(2000)).toBe(true));
`,
    },
  },
  {
    id: "bug-06-dropped-chunk",
    file: "chunk.js",
    description: "chunk() loses the last items when the array length is not a multiple of size",
    files: {
      "chunk.js": `function chunk(arr, size) {
  const out = [];
  for (let i = 0; i + size <= arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

module.exports = { chunk };
`,
      "chunk.test.js": `const { chunk } = require("./chunk");

test("even split", () => expect(chunk([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]));
test("uneven split keeps remainder", () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
});
test("empty array", () => expect(chunk([], 3)).toEqual([]));
test("size larger than array", () => expect(chunk([1, 2], 5)).toEqual([[1, 2]]));
`,
    },
  },
];

for (const b of bugs) {
  const dir = path.join("benchmarks", b.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(b.files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
}

const list = [
  { id: "bug-01-empty-cart", file: "cart.js", description: "calculateDiscount crashes for an empty cart" },
  ...bugs.map(({ id, file, description }) => ({ id, file, description })),
];
fs.writeFileSync("benchmarks/bugs.json", JSON.stringify(list, null, 2));
console.log("Created", bugs.length, "benchmark bugs and benchmarks/bugs.json");