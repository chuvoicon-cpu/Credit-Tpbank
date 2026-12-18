export type DataSourceTag = "real_experiment" | "toy_demo" | "live_simulation";
export type DatasetMode = "real" | "toy";

export interface ChapterMeta {
  id: string;
  number: string;
  phase: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  sections: { id: string; label: string }[];
}

export interface AlgorithmStep {
  step_index: number;
  title: string;
  explanation: string;
  why: string;
  formula_latex: string;
  intermediates: Record<string, unknown>;
  table: Record<string, unknown>[];
  chart_data: Record<string, unknown>;
  code_file: string;
  highlight_lines: number[];
}

export interface AlgorithmTraceResponse {
  algorithm: string;
  data_source: DataSourceTag;
  summary: Record<string, unknown>;
  steps: AlgorithmStep[];
  surface_3d?: {
    x_label: string;
    y_label: string;
    z_label: string;
    x: number[];
    y: number[];
    z: number[][];
    trajectory?: { iter: number; b1: number; b2: number; nll: number }[];
  } | null;
  comparison?: Record<string, unknown> | null;
}

export interface OverviewBundle {
  data_source: DataSourceTag;
  meta: {
    project_version: string;
    dataset_name: string;
    random_state: number;
    n_total: number;
    n_train: number;
    n_val: number;
    n_test: number;
    active_cutoff: number;
    config: Record<string, unknown>;
    tuning_summary: Record<string, unknown>;
  };
  data_quality: {
    full: Record<string, unknown>;
    train: Record<string, unknown>;
    val?: Record<string, unknown>;
    test?: Record<string, unknown>;
  };
  data_understanding: {
    data_dictionary: {
      feature: string;
      domain_group: string;
      vi_name: string;
      vi_meaning: string;
      risk_direction: string;
      valid_n: number;
      neg9_cnt: number;
      neg8_cnt: number;
      neg7_cnt: number;
      valid_min: number | null;
      valid_median: number | null;
      valid_max: number | null;
      valid_mean: number | null;
      valid_std: number | null;
      good_median: number | null;
      bad_median: number | null;
    }[];
    feature_distributions: Record<
      string,
      {
        bin_labels: string[];
        good_counts: number[];
        bad_counts: number[];
        bad_rates: (number | null)[];
        good_box: { min: number; q25: number; median: number; q75: number; max: number; mean: number } | null;
        bad_box: { min: number; q25: number; median: number; q75: number; max: number; mean: number } | null;
        special_breakdown: { code: number; count: number; bad_rate: number | null }[];
      }
    >;
    correlation_matrix: { columns: string[]; values: (number | null)[][] };
    max_delq_codes: { code: number; n: number; bad_rate: number }[];
  };
  processing_preview: {
    columns_preview: string[];
    raw: Record<string, unknown>[];
    special_indicators: Record<string, unknown>[];
    bucketed: Record<string, unknown>[];
    woe_encoded: Record<string, unknown>[];
  };
  leakage_comparison?: {
    feature: string;
    cutoff_score: number;
    clean: {
      label: string;
      fit_rows: number;
      n_selected_features: number;
      ere_buckets: string[];
      ere_woes: number[];
      ere_iv: number;
      test_auc: number;
      test_ks: number;
      test_approval_rate: number;
      test_approved_cnt: number;
      test_expected_profit_per_app_usd: number;
      test_realized_profit_per_app_usd: number;
    };
    leaked: {
      label: string;
      fit_rows: number;
      n_selected_features: number;
      ere_buckets: string[];
      ere_woes: number[];
      ere_iv: number;
      test_auc: number;
      test_ks: number;
      test_approval_rate: number;
      test_approved_cnt: number;
      test_expected_profit_per_app_usd: number;
      test_realized_profit_per_app_usd: number;
    };
  } | null;
  sql_analytics: {
    queries_text: Record<string, string>;
    results: Record<string, Record<string, unknown>[]>;
  };
  hypothesis_tests: Record<string, unknown>[];
  governance: {
    score_psi: { psi: number; status: string };
    feature_psi: { feature: string; psi: number; status: string }[];
    feature_sensitivity: Record<string, unknown>[];
    fairness_audit: {
      protected_attributes_found: string[];
      fairness_scope_note: string;
      segment_parity_table: Record<string, unknown>[];
      thin_vs_standard_approval_ratio: number | null;
    };
    quality_gates: { gate: string; actual: unknown; threshold: string; passed: boolean }[];
    audit_discrepancies: {
      location: string;
      severity: string;
      prose_claim: string;
      verified_output: string;
      explanation: string;
    }[];
  };
}

export interface ModelingBundle {
  data_source: DataSourceTag;
  meta: OverviewBundle["meta"];
  feature_selection: {
    selected_features: string[];
    pruned_suppressors: string[];
    table: { feature: string; iv: number; status: string; reason: string }[];
  };
  diagnostics: {
    vif: { feature: string; vif: number; status: string; r2_aux: number; vif_reference: number }[];
    logit_summary: Record<string, unknown>;
    logit_coef_table: Record<string, unknown>[];
    mle_equivalence: {
      max_coef_diff: number;
      max_se_diff: number;
      nr_iterations: number;
      nr_converged: boolean;
    };
    cv_folds: Record<string, unknown>[];
    cv_stability: Record<string, unknown>[];
    permutation_importance: { feature: string; auc_drop_mean: number; auc_drop_std: number }[];
    ablation: Record<string, unknown>[];
    learning_curve: Record<string, unknown>[];
  };
  benchmark: {
    metrics_table: Record<string, unknown>[];
    paired_tests: Record<string, unknown>[];
    bootstrap_ci: Record<string, unknown>[];
    roc_curves: Record<string, { fpr: number[]; tpr: number[]; auc: number }>;
    pr_curves: Record<string, { recall: number[]; precision: number[]; ap: number }>;
  };
}

export interface ScorecardXaiBundle {
  data_source: DataSourceTag;
  meta: OverviewBundle["meta"];
  scorecard: {
    points_table: Record<string, unknown>[];
    bucket_tables: Record<string, Record<string, unknown>[]>;
    prebucket_tables: Record<string, Record<string, unknown>[]>;
    rounding_val: Record<string, number>;
    rounding_test: Record<string, number>;
    preset_applicants: {
      label: string;
      test_row_index: number;
      actual_default: number;
      features: Record<string, number>;
    }[];
    score_dist_train: number[];
    score_dist_test: number[];
  };
  calibration_decisioning: {
    calibrators: Record<string, unknown>[];
    murphy_brier: Record<string, number>;
    decile_calibration: Record<string, unknown>[];
    risk_grades_ci: Record<string, unknown>[];
    val_cutoff_info: Record<string, unknown>;
    cost_cutoff_test: Record<string, unknown>[];
    cutoff_table_test: Record<string, unknown>[];
    economic_comparison: Record<string, unknown>[];
    champion_continuous_pdo_reference?: Record<string, unknown>;
    prior_correction: Record<string, unknown>[];
    business_sensitivity: Record<string, unknown>[];
  };
  explainability: {
    shap_audit: Record<string, unknown>;
    scorecard_shap_summary: { feature: string; mean_abs_shap: number; mean_shap: number }[];
    tree_shap_summary: { feature: string; mean_abs_shap: number; mean_shap: number }[];
    beeswarm_scorecard: {
      features: string[];
      shap_values: Record<string, number[]>;
      woe_values: Record<string, number[]>;
    };
    beeswarm_tree: {
      features: string[];
      shap_values: Record<string, number[]>;
      raw_values: Record<string, number[]>;
    };
    pdp_ice: Record<
      string,
      {
        champion: { feature: string; grid: number[]; pdp: number[]; ice: number[][] };
        challenger: { feature: string; grid: number[]; pdp: number[]; ice: number[][] };
      }
    >;
    local_cases_summary: Record<string, unknown>[];
    local_case_details: {
      test_row_index: number;
      case_archetype: string;
      credit_score: number | null;
      pd: number | null;
      risk_grade: string | null;
      risk_grade_decision: string | null;
      cutoff_decision: string;
      active_cutoff: number;
      actual_default: number;
      top_reason_codes: string;
      raw_features: Record<string, number>;
      feature_points: Record<string, number>;
      base_log_odds: number;
      shap_contributions: {
        feature: string;
        raw_value: number;
        woe_value: number;
        points: number;
        shap_log_odds: number;
      }[];
    }[];
  };
}
