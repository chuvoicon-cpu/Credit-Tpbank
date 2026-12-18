import { act, renderHook, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { CustomerJourneyProvider, useCustomerJourney } from "./CustomerJourneyContext";
import { postScoreApplicant } from "../api/client";

vi.mock("../api/client", () => ({
  fetchScorecardXaiBundle: async () => ({
    meta: { active_cutoff: 640 },
    scorecard: { preset_applicants: [{features: {a: 10}},{features:{a: 20}}] }
  }),
  postScoreApplicant: vi.fn(),
}));

it("never displays an old result after selecting another applicant, even on error", async () => {
  vi.mocked(postScoreApplicant).mockResolvedValueOnce({credit_score:665})
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({credit_score:536});
  const { result } = renderHook(useCustomerJourney, {wrapper: CustomerJourneyProvider});
  await waitFor(() => expect(result.current.scored?.credit_score).toBe(665));
  act(() => result.current.selectPreset(1));
  expect(result.current.scored).toBeNull();
  await waitFor(() => expect(result.current.scoreError).toBeTruthy());
  expect(result.current.scored).toBeNull();
  act(() => result.current.retryScore());
  await waitFor(() => expect(result.current.scored?.credit_score).toBe(536));
  expect(result.current.scoreError).toBeNull();
});
