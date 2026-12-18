"""Build the verified artifact cache from real `credit_scorecard` and `skorecard` executions.

Strictly obeys anti-leakage discipline:
- All EDA, hypothesis testing, binning, WoE/IV, feature selection, and CV tuning run strictly on X_train.
- Post-hoc calibrators and profit-maximizing cutoff policy are selected strictly on X_val.
- X_test is used solely as a regression evaluation benchmark.
"""

from __future__ import annotations

import argparse
import json
import pickle
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import shap
import yaml
from sklearn.metrics import precision_recall_curve, roc_curve

from credit_scorecard.data import build_specials_dict, load_dataset, split_dataset, summarize_data_quality
from credit_scorecard.decisioning import (
    audit_fairness_and_segment_parity,
    compare_models_economic_value,
    compare_pd_calibrators,
    cost_sensitive_cutoff_analysis,
    evaluate_pd_prior_correction_scenarios,
    run_business_parameter_sensitivity,
    run_feature_sensitivity_testing,
    select_optimal_cutoff_on_val,
    validate_risk_grades_with_ci,
)
from credit_scorecard.explainability import (
    build_local_case_studies,
    compute_champion_vs_challenger_pdp_ice,
    compute_scorecard_shap_summary,
    compute_tree_shap_summary,
    verify_shap_additivity,
)
from credit_scorecard.math_reference import (
    calibration_metrics_reference,
    logistic_regression_mle_reference,
    vif_reference,
)
from credit_scorecard.metrics import (
    compute_calibration_table,
    compute_classification_metrics,
    compute_cutoff_table,
    compute_psi_score,
    psi_status,
)
from credit_scorecard.modeling import (
    SpecialCodeIndicatorTransformer,
    compute_learning_curve_table,
    compute_permutation_importance_table,
    run_ablation_study,
    train_baseline_logistic,
    train_champion_scorecard,
    train_nonneg_constrained_woe_lr,
    tune_and_train_lightgbm,
    tune_and_train_xgboost,
    tune_regularized_logistic,
)
from credit_scorecard.sql_analytics import parse_named_sql_queries, run_credit_risk_sql_suite
from credit_scorecard.statistics import (
    bootstrap_metric_cis,
    compare_models_statistically,
    compute_vif_table,
    fit_statsmodels_logit_diagnostics,
    repeated_cv_scorecard_stability,
    univariate_hypothesis_tests,
)
from skorecard.reporting import psi as compute_feature_psi

REPO_ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = Path(__file__).resolve().parent / ".cache"
BUNDLE_PATH = CACHE_DIR / "lab_bundle.json"
RUNTIME_PATH = CACHE_DIR / "runtime_models.pkl"

FEATURE_METADATA: dict[str, dict[str, str]] = {
    "ExternalRiskEstimate": {
        "domain_group": "External Bureau Score",
        "vi_name": "Điểm rủi ro tổng hợp từ Bureau",
        "vi_meaning": "Chỉ số tổng hợp đánh giá rủi ro tín dụng từ tổ chức thông tin tín dụng bên ngoài (giá trị hợp lệ 33–94, càng cao càng an toàn).",
        "risk_direction": "higher_safer",
    },
    "MSinceOldestTradeOpen": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số tháng từ tài khoản tín dụng lâu đời nhất",
        "vi_meaning": "Độ tuổi của lịch sử tín dụng (tính bằng tháng). Lịch sử càng dài phản ánh mức độ từng trải và ổn định tín dụng cao hơn.",
        "risk_direction": "higher_safer",
    },
    "MSinceMostRecentTradeOpen": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số tháng từ lần mở tài khoản gần nhất",
        "vi_meaning": "Khoảng thời gian kể từ lần mở mới gần nhất. Quá gần (số tháng nhỏ) có thể phản ánh nhu cầu vay gấp.",
        "risk_direction": "higher_safer",
    },
    "AverageMInFile": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Tuổi trung bình các tài khoản trong hồ sơ (tháng)",
        "vi_meaning": "Tuổi đời trung bình của toàn bộ các khoản vay/thẻ tín dụng trong báo cáo tín dụng.",
        "risk_direction": "higher_safer",
    },
    "NumSatisfactoryTrades": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số tài khoản thanh toán tốt",
        "vi_meaning": "Tổng số khoản vay/thẻ được ghi nhận thanh toán đúng hạn, không vi phạm.",
        "risk_direction": "higher_safer",
    },
    "NumTrades60Ever2DerogPubRec": {
        "domain_group": "Delinquency History",
        "vi_name": "Số tài khoản từng quá hạn 60+ ngày / nợ xấu công khai",
        "vi_meaning": "Số lần khách hàng từng trễ hạn từ 60 ngày trở lên hoặc có ghi nhận pháp lý bất lợi.",
        "risk_direction": "higher_riskier",
    },
    "NumTrades90Ever2DerogPubRec": {
        "domain_group": "Delinquency History",
        "vi_name": "Số tài khoản từng quá hạn 90+ ngày / nợ xấu công khai",
        "vi_meaning": "Số lần khách hàng từng trễ hạn nặng từ 90 ngày trở lên (mức nghiêm trọng).",
        "risk_direction": "higher_riskier",
    },
    "PercentTradesNeverDelq": {
        "domain_group": "Delinquency History",
        "vi_name": "Tỷ lệ (%) tài khoản chưa từng quá hạn",
        "vi_meaning": "Phần trăm tài khoản giữ lịch sử sạch hoàn toàn không trả chậm (100% là sạch tuyệt đối).",
        "risk_direction": "higher_safer",
    },
    "MSinceMostRecentDelq": {
        "domain_group": "Delinquency History",
        "vi_name": "Số tháng kể từ lần quá hạn gần nhất",
        "vi_meaning": "Nếu từng quá hạn, cho biết lần gần nhất cách đây bao lâu (càng xa hiện tại càng đỡ rủi ro). Mã -7 nghĩa là chưa từng quá hạn.",
        "risk_direction": "higher_safer",
    },
    "MaxDelq2PublicRecLast12M": {
        "domain_group": "Delinquency History",
        "vi_name": "Mức quá hạn tệ nhất trong 12 tháng qua (mã thứ bậc)",
        "vi_meaning": "Mã thứ bậc 0–7 (0: xấu nhất/phá sản, 7: hiện tại không quá hạn) và mã 9 = không rõ tình trạng quá hạn (không phải số > 7).",
        "risk_direction": "ordinal_code",
    },
    "NumTotalTrades": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Tổng số tài khoản tín dụng từng có",
        "vi_meaning": "Tổng số tài khoản tín dụng đã mở từ trước đến nay (bao gồm cả đã đóng và đang mở).",
        "risk_direction": "higher_safer",
    },
    "NumTradesOpeninLast12M": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số tài khoản mở mới trong 12 tháng",
        "vi_meaning": "Số lượng thẻ hoặc khoản vay mở mới trong 1 năm gần nhất; mở dồn dập thường tăng rủi ro.",
        "risk_direction": "higher_riskier",
    },
    "PercentInstallTrades": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Tỷ lệ (%) khoản vay trả góp",
        "vi_meaning": "Tỷ trọng các khoản vay trả góp định kỳ (nhà, xe, tiêu dùng trả góp) trên tổng số tài khoản.",
        "risk_direction": "higher_riskier",
    },
    "MSinceMostRecentInqexcl7days": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số tháng từ lần hỏi tin tín dụng gần nhất (trừ 7 ngày)",
        "vi_meaning": "Thời gian kể từ lần gần nhất một tổ chức tài chính tra cứu hồ sơ vay. Mới tra cứu (0 tháng) thường gắn với nhu cầu vay cấp bách; -7 là chưa từng tra cứu.",
        "risk_direction": "higher_safer",
    },
    "NumInqLast6M": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số lượt hỏi tin tín dụng trong 6 tháng",
        "vi_meaning": "Tổng số lần nộp hồ sơ bị tra cứu CIC/Bureau trong 6 tháng gần đây.",
        "risk_direction": "higher_riskier",
    },
    "NumInqLast6Mexcl7days": {
        "domain_group": "Credit Depth & Inquiries",
        "vi_name": "Số lượt hỏi tin 6 tháng (trừ 7 ngày gần nhất)",
        "vi_meaning": "Giống NumInqLast6M nhưng loại trừ 7 ngày cuối để tránh gộp nhiều lần hỏi khi khách đang so sánh lãi suất cùng lúc.",
        "risk_direction": "higher_riskier",
    },
    "NetFractionRevolvingBurden": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Tỷ lệ sử dụng hạn mức tín dụng tuần hoàn (%)",
        "vi_meaning": "Dư nợ thẻ tín dụng / hạn mức thẻ được cấp (%). Đây là chỉ báo áp lực thanh khoản ngắn hạn cực mạnh.",
        "risk_direction": "higher_riskier",
    },
    "NetFractionInstallBurden": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Tỷ lệ dư nợ gốc còn lại trên khoản vay trả góp (%)",
        "vi_meaning": "Số dư nợ hiện tại chia cho số tiền giải ngân ban đầu của các khoản vay trả góp.",
        "risk_direction": "higher_riskier",
    },
    "NumRevolvingTradesWBalance": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Số tài khoản tuần hoàn đang còn dư nợ",
        "vi_meaning": "Số lượng thẻ tín dụng hoặc hạn mức quay vòng hiện đang phát sinh dư nợ.",
        "risk_direction": "higher_riskier",
    },
    "NumInstallTradesWBalance": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Số khoản vay trả góp đang còn dư nợ",
        "vi_meaning": "Số hợp đồng vay trả góp hiện vẫn đang phải trả hàng tháng.",
        "risk_direction": "higher_riskier",
    },
    "NumBank2NatlTradesWHighUtilization": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Số thẻ ngân hàng/quốc gia dùng kịch hạn mức",
        "vi_meaning": "Số lượng thẻ tín dụng do ngân hàng phát hành có tỷ lệ sử dụng hạn mức cao.",
        "risk_direction": "higher_riskier",
    },
    "PercentTradesWBalance": {
        "domain_group": "Utilization & Balances",
        "vi_name": "Tỷ lệ (%) tài khoản đang còn dư nợ",
        "vi_meaning": "Phần trăm các tài khoản đang mở mà hiện có số dư nợ dương.",
        "risk_direction": "higher_riskier",
    },
}


def _clean_json(obj: Any) -> Any:
    """Convert NumPy / Pandas types into JSON-safe native Python structures."""
    if isinstance(obj, dict):
        return {str(k): _clean_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean_json(v) for v in obj]
    if isinstance(obj, pd.DataFrame):
        return [_clean_json(row) for row in obj.to_dict(orient="records")]
    if isinstance(obj, pd.Series):
        return _clean_json(obj.tolist())
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        val = float(obj)
        if np.isnan(val) or np.isinf(val):
            return None
        return val
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, np.ndarray):
        return _clean_json(obj.tolist())
    if pd.isna(obj):
        return None
    return obj


def _downsample_curve(x: np.ndarray, y: np.ndarray, max_pts: int = 120) -> tuple[list[float], list[float]]:
    if len(x) <= max_pts:
        return [round(float(v), 4) for v in x], [round(float(v), 4) for v in y]
    idx = np.linspace(0, len(x) - 1, max_pts, dtype=int)
    return [round(float(x[i]), 4) for i in idx], [round(float(y[i]), 4) for i in idx]


def _build_data_understanding(X_train: pd.DataFrame, y_train: pd.Series) -> dict[str, Any]:
    """Compute Train-only distributions, histograms, boxplots, special rates, and correlation matrix."""
    specials_set = {-9, -8, -7}
    dictionary_rows = []
    feature_distributions: dict[str, Any] = {}

    for col in X_train.columns:
        s = X_train[col]
        valid_mask = ~s.isin(specials_set) & s.notna()
        valid_s = s[valid_mask].astype(float)
        good_s = s[valid_mask & (y_train == 0)].astype(float)
        bad_s = s[valid_mask & (y_train == 1)].astype(float)

        meta = FEATURE_METADATA.get(
            col,
            {"domain_group": "Other", "vi_name": col, "vi_meaning": "", "risk_direction": "unknown"},
        )
        neg9 = int((s == -9).sum())
        neg8 = int((s == -8).sum())
        neg7 = int((s == -7).sum())

        row_info = {
            "feature": col,
            **meta,
            "valid_n": int(valid_mask.sum()),
            "neg9_cnt": neg9,
            "neg8_cnt": neg8,
            "neg7_cnt": neg7,
            "valid_min": round(float(valid_s.min()), 2) if len(valid_s) else None,
            "valid_median": round(float(valid_s.median()), 2) if len(valid_s) else None,
            "valid_max": round(float(valid_s.max()), 2) if len(valid_s) else None,
            "valid_mean": round(float(valid_s.mean()), 2) if len(valid_s) else None,
            "valid_std": round(float(valid_s.std(ddof=1)), 2) if len(valid_s) > 1 else None,
            "good_median": round(float(good_s.median()), 2) if len(good_s) else None,
            "bad_median": round(float(bad_s.median()), 2) if len(bad_s) else None,
        }
        dictionary_rows.append(row_info)

        # Histogram (12 bins on valid range)
        if len(valid_s) > 0:
            lo, hi = float(valid_s.min()), float(valid_s.max())
            if lo == hi:
                hi = lo + 1.0
            edges = np.linspace(lo, hi, 13)
            g_cnt, _ = np.histogram(good_s.to_numpy(), bins=edges)
            b_cnt, _ = np.histogram(bad_s.to_numpy(), bins=edges)
            tot_cnt = g_cnt + b_cnt
            bad_rates = [round(float(b / t), 4) if t > 0 else None for b, t in zip(b_cnt, tot_cnt)]
            labels = [f"[{edges[i]:.1f}, {edges[i + 1]:.1f})" for i in range(len(edges) - 1)]

            def _box(arr: pd.Series) -> dict[str, float]:
                q = np.quantile(arr.to_numpy(), [0.0, 0.25, 0.5, 0.75, 1.0])
                return {
                    "min": round(float(q[0]), 2),
                    "q25": round(float(q[1]), 2),
                    "median": round(float(q[2]), 2),
                    "q75": round(float(q[3]), 2),
                    "max": round(float(q[4]), 2),
                    "mean": round(float(arr.mean()), 2),
                }

            feature_distributions[col] = {
                "bin_labels": labels,
                "good_counts": [int(v) for v in g_cnt],
                "bad_counts": [int(v) for v in b_cnt],
                "bad_rates": bad_rates,
                "good_box": _box(good_s) if len(good_s) else None,
                "bad_box": _box(bad_s) if len(bad_s) else None,
                "special_breakdown": [
                    {
                        "code": code,
                        "count": int((s == code).sum()),
                        "bad_rate": round(float(y_train[s == code].mean()), 4) if (s == code).any() else None,
                    }
                    for code in (-9, -8, -7)
                    if (s == code).any()
                ],
            }

    # Pairwise Pearson correlation matrix on non-special values (Train only)
    X_valid = X_train.replace([-9, -8, -7], np.nan)
    corr = X_valid.corr().round(3)

    # MaxDelq2PublicRecLast12M ordinal breakdown
    max_delq_tbl = (
        pd.DataFrame({"code": X_train["MaxDelq2PublicRecLast12M"], "y": y_train})
        .groupby("code", as_index=False)
        .agg(n=("y", "count"), bad_rate=("y", "mean"))
        .sort_values("code")
    )
    max_delq_tbl["bad_rate"] = max_delq_tbl["bad_rate"].round(4)

    return {
        "data_dictionary": dictionary_rows,
        "feature_distributions": feature_distributions,
        "correlation_matrix": {
            "columns": list(corr.columns),
            "values": corr.values.tolist(),
        },
        "max_delq_codes": max_delq_tbl,
    }


def build_and_save_cache(config_path: str | Path = REPO_ROOT / "configs" / "scorecard_config.yaml") -> dict[str, Any]:
    """Execute real pipeline computations and persist cache files."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cfg_path = Path(config_path)
    with cfg_path.open("r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    ds_cfg = config["dataset"]
    data_path = REPO_ROOT / ds_cfg["path"]
    X, y = load_dataset(data_path, ds_cfg["target_col"], invert_target=bool(ds_cfg.get("invert_target", False)))
    dq_full = summarize_data_quality(X, y, ds_cfg.get("special_codes"))
    dq_full["ere_neg9_rows"] = int((X["ExternalRiskEstimate"] == -9).sum())

    split_cfg = config["split"]
    rs = int(split_cfg.get("random_state", 42))
    split = split_dataset(
        X,
        y,
        val_size=float(split_cfg.get("val_size", 0.20)),
        test_size=float(split_cfg.get("test_size", 0.20)),
        random_state=rs,
    )
    dq_train = summarize_data_quality(split.X_train, split.y_train, ds_cfg.get("special_codes"))
    dq_train["ere_neg9_rows"] = int((split.X_train["ExternalRiskEstimate"] == -9).sum())
    dq_val = summarize_data_quality(split.X_val, split.y_val, ds_cfg.get("special_codes"))
    dq_val["ere_neg9_rows"] = int((split.X_val["ExternalRiskEstimate"] == -9).sum())
    dq_test = summarize_data_quality(split.X_test, split.y_test, ds_cfg.get("special_codes"))
    dq_test["ere_neg9_rows"] = int((split.X_test["ExternalRiskEstimate"] == -9).sum())
    specials = build_specials_dict(split.X_train, ds_cfg.get("special_codes"))
    flat_specials = [v for vals in (ds_cfg.get("special_codes") or {}).values() for v in vals]

    # Data understanding & SQL analytics (strictly on X_train)
    data_understanding = _build_data_understanding(split.X_train, split.y_train)
    sql_path = REPO_ROOT / "sql" / "credit_risk_analytics.sql"
    sql_queries_text = parse_named_sql_queries(sql_path)
    sql_results = run_credit_risk_sql_suite(split.X_train, split.y_train, sql_path)
    ht_df = univariate_hypothesis_tests(split.X_train, split.y_train, special_values=flat_specials)

    # Train all 6 models strictly on X_train
    tuning_cfg = config.get("tuning", {})
    n_trials = int(tuning_cfg.get("optuna_trials", 15))
    cv_splits = int(tuning_cfg.get("cv_splits", 5))
    n_bootstrap = int(tuning_cfg.get("bootstrap_resamples", 2000))

    raw_l2_lr = train_baseline_logistic(
        split.X_train, split.y_train, special_values=flat_specials, penalty="l2", C=1.0, random_state=rs
    )
    l1_lr, best_l1_c, best_l1_cv_auc = tune_regularized_logistic(
        split.X_train, split.y_train, penalty="l1", special_values=flat_specials, cv_splits=cv_splits, random_state=rs
    )
    champion = train_champion_scorecard(split.X_train, split.y_train, specials, config, prune_suppressors=True)
    nonneg_woe = train_nonneg_constrained_woe_lr(split.X_train, split.y_train, specials, config)
    challenger_xgb, best_xgb_params, best_xgb_cv_auc = tune_and_train_xgboost(
        split.X_train, split.y_train, n_trials=n_trials, cv_splits=cv_splits, random_state=rs
    )
    challenger_lgb, best_lgb_params, best_lgb_cv_auc = tune_and_train_lightgbm(
        split.X_train, split.y_train, n_trials=n_trials, cv_splits=cv_splits, random_state=rs
    )

    # Data Processing before/after showcase (8 diverse rows from X_train)
    idx_neg9 = split.X_train.index[(split.X_train == -9).all(axis=1)].tolist()[:1]
    idx_neg7 = split.X_train.index[split.X_train["MSinceMostRecentDelq"] == -7].tolist()[:2]
    idx_norm = split.X_train.index[(split.X_train["ExternalRiskEstimate"] > 0) & (split.X_train["MSinceMostRecentDelq"] >= 0)].tolist()[:3]
    sample_idx = idx_neg9 + idx_neg7 + idx_norm
    X_proc_sample = split.X_train.loc[sample_idx].copy()
    spec_tr = SpecialCodeIndicatorTransformer(special_values=tuple(flat_specials)).fit(split.X_train)
    X_proc_spec = spec_tr.transform(X_proc_sample)
    X_proc_buckets = champion.model.bucket_transform(X_proc_sample[champion.selected_features])
    X_proc_woe = champion.woe_transform(X_proc_sample).round(4)

    processing_preview = {
        "columns_preview": champion.selected_features[:6],
        "raw": X_proc_sample[champion.selected_features[:6]].assign(target_default=split.y_train.loc[sample_idx].values),
        "special_indicators": X_proc_spec[
            [c for c in X_proc_spec.columns if c.startswith("ExternalRiskEstimate") or c.startswith("MSinceMostRecentDelq")][:6]
        ],
        "bucketed": X_proc_buckets[champion.selected_features[:6]],
        "woe_encoded": X_proc_woe[champion.selected_features[:6]],
    }

    # 6-model predictions across splits
    models_preds = {
        "Baseline Raw LR (L2 + Specials)": (
            raw_l2_lr.predict_proba(split.X_train)[:, 1],
            raw_l2_lr.predict_proba(split.X_val)[:, 1],
            raw_l2_lr.predict_proba(split.X_test)[:, 1],
        ),
        "Raw LR (L1 CV + Specials)": (
            l1_lr.predict_proba(split.X_train)[:, 1],
            l1_lr.predict_proba(split.X_val)[:, 1],
            l1_lr.predict_proba(split.X_test)[:, 1],
        ),
        "Champion WoE Scorecard (Pruned)": (
            champion.predict_proba(split.X_train),
            champion.predict_proba(split.X_val),
            champion.predict_proba(split.X_test),
        ),
        "WoE LR (Non-Negative Constrained)": (
            nonneg_woe.predict_proba(split.X_train)[:, 1],
            nonneg_woe.predict_proba(split.X_val)[:, 1],
            nonneg_woe.predict_proba(split.X_test)[:, 1],
        ),
        "Challenger XGBoost (Optuna CV)": (
            challenger_xgb.predict_proba(split.X_train)[:, 1],
            challenger_xgb.predict_proba(split.X_val)[:, 1],
            challenger_xgb.predict_proba(split.X_test)[:, 1],
        ),
        "Challenger LightGBM (Optuna CV)": (
            challenger_lgb.predict_proba(split.X_train)[:, 1],
            challenger_lgb.predict_proba(split.X_val)[:, 1],
            challenger_lgb.predict_proba(split.X_test)[:, 1],
        ),
    }

    benchmark_rows = []
    roc_curves: dict[str, Any] = {}
    pr_curves: dict[str, Any] = {}
    for name, (p_tr, p_va, p_te) in models_preds.items():
        m_tr = compute_classification_metrics(split.y_train, p_tr)
        m_va = compute_classification_metrics(split.y_val, p_va)
        m_te = compute_classification_metrics(split.y_test, p_te)
        gap = round(m_tr["roc_auc"] - m_te["roc_auc"], 4)
        for split_label, m in [("Train", m_tr), ("Validation", m_va), ("Test", m_te)]:
            benchmark_rows.append(
                {"model": name, "split": split_label, **m, "overfit_gap_auc": gap if split_label == "Test" else None}
            )
        fpr, tpr, _ = roc_curve(split.y_test, p_te)
        fx, tx = _downsample_curve(fpr, tpr)
        roc_curves[name] = {"fpr": fx, "tpr": tx, "auc": m_te["roc_auc"]}
        prec, rec, _ = precision_recall_curve(split.y_test, p_te)
        rx, px = _downsample_curve(rec[::-1], prec[::-1])
        pr_curves[name] = {"recall": rx, "precision": px, "ap": m_te["average_precision"]}

    champ_prob_val = models_preds["Champion WoE Scorecard (Pruned)"][1]
    champ_prob_test = models_preds["Champion WoE Scorecard (Pruned)"][2]
    champ_scores_train = champion.score(split.X_train)
    champ_scores_val = champion.score(split.X_val)
    champ_scores_test = champion.score(split.X_test)

    # Diagnostics, statistical inference, stability, ablation, learning curves
    X_train_woe = champion.woe_transform(split.X_train)
    vif_sm = compute_vif_table(X_train_woe)
    vif_ref = vif_reference(X_train_woe).rename(columns={"vif": "vif_reference"})
    vif_merged = vif_sm.merge(vif_ref, on="feature")

    logit_diag = fit_statsmodels_logit_diagnostics(X_train_woe, split.y_train)
    nr_ref = logistic_regression_mle_reference(X_train_woe, split.y_train)
    mle_equivalence = {
        "max_coef_diff": float(np.max(np.abs(nr_ref["beta"] - logit_diag["coef_table"]["coef"].to_numpy()))),
        "max_se_diff": float(np.max(np.abs(nr_ref["std_err"] - logit_diag["coef_table"]["std_err"].to_numpy()))),
        "nr_iterations": int(nr_ref["n_iter"]),
        "nr_converged": bool(nr_ref["converged"]),
    }

    bootstrap_ci_df = bootstrap_metric_cis(split.y_test, champ_prob_test, n_bootstrap=n_bootstrap, random_state=rs)
    paired_tests_df = compare_models_statistically(
        split.y_test,
        champ_prob_test,
        {k: v[2] for k, v in models_preds.items() if k != "Champion WoE Scorecard (Pruned)"},
        n_bootstrap=n_bootstrap,
        random_state=rs,
    )
    cv_folds_df, cv_stability_df = repeated_cv_scorecard_stability(
        split.X_train, split.y_train, ds_cfg.get("special_codes"), config, n_splits=5, n_repeats=2, random_state=rs
    )
    perm_df = compute_permutation_importance_table(
        champion.model, split.X_val[champion.selected_features], split.y_val, n_repeats=10, random_state=rs
    )
    ablation_df = run_ablation_study(split.X_train, split.y_train, split.X_val, split.y_val, specials, config)
    learning_curve_df = compute_learning_curve_table(
        split.X_train, split.y_train, split.X_val, split.y_val, ds_cfg.get("special_codes"), config
    )

    # Scorecard points, bucket tables, rounding audit, and test applicant presets
    scorecard_points_df = champion.scorecard_points.get_scorecard_points().copy()
    bucket_tables = {}
    prebucket_tables = {}
    for feat in champion.selected_features:
        bucket_tables[feat] = champion.model.bucket_table(feat)
        prebucket_tables[feat] = champion.model.prebucket_table(feat)

    rounding_val = champion.rounding_error_summary(split.X_val)
    rounding_test = champion.rounding_error_summary(split.X_test)

    # Calibration & Decisioning
    biz_cfg = config.get("business", {})
    ead = float(biz_cfg.get("ead_usd", 10_000.0))
    lgd = float(biz_cfg.get("lgd", 0.45))
    margin = float(biz_cfg.get("profit_margin_good", 0.12))

    calibrator_df, _ = compare_pd_calibrators(split.y_val, champ_prob_val, split.y_test, champ_prob_test)
    murphy_brier = calibration_metrics_reference(split.y_test, champ_prob_test)
    calibration_df = compute_calibration_table(split.y_test, champ_prob_test, champ_scores_test)
    risk_grade_ci_df = validate_risk_grades_with_ci(champion, split.X_test, split.y_test)

    val_cutoff_info = select_optimal_cutoff_on_val(
        split.y_val, champ_prob_val, champ_scores_val, ead=ead, lgd=lgd, profit_margin_good=margin
    )
    active_cutoff = float(val_cutoff_info["cutoff_score"])
    cost_cutoff_test_df = cost_sensitive_cutoff_analysis(
        split.y_test, champ_prob_test, champ_scores_test, ead=ead, lgd=lgd, profit_margin_good=margin
    )
    cutoff_table_df = compute_cutoff_table(split.y_test, champ_scores_test)
    economic_comparison_df = compare_models_economic_value(
        split.y_val,
        split.y_test,
        {k: (v[1], v[2]) for k, v in models_preds.items()},
        ead=ead,
        lgd=lgd,
        profit_margin_good=margin,
        pdo=champion.pdo,
        ref_score=champion.ref_score,
        ref_odds=champion.ref_odds,
    )
    economic_comparison_df["score_convention"] = "Continuous PDO"
    champ_cont_row = economic_comparison_df.loc[
        economic_comparison_df["model"] == "Champion WoE Scorecard (Pruned)"
    ].iloc[0].to_dict()
    champ_cont_row["test_approved_cnt"] = int(round(champ_cont_row["test_approval_rate"] * len(split.y_test)))

    # Align Champion row in economic_comparison with production Integer Scorecard Score
    # so economic_comparison, cost_cutoff_test, and live simulate_policy match identically.
    champ_int_policy_row = cost_cutoff_test_df.loc[cost_cutoff_test_df["policy"] == val_cutoff_info["policy"]].iloc[0]
    champ_mask = economic_comparison_df["model"] == "Champion WoE Scorecard (Pruned)"
    economic_comparison_df.loc[champ_mask, "score_convention"] = "Integer Scorecard"
    economic_comparison_df.loc[champ_mask, "test_approval_rate"] = float(champ_int_policy_row["approval_rate"])
    economic_comparison_df.loc[champ_mask, "test_approved_bad_rate"] = float(champ_int_policy_row["approved_bad_rate"])
    economic_comparison_df.loc[champ_mask, "test_el_per_approved_usd"] = float(champ_int_policy_row["el_per_approved_usd"])
    economic_comparison_df.loc[champ_mask, "test_expected_profit_per_app_usd"] = float(
        champ_int_policy_row["expected_profit_per_app_usd"]
    )
    economic_comparison_df.loc[champ_mask, "test_realized_profit_per_app_usd"] = float(
        champ_int_policy_row["realized_profit_per_app_usd"]
    )
    economic_comparison_df["test_approved_cnt"] = (
        economic_comparison_df["test_approval_rate"] * len(split.y_test)
    ).round().astype(int)

    # Real parallel Data Leakage comparison (Train-fit vs All-10k-fit on FICO HELOC)
    leaked_specials = build_specials_dict(X, ds_cfg.get("special_codes"))
    leaked_champ = train_champion_scorecard(X, y, leaked_specials, config, prune_suppressors=True)
    leaked_prob_test = leaked_champ.predict_proba(split.X_test)
    leaked_scores_test = leaked_champ.score(split.X_test)
    leaked_test_metrics = compute_classification_metrics(split.y_test, leaked_prob_test)
    leaked_cutoff_df = cost_sensitive_cutoff_analysis(
        split.y_test, leaked_prob_test, leaked_scores_test, cutoffs=[int(active_cutoff)], ead=ead, lgd=lgd, profit_margin_good=margin
    )
    leaked_cut_row = leaked_cutoff_df.loc[leaked_cutoff_df["policy"] == val_cutoff_info["policy"]].iloc[0]
    clean_ere_pts = scorecard_points_df[
        (scorecard_points_df["feature"] == "ExternalRiskEstimate") & (scorecard_points_df["bin_index"] >= 0)
    ]
    leaked_pts_df = leaked_champ.scorecard_points.get_scorecard_points()
    leaked_ere_pts = leaked_pts_df[
        (leaked_pts_df["feature"] == "ExternalRiskEstimate") & (leaked_pts_df["bin_index"] >= 0)
    ]
    clean_ere_iv = float(
        champion.feature_selection_table.loc[
            champion.feature_selection_table["feature"] == "ExternalRiskEstimate", "iv"
        ].iloc[0]
    )
    leaked_ere_iv = float(
        leaked_champ.feature_selection_table.loc[
            leaked_champ.feature_selection_table["feature"] == "ExternalRiskEstimate", "iv"
        ].iloc[0]
    )
    leakage_comparison = {
        "feature": "ExternalRiskEstimate",
        "cutoff_score": active_cutoff,
        "clean": {
            "label": "Pipeline Chuẩn (Chỉ Fit trên Train 6,000 → Transform Val/Test)",
            "fit_rows": int(len(split.X_train)),
            "n_selected_features": int(len(champion.selected_features)),
            "ere_buckets": clean_ere_pts["map"].astype(str).tolist(),
            "ere_woes": [round(float(v), 4) for v in clean_ere_pts["woe"].tolist()],
            "ere_iv": round(clean_ere_iv, 4),
            "test_auc": round(float(compute_classification_metrics(split.y_test, champ_prob_test)["roc_auc"]), 4),
            "test_ks": round(float(compute_classification_metrics(split.y_test, champ_prob_test)["ks"]), 4),
            "test_approval_rate": float(champ_int_policy_row["approval_rate"]),
            "test_approved_cnt": int(champ_int_policy_row["approved_cnt"]),
            "test_expected_profit_per_app_usd": float(champ_int_policy_row["expected_profit_per_app_usd"]),
            "test_realized_profit_per_app_usd": float(champ_int_policy_row["realized_profit_per_app_usd"]),
        },
        "leaked": {
            "label": "Pipeline Rò rỉ (Fit Binning/WoE/LR trên Toàn bộ 10,000 → Đánh giá Test)",
            "fit_rows": int(len(X)),
            "n_selected_features": int(len(leaked_champ.selected_features)),
            "ere_buckets": leaked_ere_pts["map"].astype(str).tolist(),
            "ere_woes": [round(float(v), 4) for v in leaked_ere_pts["woe"].tolist()],
            "ere_iv": round(leaked_ere_iv, 4),
            "test_auc": round(float(leaked_test_metrics["roc_auc"]), 4),
            "test_ks": round(float(leaked_test_metrics["ks"]), 4),
            "test_approval_rate": float(leaked_cut_row["approval_rate"]),
            "test_approved_cnt": int(leaked_cut_row["approved_cnt"]),
            "test_expected_profit_per_app_usd": float(leaked_cut_row["expected_profit_per_app_usd"]),
            "test_realized_profit_per_app_usd": float(leaked_cut_row["realized_profit_per_app_usd"]),
        },
    }
    prior_correction_df = evaluate_pd_prior_correction_scenarios(
        champ_prob_test, sample_prior=float(split.y_train.mean()), ead=ead, lgd=lgd, profit_margin_good=margin
    )
    biz_sensitivity_df = run_business_parameter_sensitivity(
        split.y_test, champ_prob_test, champ_scores_test, cutoff_score=active_cutoff, ead=ead
    )
    feature_sensitivity_df = run_feature_sensitivity_testing(
        champion, split.X_test, approval_cutoff=active_cutoff, ead=ead, base_lgd=lgd
    )
    fairness_audit = audit_fairness_and_segment_parity(
        champion, split.X_test, split.y_test, approval_cutoff=active_cutoff
    )

    # XAI (SHAP, PDP/ICE, local cases aligned with active_cutoff)
    shap_audit = verify_shap_additivity(champion, challenger_lgb, split.X_train, split.X_test)
    sc_shap_df, sc_shap_vals, sc_shap_X = compute_scorecard_shap_summary(
        champion, split.X_train, split.X_test, max_samples=250, random_state=rs
    )
    tree_shap_df, tree_shap_vals, tree_shap_X = compute_tree_shap_summary(
        challenger_lgb, split.X_test, max_samples=250, random_state=rs
    )

    # Beeswarm payload (250 test samples)
    beeswarm_scorecard = {
        "features": list(sc_shap_df["feature"]),
        "shap_values": {col: np.round(sc_shap_vals[:, i], 4).tolist() for i, col in enumerate(sc_shap_X.columns)},
        "woe_values": {col: np.round(sc_shap_X[col].to_numpy(), 4).tolist() for col in sc_shap_X.columns},
    }
    beeswarm_tree = {
        "features": list(tree_shap_df["feature"].head(13)),
        "shap_values": {
            col: np.round(tree_shap_vals[:, list(tree_shap_X.columns).index(col)], 4).tolist()
            for col in tree_shap_df["feature"].head(13)
        },
        "raw_values": {col: tree_shap_X[col].to_numpy().tolist() for col in tree_shap_df["feature"].head(13)},
    }

    pdp_features = [
        "ExternalRiskEstimate",
        "NetFractionRevolvingBurden",
        "MSinceMostRecentInqexcl7days",
        "PercentTradesNeverDelq",
    ]
    pdp_ice_data = {}
    for feat in pdp_features:
        both = compute_champion_vs_challenger_pdp_ice(
            champion, challenger_lgb, split.X_test, feat, grid_resolution=20, n_ice_samples=35, random_state=rs
        )
        # Keep only first 25 ICE curves for crisp chart readability & compact JSON
        for side in ("champion", "challenger"):
            both[side]["ice"] = both[side]["ice"][:25]
        pdp_ice_data[feat] = both

    # Local cases (Prime, Borderline, High-Risk) + Thin-File (-9) case with exact cutoff_decision & SHAP
    local_cases_df = build_local_case_studies(champion, split.X_test, split.y_test)
    all_details = champion.score_details(split.X_test)
    all_details["actual_default"] = split.y_test.values
    sorted_details = all_details.sort_values("credit_score")
    case_indices = [
        int(sorted_details.index[int(0.95 * len(sorted_details))]),
        int(sorted_details.index[int(0.55 * len(sorted_details))]),
        int(sorted_details.index[int(0.05 * len(sorted_details))]),
    ]
    thin_idx = split.X_test.index[split.X_test["ExternalRiskEstimate"] == -9].tolist()
    if thin_idx:
        case_indices.append(int(thin_idx[0]))

    lr_step = champion.model.pipeline_.named_steps["model"]
    lin_exp = shap.LinearExplainer(lr_step, X_train_woe)
    base_log_odds = float(np.asarray(lin_exp.expected_value).ravel()[0])

    local_case_details = []
    archetypes = [
        "Prime Approval (95th pct)",
        "Borderline Review (55th pct)",
        "High-Risk Decline (5th pct)",
        "Thin / No Bureau Record (-9)",
    ]
    for arch, r_idx in zip(archetypes, case_indices):
        row_df = split.X_test.loc[[r_idx]]
        det = champion.score_details(row_df).iloc[0].to_dict()
        feat_pts = champion.score_features(row_df).iloc[0].to_dict()
        row_woe = champion.woe_transform(row_df)
        shap_row = np.asarray(lin_exp.shap_values(row_woe), dtype=float)[0]
        score_val = int(det["credit_score"])
        local_case_details.append(
            {
                "test_row_index": r_idx,
                "case_archetype": arch,
                "credit_score": score_val,
                "pd": float(det["pd"]),
                "risk_grade": det["risk_grade"],
                "risk_grade_decision": det["decision"],
                "cutoff_decision": "Approve" if score_val >= active_cutoff else "Reject",
                "active_cutoff": active_cutoff,
                "actual_default": int(split.y_test.loc[r_idx]),
                "top_reason_codes": det["top_reason_codes"],
                "raw_features": row_df[champion.selected_features].iloc[0].to_dict(),
                "feature_points": feat_pts,
                "base_log_odds": round(base_log_odds, 6),
                "shap_contributions": [
                    {
                        "feature": col,
                        "raw_value": float(row_df[col].iloc[0]),
                        "woe_value": round(float(row_woe[col].iloc[0]), 4),
                        "points": int(feat_pts[col]),
                        "shap_log_odds": round(float(shap_row[i]), 5),
                    }
                    for i, col in enumerate(champion.selected_features)
                ],
            }
        )

    # 8 preset test applicants for Ch09 Scoring Lab
    preset_indices = case_indices + [
        int(sorted_details.index[int(0.82 * len(sorted_details))]),
        int(sorted_details.index[int(0.68 * len(sorted_details))]),
        int(sorted_details.index[int(0.35 * len(sorted_details))]),
        int(sorted_details.index[int(0.18 * len(sorted_details))]),
    ]
    preset_applicants = []
    for i, r_idx in enumerate(dict.fromkeys(preset_indices)):
        row_df = split.X_test.loc[[r_idx]]
        det = champion.score_details(row_df).iloc[0].to_dict()
        preset_applicants.append(
            {
                "label": f"Test #{r_idx} — Score {int(det['credit_score'])} (Grade {det['risk_grade']}, Actual={'Bad' if split.y_test.loc[r_idx] == 1 else 'Good'})",
                "test_row_index": r_idx,
                "actual_default": int(split.y_test.loc[r_idx]),
                "features": {c: float(row_df[c].iloc[0]) for c in champion.selected_features},
            }
        )

    # Governance: PSI & 5 Quality Gates
    score_psi = compute_psi_score(champ_scores_train, champ_scores_test)
    X_train_bins = champion.model.bucket_transform(split.X_train[champion.selected_features])
    X_test_bins = champion.model.bucket_transform(split.X_test[champion.selected_features])
    feat_psi_map = compute_feature_psi(X_train_bins, X_test_bins, digits=4)
    feature_psi_df = pd.DataFrame(
        [{"feature": k, "psi": v, "status": psi_status(v)} for k, v in feat_psi_map.items()]
    ).sort_values("psi", ascending=False)

    test_champ_metrics = compute_classification_metrics(split.y_test, champ_prob_test)
    gates_cfg = config.get("quality_gates", {})
    quality_gate_results = [
        {
            "gate": "Champion Test ROC-AUC",
            "actual": test_champ_metrics["roc_auc"],
            "threshold": f">= {float(gates_cfg.get('min_test_auc', 0.74))}",
            "passed": test_champ_metrics["roc_auc"] >= float(gates_cfg.get("min_test_auc", 0.74)),
        },
        {
            "gate": "Champion Test KS Statistic",
            "actual": test_champ_metrics["ks"],
            "threshold": f">= {float(gates_cfg.get('min_test_ks', 0.35))}",
            "passed": test_champ_metrics["ks"] >= float(gates_cfg.get("min_test_ks", 0.35)),
        },
        {
            "gate": "Master Scale Score PSI (Train vs Test)",
            "actual": score_psi["psi"],
            "threshold": f"< {float(gates_cfg.get('max_score_psi', 0.25))}",
            "passed": score_psi["psi"] < float(gates_cfg.get("max_score_psi", 0.25)),
        },
        {
            "gate": "Zero Negative WoE Coefficients (No Suppressors)",
            "actual": int((champion.model.coef_[0] < 0).sum()),
            "threshold": "== 0",
            "passed": bool((champion.model.coef_[0] >= 0).all()),
        },
        {
            "gate": "SHAP Additivity Exactness (Champion & Challenger)",
            "actual": bool(shap_audit["champion_additive_exact"] and shap_audit["challenger_additive_exact"]),
            "threshold": "== True",
            "passed": bool(shap_audit["champion_additive_exact"] and shap_audit["challenger_additive_exact"]),
        },
    ]

    audit_discrepancies = [
        {
            "location": "notebooks/01_eda_sql_and_statistics.ipynb (Cell 9 vs Cell 10)",
            "severity": "Documentation Prose Drift",
            "prose_claim": "ExternalRiskEstimate r = -0.57, KS = 0.45; NetFractionRevolvingBurden r = +0.43, KS = 0.34; PercentTradesNeverDelq r = -0.35, KS = 0.31",
            "verified_output": "ExternalRiskEstimate r = -0.5411, KS = 0.4184; NetFractionRevolvingBurden r = +0.4169, KS = 0.3261; PercentTradesNeverDelq r = -0.3155, KS = 0.2681",
            "explanation": "Văn bản tóm tắt ở Cell 10 chưa cập nhật khớp sau khi tính lại trên Train n=6000 (hoặc trích từ phiên bản trước khi tách special codes nhất quán).",
        },
        {
            "location": "notebooks/02_feature_engineering_and_scorecard.ipynb (Cell 7 vs Cell 8)",
            "severity": "Minor Rounding Wording",
            "prose_claim": "max absolute deviation < 3 pts",
            "verified_output": "Val max_abs_diff_pts = 3.0856 pts; Test max_abs_diff_pts = 2.90 pts (cả hai đều nằm trong cận lý thuyết ±6.5 pts)",
            "explanation": "Trên Test đúng là < 3 pts (2.90), nhưng trên Val thực tế là 3.0856 pts.",
        },
        {
            "location": "src/skorecard/metrics/metrics.py vs category_encoders.WOEEncoder & report.py",
            "severity": "Dual WoE Sign Convention",
            "prose_claim": "Cần thống nhất cách hiểu dấu WoE khi đọc code",
            "verified_output": "woe_1d() dùng ln(%Good / %Bad) nên tốt = dương; còn WOEEncoder, build_bucket_table() và woe_iv_reference() dùng ln(%Bad / %Good) nên xấu = dương.",
            "explanation": "IV = (%Bad - %Good) * ln(%Bad/%Good) bất biến với quy ước dấu, nhưng dấu hệ số Logistic Regression phụ thuộc vào quy ước nào được dùng (trong Skorecard dùng WOEEncoder nên hệ số mong đợi >= 0).",
        },
        {
            "location": "configs/scorecard_config.yaml vs Val-locked optimal cutoff",
            "severity": "Policy vs Grade Distinction",
            "prose_claim": "Grade B (610-639) ghi nhãn 'Approve' trong bảng Risk Grades, nhưng Val-optimal economic cutoff là Score >= 640",
            "verified_output": "Dưới kinh tế học mẫu 50% (EAD=$10k, LGD=45%, m=12%, PD*=21.05%), Grade B có observed_dr=27.63% > PD* nên cắt lợi nhuận tối đa ở Score >= 640 (Grade A). Nếu dùng prior thực tế 5%, PD* cho phép mở rộng sang Grade B.",
            "explanation": "Website tách bạch rõ cả 'Risk Grade Rule (A-E)' và 'Active Economic Cutoff Decision (Score >= 640)' để không gây nhầm lẫn.",
        },
    ]

    bundle = {
        "meta": {
            "project_version": "2.0.0",
            "dataset_name": "FICO HELOC (OpenML #45026)",
            "random_state": rs,
            "n_total": int(len(X)),
            "n_train": int(len(split.X_train)),
            "n_val": int(len(split.X_val)),
            "n_test": int(len(split.X_test)),
            "config": config,
            "active_cutoff": active_cutoff,
            "tuning_summary": {
                "l1_best_C": best_l1_c,
                "l1_cv_auc": best_l1_cv_auc,
                "xgb_best_params": best_xgb_params,
                "xgb_cv_auc": best_xgb_cv_auc,
                "lgb_best_params": best_lgb_params,
                "lgb_cv_auc": best_lgb_cv_auc,
            },
        },
        "data_quality": {
            "full": dq_full,
            "train": dq_train,
            "val": dq_val,
            "test": dq_test,
        },
        "data_understanding": data_understanding,
        "processing_preview": processing_preview,
        "leakage_comparison": leakage_comparison,
        "sql_analytics": {
            "queries_text": sql_queries_text,
            "results": sql_results,
        },
        "hypothesis_tests": ht_df,
        "feature_selection": {
            "selected_features": champion.selected_features,
            "pruned_suppressors": champion.pruned_suppressors,
            "table": champion.feature_selection_table,
        },
        "diagnostics": {
            "vif": vif_merged,
            "logit_summary": {k: v for k, v in logit_diag.items() if k != "coef_table"},
            "logit_coef_table": logit_diag["coef_table"],
            "mle_equivalence": mle_equivalence,
            "cv_folds": cv_folds_df,
            "cv_stability": cv_stability_df,
            "permutation_importance": perm_df,
            "ablation": ablation_df,
            "learning_curve": learning_curve_df,
        },
        "benchmark": {
            "metrics_table": benchmark_rows,
            "paired_tests": paired_tests_df,
            "bootstrap_ci": bootstrap_ci_df,
            "roc_curves": roc_curves,
            "pr_curves": pr_curves,
        },
        "scorecard": {
            "points_table": scorecard_points_df,
            "bucket_tables": bucket_tables,
            "prebucket_tables": prebucket_tables,
            "rounding_val": rounding_val,
            "rounding_test": rounding_test,
            "preset_applicants": preset_applicants,
            "score_dist_train": champ_scores_train.to_numpy().tolist(),
            "score_dist_test": champ_scores_test.to_numpy().tolist(),
        },
        "calibration_decisioning": {
            "calibrators": calibrator_df,
            "murphy_brier": murphy_brier,
            "decile_calibration": calibration_df,
            "risk_grades_ci": risk_grade_ci_df,
            "val_cutoff_info": val_cutoff_info,
            "cost_cutoff_test": cost_cutoff_test_df,
            "cutoff_table_test": cutoff_table_df,
            "economic_comparison": economic_comparison_df,
            "champion_continuous_pdo_reference": champ_cont_row,
            "prior_correction": prior_correction_df,
            "business_sensitivity": biz_sensitivity_df,
        },
        "explainability": {
            "shap_audit": shap_audit,
            "scorecard_shap_summary": sc_shap_df,
            "tree_shap_summary": tree_shap_df,
            "beeswarm_scorecard": beeswarm_scorecard,
            "beeswarm_tree": beeswarm_tree,
            "pdp_ice": pdp_ice_data,
            "local_cases_summary": local_cases_df,
            "local_case_details": local_case_details,
        },
        "governance": {
            "score_psi": score_psi,
            "feature_psi": feature_psi_df,
            "feature_sensitivity": feature_sensitivity_df,
            "fairness_audit": fairness_audit,
            "quality_gates": quality_gate_results,
            "audit_discrepancies": audit_discrepancies,
        },
        "test_predictions": {
            "y_test": split.y_test.to_numpy(dtype=int).tolist(),
            "scores_test": champ_scores_test.to_numpy(dtype=int).tolist(),
            "probs_test": {k: np.round(v[2], 6).tolist() for k, v in models_preds.items()},
        },
    }

    cleaned = _clean_json(bundle)
    BUNDLE_PATH.write_text(json.dumps(cleaned), encoding="utf-8")

    runtime_payload = {
        "champion": champion,
        "challenger_lgb": challenger_lgb,
        "nonneg_woe": nonneg_woe,
        "X_train": split.X_train,
        "y_train": split.y_train,
        "X_val": split.X_val,
        "y_val": split.y_val,
        "X_test": split.X_test,
        "y_test": split.y_test,
        "specials": specials,
        "config": config,
        "active_cutoff": active_cutoff,
        "lin_explainer_base": base_log_odds,
        "X_train_woe": X_train_woe,
    }
    with RUNTIME_PATH.open("wb") as f:
        pickle.dump(runtime_payload, f)

    return cleaned


def load_or_build_cache(*, force: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
    """Load cached bundle and runtime models, building them if absent or forced."""
    if force or not BUNDLE_PATH.exists() or not RUNTIME_PATH.exists():
        bundle = build_and_save_cache()
    else:
        bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    with RUNTIME_PATH.open("rb") as f:
        runtime = pickle.load(f)
    # Older bundles store display-rounded values. Use the fitted model for
    # precision-sensitive score simulations without rebuilding the benchmark.
    bundle["scorecard"]["points_table"] = _clean_json(runtime["champion"].scorecard_points.get_scorecard_points())
    return bundle, runtime


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Learning Lab real artifact cache")
    parser.add_argument("--force", action="store_true", help="Force rebuild even if cache exists")
    args = parser.parse_args()
    bundle, _ = load_or_build_cache(force=args.force)
    print(f"Built lab_bundle.json ({BUNDLE_PATH.stat().st_size / 1024:.1f} KB)")
    print(f"Selected features ({len(bundle['feature_selection']['selected_features'])}): {bundle['feature_selection']['selected_features']}")
    print(f"Quality gates passed: {all(g['passed'] for g in bundle['governance']['quality_gates'])}")


if __name__ == "__main__":
    main()
