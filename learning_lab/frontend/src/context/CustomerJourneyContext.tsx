import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { fetchScorecardXaiBundle, postScoreApplicant } from "../api/client";
import type { ScorecardXaiBundle } from "../types/lab";

export type JourneyMode = "build" | "score";

export interface ApplicantBreakdownRow {
  feature: string;
  raw_value: number;
  bucket_id: number;
  bucket_label: string;
  woe: number;
  coef: number;
  logit_contribution: number;
  points: number;
  max_possible_points: number;
  point_deficit: number;
  shap_log_odds: number;
}

export interface ScoredApplicantState {
  data_source: string;
  credit_score: number;
  exact_continuous_score: number;
  rounding_diff_pts: number;
  pd: number;
  logit: number;
  risk_grade: string;
  risk_grade_policy: string;
  active_cutoff: number;
  cutoff_decision: string;
  top_reason_codes: string;
  intercept: number;
  shap_base_log_odds: number;
  shap_reconstructed_pd: number;
  shap_abs_error: number;
  breakdown: ApplicantBreakdownRow[];
}

interface CustomerJourneyValue {
  bundle: ScorecardXaiBundle | null;
  journeyMode: JourneyMode;
  setJourneyMode: (m: JourneyMode) => void;
  presets: ScorecardXaiBundle["scorecard"]["preset_applicants"];
  presetIdx: number;
  selectPreset: (idx: number) => void;
  featureValues: Record<string, number>;
  updateFeatureValue: (feature: string, value: number) => void;
  resetPreset: () => void;
  activeCutoff: number;
  scored: ScoredApplicantState | null;
  loadingScore: boolean;
  trackedFeature: string;
  setTrackedFeature: (feature:string) => void;
  scoreError: string | null;
  retryScore: () => void;
}

const CustomerJourneyContext = createContext<CustomerJourneyValue | null>(null);

export function CustomerJourneyProvider({ children }: { children: ReactNode }) {
  const [bundle, setBundle] = useState<ScorecardXaiBundle | null>(null);
  const [journeyMode, setJourneyMode] = useState<JourneyMode>("build");
  const [presets, setPresets] = useState<ScorecardXaiBundle["scorecard"]["preset_applicants"]>([]);
  const [presetIdx, setPresetIdx] = useState(0);
  const [featureValues, setFeatureValues] = useState<Record<string, number>>({});
  const [activeCutoff, setActiveCutoff] = useState(640);
  const [trackedFeature, setTrackedFeature] = useState("ExternalRiskEstimate");
  const [attempt, setAttempt] = useState(0);
  const [bundleError, setBundleError] = useState(false);
  const [result, setResult] = useState<{
    inputs: Record<string, number>;
    score: ScoredApplicantState | null;
    attempt: number;
  } | null>(null);

  useEffect(() => {
    if (presets.length) return;
    let alive = true;
    setBundleError(false);
    fetchScorecardXaiBundle()
      .then((b) => {
        if (!alive) return;
        const samples = b.scorecard.preset_applicants;
        if (!samples.length) throw new Error("Missing presets");
        setBundle(b);
        setPresets(samples);
        setActiveCutoff(b.meta.active_cutoff);
        setFeatureValues({ ...samples[0].features });
      })
      .catch(() => { if (alive) setBundleError(true); });
    return () => { alive = false; };
  }, [attempt, presets.length]);

  useEffect(() => {
    if (!Object.keys(featureValues).length) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const score = await postScoreApplicant({ feature_values: featureValues, active_cutoff: activeCutoff });
        if (alive) setResult({ inputs: featureValues, score: score as ScoredApplicantState, attempt });
      } catch {
        if (alive) setResult({ inputs: featureValues, score: null, attempt });
      }
    }, 120);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [featureValues, activeCutoff, attempt]);

  // Invalidate synchronously on an edit, including the debounce period.
  const current = result?.inputs === featureValues && result.attempt === attempt ? result : null;
  const scored = current?.score ?? null;
  const scoreError = bundleError ? "Không tải được hồ sơ mẫu."
    : current && !scored ? "Chưa chấm được hồ sơ này. Kiểm tra dữ liệu hoặc thử lại." : null;
  const loadingScore = !current && !bundleError;

  const selectPreset = (idx: number) => {
    setPresetIdx(idx);
    const p = presets[idx];
    if (p) setFeatureValues({ ...p.features });
  };

  const updateFeatureValue = (feature: string, value: number) => {
    setFeatureValues((prev) => ({ ...prev, [feature]: value }));
  };

  const resetPreset = () => {
    const p = presets[presetIdx];
    if (p) setFeatureValues({ ...p.features });
  };

  return (
    <CustomerJourneyContext.Provider
      value={{
        bundle,
        journeyMode,
        setJourneyMode,
        presets,
        presetIdx,
        selectPreset,
        featureValues,
        updateFeatureValue,
        resetPreset,
        activeCutoff,
        scored,
        loadingScore,
        scoreError,
        retryScore: () => setAttempt(n => n + 1),
        trackedFeature,
        setTrackedFeature,
      }}
    >
      {children}
    </CustomerJourneyContext.Provider>
  );
}

export function useOptionalCustomerJourney() {
  return useContext(CustomerJourneyContext);
}

export function useCustomerJourney() {
  const ctx = useContext(CustomerJourneyContext);
  if (!ctx) {
    throw new Error("useCustomerJourney must be used within CustomerJourneyProvider");
  }
  return ctx;
}
