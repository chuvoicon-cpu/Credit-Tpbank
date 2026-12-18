import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Ch08BenchmarkEval from "./Ch08BenchmarkEval";
import { postEvaluateThreshold } from "../api/client";

vi.mock("../components/Charts/PlotlyChart", () => ({ PlotlyChart: () => null }));
vi.mock("../components/Pedagogy/LessonFlow", () => ({ LessonFlow: () => null }));
vi.mock("../api/client", () => ({
  fetchModelingBundle: async () => ({
    benchmark: {
      metrics_table: [],
      roc_curves: { "Champion WoE Scorecard (Pruned)": {}, LightGBM: {} },
      pr_curves: { "Champion WoE Scorecard (Pruned)": {}, LightGBM: {} },
    },
    diagnostics: { learning_curve: [] },
  }),
  postEvaluateThreshold: vi.fn(),
}));

it("explains undefined precision, ignores an older response and recovers at a lower threshold", async () => {
  let finishOld!: (value: Record<string, unknown>) => void;
  const medium = {
    confusion_matrix: { tp: 700, tn: 800, fp: 200, fn: 300 },
    metrics: { precision: 0.7778, accuracy: 0.75, recall_tpr: 0.7, fpr: 0.2, f1: 0.7368, predicted_default_rate: 0.45 },
  };
  vi.mocked(postEvaluateThreshold)
    .mockResolvedValueOnce(medium)
    .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
    .mockResolvedValueOnce({
      confusion_matrix: { tp: 0, tn: 1000, fp: 0, fn: 1000 },
      metrics: { precision: 0, accuracy: 0.5, recall_tpr: 0, fpr: 0, f1: 0, predicted_default_rate: 0 },
    })
    .mockResolvedValueOnce(medium);

  render(<Ch08BenchmarkEval dark={false} />);
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "LightGBM" } });
  const slider = screen.getByRole("slider", { name: /Ngưỡng/ });
  fireEvent.change(slider, { target: { value: "0.95" } });
  expect(await screen.findByText(/Precision không xác định/)).toBeTruthy();
  await act(async () => finishOld(medium));
  expect(screen.getByText(/API quy ước/)).toBeTruthy();
  expect(document.body.textContent).not.toContain("\\frac{0}{0}");
  fireEvent.change(slider, { target: { value: "0.5" } });
  expect(await screen.findByText("77.78%")).toBeTruthy();
  expect(screen.queryByText(/Precision không xác định/)).toBeNull();
});
