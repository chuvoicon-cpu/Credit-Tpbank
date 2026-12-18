import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ChartReadingGuide } from "./ChartReadingGuide";

it("renders all 3 reading guide pillars by default and toggles cleanly", () => {
  render(
    <ChartReadingGuide
      guide={{
        howToRead: "Trục ngang là điểm số, trục dọc là Bad Rate.",
        whatToLookFor: "Đường cong giảm đều từ trái sang phải.",
        takeaway: "Biến có tính đơn điệu tốt cho Scorecard.",
      }}
    />
  );

  expect(screen.getByText(/1\. Cách nhìn/)).toBeTruthy();
  expect(screen.getByText(/Trục ngang là điểm số/)).toBeTruthy();
  expect(screen.getByText(/Đường cong giảm đều/)).toBeTruthy();
  expect(screen.getByText(/Biến có tính đơn điệu tốt/)).toBeTruthy();

  const toggle = screen.getByRole("button", { name: /Hướng dẫn cách đọc biểu đồ/ });
  fireEvent.click(toggle);
  expect(screen.queryByText(/Trục ngang là điểm số/)).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByText(/Trục ngang là điểm số/)).toBeTruthy();
});
