const { LRUCache } = require("./lru");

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
