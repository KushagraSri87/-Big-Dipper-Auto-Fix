const fs = require("fs");
const path = require("path");

const bugs = [
  {
    id: "bug-07-word-count",
    file: "words.js",
    description: "countWords gives wrong counts for empty strings and for text with extra spaces",
    files: {
      "words.js": `function countWords(str) {
  return str.split(" ").length;
}

module.exports = { countWords };
`,
      "words.test.js": `const { countWords } = require("./words");

test("two words", () => expect(countWords("hello world")).toBe(2));
test("extra spaces", () => expect(countWords("  hello   world  ")).toBe(2));
test("empty string", () => expect(countWords("")).toBe(0));
test("only spaces", () => expect(countWords("   ")).toBe(0));
test("one word", () => expect(countWords("one")).toBe(1));
`,
    },
  },
  {
    id: "bug-08-merge-intervals",
    file: "intervals.js",
    description: "mergeIntervals returns wrong results for some inputs",
    files: {
      "intervals.js": `function mergeIntervals(intervals) {
  const sorted = [...intervals].sort();
  const out = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = e;
    else out.push([s, e]);
  }
  return out;
}

module.exports = { mergeIntervals };
`,
      "intervals.test.js": `const { mergeIntervals } = require("./intervals");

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
`,
    },
  },
  {
    id: "bug-09-lru-cache",
    file: "lru.js",
    description: "LRUCache evicts the wrong entry in some situations",
    files: {
      "lru.js": `class LRUCache {
  constructor(capacity) {
    this.capacity = capacity;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    return this.map.get(key);
  }

  set(key, value) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.capacity) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  }
}

module.exports = { LRUCache };
`,
      "lru.test.js": `const { LRUCache } = require("./lru");

test("evicts the oldest entry", () => {
  const c = new LRUCache(2);
  c.set("a", 1); c.set("b", 2); c.set("c", 3);
  expect(c.get("a")).toBeUndefined();
  expect(c.get("c")).toBe(3);
});
test("reading an entry keeps it fresh", () => {
  const c = new LRUCache(2);
  c.set("a", 1); c.set("b", 2);
  c.get("a");
  c.set("c", 3);
  expect(c.get("b")).toBeUndefined();
  expect(c.get("a")).toBe(1);
});
test("updating an existing key", () => {
  const c = new LRUCache(2);
  c.set("a", 1); c.set("b", 2); c.set("a", 3); c.set("c", 4);
  expect(c.get("b")).toBeUndefined();
  expect(c.get("a")).toBe(3);
});
`,
    },
  },
  {
    id: "bug-10-retry",
    file: "retry.js",
    description: "retry does not call the function as many times as requested",
    files: {
      "retry.js": `async function retry(fn, times) {
  let lastError;
  for (let i = 1; i < times; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

module.exports = { retry };
`,
      "retry.test.js": `const { retry } = require("./retry");

test("succeeds on the third call", async () => {
  let calls = 0;
  const fn = async () => {
    calls++;
    if (calls < 3) throw new Error("fail");
    return "ok";
  };
  await expect(retry(fn, 3)).resolves.toBe("ok");
  expect(calls).toBe(3);
});
test("gives up after the given number of tries", async () => {
  let calls = 0;
  const fn = async () => { calls++; throw new Error("x"); };
  await expect(retry(fn, 2)).rejects.toThrow("x");
  expect(calls).toBe(2);
});
test("single try", async () => {
  let calls = 0;
  const fn = async () => { calls++; return 1; };
  await expect(retry(fn, 1)).resolves.toBe(1);
  expect(calls).toBe(1);
});
`,
    },
  },
];

const listPath = "benchmarks/bugs.json";
const list = JSON.parse(fs.readFileSync(listPath, "utf8"));

for (const b of bugs) {
  const dir = path.join("benchmarks", b.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(b.files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: b.id, version: "1.0.0", scripts: { test: "jest" } }, null, 2)
  );
  if (!list.find((x) => x.id === b.id)) {
    list.push({ id: b.id, file: b.file, description: b.description });
  }
}

fs.writeFileSync(listPath, JSON.stringify(list, null, 2));
console.log("Benchmark now has", list.length, "bugs");