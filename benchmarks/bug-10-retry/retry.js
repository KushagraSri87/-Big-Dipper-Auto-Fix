async function retry(fn, times) {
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
