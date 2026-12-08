const { retry } = require("./retry");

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
