"""Cross-layer numerical audit and cache/runtime/frontend/README consistency tests."""

from __future__ import annotations

import math
from pathlib import Path

from fastapi.testclient import TestClient

from learning_lab.backend.app import app

REPO_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_CHAPTERS_DIR = REPO_ROOT / "learning_lab" / "frontend" / "src" / "chapters"
LAB_README_PATH = REPO_ROOT / "learning_lab" / "README.md"


def test_numerical_audit_core_metrics():
    """Verify all core FICO HELOC counts, modeling metrics, PDO, SHAP, PSI, and leakage metrics."""
    with TestClient(app) as client:
        ov = client.get("/api/bundle/overview").json()
        mod = client.get("/api/bundle/modeling").json()
        sc = client.get("/api/bundle/scorecard-xai").json()

        # 1. Dataset size & Train / Val / Test split
        assert ov["meta"]["n_total"] == 10000
        assert ov["meta"]["n_train"] == 6000
        assert ov["meta"]["n_val"] == 2000
        assert ov["meta"]["n_test"] == 2000

        # 2. All--9 count vs ExternalRiskEstimate == -9 count across splits
        dq = ov["data_quality"]
        assert dq["full"]["all_neg9_no_bureau_rows"] == 557
        assert dq["full"]["ere_neg9_rows"] == 567
        assert dq["train"]["all_neg9_no_bureau_rows"] == 344
        assert dq["train"]["ere_neg9_rows"] == 351
        assert dq["val"]["all_neg9_no_bureau_rows"] == 102
        assert dq["val"]["ere_neg9_rows"] == 103
        assert dq["test"]["all_neg9_no_bureau_rows"] == 111
        assert dq["test"]["ere_neg9_rows"] == 113

        # 3. Leakage comparison present and shows realistic shift
        leak = ov["leakage_comparison"]
        assert leak["clean"]["fit_rows"] == 6000
        assert leak["leaked"]["fit_rows"] == 10000
        assert leak["leaked"]["test_auc"] > leak["clean"]["test_auc"]

        # 4. Feature selection & suppressors
        assert len(mod["feature_selection"]["selected_features"]) == 13
        assert len(mod["feature_selection"]["pruned_suppressors"]) == 3

        # 5. Champion Test AUC & KS
        champ_test = next(
            r for r in mod["benchmark"]["metrics_table"]
            if r["split"] == "Test" and "Champion" in str(r["model"])
        )
        assert abs(float(champ_test["roc_auc"]) - 0.7950) < 0.0005
        assert abs(float(champ_test["ks"]) - 0.4570) < 0.0005

        # 6. ERE IV & WoE invariants
        ere_sel = next(r for r in mod["feature_selection"]["table"] if r["feature"] == "ExternalRiskEstimate")
        assert abs(float(ere_sel["iv"]) - 0.9575) < 0.001

        woe_res = client.post(
            "/api/visualize/woe",
            json={"feature": "ExternalRiskEstimate", "dataset_mode": "real", "smoothing": 0.5, "sign_convention": "bad_over_good"},
        ).json()
        assert abs(float(woe_res["steps"][3]["intermediates"]["total_iv"]) - 0.9566) < 0.002

        # 7. PDO scaling & score rounding audit
        rounding = sc["scorecard"]["rounding_test"]
        assert float(rounding["score_exact_corr"]) > 0.999
        assert float(rounding["max_abs_diff_pts"]) <= 6.5

        # 8. SHAP additivity reconstruction exactness
        shap_audit = sc["explainability"]["shap_audit"]
        assert shap_audit["champion_additive_exact"] is True
        assert float(shap_audit["champion_max_prob_abs_error"]) < 1e-12
        top3 = sc["explainability"]["scorecard_shap_summary"][:3]
        assert top3[0]["feature"] == "MSinceMostRecentInqexcl7days"
        assert abs(float(top3[0]["mean_abs_shap"]) - 0.32853) < 0.001
        assert abs(float(top3[1]["mean_abs_shap"]) - 0.26406) < 0.001
        assert abs(float(top3[2]["mean_abs_shap"]) - 0.23984) < 0.001

        # 9. Train -> Test Score PSI
        assert abs(float(ov["governance"]["score_psi"]["psi"]) - 0.0048) < 0.0005
        assert ov["governance"]["score_psi"]["status"] == "Stable"


def test_cache_vs_live_runtime_economic_consistency():
    """Verify economic_comparison Champion row == cost_cutoff_test (640) == live simulate_policy."""
    with TestClient(app) as client:
        sc = client.get("/api/bundle/scorecard-xai").json()
        cd = sc["calibration_decisioning"]

        champ_econ = next(r for r in cd["economic_comparison"] if "Champion" in str(r["model"]))
        cutoff_640 = next(r for r in cd["cost_cutoff_test"] if r.get("cutoff_score") == 640)
        live = client.post(
            "/api/decisioning/simulate",
            json={"cutoff": 640, "target_prior": 0.50, "lgd": 0.45, "margin": 0.12, "ead": 10000},
        ).json()["metrics"]

        # Exact Integer Scorecard unity across all three sources
        assert int(champ_econ["test_approved_cnt"]) == int(cutoff_640["approved_cnt"]) == int(live["approved_cnt"]) == 353
        assert math.isclose(float(champ_econ["test_approval_rate"]), float(live["approval_rate"]), abs_tol=1e-4)
        assert math.isclose(float(champ_econ["test_el_per_approved_usd"]), float(cutoff_640["el_per_approved_usd"]), abs_tol=0.02)
        assert math.isclose(float(champ_econ["test_el_per_approved_usd"]), float(live["el_per_approved_usd"]), abs_tol=0.02)
        assert math.isclose(float(champ_econ["test_expected_profit_per_app_usd"]), float(cutoff_640["expected_profit_per_app_usd"]), abs_tol=0.02)
        assert math.isclose(float(champ_econ["test_expected_profit_per_app_usd"]), float(live["expected_profit_per_app_usd"]), abs_tol=0.02)
        assert math.isclose(float(champ_econ["test_realized_profit_per_app_usd"]), float(cutoff_640["realized_profit_per_app_usd"]), abs_tol=0.02)
        assert math.isclose(float(champ_econ["test_realized_profit_per_app_usd"]), float(live["realized_profit_per_app_usd"]), abs_tol=0.02)

        # Verify exact reference values ($564.04 / $85.70 / $72.15)
        assert math.isclose(float(live["el_per_approved_usd"]), 564.04, abs_tol=0.05)
        assert math.isclose(float(live["expected_profit_per_app_usd"]), 85.70, abs_tol=0.05)
        assert math.isclose(float(live["realized_profit_per_app_usd"]), 72.15, abs_tol=0.05)

        # Continuous PDO reference transparently preserved for comparison
        cont = cd["champion_continuous_pdo_reference"]
        assert int(cont["test_approved_cnt"]) == 359
        assert math.isclose(float(cont["test_expected_profit_per_app_usd"]), 85.91, abs_tol=0.05)
        assert math.isclose(float(cont["test_realized_profit_per_app_usd"]), 75.75, abs_tol=0.05)
        assert math.isclose(float(cont["test_el_per_approved_usd"]), 569.50, abs_tol=0.05)


def test_no_stale_hardcoded_numbers_in_frontend_and_readme():
    """Guard against stale numbers returning in React chapter files or learning_lab/README.md."""
    stale_tokens = [
        "598 giá trị -9",
        "Score PSI = 0.0056",
        "0.32904",
        "0.27811",
        "0.23801",
        "Grade B ≥ 620",
    ]
    for tsx in sorted(FRONTEND_CHAPTERS_DIR.glob("Ch*.tsx")):
        content = tsx.read_text(encoding="utf-8")
        for token in stale_tokens:
            assert token not in content, f"Stale token {token!r} found in {tsx.name}"

    readme = LAB_README_PATH.read_text(encoding="utf-8")
    for token in stale_tokens:
        assert token not in readme, f"Stale token {token!r} found in learning_lab/README.md"

    # README must reflect synchronized Integer Scorecard metrics, 567 vs 557, PSI 0.0048
    for expected in ["567", "557", "0.0048", "$85.70", "$72.15", "$564.04", "610–639"]:
        assert expected in readme, f"Expected synced metric {expected!r} missing from learning_lab/README.md"
