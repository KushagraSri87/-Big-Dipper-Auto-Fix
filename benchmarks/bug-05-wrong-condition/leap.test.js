const { isLeapYear } = require("./leap");

test("2024 is a leap year", () => expect(isLeapYear(2024)).toBe(true));
test("2023 is not", () => expect(isLeapYear(2023)).toBe(false));
test("1900 is not", () => expect(isLeapYear(1900)).toBe(false));
test("2000 is a leap year", () => expect(isLeapYear(2000)).toBe(true));
