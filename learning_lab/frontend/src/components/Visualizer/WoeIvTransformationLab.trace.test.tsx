import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Ch06WoeIvSelection from "../../chapters/Ch06WoeIvSelection";
import type { AlgorithmTraceResponse } from "../../types/lab";
import type { ReactNode } from "react";

const requests = vi.hoisted(() => [] as ((r: unknown) => void)[]);
vi.mock("../../api/client", () => ({
  fetchModelingBundle: async () => null,
  fetchScorecardXaiBundle: async () => null,
  postVisualizeWoe: () => new Promise(resolve => requests.push(resolve)),
}));
vi.mock("../Charts/PlotlyChart", () => ({ PlotlyChart: () => null }));
vi.mock("../Pedagogy/LessonFlow", () => ({ LessonFlow: () => null }));
vi.mock("./WoeIvTransformationLab", () => ({ WoeIvTransformationLab: () => null }));
vi.mock("./AlgorithmPlayer", () => ({
  AlgorithmPlayer: ({ trace, controlsSlot }: { trace: AlgorithmTraceResponse | null; controlsSlot: ReactNode }) =>
    <>{controlsSlot}<output>{trace?.steps[0].explanation}</output></>,
}));

it("keeps the selected trace if an earlier convention responds late", async () => {
  render(<Ch06WoeIvSelection dark={false} />);
  fireEvent.change(screen.getByRole("combobox", {name: /Quy ước dấu/}), { target: { value: "good_over_bad" } });
  await act(async () => requests[1]({ steps: [{ explanation: "newest" }] }));
  await act(async () => requests[0]({ steps: [{ explanation: "old" }] }));
  expect(screen.getByRole("status").textContent).toBe("newest");
});
