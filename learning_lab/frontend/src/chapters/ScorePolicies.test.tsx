import Ch11ExplainableAi from "./Ch11ExplainableAi";
import Ch10CalibrationDecision from "./Ch10CalibrationDecision";
import Ch13InterviewPrep from "./Ch13InterviewPrep";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import Ch09CreditScorecard from "./Ch09CreditScorecard";
import { fetchScorecardXaiBundle, postScoreApplicant, postSimulatePolicy } from "../api/client";
import type { ScorecardXaiBundle } from "../types/lab";

vi.mock("../api/client", () => ({
  fetchScorecardXaiBundle: vi.fn(),
  postScoreApplicant: vi.fn(),
  postSimulatePolicy: vi.fn(),
}));
vi.mock("../components/Math/KaTeXFormula", () => ({ KaTeXFormula: () => null }));
vi.mock("../components/Charts/PlotlyChart", () => ({ PlotlyChart: () => null }));
vi.mock("../components/Pedagogy/LessonFlow", () => ({ LessonFlow: () => null }));

it("keeps the fitted policy separate from the simulated total, deficits and trace", async () => {
  // Two features share the base equally. Only X doubles the odds.
  const row = { raw_value: 1, bucket_id: 0, bucket_label: "low", coef: 1, max_possible_points: 320 };
  vi.mocked(fetchScorecardXaiBundle).mockResolvedValue({
    meta: { active_cutoff: 640 },
    scorecard: {
      preset_applicants: [{ label: "Demo", test_row_index: 1, features: { X: 1, Y: 1 } }],
      points_table: [
        { feature: "X", contribution: -Math.LN2 },
        { feature: "Y", contribution: 0 },
        { feature: "Y", contribution: -Math.LN2 },
      ],
      rounding_val: {}, rounding_test: {},
    },
  } as unknown as ScorecardXaiBundle);
  vi.mocked(postScoreApplicant).mockResolvedValue({
    credit_score: 620, exact_continuous_score: 620, rounding_diff_pts: 0,
    logit: -Math.LN2, intercept: 0, pd: 1/3, risk_grade: "B",
    risk_grade_policy: "Approve", cutoff_decision: "Reject", active_cutoff: 640,
    breakdown: [
      { ...row, feature: "X", woe: -Math.LN2, logit_contribution: -Math.LN2, points: 320, point_deficit: 0 },
      { ...row, feature: "Y", woe: 0, logit_contribution: 0, points: 300, point_deficit: 20 },
    ],
  });
  render(<Ch09CreditScorecard dark={false} />);
  await screen.findByText("Điểm gốc");
  fireEvent.change(screen.getByRole("slider", { name: /Base Score/ }), { target: { value: "500" } });
  fireEvent.change(screen.getByRole("slider", { name: /PDO/ }), { target: { value: "40" } });
  const policy = screen.getByRole("region", { name: "Chính sách trên thang gốc" });
  expect(policy.textContent).toContain("620 < 640");
  expect(policy.textContent).toContain("Reject");
  expect(policy.textContent).toContain("B (Approve)");
  const simulated = screen.getByRole("region", { name: "Thang mô phỏng" });
  expect(simulated.textContent).toContain("540");
  expect(simulated.textContent).not.toMatch(/Approve|Reject/);
  fireEvent.click(screen.getByRole("button", { name: "Truy ngược Y" }));
  const trace = screen.getByRole("dialog");
  expect(within(trace).getByText(/low → 250 điểm/)).toBeTruthy();
  expect(trace.textContent).toContain("290 − 250 = 40 điểm");
  expect(trace.textContent).not.toMatch(/Approve|Reject/);
});


it("uses the cached grade decision and shows no decision for an unavailable score", async () => {
  const sample = { case_archetype: "Prime", test_row_index: 147, credit_score: 665, pd: .092,
    risk_grade: "A", risk_grade_decision: "Approve", cutoff_decision: "Approve", active_cutoff: 640,
    actual_default: 0, shap_contributions: [] };
  vi.mocked(fetchScorecardXaiBundle).mockResolvedValue({
    explainability: {
      shap_audit: { champion_max_prob_abs_error: 0, champion_additive_exact: true, challenger_max_prob_abs_error: 0, champion_base_log_odds: .142 },
      pdp_ice: {}, beeswarm_scorecard: { features: [] }, scorecard_shap_summary: [],
      local_case_details: [sample, { ...sample, case_archetype: "Missing", test_row_index: 2, credit_score: null }],
    },
  } as unknown as ScorecardXaiBundle);
  render(<Ch11ExplainableAi dark={false} />);
  await screen.findByText("A (Approve)");
  fireEvent.click(screen.getByText("Missing"));
  expect(screen.queryByText("A (Approve)")).toBeNull();
  expect(screen.getByText(/Chưa có điểm/)).toBeTruthy();
});

it("explains why a grade B applicant misses the economic cutoff in both lessons", async () => {
  vi.mocked(postSimulatePolicy).mockReturnValue(new Promise(() => {}));
  vi.mocked(fetchScorecardXaiBundle).mockResolvedValue({
    calibration_decisioning: {
      calibrators: [], decile_calibration: [], risk_grades_ci: [],
      murphy_brier: { brier_score: .15, brier_reliability: 0, brier_resolution: .10, brier_uncertainty: .25 },
    },
  } as unknown as ScorecardXaiBundle);
  const { unmount } = render(<Ch10CalibrationDecision dark={false} />);
  await screen.findByText("Grade B (610–639)");
  unmount();
  render(<Ch13InterviewPrep />);
  fireEvent.click(screen.getByText(/Tìm cutoff tối ưu trên Validation/));
  expect(screen.getByText(/Grade B \(610–639\).*640/)).toBeTruthy();
});

it("keeps a negative first contribution visible when the reference odds change", async () => {
  const breakdown = Array.from({ length: 13 }, (_, i) => ({
    feature: "F" + i, coef: 1, woe: i ? 0 : .7424, logit_contribution: i ? 0 : .7424, points: i ? 46 : 25, max_possible_points: 46,
  }));
  vi.mocked(fetchScorecardXaiBundle).mockResolvedValue({
    meta: { active_cutoff: 640 },
    scorecard: {
      preset_applicants: [{ label: "Demo", test_row_index: 1, features: { F0: 2 } }],
      points_table: breakdown.map(r => ({ feature: r.feature, contribution: 0 })),
      rounding_val: {}, rounding_test: {},
    },
  } as unknown as ScorecardXaiBundle);
  vi.mocked(postScoreApplicant).mockResolvedValue({
    credit_score: 577, exact_continuous_score: 578.58, rounding_diff_pts: -1.58,
    logit: .7424, intercept: 0, pd: .6775, active_cutoff: 640, breakdown,
    risk_grade: "D", risk_grade_policy: "Manual Review", cutoff_decision: "Reject",
  });
  render(<Ch09CreditScorecard dark={false} />);
  await screen.findByText("Điểm gốc");
  for (const [index, value] of ["50", "500", "4"].entries()) {
    fireEvent.change(screen.getAllByRole("slider")[index], { target: { value } });
  }
  const first = screen.getByRole("button", { name: "Truy ngược F0" });
  expect(first.textContent).not.toContain("+-23");
  expect(first.textContent).toContain("-23");
  expect(screen.getByRole("region", { name: "Thang mô phỏng" }).textContent).toContain("349");
});
