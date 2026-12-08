const { countWords } = require("./words");

test("two words", () => expect(countWords("hello world")).toBe(2));
test("extra spaces", () => expect(countWords("  hello   world  ")).toBe(2));
test("empty string", () => expect(countWords("")).toBe(0));
test("only spaces", () => expect(countWords("   ")).toBe(0));
test("one word", () => expect(countWords("one")).toBe(1));
