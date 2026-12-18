import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Ch04MathStats from "./Ch04MathStats";

vi.mock("../components/Charts/PlotlyChart", () => ({ PlotlyChart: () => null }));
vi.mock("../components/Pedagogy/LessonFlow", () => ({ LessonFlow: () => null }));
vi.mock("../api/client", () => ({
  fetchOverviewBundle: async () => ({ hypothesis_tests: [] }),
  fetchModelingBundle: async () => ({ diagnostics: { vif: [] } }),
}));

it("keeps bootstrap draws tied to both samples and refuses blank observations", async () => {
  render(<Ch04MathStats dark={false} />);
  const draw = await screen.findByRole("button", { name: /200 mẫu/ });
  for (const sample of screen.getAllByRole("textbox")) {
    fireEvent.click(draw);
    expect(screen.getByText(/Số lượt B/).textContent).toContain("200");
    fireEvent.change(sample, { target: { value: "80, 90" } });
    expect(screen.queryByText(/Số lượt B/)).toBeNull();
    expect(screen.queryByText(/Mẫu Good rút lại/)).toBeNull();
  }
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "80, ,90" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect((draw as HTMLButtonElement).disabled).toBe(true);
});
