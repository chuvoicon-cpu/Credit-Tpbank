import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { WeightedRate } from "./Ch03WeightedRate";

it("moves the portfolio default rate with group sizes while their simple average stays fixed", () => {
  render(<WeightedRate />);
  expect(screen.getByText("26.0%")).toBeTruthy();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "900" } });
  expect(screen.getByText("74.0%")).toBeTruthy();
  expect(screen.getByText("50.0%")).toBeTruthy();
});
