"""FastAPI server for the Credit Risk Scorecard Interactive Learning Lab."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from learning_lab.backend.cache_builder import load_or_build_cache
from learning_lab.backend.schemas import (
    ApplicantScoreRequest,
    BinningVisualizeRequest,
    GbdtVisualizeRequest,
    NewtonRaphsonRequest,
    PolicySimulateRequest,
    PsiShockRequest,
    RegularizationRequest,
    ThresholdEvaluateRequest,
    WoeVisualizeRequest,
)
from learning_lab.backend.visualizers import (
    evaluate_threshold,
    get_source_snippet,
    score_custom_applicant,
    simulate_policy,
    simulate_psi_and_shock,
    trace_binning,
    trace_gbdt_boosting,
    trace_newton_raphson,
    trace_regularization_and_constraints,
    trace_woe_iv,
)

FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
_STATE: dict[str, Any] = {}


def _ensure_loaded() -> tuple[dict[str, Any], dict[str, Any]]:
    if "bundle" not in _STATE or "runtime" not in _STATE:
        bundle, runtime = load_or_build_cache(force=False)
        _STATE["bundle"] = bundle
        _STATE["runtime"] = runtime
    return _STATE["bundle"], _STATE["runtime"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    _ensure_loaded()
    yield
    _STATE.clear()


app = FastAPI(
    title="Credit Risk Scorecard Interactive Learning Lab API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    return {
        "status": "ok",
        "dataset": bundle["meta"]["dataset_name"],
        "n_selected_features": len(bundle["feature_selection"]["selected_features"]),
        "quality_gates_passed": all(g["passed"] for g in bundle["governance"]["quality_gates"]),
    }


@app.get("/api/bundle/overview")
def get_bundle_overview() -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    return {
        "data_source": "real_experiment",
        "meta": bundle["meta"],
        "data_quality": bundle["data_quality"],
        "data_understanding": bundle["data_understanding"],
        "processing_preview": bundle["processing_preview"],
        "leakage_comparison": bundle.get("leakage_comparison"),
        "sql_analytics": bundle["sql_analytics"],
        "hypothesis_tests": bundle["hypothesis_tests"],
        "governance": bundle["governance"],
    }


@app.get("/api/bundle/modeling")
def get_bundle_modeling() -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    return {
        "data_source": "real_experiment",
        "meta": bundle["meta"],
        "feature_selection": bundle["feature_selection"],
        "diagnostics": bundle["diagnostics"],
        "benchmark": bundle["benchmark"],
    }


@app.get("/api/bundle/scorecard-xai")
def get_bundle_scorecard_xai() -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    return {
        "data_source": "real_experiment",
        "meta": bundle["meta"],
        "scorecard": bundle["scorecard"],
        "calibration_decisioning": bundle["calibration_decisioning"],
        "explainability": bundle["explainability"],
    }


@app.get("/api/code")
def read_code_snippet(
    path: str = Query(..., description="Relative path inside repository"),
    start: int = Query(1, ge=1),
    end: int = Query(120, ge=1),
) -> dict[str, Any]:
    try:
        return get_source_snippet(path, start_line=start, end_line=end)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/visualize/binning")
def visualize_binning(req: BinningVisualizeRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return trace_binning(
        feature=req.feature,
        method=req.method,
        dataset_mode=req.dataset_mode,
        max_n_bins=req.max_n_bins,
        min_bin_size=req.min_bin_size,
        prebucket_max_bins=req.prebucket_max_bins,
        monotonic_trend=req.monotonic_trend,
        runtime=runtime,
    )


@app.post("/api/visualize/woe")
def visualize_woe(req: WoeVisualizeRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return trace_woe_iv(
        feature=req.feature,
        dataset_mode=req.dataset_mode,
        smoothing=req.smoothing,
        sign_convention=req.sign_convention,
        runtime=runtime,
    )


@app.post("/api/visualize/newton-raphson")
def visualize_newton_raphson(req: NewtonRaphsonRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return trace_newton_raphson(
        dataset_mode=req.dataset_mode,
        features=req.features,
        l2_reg=req.l2_reg,
        max_iter=req.max_iter,
        runtime=runtime,
    )


@app.post("/api/visualize/regularization")
def visualize_regularization(req: RegularizationRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return trace_regularization_and_constraints(
        dataset_mode=req.dataset_mode,
        l1_c=req.l1_c,
        l2_c=req.l2_c,
        runtime=runtime,
    )


@app.post("/api/visualize/gbdt")
def visualize_gbdt(req: GbdtVisualizeRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return trace_gbdt_boosting(
        model_type=req.model_type,
        dataset_mode=req.dataset_mode,
        learning_rate=req.learning_rate,
        max_depth=req.max_depth,
        n_estimators=req.n_estimators,
        runtime=runtime,
    )


@app.post("/api/scorecard/score-applicant")
def api_score_applicant(req: ApplicantScoreRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return score_custom_applicant(
        feature_values=req.feature_values,
        active_cutoff=req.active_cutoff,
        runtime=runtime,
    )


@app.post("/api/decisioning/simulate")
def api_simulate_policy(req: PolicySimulateRequest) -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    return simulate_policy(
        cutoff=req.cutoff,
        target_prior=req.target_prior,
        lgd=req.lgd,
        margin=req.margin,
        ead=req.ead,
        bundle=bundle,
    )


@app.post("/api/evaluation/threshold")
def api_evaluate_threshold(req: ThresholdEvaluateRequest) -> dict[str, Any]:
    bundle, _ = _ensure_loaded()
    try:
        return evaluate_threshold(model_key=req.model_key, threshold=req.threshold, bundle=bundle)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/governance/psi-shock")
def api_psi_shock(req: PsiShockRequest) -> dict[str, Any]:
    _, runtime = _ensure_loaded()
    return simulate_psi_and_shock(
        ere_shift=req.ere_shift,
        rev_shift=req.rev_shift,
        delq_shift=req.delq_shift,
        lgd=req.lgd,
        cutoff=req.cutoff,
        constant_demo=req.constant_demo,
        runtime=runtime,
    )


if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
