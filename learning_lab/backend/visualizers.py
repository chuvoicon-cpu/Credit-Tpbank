"""Real step-by-step algorithm trace generators and interactive simulators for the Learning Lab."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd
import shap
import xgboost as xgb
from scipy.optimize import minimize
from sklearn.linear_model import LogisticRegression as SklearnLogisticRegression
from sklearn.metrics import log_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.tree import DecisionTreeClassifier, _tree

from credit_scorecard.math_reference import (
    expected_loss_profit_reference,
    logistic_gradient_and_hessian,
    logistic_log_likelihood,
    pd_prior_correction_reference,
    psi_reference,
    stable_sigmoid,
    woe_iv_reference,
)
from credit_scorecard.modeling import select_features_by_iv_and_corr, train_baseline_logistic
from skorecard.bucketers import DecisionTreeBucketer, EqualFrequencyBucketer, EqualWidthBucketer, OptimalBucketer
from skorecard.metrics.metrics import woe_1d
from skorecard.pipeline import BucketingProcess

REPO_ROOT = Path(__file__).resolve().parents[2]


def _clean(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {str(k): _clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean(v) for v in obj]
    if isinstance(obj, pd.DataFrame):
        return [_clean(r) for r in obj.to_dict(orient="records")]
    if isinstance(obj, pd.Series):
        return _clean(obj.tolist())
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return None if (np.isnan(v) or np.isinf(v)) else round(v, 6)
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, np.ndarray):
        return _clean(obj.tolist())
    if pd.isna(obj):
        return None
    return obj


def get_source_snippet(rel_path: str, start_line: int = 1, end_line: int = 120) -> dict[str, Any]:
    """Safely read a repository source file slice with strict path traversal checks."""
    clean_rel = rel_path.lstrip("/")
    target = (REPO_ROOT / clean_rel).resolve()
    try:
        target.relative_to(REPO_ROOT.resolve())
    except ValueError as exc:
        raise PermissionError("Path escapes repository root.") from exc
    if not target.exists() or not target.is_file():
        raise FileNotFoundError(f"Source file not found: {clean_rel}")
    lines = target.read_text(encoding="utf-8").splitlines()
    total = len(lines)
    s = max(1, min(start_line, total))
    e = max(s, min(end_line, total))
    return {
        "path": clean_rel,
        "start_line": s,
        "end_line": e,
        "total_lines": total,
        "content": "\n".join(lines[s - 1 : e]),
    }


def _toy_credit_data(seed: int = 42, n: int = 240) -> tuple[pd.DataFrame, pd.Series]:
    """Generate a transparent, deterministic toy credit dataset with sentinel -9 for educational demos."""
    rng = np.random.default_rng(seed)
    ere = rng.integers(45, 93, size=n).astype(float)
    rev = np.clip(rng.normal(40, 25, size=n), 0, 120).round(0)
    delq = np.clip(100 - rng.exponential(8, size=n), 40, 100).round(0)
    logits = 0.08 * (70 - ere) + 0.03 * (rev - 35) + 0.04 * (92 - delq)
    y = rng.binomial(1, stable_sigmoid(logits))
    # Inject 12 thin-file (-9) records
    ere[:12] = -9.0
    rev[:12] = -9.0
    delq[:12] = -9.0
    y[:12] = rng.binomial(1, 0.55, size=12)
    X = pd.DataFrame(
        {
            "ExternalRiskEstimate": ere,
            "NetFractionRevolvingBurden": rev,
            "PercentTradesNeverDelq": delq,
        }
    )
    return X, pd.Series(y, name="target_default")


def _gini_impurity(y: np.ndarray) -> float:
    if len(y) == 0:
        return 0.0
    p = float(np.mean(y))
    return 2.0 * p * (1.0 - p)


def _entropy(y: np.ndarray) -> float:
    if len(y) == 0:
        return 0.0
    p = float(np.mean(y))
    if p <= 0.0 or p >= 1.0:
        return 0.0
    return -(p * np.log2(p) + (1.0 - p) * np.log2(1.0 - p))


def _evaluate_candidate_splits(x_valid: np.ndarray, y_valid: np.ndarray, n_candidates: int = 12) -> list[dict[str, Any]]:
    """Evaluate Gini impurity, Entropy, and Information Gain across candidate split points."""
    qs = np.unique(np.quantile(x_valid, np.linspace(0.1, 0.9, n_candidates)))
    parent_gini = _gini_impurity(y_valid)
    parent_ent = _entropy(y_valid)
    n = len(y_valid)
    rows = []
    for thr in qs:
        left = y_valid[x_valid <= thr]
        right = y_valid[x_valid > thr]
        if len(left) == 0 or len(right) == 0:
            continue
        w_l, w_r = len(left) / n, len(right) / n
        gini_after = w_l * _gini_impurity(left) + w_r * _gini_impurity(right)
        ent_after = w_l * _entropy(left) + w_r * _entropy(right)
        rows.append(
            {
                "threshold": round(float(thr), 2),
                "n_left": int(len(left)),
                "n_right": int(len(right)),
                "bad_rate_left": round(float(left.mean()), 4),
                "bad_rate_right": round(float(right.mean()), 4),
                "gini_gain": round(parent_gini - gini_after, 5),
                "info_gain_entropy": round(parent_ent - ent_after, 5),
            }
        )
    return rows


def _format_interval(lo: float, hi: float) -> str:
    lo_s = "-inf" if (math.isinf(lo) and lo < 0) else f"{lo:g}"
    hi_s = "inf" if (math.isinf(hi) and hi > 0) else f"{hi:g}"
    left_br = "[" if (math.isinf(lo) and lo < 0) else "("
    right_br = ")" if (math.isinf(hi) and hi > 0) else "]"
    return f"{left_br}{lo_s}, {hi_s}{right_br}"


def _build_tree_growth_trace(
    dt_vis: DecisionTreeClassifier,
    x_valid: np.ndarray,
    y_valid: np.ndarray,
    feature: str,
    min_samples_leaf: int,
) -> dict[str, Any]:
    """Extract chronological Best-First Decision Tree split stages with exact Gini/Entropy/WoE math."""
    t_obj = dt_vis.tree_
    n_total = len(x_valid)
    if n_total == 0 or t_obj.node_count == 0:
        return {"feature": feature, "n_total_valid": 0, "min_samples_leaf": min_samples_leaf, "stages": []}

    bounds: dict[int, tuple[float, float]] = {0: (-math.inf, math.inf)}
    depths: dict[int, int] = {0: 0}
    masks: dict[int, np.ndarray] = {0: np.ones(n_total, dtype=bool)}

    def _populate_meta(nid: int, d: int) -> None:
        depths[nid] = d
        l_id = int(t_obj.children_left[nid])
        r_id = int(t_obj.children_right[nid])
        if l_id == _tree.TREE_LEAF:
            return
        thr = float(t_obj.threshold[nid])
        lo, hi = bounds[nid]
        bounds[l_id] = (lo, thr)
        bounds[r_id] = (thr, hi)
        parent_mask = masks[nid]
        masks[l_id] = parent_mask & (x_valid <= thr)
        masks[r_id] = parent_mask & (x_valid > thr)
        _populate_meta(l_id, d + 1)
        _populate_meta(r_id, d + 1)

    _populate_meta(0, 0)

    def _node_stats(nid: int) -> dict[str, Any]:
        ys = y_valid[masks[nid]]
        n_s = int(len(ys))
        bad_s = int(ys.sum())
        good_s = n_s - bad_s
        lo, hi = bounds[nid]
        return {
            "id": nid,
            "range": _format_interval(lo, hi),
            "n": n_s,
            "good": good_s,
            "bad": bad_s,
            "p_bad": round(bad_s / max(n_s, 1), 5),
            "gini": round(_gini_impurity(ys), 5),
            "entropy": round(_entropy(ys), 5),
        }

    def _scan_node_candidates(nid: int, winner_thr: float | None) -> tuple[list[dict[str, Any]], dict[str, int]]:
        m = masks[nid]
        xs = x_valid[m]
        ys = y_valid[m]
        n_sub = len(xs)
        if n_sub < 2:
            return [], {"n_unique": int(len(np.unique(xs))), "n_total_midpoints": 0, "n_feasible_midpoints": 0}
        p_gini = _gini_impurity(ys)
        p_ent = _entropy(ys)
        u_vals = np.unique(xs)
        mids = (u_vals[:-1] + u_vals[1:]) / 2.0 if len(u_vals) > 1 else np.array([], dtype=float)
        feasible = [
            float(t)
            for t in mids
            if int(np.sum(xs <= t)) >= min_samples_leaf and int(np.sum(xs > t)) >= min_samples_leaf
        ]
        meta = {
            "n_unique": int(len(u_vals)),
            "n_total_midpoints": int(len(mids)),
            "n_feasible_midpoints": int(len(feasible)),
        }
        selected = list(feasible)
        if winner_thr is not None and not any(abs(t - winner_thr) < 1e-6 for t in selected):
            selected.append(float(winner_thr))
        selected = sorted(set(round(t, 4) for t in selected))

        cands: list[dict[str, Any]] = []
        for t in selected:
            xs_l = xs[xs <= t]
            xs_r = xs[xs > t]
            y_l = ys[xs <= t]
            y_r = ys[xs > t]
            n_l, n_r = int(len(y_l)), int(len(y_r))
            if n_l == 0 or n_r == 0:
                continue
            bad_l, bad_r = int(y_l.sum()), int(y_r.sum())
            good_l, good_r = n_l - bad_l, n_r - bad_r
            g_l, g_r = _gini_impurity(y_l), _gini_impurity(y_r)
            e_l, e_r = _entropy(y_l), _entropy(y_r)
            w_gini = (n_l / n_sub) * g_l + (n_r / n_sub) * g_r
            w_ent = (n_l / n_sub) * e_l + (n_r / n_sub) * e_r
            g_gain = p_gini - w_gini
            e_gain = p_ent - w_ent
            u_left = float(np.max(xs_l))
            u_right = float(np.min(xs_r))
            cands.append(
                {
                    "threshold": round(float(t), 2),
                    "u_left": round(u_left, 4),
                    "u_right": round(u_right, 4),
                    "n_left": n_l,
                    "good_left": good_l,
                    "bad_left": bad_l,
                    "p_left": round(bad_l / n_l, 5),
                    "gini_left": round(g_l, 5),
                    "entropy_left": round(e_l, 5),
                    "n_right": n_r,
                    "good_right": good_r,
                    "bad_right": bad_r,
                    "p_right": round(bad_r / n_r, 5),
                    "gini_right": round(g_r, 5),
                    "entropy_right": round(e_r, 5),
                    "weighted_gini": round(w_gini, 5),
                    "gini_gain": round(g_gain, 5),
                    "weighted_imp_dec": round((n_sub / n_total) * g_gain, 6),
                    "weighted_entropy": round(w_ent, 5),
                    "info_gain_entropy": round(e_gain, 5),
                    "is_winner": winner_thr is not None and abs(float(t) - float(winner_thr)) < 0.02,
                }
            )
        return cands, meta

    # BestFirstTreeBuilder splits internal nodes in exact ascending children_left order
    internal_ids = [nid for nid in range(t_obj.node_count) if int(t_obj.children_left[nid]) != _tree.TREE_LEAF]
    split_order = sorted(internal_ids, key=lambda nid: int(t_obj.children_left[nid]))

    def _collect_reachable(expanded: set[int]) -> tuple[list[int], list[int]]:
        visible: list[int] = []
        leaves: list[int] = []

        def _dfs(nid: int) -> None:
            visible.append(nid)
            if nid in expanded and int(t_obj.children_left[nid]) != _tree.TREE_LEAF:
                _dfs(int(t_obj.children_left[nid]))
                _dfs(int(t_obj.children_right[nid]))
            else:
                leaves.append(nid)

        _dfs(0)
        return visible, leaves

    stages: list[dict[str, Any]] = []
    for rnd in range(len(split_order) + 1):
        expanded = set(split_order[:rnd])
        visible_ids, current_leaf_ids = _collect_reachable(expanded)
        split_nid = split_order[rnd - 1] if rnd > 0 else None
        newborn_ids: set[int] = set()
        if split_nid is not None:
            newborn_ids = {int(t_obj.children_left[split_nid]), int(t_obj.children_right[split_nid])}

        visible_nodes = []
        for nid in visible_ids:
            st = _node_stats(nid)
            is_cur_leaf = nid not in expanded or int(t_obj.children_left[nid]) == _tree.TREE_LEAF
            visible_nodes.append(
                {
                    "id": nid,
                    "depth": depths[nid],
                    "range": st["range"],
                    "is_current_leaf": is_cur_leaf,
                    "is_just_split": nid == split_nid,
                    "is_newborn": nid in newborn_ids,
                    "threshold": None if is_cur_leaf else round(float(t_obj.threshold[nid]), 2),
                    "n_samples": st["n"],
                    "good": st["good"],
                    "bad": st["bad"],
                    "bad_rate": round(st["p_bad"], 4),
                    "gini": st["gini"],
                    "entropy": st["entropy"],
                    "left": None if is_cur_leaf else int(t_obj.children_left[nid]),
                    "right": None if is_cur_leaf else int(t_obj.children_right[nid]),
                }
            )

        # Compute current leaf buckets -> WoE & IV (sorted left-to-right)
        sorted_leaf_ids = sorted(current_leaf_ids, key=lambda lid: bounds[lid][0])
        leaf_assign = np.full(n_total, -1, dtype=int)
        for lid in sorted_leaf_ids:
            leaf_assign[masks[lid]] = lid
        woe_df, total_iv_round = woe_iv_reference(
            pd.Series(leaf_assign), pd.Series(y_valid), smoothing=0.5, sign_convention="bad_over_good"
        )
        woe_map = woe_df.set_index("bin").to_dict(orient="index")
        current_leaves_woe = []
        for lid in sorted_leaf_ids:
            st = _node_stats(lid)
            wi = woe_map.get(lid, {})
            current_leaves_woe.append(
                {
                    "node_id": lid,
                    "range": st["range"],
                    "n": st["n"],
                    "good": st["good"],
                    "bad": st["bad"],
                    "bad_rate": round(st["p_bad"], 4),
                    "p_bad": round(float(wi.get("p_bad", 0.0)), 5),
                    "p_good": round(float(wi.get("p_good", 0.0)), 5),
                    "woe": round(float(wi.get("woe", 0.0)), 5),
                    "iv_contrib": round(float(wi.get("iv_component", 0.0)), 5),
                }
            )

        if rnd == 0:
            root_st = _node_stats(0)
            root_win = round(float(t_obj.threshold[0]), 2) if len(split_order) > 0 else None
            root_cands, root_mid_meta = _scan_node_candidates(0, root_win)
            stages.append(
                {
                    "round": 0,
                    "title": f"Khởi tạo Node gốc: Toàn bộ {n_total} mẫu hợp lệ (chưa chia)",
                    "split_node_id": None,
                    "split_range": root_st["range"],
                    "threshold": root_win,
                    "parent_stats": root_st,
                    "left_stats": None,
                    "right_stats": None,
                    "weighted_gini_after": None,
                    "gini_gain": None,
                    "weighted_impurity_decrease": None,
                    "weighted_entropy_after": None,
                    "info_gain_entropy": None,
                    "candidate_thresholds": root_cands,
                    "midpoint_meta": root_mid_meta,
                    "competing_leaves": [],
                    "visible_nodes": visible_nodes,
                    "current_leaves_woe": current_leaves_woe,
                    "total_iv": round(float(total_iv_round), 5),
                }
            )
            continue

        assert split_nid is not None
        p_st = _node_stats(split_nid)
        l_id = int(t_obj.children_left[split_nid])
        r_id = int(t_obj.children_right[split_nid])
        l_st = _node_stats(l_id)
        r_st = _node_stats(r_id)
        thr_val = round(float(t_obj.threshold[split_nid]), 2)
        n_p = max(p_st["n"], 1)
        w_gini_after = (l_st["n"] / n_p) * l_st["gini"] + (r_st["n"] / n_p) * r_st["gini"]
        w_ent_after = (l_st["n"] / n_p) * l_st["entropy"] + (r_st["n"] / n_p) * r_st["entropy"]
        g_gain = p_st["gini"] - w_gini_after
        e_gain = p_st["entropy"] - w_ent_after
        w_imp_dec = (p_st["n"] / n_total) * g_gain

        cands, mid_meta = _scan_node_candidates(split_nid, thr_val)

        # Competing open leaves just before this round
        _, prev_leaves = _collect_reachable(set(split_order[: rnd - 1]))
        competing = []
        for cand_lid in prev_leaves:
            cst = _node_stats(cand_lid)
            if cst["n"] < 2 * min_samples_leaf:
                continue
            known_thr = (
                round(float(t_obj.threshold[cand_lid]), 2)
                if int(t_obj.children_left[cand_lid]) != _tree.TREE_LEAF
                else None
            )
            leaf_cands, _ = _scan_node_candidates(cand_lid, known_thr)
            if not leaf_cands:
                continue
            best_c = (
                next((c for c in leaf_cands if c["is_winner"]), None)
                if known_thr is not None
                else max(leaf_cands, key=lambda c: c["weighted_imp_dec"])
            )
            if best_c is None:
                best_c = max(leaf_cands, key=lambda c: c["weighted_imp_dec"])
            competing.append(
                {
                    "node_id": cand_lid,
                    "range": cst["range"],
                    "n": cst["n"],
                    "best_threshold": best_c["threshold"],
                    "gini_gain": best_c["gini_gain"],
                    "weighted_imp_dec": best_c["weighted_imp_dec"],
                    "is_chosen": cand_lid == split_nid,
                }
            )
        competing.sort(key=lambda r: r["weighted_imp_dec"], reverse=True)

        stages.append(
            {
                "round": rnd,
                "title": f"Nhát cắt {rnd}: Tách Node #{split_nid} {p_st['range']} tại {feature} ≤ {thr_val}",
                "split_node_id": split_nid,
                "split_range": p_st["range"],
                "threshold": thr_val,
                "parent_stats": p_st,
                "left_stats": l_st,
                "right_stats": r_st,
                "weighted_gini_after": round(w_gini_after, 5),
                "gini_gain": round(g_gain, 5),
                "weighted_impurity_decrease": round(w_imp_dec, 6),
                "weighted_entropy_after": round(w_ent_after, 5),
                "info_gain_entropy": round(e_gain, 5),
                "candidate_thresholds": cands,
                "midpoint_meta": mid_meta,
                "competing_leaves": competing,
                "visible_nodes": visible_nodes,
                "current_leaves_woe": current_leaves_woe,
                "total_iv": round(float(total_iv_round), 5),
            }
        )

    return {
        "feature": feature,
        "n_total_valid": n_total,
        "min_samples_leaf": min_samples_leaf,
        "stages": stages,
    }


def trace_binning(
    *,
    feature: str,
    method: str,
    dataset_mode: str,
    max_n_bins: int,
    min_bin_size: float,
    prebucket_max_bins: int,
    monotonic_trend: str,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Generate real step-by-step trace for EqualWidth, EqualFreq, DecisionTree, or 2-stage OptimalBinning."""
    if dataset_mode == "toy":
        X_full, y_full = _toy_credit_data()
        if feature not in X_full.columns:
            feature = "ExternalRiskEstimate"
        specials = {feature: {"NoBureauRecord": [-9]}}
        data_source = "toy_demo"
    else:
        X_full = runtime["X_train"]
        y_full = runtime["y_train"]
        if feature not in X_full.columns:
            feature = "ExternalRiskEstimate"
        specials = {k: v for k, v in runtime["specials"].items() if k == feature}
        data_source = "real_experiment"

    X_col = X_full[[feature]].copy()
    y_arr = y_full.to_numpy(dtype=int)
    spec_vals = [c for vals in specials.get(feature, {}).values() for c in vals]
    valid_mask = ~X_col[feature].isin(spec_vals) & X_col[feature].notna()
    x_valid = X_col.loc[valid_mask, feature].to_numpy(dtype=float)
    y_valid = y_arr[valid_mask.to_numpy()]

    # Step 1: Raw & Specials isolation
    spec_rows = [
        {"group": "Hợp lệ (Non-Special)", "count": int(valid_mask.sum()), "bad_rate": round(float(y_valid.mean()), 4), "min": float(x_valid.min()), "max": float(x_valid.max())}
    ]
    for label, codes in specials.get(feature, {}).items():
        m = X_col[feature].isin(codes).to_numpy()
        spec_rows.append(
            {
                "group": f"Special: {label} ({codes})",
                "count": int(m.sum()),
                "bad_rate": round(float(y_arr[m].mean()), 4) if m.any() else 0.0,
                "min": codes[0],
                "max": codes[0],
            }
        )

    step1 = {
        "step_index": 0,
        "title": "Bước 1: Cô lập mã đặc biệt (-9/-8/-7) khỏi dữ liệu hợp lệ",
        "explanation": "Trước khi tìm ngưỡng chia, hệ thống tách riêng các mã đặc biệt để chúng không làm méo ranh giới số học.",
        "why": "Nếu để -9 chung với giá trị hợp lệ (vd: 33–94), cây quyết định hoặc chia đều sẽ gộp nhầm khách hàng không có hồ sơ với nhóm điểm rất thấp.",
        "formula_latex": r"X_{\text{fit}} = \{x_i \in X : x_i \notin \text{Specials}\}, \quad \text{Specials} \mapsto \text{Bucket } \{-3, -4, \dots\}",
        "intermediates": {
            "n_total": int(len(X_col)),
            "n_valid_for_split": int(valid_mask.sum()),
            "n_special_isolated": int((~valid_mask).sum()),
            "valid_bad_rate": round(float(y_valid.mean()), 4),
        },
        "table": spec_rows,
        "chart_data": {"type": "summary", "rows": spec_rows},
        "code_file": "src/skorecard/bucketers/base_bucketer.py",
        "highlight_lines": [114, 130],
    }

    # Step 2: Candidate split impurity evaluation (Gini / Entropy / Info Gain)
    cand_splits = _evaluate_candidate_splits(x_valid, y_valid, n_candidates=12)
    best_cand = max(cand_splits, key=lambda r: r["gini_gain"]) if cand_splits else {}
    step2 = {
        "step_index": 1,
        "title": "Bước 2: Đo độ bất thuần (Gini Impurity, Entropy) & Information Gain",
        "explanation": "Thuật toán thử từng ngưỡng chia t trên tập hợp lệ để xem ngưỡng nào tách nhóm Good và Bad sạch nhất.",
        "why": "Mỗi ngưỡng chia làm giảm độ hỗn loạn (Gini hoặc Entropy) so với node cha trước khi chia.",
        "formula_latex": r"G(y) = 2p(1-p), \quad H(y) = -p\log_2 p - (1-p)\log_2(1-p), \quad \text{Gain}(t) = I(\text{parent}) - \left(\frac{n_L}{n}I(L) + \frac{n_R}{n}I(R)\right)",
        "intermediates": {
            "parent_gini": round(_gini_impurity(y_valid), 5),
            "parent_entropy": round(_entropy(y_valid), 5),
            "best_gini_threshold": best_cand.get("threshold"),
            "best_gini_gain": best_cand.get("gini_gain"),
        },
        "table": cand_splits,
        "chart_data": {
            "type": "split_scan",
            "thresholds": [r["threshold"] for r in cand_splits],
            "gini_gain": [r["gini_gain"] for r in cand_splits],
            "info_gain": [r["info_gain_entropy"] for r in cand_splits],
        },
        "code_file": "src/skorecard/bucketers/bucketers.py",
        "highlight_lines": [652, 672],
    }

    # Fit a visual DecisionTreeClassifier (<= 8 leaves) on valid values so learners can see the actual split tree
    dt_vis = DecisionTreeClassifier(
        max_leaf_nodes=max(2, min(max_n_bins, 8)),
        min_samples_leaf=max(1, int(min_bin_size * len(x_valid))),
        random_state=42,
    )
    dt_vis.fit(x_valid.reshape(-1, 1), y_valid)
    t_obj = dt_vis.tree_
    tree_nodes: list[dict[str, Any]] = []

    def _walk_tree(node_id: int, depth: int) -> None:
        left = int(t_obj.children_left[node_id])
        right = int(t_obj.children_right[node_id])
        is_leaf = left == _tree.TREE_LEAF
        counts = t_obj.value[node_id][0]
        n_node = int(t_obj.n_node_samples[node_id])
        bad_rate = float(counts[1] / max(np.sum(counts), 1e-9))
        tree_nodes.append(
            {
                "id": node_id,
                "depth": depth,
                "is_leaf": is_leaf,
                "threshold": None if is_leaf else round(float(t_obj.threshold[node_id]), 2),
                "n_samples": n_node,
                "bad_rate": round(bad_rate, 4),
                "gini": round(float(t_obj.impurity[node_id]), 4),
                "left": None if is_leaf else left,
                "right": None if is_leaf else right,
            }
        )
        if not is_leaf:
            _walk_tree(left, depth + 1)
            _walk_tree(right, depth + 1)

    _walk_tree(0, 0)
    min_leaf_samples = max(1, int(min_bin_size * len(x_valid)))
    tree_growth = _build_tree_growth_trace(dt_vis, x_valid, y_valid, feature, min_leaf_samples)

    # Fit actual bucketers according to chosen method
    trend_val = None if monotonic_trend == "none" else monotonic_trend
    pre_tbl = pd.DataFrame()
    if method == "equal_width":
        bkr = EqualWidthBucketer(n_bins=max_n_bins, variables=[feature], specials=specials)
        bkr.fit(X_col, y_full)
        final_tbl = bkr.bucket_table(feature)
        final_bucketer_obj: Any = bkr
        code_file, hl = "src/skorecard/bucketers/bucketers.py", [274, 300]
        splits = bkr.features_bucket_mapping_.get(feature).map
    elif method == "equal_freq":
        bkr = EqualFrequencyBucketer(n_bins=max_n_bins, variables=[feature], specials=specials)
        bkr.fit(X_col, y_full)
        final_tbl = bkr.bucket_table(feature)
        final_bucketer_obj = bkr
        code_file, hl = "src/skorecard/bucketers/bucketers.py", [490, 521]
        splits = bkr.features_bucket_mapping_.get(feature).map
    elif method == "decision_tree":
        bkr = DecisionTreeBucketer(
            variables=[feature], specials=specials, max_n_bins=max_n_bins, min_bin_size=min_bin_size, random_state=42
        )
        bkr.fit(X_col, y_full)
        final_tbl = bkr.bucket_table(feature)
        final_bucketer_obj = bkr
        code_file, hl = "src/skorecard/bucketers/bucketers.py", [637, 672]
        splits = bkr.features_bucket_mapping_.get(feature).map
    else:
        bp = BucketingProcess(
            specials=specials,
            prebucketing_pipeline=make_pipeline(
                DecisionTreeBucketer(
                    variables=[feature], max_n_bins=prebucket_max_bins, min_bin_size=min(0.02, min_bin_size), random_state=42
                )
            ),
            bucketing_pipeline=make_pipeline(
                OptimalBucketer(
                    variables=[feature],
                    max_n_bins=max_n_bins,
                    min_bin_size=min_bin_size,
                    monotonic_trend=trend_val,
                )
            ),
            random_state=42,
        )
        bp.fit(X_col, y_full)
        pre_tbl = bp.prebucket_table(feature)
        final_tbl = bp.bucket_table(feature)
        final_bucketer_obj = bp
        code_file, hl = "src/credit_scorecard/modeling.py", [202, 228]
        splits = bp.features_bucket_mapping_.get(feature).map

    # Trace the fitted bucketer, never the smaller teaching tree (dt_vis).
    tree = None
    pre_ids = None
    if method == "optimal_monotonic":
        tree = bp.pre_pipeline_.steps[0][1].trees_[feature]
        pre_ids = bp.pre_pipeline_.transform(X_col)[feature]
    elif method == "decision_tree":
        tree = final_bucketer_obj.trees_[feature]

    def trace_splits(value: float) -> list[dict[str, Any]]:
        if tree is None or value in spec_vals or pd.isna(value):
            return []
        node = 0
        path = []
        while tree.children_left[node] != _tree.TREE_LEAF:
            threshold = float(tree.threshold[node])
            left = value <= threshold
            path.append({"threshold": threshold, "left": left})
            node = int(tree.children_left[node] if left else tree.children_right[node])
        return path

    final_bins_series = final_bucketer_obj.transform(X_col)[feature]
    fbm_labels = final_bucketer_obj.features_bucket_mapping_.get(feature).labels
    smoothing = 0.5
    woe_df_exact, _ = woe_iv_reference(final_bins_series, y_full, smoothing=smoothing, sign_convention="bad_over_good")
    woe_lookup = woe_df_exact.set_index("bin").to_dict(orient="index")

    chosen_indices: list[int] = []
    spec_idx = X_col.index[~valid_mask].tolist()
    if spec_idx:
        chosen_indices.append(int(spec_idx[0]))
    valid_df_sorted = X_col.loc[valid_mask, feature].sort_values()
    if len(valid_df_sorted) > 0:
        for q in np.linspace(0.04, 0.96, 7):
            pos = min(int(q * len(valid_df_sorted)), len(valid_df_sorted) - 1)
            r_idx = int(valid_df_sorted.index[pos])
            if r_idx not in chosen_indices:
                chosen_indices.append(r_idx)

    sample_row_trace: list[dict[str, Any]] = []
    for r_idx in chosen_indices[:8]:
        raw_v = float(X_col.loc[r_idx, feature])
        b_id = int(final_bins_series.loc[r_idx])
        b_lbl = str(fbm_labels.get(b_id, b_id))
        w_info = woe_lookup[b_id]
        pb, pg, wv = w_info["p_bad"], w_info["p_good"], w_info["woe"]
        path = trace_splits(raw_v)
        special = not bool(valid_mask.loc[r_idx])
        if special:
            path_label = f"Tách riêng vào {b_lbl}"
        elif tree is None:
            path_label = "Chia trực tiếp theo ngưỡng"
        else:
            path_label = " -> ".join(f"{'<=' if step['left'] else '>'} {step['threshold']:g}" for step in path) or "Lá gốc"
        pre_id = int(pre_ids.loc[r_idx]) if pre_ids is not None and not special else None
        group = pre_tbl[pre_tbl["bucket"] == b_id] if pre_id is not None else None
        sample_row_trace.append(
            {
                "row_idx": r_idx,
                "raw_value": raw_v,
                "y_true": int(y_full.loc[r_idx]),
                "dt_split_path": path_label,
                "decision_path": path,
                "is_special": special,
                "prebucket_id": pre_id,
                "prebuckets": [
                    {"id": int(item["pre-bucket"]), "label": item["label"]}
                    for item in group.to_dict("records")
                ] if group is not None else [],
                "bad": int(w_info["bad"]),
                "good": int(w_info["good"]),
                "bucket_id": b_id,
                "bucket_label": b_lbl,
                "p_bad": round(pb, 4),
                "p_good": round(pg, 4),
                "woe_formula": f"ln({pb:.4f} / {pg:.4f})",
                "woe_value": round(wv, 4),
            }
        )

    # Step 3: Pre-buckets (if 2-stage) or Initial Bins
    pre_rows = pre_tbl[pre_tbl["Count"] > 0] if not pre_tbl.empty else final_tbl[final_tbl["Count"] > 0]
    step3 = {
        "step_index": 2,
        "title": "Bước 3: Cây quyết định tách nhánh (Decision Tree Splits) & Pre-buckets",
        "explanation": (
            f"Cây quyết định (tối đa {max(2, min(max_n_bins, 8))} lá cho sơ đồ minh họa) và Giai đoạn 1 chia biến thành {len(pre_rows)} giỏ mịn (pre-buckets)."
            if not pre_tbl.empty
            else f"Thuật toán {method} trực tiếp chia biến thành {len(pre_rows)} giỏ theo ngưỡng {splits}."
        ),
        "why": "Pre-bucketing bằng Decision Tree giới hạn số điểm cắt ứng viên (<= 25) giúp bộ giải CP-SAT ở bước sau chạy cực nhanh mà vẫn bám sát vùng thay đổi rủi ro.",
        "formula_latex": r"\text{min\_samples\_leaf}_{\text{scaled}} = \min\!\left(\frac{\text{min\_bin\_size}}{n_{\text{valid}}/n_{\text{total}}},\, 0.5\right)",
        "intermediates": {
            "n_prebuckets": int(len(pre_rows)),
            "prebucket_max_bins": prebucket_max_bins,
            "method": method,
            "dt_tree_nodes": len(tree_nodes),
        },
        "table": pre_rows.to_dict(orient="records"),
        "chart_data": {
            "type": "buckets",
            "labels": pre_rows["label"].astype(str).tolist(),
            "counts": pre_rows["Count"].tolist(),
            "event_rates": pre_rows["Event Rate"].tolist(),
            "woe": pre_rows["WoE"].tolist(),
            "tree_nodes": tree_nodes,
        },
        "code_file": "src/skorecard/pipeline/bucketing_process.py",
        "highlight_lines": [214, 243],
    }

    # Step 4: Monotonic merge check
    fin_non_empty = final_tbl[final_tbl["Count"] > 0].copy()
    normal_bins = fin_non_empty[fin_non_empty["bucket"] >= 0].sort_values("bucket")
    ers = normal_bins["Event Rate"].dropna().to_numpy(dtype=float)
    is_mono_inc = bool(np.all(np.diff(ers) >= -1e-9)) if len(ers) > 1 else True
    is_mono_dec = bool(np.all(np.diff(ers) <= 1e-9)) if len(ers) > 1 else True

    step4 = {
        "step_index": 3,
        "title": "Bước 4: Gộp giỏ tối ưu & Kiểm tra Ràng buộc Đơn điệu (Monotonicity)",
        "explanation": (
            f"Gộp từ {len(pre_rows)} pre-buckets xuống {len(fin_non_empty)} giỏ cuối cùng (giỏ thường: {len(normal_bins)}, giỏ đặc biệt: {len(fin_non_empty) - len(normal_bins)})."
        ),
        "why": "Nếu tỷ lệ vỡ nợ nhảy lên rồi tụt xuống bất thường giữa các khoảng liên tiếp, bảng điểm tín dụng sẽ phản trực giác nghiệp vụ (ví dụ điểm bureau 65 rủi ro hơn 60). OptimalBucketer dùng bộ giải CP-SAT để gộp sao cho IV lớn nhất mà Event Rate vẫn đơn điệu và mỗi giỏ >= min_bin_size.",
        "formula_latex": r"\max \sum_{b} \mathrm{IV}_b \quad \text{s.t.} \quad \text{ER}_0 \le \text{ER}_1 \le \dots \le \text{ER}_{K-1} \;\text{hoặc}\; \text{ER}_0 \ge \dots \ge \text{ER}_{K-1}, \quad \frac{n_b}{N} \ge \text{min\_bin\_size}",
        "intermediates": {
            "n_final_buckets": int(len(fin_non_empty)),
            "n_normal_bins": int(len(normal_bins)),
            "monotonic_increasing": is_mono_inc,
            "monotonic_decreasing": is_mono_dec,
            "is_monotonic": is_mono_inc or is_mono_dec,
            "split_boundaries": [round(float(s), 4) for s in splits] if isinstance(splits, (list, np.ndarray)) else [],
        },
        "table": fin_non_empty.to_dict(orient="records"),
        "chart_data": {
            "type": "buckets",
            "labels": fin_non_empty["label"].astype(str).tolist(),
            "counts": fin_non_empty["Count"].tolist(),
            "event_rates": fin_non_empty["Event Rate"].tolist(),
            "woe": fin_non_empty["WoE"].tolist(),
        },
        "code_file": code_file,
        "highlight_lines": hl,
    }

    total_iv = round(float(fin_non_empty["IV"].sum()), 4)
    step5 = {
        "step_index": 4,
        "title": "Bước 5: Bảng Bucket hoàn chỉnh, WoE & Tổng Information Value (IV)",
        "explanation": f"Tổng sức mạnh phân tách đơn biến đạt IV = {total_iv} trên tập dữ liệu hiện tại.",
        "why": "Đây là đầu vào trực tiếp để mã hóa WoE và đưa vào Hồi quy Logistic ở Chương 6 & 7.",
        "formula_latex": r"\mathrm{IV} = \sum_{b} \left(\%\text{Bad}_b - \%\text{Good}_b\right) \cdot \ln\!\left(\frac{\%\text{Bad}_b}{\%\text{Good}_b}\right)",
        "intermediates": {
            "total_iv": total_iv,
            "is_monotonic": is_mono_inc or is_mono_dec,
            "n_final_bins": int(len(fin_non_empty)),
        },
        "table": fin_non_empty.to_dict(orient="records"),
        "chart_data": step4["chart_data"],
        "code_file": "src/skorecard/reporting/report.py",
        "highlight_lines": [122, 140],
    }

    # Side-by-side comparison + exact cutting rules across all 4 methods
    x_min_val = round(float(x_valid.min()), 2) if len(x_valid) else 0.0
    x_max_val = round(float(x_valid.max()), 2) if len(x_valid) else 1.0
    n_valid_cnt = int(len(x_valid))
    width_step = (x_max_val - x_min_val) / max(max_n_bins, 1)

    ew_bkr = EqualWidthBucketer(n_bins=max_n_bins, variables=[feature], specials=specials).fit(X_col, y_full)
    ef_bkr = EqualFrequencyBucketer(n_bins=max_n_bins, variables=[feature], specials=specials).fit(X_col, y_full)
    dt_bkr = DecisionTreeBucketer(
        variables=[feature], specials=specials, max_n_bins=max_n_bins, min_bin_size=min_bin_size, random_state=42
    ).fit(X_col, y_full)
    if method == "optimal_monotonic":
        bp_ref: BucketingProcess = final_bucketer_obj
    else:
        bp_ref = BucketingProcess(
            specials=specials,
            prebucketing_pipeline=make_pipeline(
                DecisionTreeBucketer(
                    variables=[feature], max_n_bins=prebucket_max_bins, min_bin_size=min(0.02, min_bin_size), random_state=42
                )
            ),
            bucketing_pipeline=make_pipeline(
                OptimalBucketer(
                    variables=[feature], max_n_bins=max_n_bins, min_bin_size=min_bin_size, monotonic_trend=trend_val
                )
            ),
            random_state=42,
        ).fit(X_col, y_full)

    comp_rows = []
    cutting_methods_list = []
    method_specs = [
        (
            "equal_width",
            "Equal Width",
            ew_bkr,
            rf"w = \frac{{{x_max_val:g} - {x_min_val:g}}}{{{max_n_bins}}} = {width_step:.2f},\; t_k = {x_min_val:g} + k \cdot w",
            "Chia khoảng [min, max] thành k đoạn có bề rộng bằng nhau, không nhìn nhãn Good/Bad.",
            "src/skorecard/bucketers/bucketers.py",
        ),
        (
            "equal_freq",
            "Equal Frequency",
            ef_bkr,
            rf"t_k = Q_{{\frac{{k}}{{{max_n_bins}}}}}(X_{{\text{{valid}}}}),\; n_b \approx \frac{{{n_valid_cnt}}}{{{max_n_bins}}} = {round(n_valid_cnt / max(max_n_bins, 1))}\text{{ mẫu/giỏ}}",
            "Đặt ngưỡng theo phân vị (quantile) để mỗi giỏ có số lượng khách hàng xấp xỉ bằng nhau.",
            "src/skorecard/bucketers/bucketers.py",
        ),
        (
            "decision_tree",
            "Decision Tree",
            dt_bkr,
            r"t^* = \arg\max_{t=(u_j+u_{j+1})/2}\; \Delta G(t)\;\;\text{s.t.}\;\; n_L, n_R \ge \text{min\_leaf}",
            "Quét trung điểm các giá trị liên tiếp để tìm ngưỡng giảm Gini mạnh nhất theo kiểu tham lam.",
            "src/skorecard/bucketers/bucketers.py",
        ),
        (
            "optimal_monotonic",
            "2-Stage Optimal (CP-SAT)",
            bp_ref,
            r"\max \sum_b \mathrm{IV}_b\;\;\text{s.t.}\;\;\text{Monotonic}(\mathrm{ER}_b),\; \frac{n_b}{N}\ge \text{min\_bin\_size}",
            "Bước 1 cắt ≤25 pre-buckets bằng Decision Tree; Bước 2 CP-SAT gộp lại tối đa IV và ép đơn điệu.",
            "src/credit_scorecard/modeling.py",
        ),
    ]

    for m_key, m_label, m_bkr, m_formula, m_how, m_code in method_specs:
        mt = m_bkr.bucket_table(feature)
        mt_ne = mt[mt["Count"] > 0]
        mers = mt_ne[mt_ne["bucket"] >= 0].sort_values("bucket")["Event Rate"].dropna().to_numpy()
        mono = bool(len(mers) <= 1 or np.all(np.diff(mers) >= -1e-9) or np.all(np.diff(mers) <= 1e-9))
        m_iv = round(float(mt_ne["IV"].sum()), 4)
        raw_map = m_bkr.features_bucket_mapping_.get(feature).map
        m_splits = [round(float(s), 2) for s in raw_map] if isinstance(raw_map, (list, np.ndarray)) else []
        comp_rows.append({"method": m_label, "n_bins": int(len(mt_ne)), "total_iv": m_iv, "is_monotonic": mono})
        cutting_methods_list.append(
            {
                "key": m_key,
                "label": m_label,
                "n_bins": int(len(mt_ne)),
                "total_iv": m_iv,
                "is_monotonic": mono,
                "splits": m_splits,
                "formula_latex": m_formula,
                "how_it_cuts": m_how,
                "code_ref": m_code,
            }
        )

    # Stage 1 -> Stage 2 CP-SAT monotonic merge trace from bp_ref
    pre_ref = bp_ref.prebucket_table(feature)
    fin_ref = bp_ref.bucket_table(feature)
    pre_valid_df = pre_ref[(pre_ref["Count"] > 0) & (pre_ref["pre-bucket"] >= 0)].sort_values("pre-bucket")
    fin_valid_df = fin_ref[(fin_ref["Count"] > 0) & (fin_ref["bucket"] >= 0)].sort_values("bucket")
    bp_labels = bp_ref.features_bucket_mapping_.get(feature).labels

    pre_er_arr = pre_valid_df["Event Rate"].to_numpy(dtype=float)
    fin_er_arr = fin_valid_df["Event Rate"].to_numpy(dtype=float)
    if len(fin_er_arr) > 1:
        is_dec_trend = bool(fin_er_arr[-1] < fin_er_arr[0])
    elif len(pre_er_arr) > 1:
        is_dec_trend = bool(pre_er_arr[-1] < pre_er_arr[0])
    else:
        is_dec_trend = True

    pre_items = []
    n_viol_before = 0
    for idx_r, (_, row_p) in enumerate(pre_valid_df.iterrows()):
        er_val = float(row_p["Event Rate"])
        viol = False
        if idx_r > 0:
            prev_er = float(pre_er_arr[idx_r - 1])
            viol = (er_val > prev_er + 1e-9) if is_dec_trend else (er_val < prev_er - 1e-9)
            if viol:
                n_viol_before += 1
        pre_items.append(
            {
                "prebucket_id": int(row_p["pre-bucket"]),
                "raw_label": str(row_p["label"]),
                "count": int(row_p["Count"]),
                "event_rate": round(er_val, 4),
                "target_bucket": int(row_p["bucket"]),
                "breaks_monotonicity": viol,
            }
        )

    n_viol_after = 0
    for idx_f in range(1, len(fin_er_arr)):
        if (fin_er_arr[idx_f] > fin_er_arr[idx_f - 1] + 1e-9) if is_dec_trend else (fin_er_arr[idx_f] < fin_er_arr[idx_f - 1] - 1e-9):
            n_viol_after += 1

    merged_groups = []
    for _, row_f in fin_valid_df.iterrows():
        b_id = int(row_f["bucket"])
        src_ids = [p["prebucket_id"] for p in pre_items if p["target_bucket"] == b_id]
        merged_groups.append(
            {
                "bucket_id": b_id,
                "raw_label": str(bp_labels.get(b_id, row_f["label"])),
                "prebucket_ids": src_ids,
                "count": int(row_f["Count"]),
                "event_rate": round(float(row_f["Event Rate"]), 4),
                "woe": round(float(row_f["WoE"]), 4),
                "iv": round(float(row_f["IV"]), 4),
            }
        )

    return _clean(
        {
            "algorithm": f"binning_{method}",
            "data_source": data_source,
            "summary": {
                "feature": feature,
                "method": method,
                "total_iv": total_iv,
                "is_monotonic": is_mono_inc or is_mono_dec,
                "sample_row_trace": sample_row_trace,
                "row_context": {
                    "total_bad": int((y_arr == 1).sum()),
                    "total_good": int((y_arr == 0).sum()),
                    "smoothing": smoothing,
                    "cuts": list(splits),
                    "min": x_min_val,
                    "max": x_max_val,
                },
                "tree_nodes": tree_nodes,
                "tree_growth": tree_growth,
                "cutting_methods": {
                    "feature": feature,
                    "x_min": x_min_val,
                    "x_max": x_max_val,
                    "n_valid": n_valid_cnt,
                    "methods": cutting_methods_list,
                },
                "stage2_merge": {
                    "trend": "decreasing" if is_dec_trend else "increasing",
                    "n_prebuckets_valid": len(pre_items),
                    "n_final_valid": len(merged_groups),
                    "n_violations_before": n_viol_before,
                    "n_violations_after": n_viol_after,
                    "prebuckets": pre_items,
                    "merged_groups": merged_groups,
                },
            },
            "steps": [step1, step2, step3, step4, step5],
            "comparison": {"methods": comp_rows},
        }
    )


def trace_woe_iv(
    *,
    feature: str,
    dataset_mode: str,
    smoothing: float,
    sign_convention: str,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Step-by-step WoE & IV calculation with both sign conventions verified."""
    if dataset_mode == "toy":
        X_full, y_full = _toy_credit_data()
        if feature not in X_full.columns:
            feature = "ExternalRiskEstimate"
        # Simple 5-bin labels for toy
        bins_series = pd.cut(
            X_full[feature],
            bins=[-10, 0, 60, 70, 80, 100],
            labels=["Special: -9", "<=60", "61-70", "71-80", "81+"],
        ).astype(str)
        data_source = "toy_demo"
    else:
        X_full = runtime["X_train"]
        y_full = runtime["y_train"]
        champ = runtime["champion"]
        if feature not in champ.selected_features:
            feature = champ.selected_features[0]
        b_ids = champ.model.bucket_transform(X_full[champ.selected_features])[feature]
        lbl_map = champ.model.bucketing_.features_bucket_mapping_.get(feature).labels
        bins_series = b_ids.map(lbl_map).astype(str)
        data_source = "real_experiment"

    tbl_sel, iv_sel = woe_iv_reference(bins_series, y_full, smoothing=smoothing, sign_convention=sign_convention)
    tbl_opp, iv_opp = woe_iv_reference(
        bins_series,
        y_full,
        smoothing=smoothing,
        sign_convention="good_over_bad" if sign_convention == "bad_over_good" else "bad_over_good",
    )
    woe1d_df = woe_1d(bins_series, y_full, epsilon=max(smoothing * 1e-4, 1e-5))

    rows_merged = tbl_sel.copy()
    rows_merged["woe_opposite_sign"] = tbl_opp["woe"].values

    total_bad = int((y_full == 1).sum())
    total_good = int((y_full == 0).sum())

    steps = [
        {
            "step_index": 0,
            "title": "Bước 1: Đếm số hồ sơ Tốt (Good) & Xấu (Bad) trong từng giỏ",
            "explanation": f"Tổng mẫu có {total_good:,} khách Good và {total_bad:,} khách Bad. Ta đếm phân bổ của từng giỏ.",
            "why": "Không thể đánh giá độ rủi ro của một giỏ nếu chỉ nhìn số người vỡ nợ mà không biết giỏ đó có bao nhiêu người trả tốt.",
            "formula_latex": r"B = \sum_i b_i, \qquad G = \sum_i g_i",
            "intermediates": {"total_good": total_good, "total_bad": total_bad, "n_bins": int(len(rows_merged))},
            "table": rows_merged[["bin", "count", "good", "bad", "event_rate"]].to_dict(orient="records"),
            "chart_data": {"labels": rows_merged["bin"].tolist(), "good": rows_merged["good"].tolist(), "bad": rows_merged["bad"].tolist()},
            "code_file": "src/credit_scorecard/math_reference.py",
            "highlight_lines": [49, 64],
        },
        {
            "step_index": 1,
            "title": "Bước 2: Tính tỷ trọng phân phối & Làm mượt Laplace (Smoothing)",
            "explanation": f"Chia số Bad (Good) của giỏ cho tổng Bad (Good) toàn tập, cộng thêm tham số làm mượt s = {smoothing}.",
            "why": "Nếu một giỏ có 0 khách Bad hoặc 0 khách Good, phép chia hoặc log(0) sẽ nổ lỗi. Làm mượt Laplace giúp ổn định số học.",
            "formula_latex": r"p_{b,i} = \frac{b_i + s}{B + 2s}, \qquad p_{g,i} = \frac{g_i + s}{G + 2s}",
            "intermediates": {"smoothing_s": smoothing},
            "table": rows_merged[["bin", "good", "bad", "p_good", "p_bad"]].to_dict(orient="records"),
            "chart_data": {"labels": rows_merged["bin"].tolist(), "p_good": rows_merged["p_good"].tolist(), "p_bad": rows_merged["p_bad"].tolist()},
            "code_file": "src/credit_scorecard/math_reference.py",
            "highlight_lines": [65, 69],
        },
        {
            "step_index": 2,
            "title": f"Bước 3: Lấy log tỷ số để tạo Weight of Evidence ({sign_convention})",
            "explanation": (
                "WoE = ln(p_bad / p_good): giá trị DƯƠNG nghĩa là giỏ này rủi ro hơn trung bình."
                if sign_convention == "bad_over_good"
                else "WoE = ln(p_good / p_bad): giá trị DƯƠNG nghĩa là giỏ này an toàn hơn trung bình (quy ước Siddiqi / woe_1d)."
            ),
            "why": "Phép biến đổi log biến tỷ số xác suất thành thang tuyến tính cộng được trong Logistic Regression. Lưu ý repo dùng cả hai quy ước dấu ở các module khác nhau!",
            "formula_latex": r"\mathrm{WoE}_i = \ln\!\left(\frac{p_{b,i}}{p_{g,i}}\right) \quad \text{hoặc} \quad -\ln\!\left(\frac{p_{b,i}}{p_{g,i}}\right)",
            "intermediates": {"sign_convention": sign_convention, "woe1d_sample_bin0": round(float(woe1d_df["woe"].iloc[0]), 4)},
            "table": rows_merged[["bin", "p_good", "p_bad", "woe", "woe_opposite_sign"]].to_dict(orient="records"),
            "chart_data": {"labels": rows_merged["bin"].tolist(), "woe": rows_merged["woe"].tolist(), "woe_opp": rows_merged["woe_opposite_sign"].tolist()},
            "code_file": "src/skorecard/metrics/metrics.py",
            "highlight_lines": [42, 57],
        },
        {
            "step_index": 3,
            "title": "Bước 4: Tính đóng góp Information Value (IV) — Bất biến với dấu WoE",
            "explanation": f"Nhân hiệu (p_bad - p_good) với WoE ở từng giỏ rồi cộng tổng: Total IV = {iv_sel:.4f}.",
            "why": "IV chính là Jeffreys Divergence đo khoảng cách giữa phân phối khách Good và Bad. Dù đảo dấu WoE (IV_opp = "
            + f"{iv_opp:.4f}), IV luôn dương và giống hệt nhau!",
            "formula_latex": r"\mathrm{IV} = \sum_{i} (p_{b,i} - p_{g,i}) \cdot \ln\!\left(\frac{p_{b,i}}{p_{g,i}}\right) \ge 0",
            "intermediates": {"total_iv": round(iv_sel, 6), "total_iv_opposite_sign": round(iv_opp, 6)},
            "table": rows_merged[["bin", "p_good", "p_bad", "woe", "iv_component"]].to_dict(orient="records"),
            "chart_data": {"labels": rows_merged["bin"].tolist(), "iv_component": rows_merged["iv_component"].tolist()},
            "code_file": "src/credit_scorecard/math_reference.py",
            "highlight_lines": [70, 87],
        },
    ]

    return _clean(
        {
            "algorithm": "woe_iv",
            "data_source": data_source,
            "summary": {"feature": feature, "total_iv": round(iv_sel, 4), "sign_convention": sign_convention, "smoothing": smoothing},
            "steps": steps,
        }
    )


def trace_newton_raphson(
    *,
    dataset_mode: str,
    features: list[str],
    l2_reg: float,
    max_iter: int,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Run real Newton-Raphson IRLS step-by-step and generate 2D/3D log-likelihood surface."""
    champ = runtime["champion"]
    valid_feats = [f for f in features if f in champ.selected_features]
    if not valid_feats:
        valid_feats = ["ExternalRiskEstimate", "NetFractionRevolvingBurden"]

    if dataset_mode == "toy":
        X_toy, y_toy = _toy_credit_data(seed=7, n=180)
        use_feats = [f for f in valid_feats if f in X_toy.columns][:2]
        if len(use_feats) < 2:
            use_feats = ["ExternalRiskEstimate", "NetFractionRevolvingBurden"]
        X_raw = X_toy[use_feats].copy()
        # Standardize toy features for clean 2D geometry
        X_mat = (X_raw.to_numpy(dtype=float) - X_raw.mean().to_numpy()) / np.maximum(X_raw.std().to_numpy(), 1e-6)
        y_arr = y_toy.to_numpy(dtype=float)
        data_source = "toy_demo"
        feat_names = use_feats
    else:
        X_woe_full = runtime["X_train_woe"]
        X_mat = X_woe_full[valid_feats].to_numpy(dtype=float)
        y_arr = runtime["y_train"].to_numpy(dtype=float)
        data_source = "real_experiment"
        feat_names = valid_feats

    n, k = X_mat.shape
    X_design = np.column_stack([np.ones(n), X_mat])
    beta = np.zeros(k + 1, dtype=float)
    steps: list[dict[str, Any]] = []
    trajectory: list[dict[str, float]] = []

    # Keep the same examples across iterations so the learner can follow one row.
    examples = np.linspace(0, n - 1, min(n, 6), dtype=int)
    for it in range(0, max_iter + 1):
        z = X_design @ beta
        probs = stable_sigmoid(z)
        ll = logistic_log_likelihood(beta, X_design, y_arr, l2_reg=l2_reg)
        grad, hess = logistic_gradient_and_hessian(beta, X_design, y_arr, l2_reg=l2_reg)
        auc_it = float(roc_auc_score(y_arr, probs))
        grad_norm = float(np.linalg.norm(grad))
        hess_diag = np.diag(hess)

        step_vec = np.linalg.solve(hess, grad)
        step_norm = float(np.max(np.abs(step_vec)))

        trajectory.append(
            {
                "iter": it,
                "b1": float(beta[1]),
                "b2": float(beta[2]) if k >= 2 else float(beta[0]),
                "nll": float(-ll / n),
            }
        )

        boundary = None
        if k == 2 and abs(beta[2]) > 1e-6:
            x1_vals = np.linspace(float(X_mat[:, 0].min()) - 0.3, float(X_mat[:, 0].max()) + 0.3, 25)
            x2_vals = -(beta[0] + beta[1] * x1_vals) / beta[2]
            boundary = {"x1": x1_vals.tolist(), "x2": x2_vals.tolist()}

        coef_rows = [{"param": "Intercept (b0)", "beta": round(float(beta[0]), 5), "grad": round(float(grad[0]), 5), "hess_diag": round(float(hess_diag[0]), 2)}]
        for idx, fn in enumerate(feat_names, start=1):
            coef_rows.append(
                {
                    "param": fn,
                    "beta": round(float(beta[idx]), 5),
                    "grad": round(float(grad[idx]), 5),
                    "hess_diag": round(float(hess_diag[idx]), 2),
                }
            )

        steps.append(
            {
                "step_index": it,
                "title": f"Vòng lặp Newton-Raphson t = {it}" + (" (Khởi tạo β = 0)" if it == 0 else ""),
                "explanation": (
                    f"Tại t={it}: Log-Likelihood = {ll:.2f}, ||∇ℓ|| = {grad_norm:.4e}, bước nhảy lớn nhất = {step_norm:.4e}, Train AUC = {auc_it:.4f}."
                ),
                "why": "Newton-Raphson dùng cả độ dốc (Gradient) lẫn độ cong (Hessian = X^T W X) nên hội tụ theo bậc hai chỉ sau vài bước, thay vì dò từng bước nhỏ như Gradient Descent.",
                "formula_latex": r"\beta^{(t+1)} = \beta^{(t)} - H(\beta^{(t)})^{-1}\nabla \ell(\beta^{(t)}), \quad H = X^\top \mathrm{diag}(p(1-p)) X + \lambda D,\ D=\mathrm{diag}(0,1,\ldots,1)",
                "intermediates": {
                    "iteration": it,
                    "log_likelihood": round(ll, 4),
                    "mean_nll": round(-ll / n, 5),
                    "grad_norm": round(grad_norm, 6),
                    "step_max_abs": round(step_norm, 6),
                    "train_auc": round(auc_it, 4),
                },
                "table": coef_rows,
                "chart_data": {
                    "boundary": boundary,
                    "update": {
                        "beta": beta.tolist(),
                        "gradient": grad.tolist(),
                        "hessian": hess.tolist(),
                        "delta": step_vec.tolist(),
                        "samples": [
                            {
                                "index": int(j), "x": X_mat[j].tolist(), "y": int(y_arr[j]),
                                "logit": z[j], "pd": probs[j],
                                "loss": np.logaddexp(0.0, z[j]) - y_arr[j] * z[j],
                            }
                            for j in examples
                        ],
                    },
                },
                "code_file": "src/credit_scorecard/math_reference.py",
                "highlight_lines": [116, 163],
            }
        )

        if it == max_iter or (it > 0 and step_norm < 1e-7):
            break
        beta = beta - step_vec

    # Build 25x25 3D NLL surface around converged (b1, b2 or b0)
    b1_c = float(beta[1])
    b2_c = float(beta[2]) if k >= 2 else float(beta[0])
    b1_grid = np.linspace(min(0.0, b1_c) - 0.6, max(0.0, b1_c) + 0.6, 25)
    b2_grid = np.linspace(min(0.0, b2_c) - 0.6, max(0.0, b2_c) + 0.6, 25)
    z_grid = np.zeros((25, 25), dtype=float)
    beta_probe = beta.copy()
    for i, b1v in enumerate(b1_grid):
        for j, b2v in enumerate(b2_grid):
            beta_probe[1] = b1v
            if k >= 2:
                beta_probe[2] = b2v
            else:
                beta_probe[0] = b2v
            z_grid[i, j] = -logistic_log_likelihood(beta_probe, X_design, y_arr, l2_reg=l2_reg) / n

    # Scatter sample (max 150 pts for 2D plot)
    sub_idx = np.linspace(0, n - 1, min(n, 150), dtype=int)
    scatter_2d = (
        {
            "x1": X_mat[sub_idx, 0].tolist(),
            "x2": X_mat[sub_idx, 1].tolist(),
            "y": y_arr[sub_idx].astype(int).tolist(),
            "x1_label": feat_names[0],
            "x2_label": feat_names[1],
        }
        if k >= 2
        else None
    )

    return _clean(
        {
            "algorithm": "newton_raphson_irls",
            "data_source": data_source,
            "summary": {
                "n_obs": n,
                "features": feat_names,
                "converged_iterations": len(steps) - 1,
                "final_auc": steps[-1]["intermediates"]["train_auc"],
                "scatter_2d": scatter_2d,
            },
            "steps": steps,
            "surface_3d": {
                "x_label": f"beta({feat_names[0]})",
                "y_label": f"beta({feat_names[1]})" if k >= 2 else "Intercept",
                "z_label": "Mean Negative Log-Likelihood",
                "x": b1_grid.tolist(),
                "y": b2_grid.tolist(),
                "z": z_grid.tolist(),
                "trajectory": trajectory,
            },
        }
    )


def trace_regularization_and_constraints(
    *,
    dataset_mode: str,
    l1_c: float,
    l2_c: float,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Compare L1 sparsity, L2 shrinkage, Unconstrained WoE LR (suppressors), and L-BFGS-B beta >= 0."""
    if dataset_mode == "toy":
        X_tr, y_tr = _toy_credit_data(seed=11, n=220)
        # Add collinear suppressor column on purpose for toy demo
        X_tr["ExternalRiskCopyNoise"] = X_tr["ExternalRiskEstimate"] + np.random.default_rng(11).normal(0, 2, len(X_tr))
        X_va, y_va = _toy_credit_data(seed=99, n=120)
        X_va["ExternalRiskCopyNoise"] = X_va["ExternalRiskEstimate"] + np.random.default_rng(99).normal(0, 2, len(X_va))
        specials = {c: {"NoBureau": [-9]} for c in X_tr.columns}
        buck_cfg = {"prebucket_max_bins": 8, "prebucket_min_bin_size": 0.05, "final_max_bins": 4, "final_min_bin_size": 0.08, "monotonic_trend": "auto_asc_desc"}
        data_source = "toy_demo"
    else:
        X_tr, y_tr = runtime["X_train"], runtime["y_train"]
        X_va, y_va = runtime["X_val"], runtime["y_val"]
        specials = runtime["specials"]
        buck_cfg = runtime["config"]["bucketing"]
        data_source = "real_experiment"

    # 1. Raw L1 vs L2 Logistic
    m_l2 = train_baseline_logistic(X_tr, y_tr, special_values=[-9, -8, -7], penalty="l2", C=l2_c, random_state=42)
    m_l1 = train_baseline_logistic(X_tr, y_tr, special_values=[-9, -8, -7], penalty="l1", C=l1_c, random_state=42)

    raw_cols = list(m_l2.named_steps["special_indicators"].transform(X_tr.head(1)).columns)
    l2_coefs = m_l2.named_steps["clf"].coef_[0]
    l1_coefs = m_l1.named_steps["clf"].coef_[0]
    n_zero_l1 = int(np.sum(np.abs(l1_coefs) < 1e-8))

    reg_table = [
        {"feature": col, "l2_coef": round(float(c2), 4), "l1_coef": round(float(c1), 4), "l1_zeroed": bool(abs(c1) < 1e-8)}
        for col, c2, c1 in sorted(zip(raw_cols, l2_coefs, l1_coefs), key=lambda x: abs(x[1]), reverse=True)[:18]
    ]

    # 2. WoE Unconstrained (pre-pruning) vs Non-Negative L-BFGS-B
    feats_iv, _, X_woe_tr = select_features_by_iv_and_corr(X_tr, y_tr, specials, buck_cfg, min_iv=0.02, max_corr=0.75, return_woe=True)
    Xw = X_woe_tr[feats_iv].to_numpy(dtype=float)
    lr_unc = SklearnLogisticRegression(solver="lbfgs", C=1e6, max_iter=1000, random_state=42).fit(Xw, y_tr)

    X_des = np.column_stack([np.ones(len(Xw)), Xw])
    y_arr = y_tr.to_numpy(dtype=float)
    res = minimize(
        lambda b: -logistic_log_likelihood(b, X_des, y_arr),
        np.zeros(len(feats_iv) + 1),
        jac=lambda b: logistic_gradient_and_hessian(b, X_des, y_arr)[0],
        method="L-BFGS-B",
        bounds=[(None, None)] + [(0.0, None)] * len(feats_iv),
    )
    woe_cmp = []
    for i, f in enumerate(feats_iv):
        c_u = float(lr_unc.coef_[0][i])
        c_nn = float(res.x[i + 1])
        woe_cmp.append({"feature": f, "unconstrained_coef": round(c_u, 4), "nonneg_lbfgsb_coef": round(c_nn, 4), "is_suppressor": bool(c_u < 0)})

    steps = [
        {
            "step_index": 0,
            "title": f"Bước 1: Regularization L2 (C={l2_c}) vs L1 (C={l1_c}) trên Raw Features",
            "explanation": f"L1 đưa đúng {n_zero_l1}/{len(raw_cols)} hệ số về 0.0 (tạo thưa tự động), trong khi L2 chỉ co nhỏ các hệ số về gần 0.",
            "why": "L1 thêm phạt |β| tạo góc nhọn nên triệt tiêu biến nhiễu; L2 thêm phạt β² chia đều trọng số giữa các biến tương quan.",
            "formula_latex": r"\min_{\beta} \; -\ell(\beta) + \frac{1}{C}\sum_j |\beta_j| \;\text{(L1)} \quad\text{vs}\quad -\ell(\beta) + \frac{1}{2C}\sum_j \beta_j^2 \;\text{(L2)}",
            "intermediates": {
                "l2_val_auc": round(float(roc_auc_score(y_va, m_l2.predict_proba(X_va)[:, 1])), 4),
                "l1_val_auc": round(float(roc_auc_score(y_va, m_l1.predict_proba(X_va)[:, 1])), 4),
                "l1_zeroed_features": n_zero_l1,
                "total_encoded_features": len(raw_cols),
            },
            "table": reg_table,
            "chart_data": {"rows": reg_table},
            "code_file": "src/credit_scorecard/modeling.py",
            "highlight_lines": [425, 488],
        },
        {
            "step_index": 1,
            "title": "Bước 2: WoE Không ràng buộc (lộ Suppressor) vs L-BFGS-B (β_j ≥ 0)",
            "explanation": "Trước khi tỉa suppressor, hồi quy WoE không ràng buộc sinh ra hệ số âm (ngược dấu rủi ro). L-BFGS-B với cận dưới 0 ép các biến này về 0.0.",
            "why": "Chứng minh hai phương pháp (cắt tỉa lặp vs tối ưu có ràng buộc) hội tụ về cùng một kết luận: các biến suppressor không có đóng góp dương biên.",
            "formula_latex": r"\min_{\beta_0 \in \mathbb{R},\; \beta_j \ge 0} \; -\ell(\beta_0, \beta)",
            "intermediates": {
                "n_suppressors_found": sum(1 for r in woe_cmp if r["is_suppressor"]),
                "n_features_tested": len(woe_cmp),
            },
            "table": woe_cmp,
            "chart_data": {"rows": woe_cmp},
            "code_file": "src/credit_scorecard/modeling.py",
            "highlight_lines": [385, 423],
        },
    ]

    return _clean({"algorithm": "regularization_constraints", "data_source": data_source, "steps": steps})


def trace_gbdt_boosting(
    *,
    model_type: str,
    dataset_mode: str,
    learning_rate: float,
    max_depth: int,
    n_estimators: int,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Train a CPU-fast GBDT and emit stage-by-stage boosting trace (loss, residuals, Train/Val AUC)."""
    if dataset_mode == "toy":
        X_tr, y_tr = _toy_credit_data(seed=21, n=300)
        X_va, y_va = _toy_credit_data(seed=22, n=150)
        data_source = "toy_demo"
    else:
        X_tr = runtime["X_train"].iloc[:2000]
        y_tr = runtime["y_train"].iloc[:2000]
        X_va = runtime["X_val"].iloc[:1000]
        y_va = runtime["y_val"].iloc[:1000]
        data_source = "real_experiment"

    if model_type == "xgboost":
        clf = xgb.XGBClassifier(
            n_estimators=n_estimators,
            learning_rate=learning_rate,
            max_depth=max_depth,
            min_child_weight=10.0,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_lambda=2.0,
            eval_metric="logloss",
            random_state=42,
            n_jobs=-1,
        )
        clf.fit(X_tr, y_tr)
        code_file, hl = "src/credit_scorecard/modeling.py", [542, 582]
    else:
        clf = lgb.LGBMClassifier(
            n_estimators=n_estimators,
            learning_rate=learning_rate,
            max_depth=max_depth,
            num_leaves=min(2**max_depth - 1, 31),
            min_child_samples=30,
            subsample=0.8,
            subsample_freq=1,
            colsample_bytree=0.8,
            reg_lambda=2.0,
            random_state=42,
            verbose=-1,
            n_jobs=-1,
        )
        clf.fit(X_tr, y_tr)
        code_file, hl = "src/credit_scorecard/modeling.py", [490, 540]

    # A step represents exactly one fitted tree. The initial raw margin includes
    # the library base score, so never attribute the first margin to tree 1 alone.
    steps = []
    history = []
    previous_margin = None
    for idx in range(n_estimators):
        t = idx + 1
        if model_type == "xgboost":
            margin = clf.predict(X_tr, iteration_range=(0, t), output_margin=True).astype(float)
            p_va = clf.predict_proba(X_va, iteration_range=(0, t))[:, 1]
        else:
            margin = clf.predict(X_tr, num_iteration=t, raw_score=True)
            p_va = clf.predict_proba(X_va, num_iteration=t)[:, 1]
        p_tr = stable_sigmoid(margin)

        tr_ll = float(log_loss(y_tr, p_tr))
        va_ll = float(log_loss(y_va, p_va))
        tr_auc = float(roc_auc_score(y_tr, p_tr))
        va_auc = float(roc_auc_score(y_va, p_va))
        mean_abs_res = float(np.mean(np.abs(y_tr.to_numpy() - p_tr)))
        history.append(
            {
                "tree": t,
                "train_logloss": round(tr_ll, 4),
                "val_logloss": round(va_ll, 4),
                "train_auc": round(tr_auc, 4),
                "val_auc": round(va_auc, 4),
                "mean_abs_residual": round(mean_abs_res, 4),
            }
        )

        # Sample 5 residuals to show what the NEXT tree learns to fix
        sample_res = [
            {
                "row": i,
                "y_true": int(y_tr.iloc[i]),
                "pred_pd": p_tr[i],
                "residual_y_minus_p": float(y_tr.iloc[i] - p_tr[i]),
                "margin": margin[i],
                "tree_delta": None if previous_margin is None else margin[i] - previous_margin[i],
            }
            for i in range(5)
        ]
        previous_margin = margin
        steps.append(
            {
                "step_index": idx,
                "title": f"Boosting Vòng t = {t} / {n_estimators} ({model_type.upper()})",
                "explanation": f"Sau {t} cây: Train AUC = {tr_auc:.4f}, Val AUC = {va_auc:.4f}, phần dư trung bình |y - p| = {mean_abs_res:.4f}.",
                "why": "Mỗi cây mới không dự đoán trực tiếp Good/Bad, mà dự đoán phần dư (gradient âm của log-loss) còn sót lại rồi cộng thêm η·h_t(x).",
                "formula_latex": r"F_t(x) = F_{t-1}(x) + \eta \cdot h_t(x), \qquad r_i^{(t)} = y_i - \sigma(F_{t-1}(x_i))",
                "intermediates": history[-1],
                "table": sample_res,
                "chart_data": {"history": list(history)},
                "code_file": code_file,
                "highlight_lines": hl,
            }
        )

    imp = pd.DataFrame({"feature": X_tr.columns, "importance": clf.feature_importances_}).sort_values("importance", ascending=False).head(10)
    return _clean(
        {
            "algorithm": f"gbdt_{model_type}",
            "data_source": data_source,
            "summary": {"model_type": model_type, "train_count": len(y_tr), "val_count": len(y_va), "final_val_auc": history[-1]["val_auc"], "top_features": imp.to_dict(orient="records")},
            "steps": steps,
        }
    )


def score_custom_applicant(
    *,
    feature_values: dict[str, float],
    active_cutoff: float,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Run real Champion Scorecard + Linear SHAP + Reason Codes on a custom/edited applicant."""
    champ = runtime["champion"]
    X_train = runtime["X_train"]
    selected = champ.selected_features

    row_data: dict[str, float] = {}
    for col in selected:
        if col in feature_values:
            row_data[col] = float(feature_values[col])
        else:
            s = X_train[col]
            valid = s[~s.isin([-9, -8, -7])]
            row_data[col] = float(valid.median()) if len(valid) else -9.0

    row_df = pd.DataFrame([row_data])
    buckets_df = champ.model.bucket_transform(row_df[selected])
    woe_df = champ.woe_transform(row_df)
    pts_df = champ.score_features(row_df)
    int_score = int(champ.score(row_df).iloc[0])
    cont_score = float(champ.exact_score(row_df)[0])
    pd_val = float(champ.predict_proba(row_df)[0])
    grades, grade_decisions = champ.assign_risk_grade([int_score])
    reasons = champ.explain_reasons(row_df, top_k=3, _feat_pts=pts_df)[0]

    # Exact Linear SHAP
    lr = champ.model.pipeline_.named_steps["model"]
    lin_exp = shap.LinearExplainer(lr, runtime["X_train_woe"])
    shap_vals = np.asarray(lin_exp.shap_values(woe_df), dtype=float)[0]
    base_lo = float(np.asarray(lin_exp.expected_value).ravel()[0])

    # Per-feature complete audit trail
    pts_table = champ.scorecard_points.get_scorecard_points()
    fbm = champ.model.bucketing_.features_bucket_mapping_
    breakdown = []
    for i, col in enumerate(selected):
        b_id = int(buckets_df[col].iloc[0])
        b_label = fbm.get(col).labels.get(b_id, str(b_id))
        coef_j = float(lr.coef_[0][i])
        woe_j = float(woe_df[col].iloc[0])
        pts_j = int(pts_df[col].iloc[0])
        max_pts_j = int(pts_table[pts_table["feature"] == col]["Points"].max())
        breakdown.append(
            {
                "feature": col,
                "raw_value": row_data[col],
                "bucket_id": b_id,
                "bucket_label": b_label,
                "woe": woe_j,
                "coef": coef_j,
                "logit_contribution": coef_j * woe_j,
                "points": pts_j,
                "max_possible_points": max_pts_j,
                "point_deficit": max_pts_j - pts_j,
                "shap_log_odds": round(float(shap_vals[i]), 5),
            }
        )

    reconstructed_pd = float(stable_sigmoid(np.array([base_lo + float(np.sum(shap_vals))]))[0])
    cutoff_decision = "Approve" if int_score >= active_cutoff else "Reject"

    return _clean(
        {
            "data_source": "live_simulation",
            "credit_score": int_score,
            "exact_continuous_score": round(cont_score, 2),
            "rounding_diff_pts": round(int_score - cont_score, 2),
            "pd": round(pd_val, 5),
            "logit": round(float(np.log(pd_val / max(1.0 - pd_val, 1e-9))), 5),
            "risk_grade": grades[0],
            "risk_grade_policy": grade_decisions[0],
            "active_cutoff": active_cutoff,
            "cutoff_decision": cutoff_decision,
            "top_reason_codes": reasons,
            "intercept": round(float(lr.intercept_[0]), 5),
            "shap_base_log_odds": round(base_lo, 5),
            "shap_reconstructed_pd": round(reconstructed_pd, 6),
            "shap_abs_error": float(abs(reconstructed_pd - pd_val)),
            "breakdown": breakdown,
        }
    )


def simulate_policy(
    *,
    cutoff: float,
    target_prior: float,
    lgd: float,
    margin: float,
    ead: float,
    bundle: dict[str, Any],
) -> dict[str, Any]:
    """Live credit policy & prior-correction simulator on cached Test predictions + 3D profit surface."""
    tp = bundle["test_predictions"]
    y_test = np.asarray(tp["y_test"], dtype=int)
    scores_test = np.asarray(tp["scores_test"], dtype=float)
    p_sample = np.asarray(tp["probs_test"]["Champion WoE Scorecard (Pruned)"], dtype=float)
    sample_prior = 0.50

    adj_pd = pd_prior_correction_reference(p_sample, sample_prior=sample_prior, target_prior=target_prior)
    breakeven_pd = margin / (margin + lgd)
    app = scores_test >= cutoff
    n_total = len(y_test)
    n_app = int(app.sum())

    if n_app > 0:
        app_mean_pd = float(adj_pd[app].mean())
        app_obs_dr = float(y_test[app].mean())
        el_per_approved = app_mean_pd * lgd * ead
        econ_app = expected_loss_profit_reference(adj_pd[app], ead=ead, lgd=lgd, profit_margin_good=margin)
        exp_profit_per_app = float(econ_app["portfolio_total_ep"] / n_total)
        real_profit_per_app = float(np.sum((1 - y_test[app]) * margin * ead - y_test[app] * lgd * ead) / n_total)
    else:
        app_mean_pd = 0.0
        app_obs_dr = 0.0
        el_per_approved = 0.0
        exp_profit_per_app = 0.0
        real_profit_per_app = 0.0

    # Prior-adjusted break-even optimal approval (approving everyone with adj_pd <= breakeven_pd)
    opt_mask = adj_pd <= breakeven_pd
    opt_approval_rate = float(opt_mask.mean())

    # 15x15 3D Expected Profit Surface across LGD and Margin at active cutoff
    lgd_grid = np.linspace(0.25, 0.70, 15)
    margin_grid = np.linspace(0.05, 0.22, 15)
    profit_surface = np.zeros((15, 15), dtype=float)
    for i, l_val in enumerate(lgd_grid):
        for j, m_val in enumerate(margin_grid):
            if n_app > 0:
                ep = np.sum((1.0 - adj_pd[app]) * m_val * ead - adj_pd[app] * l_val * ead) / n_total
            else:
                ep = 0.0
            profit_surface[i, j] = round(float(ep), 2)

    return _clean(
        {
            "data_source": "live_simulation",
            "inputs": {"cutoff": cutoff, "target_prior": target_prior, "lgd": lgd, "margin": margin, "ead": ead},
            "metrics": {
                "n_total": n_total,
                "approved_cnt": n_app,
                "approval_rate": round(n_app / n_total, 4),
                "approved_mean_pd_adjusted": round(app_mean_pd, 4),
                "approved_observed_bad_rate_50pct_sample": round(app_obs_dr, 4),
                "breakeven_pd": round(breakeven_pd, 4),
                "el_per_approved_usd": round(el_per_approved, 2),
                "expected_profit_per_app_usd": round(exp_profit_per_app, 2),
                "realized_profit_per_app_usd": round(real_profit_per_app, 2),
                "realized_profit_per_app_50pct_sample_usd": round(real_profit_per_app, 2),
                "prior_breakeven_approval_rate": round(opt_approval_rate, 4),
                "score_convention": "integer_scorecard",
                "el_denominator": f"N_approved ({n_app})",
                "expected_profit_denominator": f"N_total ({n_total})",
                "denominators_note": "EL/Approved chia cho N_approved; Expected & Realized Profit/App chia cho N_total (= 2,000).",
            },
            "surface_3d": {
                "x_label": "LGD",
                "y_label": "Profit Margin (m)",
                "z_label": "Expected Profit / App (USD)",
                "x": lgd_grid.tolist(),
                "y": margin_grid.tolist(),
                "z": profit_surface.tolist(),
            },
        }
    )


def evaluate_threshold(*, model_key: str, threshold: float, bundle: dict[str, Any]) -> dict[str, Any]:
    """Compute live Confusion Matrix and metrics on cached Test predictions for any PD threshold."""
    tp_map = bundle["test_predictions"]
    if model_key not in tp_map["probs_test"]:
        raise KeyError(f"Unknown model_key: {model_key}")
    y = np.asarray(tp_map["y_test"], dtype=int)
    p = np.asarray(tp_map["probs_test"][model_key], dtype=float)
    pred = (p >= threshold).astype(int)

    tp = int(np.sum((pred == 1) & (y == 1)))
    fp = int(np.sum((pred == 1) & (y == 0)))
    tn = int(np.sum((pred == 0) & (y == 0)))
    fn = int(np.sum((pred == 0) & (y == 1)))

    n = len(y)
    acc = (tp + tn) / n
    prec = tp / max(tp + fp, 1)
    rec = tp / max(tp + fn, 1)
    fpr = fp / max(fp + tn, 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-12)

    return _clean(
        {
            "data_source": "real_experiment",
            "model_key": model_key,
            "threshold": threshold,
            "confusion_matrix": {"tp": tp, "fp": fp, "tn": tn, "fn": fn, "total": n},
            "metrics": {
                "accuracy": round(acc, 4),
                "precision": round(prec, 4),
                "recall_tpr": round(rec, 4),
                "fpr": round(fpr, 4),
                "specificity": round(tn / max(tn + fp, 1), 4),
                "f1": round(f1, 4),
                "approval_rate": round((tn + fn) / n, 4),
                "bad_capture_rate": round(rec, 4),
                "predicted_default_rate": round((tp + fp) / n, 4),
                "approved_good_if_reject_high_pd": tn,
                "approved_bad_if_reject_high_pd": fn,
            },
        }
    )


def simulate_psi_and_shock(
    *,
    ere_shift: float,
    rev_shift: float,
    delq_shift: float,
    lgd: float,
    cutoff: float,
    constant_demo: bool,
    runtime: dict[str, Any],
) -> dict[str, Any]:
    """Run live feature-level adverse shock sensitivity + PSI calculation (with optional constant-shift demo)."""
    if constant_demo:
        same = psi_reference(np.full(200, 600.0), np.full(200, 600.0))
        shifted = psi_reference(np.full(200, 600.0), np.full(200, 700.0))
        return _clean(
            {
                "data_source": "toy_demo",
                "constant_demo": {"unshifted": same, "shifted_600_to_700": shifted},
            }
        )

    champ = runtime["champion"]
    X_test = runtime["X_test"]
    ead = float(runtime["config"]["business"]["ead_usd"])
    base_lgd = float(runtime["config"]["business"]["lgd"])

    base_pd = champ.predict_proba(X_test)
    base_score = champ.score(X_test)
    base_el = float(base_pd.mean() * base_lgd * ead)

    X_shock = X_test.copy()
    if ere_shift != 0 and "ExternalRiskEstimate" in X_shock.columns:
        m = X_shock["ExternalRiskEstimate"] > 0
        X_shock.loc[m, "ExternalRiskEstimate"] = np.clip(X_shock.loc[m, "ExternalRiskEstimate"] + ere_shift, 30, 95)
    if rev_shift != 0 and "NetFractionRevolvingBurden" in X_shock.columns:
        m = X_shock["NetFractionRevolvingBurden"] >= 0
        X_shock.loc[m, "NetFractionRevolvingBurden"] = np.clip(X_shock.loc[m, "NetFractionRevolvingBurden"] + rev_shift, 0, 150)
    if delq_shift != 0 and "PercentTradesNeverDelq" in X_shock.columns:
        m = X_shock["PercentTradesNeverDelq"] >= 0
        X_shock.loc[m, "PercentTradesNeverDelq"] = np.clip(X_shock.loc[m, "PercentTradesNeverDelq"] + delq_shift, 0, 100)

    shock_pd = champ.predict_proba(X_shock)
    shock_score = champ.score(X_shock)
    psi_res = psi_reference(base_score, shock_score)
    shock_el = float(shock_pd.mean() * lgd * ead)

    return _clean(
        {
            "data_source": "live_simulation",
            "baseline": {
                "mean_pd": round(float(base_pd.mean()), 4),
                "mean_score": round(float(base_score.mean()), 1),
                "approval_rate": round(float((base_score >= cutoff).mean()), 4),
                "el_per_loan_usd": round(base_el, 2),
                "scores": base_score.to_numpy().tolist(),
            },
            "shocked": {
                "mean_pd": round(float(shock_pd.mean()), 4),
                "pd_uplift_bps": int(round((shock_pd.mean() - base_pd.mean()) * 10_000)),
                "mean_score": round(float(shock_score.mean()), 1),
                "score_psi": psi_res["psi"],
                "psi_status": psi_res["status"],
                "approval_rate": round(float((shock_score >= cutoff).mean()), 4),
                "el_per_loan_usd": round(shock_el, 2),
                "el_increase_pct": round(100.0 * (shock_el - base_el) / max(base_el, 1e-6), 2),
                "scores": shock_score.to_numpy().tolist(),
            },
        }
    )
