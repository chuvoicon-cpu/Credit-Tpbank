"""Numerical contracts for the teaching traces."""
import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from learning_lab.backend.app import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as http:
        yield http


def test_full_scan(client):
    stage = client.post("/api/visualize/binning", json={}).json()["summary"]["tree_growth"]["stages"][1]
    candidates = stage["candidate_thresholds"]
    assert len(candidates) == stage["midpoint_meta"]["n_feasible_midpoints"] > 14
    assert sum(c["is_winner"] for c in candidates) == 1


@pytest.mark.parametrize("mode", ["toy", "real"])
def test_newton_trace(client, mode):
    trace = client.post("/api/visualize/newton-raphson", json={"dataset_mode": mode, "l2_reg": 2}).json()
    for step, after in zip(trace["steps"], trace["steps"][1:], strict=False):
        state = step["chart_data"]["update"]
        np.testing.assert_allclose(np.array(state["hessian"]) @ state["delta"], state["gradient"], atol=0.003)
        np.testing.assert_allclose(np.subtract(state["beta"], state["delta"]), after["chart_data"]["update"]["beta"], atol=2e-6)
        for sample in state["samples"]:
            assert math.isclose(np.dot(state["beta"], [1, *sample["x"]]), sample["logit"], abs_tol=0.00001)
            assert abs(sample["pd"] - 1 / (1 + math.exp(-sample["logit"]))) < 1e-6


@pytest.mark.parametrize("model", ["xgboost", "lightgbm"])
def test_all_boosting_rounds(client, model):
    trace = client.post("/api/visualize/gbdt", json={"model_type":model, "dataset_mode":"toy","n_estimators":9}).json()
    assert len(trace["steps"]) == 9
    for t, step in enumerate(trace["steps"]):
        for j, row in enumerate(step["table"]):
            assert abs(1 / (1 + math.exp(-row["margin"])) - row["pred_pd"]) < 1e-6
            if t:
                prev = trace["steps"][t - 1]["table"][j]["margin"]
                assert abs(prev + row["tree_delta"] - row["margin"]) < 2e-6
