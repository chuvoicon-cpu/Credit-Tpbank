import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { JourneyStrip } from "./JourneyStrip";
import { CustomerJourneyProvider } from "../../context/CustomerJourneyContext";

vi.mock("../../api/client", () => ({
  fetchScorecardXaiBundle: async () => ({
    meta: { active_cutoff: 640 },
    scorecard: { preset_applicants: [{test_row_index:147,features:{ExternalRiskEstimate:87}}] }
  }),
  postScoreApplicant: async () => ({credit_score:665,active_cutoff:640,cutoff_decision:"Approve",pd:.092,logit:-2.2896,shap_base_log_odds:0.14,
    breakdown:[{feature:"ExternalRiskEstimate",raw_value:87,bucket_label:"[84.5, inf)",woe:-1.7618,logit_contribution:-.5554,coef:.3152,points:62,shap_log_odds:-.3}]}),
}));

it("links the pinned applicant to that feature's encoded value across chapters", async () => {
  const select=vi.fn();
  render(<CustomerJourneyProvider><JourneyStrip chapter="ch05" navigate={select}/></CustomerJourneyProvider>);
  const encoded=await screen.findByRole("button",{name:/WoE.*-1.7618/});
  fireEvent.click(encoded);
  expect(select).toHaveBeenCalledWith("ch06");
  expect(screen.getByText(/665 ≥ 640/)).toBeTruthy();
});
