import { quantileSorted } from "d3";

// Mirrors psi_reference in credit_scorecard/math_reference.py on finite score arrays.
export function calculatePsiBands(base: number[], current: number[]) {
  const sorted = [...base].sort((a, b) => a - b);
  const edges = [...new Set(Array.from({ length: 11 }, (_, i) => quantileSorted(sorted, i * 0.1)!))];
  const constant = edges.length === 1;
  const value = edges[0];
  edges[0] = -Infinity;
  edges[edges.length - 1] = Infinity;
  const bins = constant
    ? [
        { label: "x = " + value, test: (x: number) => x === value },
        ...(!current.every((x) => x === value)
          ? [{ label: "x ≠ " + value, test: (x: number) => x !== value }]
          : []),
      ]
    : edges.slice(1).map((hi, index) => {
        const lo = edges[index];
        return {
          label: [Number.isFinite(lo) && lo.toFixed(2) + " ≤ ", "x", Number.isFinite(hi) && " < " + hi.toFixed(2)].filter(Boolean).join(""),
          test: (x: number) => lo <= x && x < hi,
        };
      });

  function distribution(scores: number[]) {
    const counts = bins.map((bin) => scores.filter(bin.test).length);
    const floored = counts.map((count) => Math.max(count / scores.length, 1e-6));
    const sum = floored.reduce((a, b) => a + b, 0);
    return { counts, shares: floored.map((fraction) => fraction / sum) };
  }

  const before = distribution(base);
  const after = distribution(current);
  const rows = bins.map(({ label }, index) => {
    const p = before.shares[index];
    const q = after.shares[index];
    return { label, bCnt: before.counts[index], cCnt: after.counts[index], p, q, psiComp: (q - p) * Math.log(q / p) };
  });
  return { rows, total: rows.reduce((sum, row) => sum + row.psiComp, 0) };
}
