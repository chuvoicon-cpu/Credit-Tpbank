import type { ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import { useState } from "react";
import type { DataSourceTag } from "../../types/lab";
import { DataSourceBadge } from "./DataSourceBadge";

export function SectionCard({
  id,
  title,
  subtitle,
  source,
  allowFullscreen = false,
  actions,
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  source?: DataSourceTag;
  allowFullscreen?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [full, setFull] = useState(false);

  const header = (
    <div
      className={
        full
          ? "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 dark:border-slate-800 px-6 py-4 bg-slate-50/40 dark:bg-slate-900/60"
          : "flex flex-wrap items-start justify-between gap-3 mb-5"
      }
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-[24px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          {source && <DataSourceBadge source={source} />}
        </div>
        {subtitle && (
          <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed">{subtitle}</p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {actions}
        {allowFullscreen && (
          <button
            type="button"
            onClick={() => setFull((v) => !v)}
            title={full ? "Thoát toàn màn hình" : "Mở rộng toàn màn hình"}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            {full ? <X className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );

  if (full) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-950 overflow-auto">
        {header}
        <div className="p-6 flex-1 max-w-[1840px] w-full mx-auto">{children}</div>
      </div>
    );
  }

  return (
    <section id={id} className="scroll-mt-20">
      {header}
      <div>{children}</div>
    </section>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "neutral" | "good" | "bad" | "warn" | "accent";
}) {
  const toneCls = {
    neutral: "text-slate-900 dark:text-slate-100 border-l-slate-300 dark:border-l-slate-700",
    good: "text-emerald-700 dark:text-emerald-400 border-l-emerald-500",
    bad: "text-rose-700 dark:text-rose-400 border-l-rose-500",
    warn: "text-amber-700 dark:text-amber-400 border-l-amber-500",
    accent: "text-[#0f4c81] dark:text-sky-400 border-l-[#0f4c81] dark:border-l-sky-400",
  }[tone];

  return (
    <div
      className={`min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 border-l-[3px] bg-white dark:bg-slate-900 px-4 py-3.5 ${toneCls}`}
    >
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug">{label}</div>
      <div className="mt-1 text-xl font-semibold font-mono tabular-nums leading-tight break-words">
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-snug">{hint}</div>}
    </div>
  );
}

const COLUMN_LABEL_MAP: Record<string, string> = {
  feature: "Biến đặc trưng",
  model: "Mô hình",
  split: "Tập dữ liệu",
  roc_auc: "ROC-AUC",
  overfit_gap_auc: "Chênh lệch Overfit",
  gini: "Gini",
  ks: "KS",
  ks_stat: "Thống kê KS",
  average_precision: "Avg Precision (AP)",
  pr_auc_trapezoidal: "PR-AUC (Hình thang)",
  brier_score: "Brier Score",
  ece: "ECE (Sai số hiệu chuẩn)",
  cal_slope: "Độ dốc hiệu chuẩn",
  valid_n: "Số mẫu hợp lệ",
  median_good: "Trung vị Good",
  median_bad: "Trung vị Bad",
  mw_u_stat: "Mann-Whitney U",
  rank_biserial_r: "Rank-Biserial r",
  mw_p_value: "p-value (MW)",
  ks_p_value: "p-value (KS)",
  bh_fdr_q: "q-value (BH-FDR)",
  significant_fdr: "Ý nghĩa sau FDR",
  vif: "VIF (Đa cộng tuyến)",
  iv: "IV",
  woe: "WoE",
  coef: "Hệ số β",
  Points: "Điểm",
  points: "Điểm",
  map: "Khoảng giá trị (Giỏ)",
  bin_index: "Mã giỏ",
  contribution: "Đóng góp Log-Odds",
  val_selected_policy: "Ngưỡng khóa từ Val",
  score_convention: "Thang điểm",
  test_approved_cnt: "Số duyệt (Test)",
  test_approval_rate: "Tỷ lệ duyệt (Test)",
  test_approved_bad_rate: "Bad Rate nhóm duyệt",
  test_el_per_approved_usd: "EL / Khách duyệt ($)",
  test_expected_profit_per_app_usd: "Lãi kỳ vọng / Đơn ($)",
  test_realized_profit_per_app_usd: "Lãi thực tế / Đơn ($)",
  target_prior: "Tỷ lệ vỡ nợ nền (Prior)",
  breakeven_pd: "PD* hòa vốn",
  approval_rate: "Tỷ lệ duyệt",
  approved_cnt: "Số duyệt",
  approved_mean_pd: "PD TB nhóm duyệt",
  approved_bad_rate: "Bad Rate thực tế",
  el_per_approved_usd: "EL / Khách duyệt ($)",
  expected_profit_per_app_usd: "Lãi kỳ vọng / Đơn ($)",
  realized_profit_per_app_usd: "Lãi thực tế / Đơn ($)",
  delong_p: "p-value DeLong",
  auc_diff: "Chênh lệch AUC",
  delong_ci_low: "CI 95% (Thấp)",
  delong_ci_high: "CI 95% (Cao)",
  boot_p: "p-value Bootstrap",
  metric: "Chỉ số",
  point_estimate: "Ước lượng điểm",
  ci_low: "CI 95% (Thấp)",
  ci_high: "CI 95% (Cao)",
  mean_boot: "TB Bootstrap",
  scenario: "Kịch bản",
  score_psi: "Score PSI",
  psi: "PSI",
  psi_status: "Trạng thái PSI",
  status: "Trạng thái",
  el_increase_pct: "Tăng EL (%)",
  mean_pd: "PD Trung bình",
  pd_uplift_bps: "Tăng PD (bps)",
  gate: "Cổng kiểm duyệt (Gate)",
  verifies: "Xác minh điều gì",
  does_not_verify: "Giới hạn (Không xác minh)",
  passed: "Đạt",
  threshold: "Ngưỡng chuẩn",
  actual: "Thực đo",
  raw_value: "Giá trị gốc",
  bucket_label: "Giỏ",
  shap_log_odds: "SHAP (Log-Odds)",
  reason: "Lý do chọn / loại",
  kept: "Giữ lại",
  grade: "Hạng rủi ro",
  score_band: "Dải điểm",
  policy_action: "Hành động (Config)",
  n_applicants: "Số hồ sơ",
  default_rate: "Tỷ lệ vỡ nợ",
  wilson_ci_low: "Wilson CI Thấp",
  wilson_ci_high: "Wilson CI Cao",
  segment: "Phân khúc",
  calibrator: "Phương pháp hiệu chuẩn",
  hl_p_value: "Hosmer-Lemeshow p",
  test_roc_auc: "Test ROC-AUC",
  test_brier: "Test Brier",
  test_log_loss: "Test Log-Loss",
  test_ece: "Test ECE",
  val_brier: "Val Brier",
  val_ece: "Val ECE",
  r2_aux: "R² phụ (OLS)",
  vif_reference: "VIF (Tự tính)",
  p_value: "p-value",
  q_value: "q-value",
  // Bucket & Scorecard tables
  bucket: "Mã giỏ",
  "pre-bucket": "Pre-bucket",
  label: "Khoảng giá trị",
  Count: "Số hồ sơ",
  "Count (%)": "Tỷ trọng (%)",
  Event: "Số Bad",
  "Non-event": "Số Good",
  "% Event": "% Lớp Bad",
  "% Non-event": "% Lớp Good",
  "Event Rate": "Tỷ lệ vỡ nợ",
  WoE: "WoE",
  IV: "IV",
  // Data Dictionary & Special breakdown
  vi_name: "Tên tiếng Việt",
  vi_meaning: "Ý nghĩa nghiệp vụ",
  domain_group: "Nhóm nghiệp vụ",
  risk_direction: "Chiều rủi ro",
  valid_min: "Min hợp lệ",
  valid_max: "Max hợp lệ",
  valid_mean: "Trung bình hợp lệ",
  valid_median: "Trung vị hợp lệ",
  valid_std: "Độ lệch chuẩn",
  good_median: "Trung vị Good",
  bad_median: "Trung vị Bad",
  neg9_cnt: "Mã -9",
  neg8_cnt: "Mã -8",
  neg7_cnt: "Mã -7",
  code: "Mã giá trị",
  count: "Số hồ sơ",
  n: "Số hồ sơ",
  bad_rate: "Tỷ lệ vỡ nợ",
  // SQL Analytics
  total_applicants: "Tổng hồ sơ",
  total_defaults: "Tổng ca vỡ nợ",
  portfolio_default_rate: "Tỷ lệ vỡ nợ danh mục",
  no_bureau_record_cnt: "Số hồ sơ -9",
  no_bureau_record_rate: "Tỷ lệ -9",
  avg_valid_ext_risk: "TB ExternalRisk (Hợp lệ)",
  avg_valid_rev_burden: "TB Dư nợ quay vòng (%)",
  risk_band: "Phân hạng rủi ro",
  applicants: "Số hồ sơ",
  defaults: "Số vỡ nợ",
  pop_share_pct: "Tỷ trọng (%)",
  cum_bad_capture_pct: "Bắt Bad tích lũy (%)",
  relative_risk_lift: "Hệ số rủi ro (Lift)",
  avg_rev_burden: "TB Dư nợ quay vòng",
  avg_pct_never_delq: "TB % Chưa trễ hạn",
  util_tier: "Nhóm mức dùng thẻ",
  delq_tier: "Nhóm lịch sử trễ hạn",
  util_tier_weighted_dr: "Bad Rate có trọng số",
  diff_vs_util_weighted_avg: "Chênh so với TB trọng số",
  risk_rank: "Hạng rủi ro",
  bureau_tier: "Bậc Bureau",
  min_ere: "Điểm ERE thấp nhất",
  max_ere: "Điểm ERE cao nhất",
  n_obs: "Số hồ sơ",
  bads: "Số Bad",
  bad_rate_step_change: "Biến thiên Bad Rate",
  ere_cutoff: "Ngưỡng ERE",
  rejected_bad_capture: "Chặn được % Bad",
  // Hypothesis, Benchmark, Paired Tests, CV & Diagnostics
  ks_2samp_stat: "Thống kê KS (2 mẫu)",
  mw_p_fdr: "p-FDR (MW)",
  ks_p_fdr: "p-FDR (KS)",
  significant_5pct: "Ý nghĩa (5%)",
  comparison: "Cặp mô hình so sánh",
  delong_ci_95: "DeLong 95% CI",
  delong_sig_5pct: "Khác biệt 5%",
  ks_diff: "Chênh KS",
  ks_ci_95: "KS 95% CI",
  brier_diff: "Chênh Brier",
  brier_ci_95: "Brier 95% CI",
  mean: "Trung bình",
  std: "Độ lệch chuẩn",
  log_loss: "Log-Loss",
  ks_threshold: "Ngưỡng KS",
  cal_intercept: "Hệ số chặn hiệu chuẩn",
  fold: "Fold",
  auc: "ROC-AUC",
  brier: "Brier Score",
  n_selected: "Số biến chọn",
  selection_rate: "Tỷ lệ được chọn",
  folds_selected: "Số fold chọn (/10)",
  coef_mean: "TB Hệ số β",
  coef_std: "Độ lệch chuẩn β",
  coef_min: "β nhỏ nhất",
  coef_max: "β lớn nhất",
  sign_flips: "Số lần đảo dấu",
  std_err: "Sai số chuẩn (SE)",
  z_stat: "Wald z",
  p_value_naive: "p-value (Naive)",
  odds_ratio: "Odds Ratio (e^β)",
  ci_lower_95: "CI 95% (Thấp)",
  ci_upper_95: "CI 95% (Cao)",
  auc_drop_mean: "Giảm AUC (TB)",
  auc_drop_std: "Độ lệch chuẩn",
  n_features_final: "Số biến cuối",
  val_roc_auc: "Val ROC-AUC",
  val_gini: "Val Gini",
  val_ks: "Val KS",
  auc_delta_vs_full: "Chênh AUC so với Full",
  train_fraction: "Tỷ lệ tập Train",
  n_train: "Số mẫu Train",
  scorecard_train_auc: "Scorecard Train AUC",
  scorecard_val_auc: "Scorecard Val AUC",
  lgbm_train_auc: "LightGBM Train AUC",
  lgbm_val_auc: "LightGBM Val AUC",
  // Calibration, Decisioning, XAI & Governance
  hl_stat: "Thống kê Hosmer-Lemeshow",
  decile: "Nhóm 10% (Decile)",
  min_score: "Điểm thấp nhất",
  max_score: "Điểm cao nhất",
  observed_dr: "Bad Rate thực tế",
  calibration_gap: "Sai lệch hiệu chuẩn",
  cum_bad_capture: "Bắt Bad tích lũy",
  cutoff_score: "Ngưỡng điểm (Cutoff)",
  policy: "Chính sách",
  rejection_rate: "Tỷ lệ từ chối",
  bad_capture_rate: "Tỷ lệ chặn Bad",
  rejected_bad_rate: "Bad Rate nhóm từ chối",
  target_portfolio_prior: "Tỷ lệ vỡ nợ mục tiêu (Prior)",
  mean_adjusted_pd: "PD TB sau hiệu chuẩn",
  optimal_approval_rate: "Tỷ lệ duyệt tối ưu",
  approved_el_per_loan_usd: "EL / Khoản duyệt ($)",
  lgd: "LGD (Tổn thất khi vỡ nợ)",
  profit_margin_good: "Biên lãi khách tốt",
  risk_grade: "Hạng rủi ro",
  pop_share: "Tỷ trọng danh mục",
  dr_ci_95_low: "CI 95% Bad Rate (Thấp)",
  dr_ci_95_high: "CI 95% Bad Rate (Cao)",
  policy_decision: "Quyết định (Config)",
  decision: "Quyết định",
  case_archetype: "Nhóm hồ sơ mẫu",
  test_row_index: "Chỉ số dòng Test",
  credit_score: "Điểm tín dụng",
  pd: "Xác suất vỡ nợ (PD)",
  actual_default: "Nhãn thực tế",
  top_reason_codes: "Lý do chính (Reason Codes)",
  mean_abs_shap: "TB |SHAP|",
  mean_shap: "TB SHAP có dấu",
  observed_bad_rate: "Bad Rate thực tế",
  mean_score: "Điểm TB",
  el_per_loan_usd: "EL / Khoản vay ($)",
  score_psi_vs_base: "Score PSI so với gốc",
  lgd_assumption: "Giả định LGD",
  location: "Vị trí trong repo",
  severity: "Mức độ",
  prose_claim: "Nội dung báo cáo cũ",
  verified_output: "Kết quả kiểm chứng thực tế",
  explanation: "Giải thích kỹ thuật",
};

function formatColumnLabel(col: string): string {
  return COLUMN_LABEL_MAP[col] ?? col;
}

export function DataTable({
  rows,
  columns,
  maxRows = 50,
  highlightPredicate,
}: {
  rows: Record<string, unknown>[];
  columns?: string[];
  maxRows?: number;
  highlightPredicate?: (row: Record<string, unknown>) => string;
}) {
  if (!rows || rows.length === 0) {
    return <div className="text-xs text-slate-500 italic py-3">Không có dữ liệu hiển thị.</div>;
  }
  const cols = columns ?? Object.keys(rows[0]);
  const shown = rows.slice(0, maxRows);

  // Detect numeric columns so headers and cells align right like financial/quant tables
  const numericCols = new Set(
    cols.filter((c) => shown.some((r) => typeof r[c] === "number"))
  );

  const isWide = cols.length >= 6;
  const cellPad = isWide ? "px-2 py-2" : "px-3 py-2";

  return (
    <div className="w-full overflow-x-auto rounded-lg border border-slate-200/90 dark:border-slate-800">
      <table className="w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
        <thead className="bg-slate-100/90 dark:bg-slate-800/90 sticky top-0 z-10">
          <tr>
            {cols.map((c) => {
              const label = formatColumnLabel(c);
              return (
                <th
                  key={c}
                  title={label !== c ? `Tên cột kỹ thuật: ${c}` : c}
                  className={`${cellPad} text-[11.5px] font-semibold leading-tight text-slate-600 dark:text-slate-300 ${
                    numericCols.has(c) ? "text-right" : "text-left"
                  }`}
                >
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 bg-white dark:bg-slate-900">
          {shown.map((row, idx) => {
            const extra = highlightPredicate ? highlightPredicate(row) : "";
            return (
              <tr
                key={idx}
                className={`even:bg-slate-50/50 dark:even:bg-slate-800/20 hover:bg-sky-50/40 dark:hover:bg-slate-800/50 transition-colors ${extra}`}
              >
                {cols.map((c) => {
                  const val = row[c];
                  const isNum = typeof val === "number";
                  return (
                    <td
                      key={c}
                      className={`${cellPad} ${
                        numericCols.has(c) ? "text-right" : "text-left"
                      } ${
                        isNum
                          ? "font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200"
                          : "text-slate-700 dark:text-slate-300 break-words"
                      }`}
                    >
                      {val === null || val === undefined
                        ? "—"
                        : typeof val === "boolean"
                        ? val
                          ? "True"
                          : "False"
                        : String(val)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > maxRows && (
        <div className="px-3.5 py-2 text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
          Hiển thị {maxRows} / {rows.length} dòng.
        </div>
      )}
    </div>
  );
}
