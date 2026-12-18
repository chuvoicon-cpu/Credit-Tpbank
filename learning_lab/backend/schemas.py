"""Pydantic v2 request and response schemas for the Credit Risk Scorecard Interactive Learning Lab."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

DataSourceTag = Literal["real_experiment", "toy_demo", "live_simulation"]
DatasetMode = Literal["real", "toy"]


class BinningVisualizeRequest(BaseModel):
    feature: str = "ExternalRiskEstimate"
    method: Literal["equal_width", "equal_freq", "decision_tree", "optimal_monotonic"] = "optimal_monotonic"
    dataset_mode: DatasetMode = "real"
    max_n_bins: int = Field(default=6, ge=2, le=12)
    min_bin_size: float = Field(default=0.05, ge=0.01, le=0.30)
    prebucket_max_bins: int = Field(default=25, ge=4, le=50)
    monotonic_trend: Literal["auto_asc_desc", "ascending", "descending", "none"] = "auto_asc_desc"


class WoeVisualizeRequest(BaseModel):
    feature: str = "ExternalRiskEstimate"
    dataset_mode: DatasetMode = "real"
    smoothing: float = Field(default=0.5, ge=0.0, le=5.0)
    sign_convention: Literal["bad_over_good", "good_over_bad"] = "bad_over_good"


class NewtonRaphsonRequest(BaseModel):
    dataset_mode: DatasetMode = "toy"
    features: list[str] = Field(default_factory=lambda: ["ExternalRiskEstimate", "NetFractionRevolvingBurden"])
    l2_reg: float = Field(default=0.0, ge=0.0, le=50.0)
    max_iter: int = Field(default=12, ge=3, le=30)


class RegularizationRequest(BaseModel):
    dataset_mode: DatasetMode = "real"
    l1_c: float = Field(default=0.1, gt=0.0, le=100.0)
    l2_c: float = Field(default=1.0, gt=0.0, le=100.0)


class GbdtVisualizeRequest(BaseModel):
    model_type: Literal["lightgbm", "xgboost"] = "lightgbm"
    dataset_mode: DatasetMode = "real"
    learning_rate: float = Field(default=0.05, ge=0.01, le=0.5)
    max_depth: int = Field(default=3, ge=2, le=6)
    n_estimators: int = Field(default=35, ge=5, le=80)


class ApplicantScoreRequest(BaseModel):
    feature_values: dict[str, float]
    active_cutoff: float = 640.0


class PolicySimulateRequest(BaseModel):
    cutoff: float = 640.0
    target_prior: float = Field(default=0.50, gt=0.001, lt=0.999)
    lgd: float = Field(default=0.45, ge=0.05, le=1.0)
    margin: float = Field(default=0.12, ge=0.01, le=0.50)
    ead: float = Field(default=10_000.0, ge=500.0, le=500_000.0)


class ThresholdEvaluateRequest(BaseModel):
    model_key: str = "Champion WoE Scorecard (Pruned)"
    threshold: float = Field(default=0.50, ge=0.01, le=0.99)


class PsiShockRequest(BaseModel):
    ere_shift: float = Field(default=-5.0, ge=-30.0, le=20.0)
    rev_shift: float = Field(default=10.0, ge=-30.0, le=50.0)
    delq_shift: float = Field(default=-3.0, ge=-30.0, le=20.0)
    lgd: float = Field(default=0.50, ge=0.10, le=0.95)
    cutoff: float = 640.0
    constant_demo: bool = False


class AlgorithmStep(BaseModel):
    step_index: int
    title: str
    explanation: str
    why: str
    formula_latex: str = ""
    intermediates: dict[str, Any] = Field(default_factory=dict)
    table: list[dict[str, Any]] = Field(default_factory=list)
    chart_data: dict[str, Any] = Field(default_factory=dict)
    code_file: str = ""
    highlight_lines: list[int] = Field(default_factory=list)


class AlgorithmTraceResponse(BaseModel):
    algorithm: str
    data_source: DataSourceTag
    summary: dict[str, Any] = Field(default_factory=dict)
    steps: list[AlgorithmStep]
    surface_3d: dict[str, Any] | None = None
    comparison: dict[str, Any] | None = None
