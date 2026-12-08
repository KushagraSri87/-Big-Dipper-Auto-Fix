function mergeIntervals(intervals) {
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
