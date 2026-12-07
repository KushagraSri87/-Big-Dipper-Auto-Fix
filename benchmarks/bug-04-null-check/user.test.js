const { getDisplayName } = require("./user");

test("returns the profile name", () => {
  expect(getDisplayName({ profile: { name: "Asha" } })).toBe("Asha");
});
test("guest when profile is missing", () => {
  expect(getDisplayName({})).toBe("Guest");
});
test("guest when user is null", () => {
  expect(getDisplayName(null)).toBe("Guest");
});
