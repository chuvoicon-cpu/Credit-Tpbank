import { render, fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ThresholdScan } from "./ThresholdScan";
import type { CandidateThreshold } from "./DecisionTreeSplitLab";

it("selects thresholds and filters curves without changing the winner", () => {
  const rows = [2, 4, 10].map((threshold, i) => ({
    threshold, is_winner: i === 1, gini_gain: i === 1 ? 0.2 : 0.1, info_gain_entropy: 0.3,
  })) as CandidateThreshold[];
  const select = vi.fn();
  const {container} = render(<ThresholdScan rows={rows} index={0} select={select} />);
  expect(container.querySelectorAll("polyline")).toHaveLength(2);
  fireEvent.click(screen.getByText("Entropy"));
  expect(container.querySelectorAll("polyline")).toHaveLength(1);
  fireEvent.change(screen.getByRole("slider"), {target:{value:"2"}});
  expect(select).toHaveBeenCalledWith(2);
  fireEvent.click(screen.getByText("Về t* = 4"));
  expect(select).toHaveBeenLastCalledWith(1);
});
