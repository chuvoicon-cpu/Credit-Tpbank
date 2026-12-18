"""Integration and contract tests for the Credit Risk Scorecard Interactive Learning Lab API."""

from __future__ import annotations

import math

from fastapi.testclient import TestClient

from learning_lab.backend.app import app


def test_bundles_and_health():
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        h_json = h.json()
        assert h_json["status"] == "ok"
        assert h_json["n_selected_features"] == 13
        assert h_json["quality_gates_passed"] is True

        ov = client.get("/api/bundle/overview")
        assert ov.status_code == 200
        ov_j = ov.json()
        assert ov_j["data_source"] == "real_experiment"
        assert ov_j["meta"]["n_total"] == 10000
        assert len(ov_j["data_understanding"]["data_dictionary"]) == 22
        assert len(ov_j["sql_analytics"]["results"]) == 5
        assert len(ov_j["governance"]["quality_gates"]) == 5
        assert len(ov_j["governance"]["audit_discrepancies"]) >= 3

        mod = client.get("/api/bundle/modeling")
        assert mod.status_code == 200
        mod_j = mod.json()
        assert len(mod_j["feature_selection"]["selected_features"]) == 13
        assert len(mod_j["feature_selection"]["pruned_suppressors"]) == 3
        test_rows = [r for r in mod_j["benchmark"]["metrics_table"] if r["split"] == "Test"]
        assert len(test_rows) == 6
        assert all(p["delong_p"] > 0.30 for p in mod_j["benchmark"]["paired_tests"])

        sc = client.get("/api/bundle/scorecard-xai")
        assert sc.status_code == 200
        sc_j = sc.json()
        assert sc_j["explainability"]["shap_audit"]["champion_additive_exact"] is True
        assert sc_j["explainability"]["shap_audit"]["challenger_additive_exact"] is True
        assert len(sc_j["explainability"]["local_case_details"]) >= 3


def test_code_endpoint_and_traversal_protection():
    with TestClient(app) as client:
        ok = client.get("/api/code", params={"path": "src/credit_scorecard/math_reference.py", "start": 1, "end": 30})
        assert ok.status_code == 200
        assert "woe_iv_reference" in ok.json()["content"]

        bad = client.get("/api/code", params={"path": "../../etc/passwd", "start": 1, "end": 10})
        assert bad.status_code == 403

        missing = client.get("/api/code", params={"path": "does/not/exist.py", "start": 1, "end": 10})
        assert missing.status_code == 404


def test_algorithm_visualizers_real_and_toy():
    with TestClient(app) as client:
        b_res = client.post(
            "/api/visualize/binning",
            json={"feature": "ExternalRiskEstimate", "method": "optimal_monotonic", "dataset_mode": "real", "max_n_bins": 6},
        )
        assert b_res.status_code == 200
        bj = b_res.json()
        assert bj["data_source"] == "real_experiment"
        assert len(bj["steps"]) == 5
        assert bj["summary"]["is_monotonic"] is True
        assert len(bj["summary"]["tree_nodes"]) >= 3
        assert len(bj["summary"]["sample_row_trace"]) == 8
        assert "woe_formula" in bj["summary"]["sample_row_trace"][0]
        rows = bj["summary"]["sample_row_trace"]
        assert rows[0]["is_special"] and not rows[0]["decision_path"]
        ctx = bj["summary"]["row_context"]
        for row in rows:
            for node in row["decision_path"]:
                assert node["left"] == (row["raw_value"] <= node["threshold"])
            if not row["is_special"]:
                assert row["prebucket_id"] in [p["id"] for p in row["prebuckets"]]
                assert row["decision_path"]
            s = ctx["smoothing"]
            pb = (row["bad"] + s) / (ctx["total_bad"] + 2 * s)
            pg = (row["good"] + s) / (ctx["total_good"] + 2 * s)
            assert abs(math.log(pb / pg) - row["woe_value"]) < 0.000051
        tg = bj["summary"]["tree_growth"]
        assert len(tg["stages"]) >= 3
        assert len(tg["stages"][0]["visible_nodes"]) == 1
        s1 = tg["stages"][1]
        assert s1["split_node_id"] == 0
        assert abs((s1["parent_stats"]["gini"] - s1["weighted_gini_after"]) - s1["gini_gain"]) < 1e-4
        assert any(c["is_winner"] for c in s1["candidate_thresholds"])
        assert "u_left" in s1["candidate_thresholds"][0] and "u_right" in s1["candidate_thresholds"][0]
        assert s1["current_leaves_woe"][0]["iv_contrib"] > 0.1
        cm = bj["summary"]["cutting_methods"]
        assert len(cm["methods"]) == 4
        assert all("splits" in m and "formula_latex" in m for m in cm["methods"])
        sm = bj["summary"]["stage2_merge"]
        assert len(sm["merged_groups"]) >= 2 and sm["n_violations_after"] == 0

        w_res = client.post(
            "/api/visualize/woe",
            json={"feature": "ExternalRiskEstimate", "dataset_mode": "toy", "smoothing": 0.5, "sign_convention": "good_over_bad"},
        )
        assert w_res.status_code == 200
        wj = w_res.json()
        assert wj["data_source"] == "toy_demo"
        assert abs(wj["steps"][3]["intermediates"]["total_iv"] - wj["steps"][3]["intermediates"]["total_iv_opposite_sign"]) < 1e-6

        nr_res = client.post(
            "/api/visualize/newton-raphson",
            json={"dataset_mode": "toy", "features": ["ExternalRiskEstimate", "NetFractionRevolvingBurden"], "l2_reg": 0.0, "max_iter": 10},
        )
        assert nr_res.status_code == 200
        nrj = nr_res.json()
        assert nrj["steps"][-1]["intermediates"]["step_max_abs"] < 1e-4
        assert len(nrj["surface_3d"]["z"]) == 25

        reg_res = client.post("/api/visualize/regularization", json={"dataset_mode": "real", "l1_c": 0.1, "l2_c": 1.0})
        assert reg_res.status_code == 200
        assert reg_res.json()["steps"][0]["intermediates"]["l1_zeroed_features"] > 0

        gb_res = client.post(
            "/api/visualize/gbdt",
            json={"model_type": "lightgbm", "dataset_mode": "toy", "learning_rate": 0.08, "max_depth": 3, "n_estimators": 20},
        )
        assert gb_res.status_code == 200
        assert len(gb_res.json()["steps"]) >= 4


def test_scoring_policy_threshold_and_psi_simulators():
    with TestClient(app) as client:
        sc = client.post(
            "/api/scorecard/score-applicant",
            json={"feature_values": {"ExternalRiskEstimate": 88, "NetFractionRevolvingBurden": 5, "PercentTradesNeverDelq": 100}, "active_cutoff": 640},
        )
        assert sc.status_code == 200
        sj = sc.json()
        assert sj["shap_abs_error"] < 1e-5
        assert sum(r["points"] for r in sj["breakdown"]) == sj["credit_score"]
        assert sj["cutoff_decision"] == ("Approve" if sj["credit_score"] >= 640 else "Reject")

        pol = client.post(
            "/api/decisioning/simulate",
            json={"cutoff": 640, "target_prior": 0.05, "lgd": 0.45, "margin": 0.12, "ead": 10000.0},
        )
        assert pol.status_code == 200
        pj = pol.json()
        assert pj["metrics"]["prior_breakeven_approval_rate"] > 0.70
        assert len(pj["surface_3d"]["z"]) == 15

        thr = client.post(
            "/api/evaluation/threshold",
            json={"model_key": "Champion WoE Scorecard (Pruned)", "threshold": 0.50},
        )
        assert thr.status_code == 200
        cm = thr.json()["confusion_matrix"]
        assert cm["tp"] + cm["fp"] + cm["tn"] + cm["fn"] == 2000

        psi_s = client.post(
            "/api/governance/psi-shock",
            json={"ere_shift": -10, "rev_shift": 20, "delq_shift": -7, "lgd": 0.55, "cutoff": 640, "constant_demo": False},
        )
        assert psi_s.status_code == 200
        assert psi_s.json()["shocked"]["psi_status"] == "Drift"

        psi_const = client.post(
            "/api/governance/psi-shock",
            json={"ere_shift": 0, "rev_shift": 0, "delq_shift": 0, "lgd": 0.45, "cutoff": 640, "constant_demo": True},
        )
        assert psi_const.status_code == 200
        assert psi_const.json()["constant_demo"]["shifted_600_to_700"]["status"] == "Drift"
