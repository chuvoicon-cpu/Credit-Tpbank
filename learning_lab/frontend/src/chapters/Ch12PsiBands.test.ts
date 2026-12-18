import { expect, it } from "vitest";
import { calculatePsiBands } from "./Ch12PsiBands";

it("reproduces the backend quantile PSI with a boundary tie and a missing bucket", () => {
  const result = calculatePsiBands([1,2,3,4,5,6,7,8,9,10,11], [2,2,3,4,5,6,7,8,9,10,11]);
  expect(result.rows).toHaveLength(10);
  expect(result.rows[0].cCnt).toBe(0);
  expect(result.rows[1].cCnt).toBe(2);
  expect(result.rows.reduce((sum, row) => sum + row.q, 0)).toBeCloseTo(1, 12);
  expect(result.total).toBeCloseTo(1.10096686, 4);
});

it("keeps shifted constant scores distinguishable", () => {
  expect(calculatePsiBands([600,600], [700,700]).total).toBeCloseTo(27.631, 3);
  expect(calculatePsiBands([600,600], [600,600]).total).toBe(0);
});
