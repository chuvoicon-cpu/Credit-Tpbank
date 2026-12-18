import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { RowTraceLab } from "./RowTraceLab";

it("shows the selected prebucket, compares rows and resets for special codes", () => {
  const row = {
    row_idx: 1, raw_value: 7, is_special: false, y_true: 1,
    decision_path: [{threshold: 8, left: true}],
    prebucket_id: 0, prebuckets: [{id: 0, label: "[0, 8)"}],
    bucket_id: 0, bucket_label: "[0, 8)", bad: 2, good: 2, woe_value: 0,
  };
  render(<RowTraceLab data={{
    feature: "test", method: "optimal_monotonic",
    row_context: {total_bad: 4, total_good: 4, smoothing: 0.5, min: 0, max: 10, cuts: [8]},
    sample_row_trace: [row, {...row, row_idx: 2, raw_value: -9, is_special: true, bucket_id: -3,
      bucket_label: "Special", decision_path: [], prebucket_id: null, prebuckets: []}],
  }} />);
  fireEvent.click(screen.getByText("Sau"));
  expect(screen.getByText("7 ≤ 8")).toBeTruthy();
  fireEvent.click(screen.getByText("Sau"));
  expect(screen.getByText(/Hồ sơ nằm trong P0/)).toBeTruthy();
  fireEvent.click(screen.getByText("Không"));
  expect(screen.getByText(/Chính xác/)).toBeTruthy();
  fireEvent.click(screen.getByText("#2"));
  expect(screen.getByText(/Mã trạng thái/)).toBeTruthy();
});
