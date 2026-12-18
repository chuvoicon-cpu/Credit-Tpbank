import type { AlgorithmTraceResponse, ModelingBundle, OverviewBundle, ScorecardXaiBundle } from "../types/lab";

const bundleCache: {
  overview?: OverviewBundle;
  modeling?: ModelingBundle;
  scorecardXai?: ScorecardXaiBundle;
} = {};

const codeCache = new Map<string, { path: string; start_line: number; end_line: number; total_lines: number; content: string }>();

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchOverviewBundle(): Promise<OverviewBundle> {
  if (!bundleCache.overview) {
    bundleCache.overview = await requestJson<OverviewBundle>("/api/bundle/overview");
  }
  return bundleCache.overview;
}

export async function fetchModelingBundle(): Promise<ModelingBundle> {
  if (!bundleCache.modeling) {
    bundleCache.modeling = await requestJson<ModelingBundle>("/api/bundle/modeling");
  }
  return bundleCache.modeling;
}

export async function fetchScorecardXaiBundle(): Promise<ScorecardXaiBundle> {
  if (!bundleCache.scorecardXai) {
    bundleCache.scorecardXai = await requestJson<ScorecardXaiBundle>("/api/bundle/scorecard-xai");
  }
  return bundleCache.scorecardXai;
}

export async function fetchCodeSnippet(path: string, start = 1, end = 120) {
  const key = `${path}:${start}:${end}`;
  const cached = codeCache.get(key);
  if (cached) return cached;
  const params = new URLSearchParams({ path, start: String(start), end: String(end) });
  const data = await requestJson<{ path: string; start_line: number; end_line: number; total_lines: number; content: string }>(
    `/api/code?${params.toString()}`
  );
  codeCache.set(key, data);
  return data;
}

export function postVisualizeBinning(payload: {
  feature: string;
  method: string;
  dataset_mode: string;
  max_n_bins: number;
  min_bin_size: number;
  prebucket_max_bins: number;
  monotonic_trend: string;
}) {
  return requestJson<AlgorithmTraceResponse>("/api/visualize/binning", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postVisualizeWoe(payload: {
  feature: string;
  dataset_mode: string;
  smoothing: number;
  sign_convention: string;
}) {
  return requestJson<AlgorithmTraceResponse>("/api/visualize/woe", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postVisualizeNewtonRaphson(payload: {
  dataset_mode: string;
  features: string[];
  l2_reg: number;
  max_iter: number;
}) {
  return requestJson<AlgorithmTraceResponse>("/api/visualize/newton-raphson", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postVisualizeRegularization(payload: { dataset_mode: string; l1_c: number; l2_c: number }) {
  return requestJson<AlgorithmTraceResponse>("/api/visualize/regularization", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postVisualizeGbdt(payload: {
  model_type: string;
  dataset_mode: string;
  learning_rate: number;
  max_depth: number;
  n_estimators: number;
}) {
  return requestJson<AlgorithmTraceResponse>("/api/visualize/gbdt", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postScoreApplicant(payload: { feature_values: Record<string, number>; active_cutoff: number }) {
  return requestJson<Record<string, any>>("/api/scorecard/score-applicant", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postSimulatePolicy(payload: {
  cutoff: number;
  target_prior: number;
  lgd: number;
  margin: number;
  ead: number;
}) {
  return requestJson<Record<string, any>>("/api/decisioning/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postEvaluateThreshold(payload: { model_key: string; threshold: number }) {
  return requestJson<Record<string, any>>("/api/evaluation/threshold", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postPsiShock(payload: {
  ere_shift: number;
  rev_shift: number;
  delq_shift: number;
  lgd: number;
  cutoff: number;
  constant_demo: boolean;
}) {
  return requestJson<Record<string, any>>("/api/governance/psi-shock", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
