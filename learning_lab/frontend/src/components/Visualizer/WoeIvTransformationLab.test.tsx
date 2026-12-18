import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  EXTERNAL_RISK_TRAIN_FALLBACK,
  WoeIvTransformationLab,
  computeWoeIvRows,
} from "./WoeIvTransformationLab";

describe("WoeIvTransformationLab mathematical verification", () => {
  it("matches all three verified repository WoE/IV computation paths on ExternalRiskEstimate Train counts", () => {
    // 1. Educational reference (src/credit_scorecard/math_reference.py: s=0.5, ln(p_bad/p_good))
    const ref = computeWoeIvRows(EXTERNAL_RISK_TRAIN_FALLBACK, "reference", 0.5);
    expect(ref.totalBad).toBe(3000);
    expect(ref.totalGood).toBe(3000);
    expect(ref.totalCount).toBe(6000);
    expect(ref.totalIv).toBeCloseTo(0.9565911411484485, 9);
    const refB0 = ref.rows.find((r) => r.bucketId === 0)!;
    expect(refB0.woe).toBeCloseTo(1.3456817309, 6);

    // 2. Feature selection (skorecard.reporting.iv: eps=0.0001, ln(p_good/p_bad))
    const skore = computeWoeIvRows(EXTERNAL_RISK_TRAIN_FALLBACK, "skorecard_iv");
    expect(skore.totalIv).toBeCloseTo(0.9574731878055945, 9);
    const skoreB0 = skore.rows.find((r) => r.bucketId === 0)!;
    expect(skoreB0.woe).toBeLessThan(0); // ln(p_good/p_bad) flips sign on high-risk bucket

    // 3. Champion encoder (category_encoders.WOEEncoder: reg=1.0, ln(p_bad/p_good))
    const champ = computeWoeIvRows(EXTERNAL_RISK_TRAIN_FALLBACK, "champion_encoder", 1.0);
    const champB0 = champ.rows.find((r) => r.bucketId === 0)!;
    expect(champB0.woe).toBeCloseTo(1.344539575718382, 8);
    const champB5 = champ.rows.find((r) => r.bucketId === 5)!;
    expect(champB5.woe).toBeCloseTo(-1.7618171126129771, 8);
  });

  it("supports switching toy/real dataset, stepping through stages, and opening 5-level provenance drawer", () => {
    render(<WoeIvTransformationLab scorecard={null} modeling={null} dark={false} />);

    click(/6,000 hồ sơ/); click(/Tổng IV/);
    expect(screen.getByText(/Total IV = 0\.9566/)).toBeTruthy();

    // Open provenance drawer for Bucket 0
    fireEvent.click(screen.getByRole("button", { name: /Truy ngược nguồn gốc WoE/i }));
    expect(screen.getByRole("dialog", { name: /Nguồn gốc WoE/i })).toBeTruthy();
    expect(screen.getByText(/Cấp 1 · Đếm hồ sơ gốc trong Bucket/i)).toBeTruthy();

    // Close drawer and switch to 12 toy applicants
    fireEvent.click(screen.getByLabelText("Đóng truy ngược"));
    fireEvent.click(screen.getByRole("button", { name: /12 hồ sơ mẫu/i }));
    expect(screen.getByText(/KH01/)).toBeTruthy();
  });

  it("excludes empty bins, rejects missing classes and pure unsmoothed bins, neutralizes singletons", () => {
    const rows = [
      { bucketId: 0, label: "A", bad: 1, good: 0 },
      { bucketId: 1, label: "B", bad: 1, good: 2 },
      { bucketId: 2, label: "C", bad: 0, good: 0 },
    ];
    const encoded = computeWoeIvRows(rows, "champion_encoder");
    expect(encoded.rows).toHaveLength(2);
    expect(encoded.rows[0].woe).toBe(0);
    expect(computeWoeIvRows(rows, "reference", 0).totalIv).toBeNull();
    expect(computeWoeIvRows(rows.slice(0, 1), "skorecard_iv").totalIv).toBeNull();
    expect(computeWoeIvRows([], "reference").totalIv).toBeNull();
  });

  it("reveals results only at the right step and resets checks after edits", () => {
    show();
    expect(screen.getByText(/KH01/)).toBeTruthy();
    expect(screen.queryByText(/Total IV/)).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Bad Rate" })).toBeTruthy();
    click(/Bước tiếp/);
    expect(screen.getByRole("columnheader", { name: "p_Bad" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "WoE" })).toBeNull();
    click(/Bước tiếp/);
    expect(screen.queryByRole("columnheader", { name: "IV nhóm" })).toBeNull();
    const check = screen.getByRole("button", { name: /Kiểm tra/ }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0.242" } });
    fireEvent.click(check);
    expect(screen.getByText(/Chuẩn xác/)).toBeTruthy();
    click(/KH01/);
    expect(screen.queryByText(/Chuẩn xác/)).toBeNull();
    click(/Bước tiếp/);
    expect(screen.getByRole("columnheader", { name: "IV nhóm" })).toBeTruthy();
  });

  it("does not invent a finite log for a pure group and recovers with smoothing", () => {
    show();
    click(/Thử giỏ 0 Bad/);
    const slider = screen.getByRole("slider", { name: /Làm mượt/ });
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByRole("alert").textContent).toContain("ln(0)");
    expect(screen.queryByText(/Total IV/)).toBeNull();
    fireEvent.change(slider, { target: { value: "0.5" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps selection WoE separate from the fitted score and hides later provenance", () => {
    show();
    click(/6,000 hồ sơ/);
    click(/Tính WoE/);
    click(/Chọn biến/);
    click(/Truy ngược nguồn gốc WoE/);
    const drawer = screen.getByRole("dialog", { name: /-1.3461/ });
    expect(drawer.textContent).not.toContain("Cấp 4");
    expect(drawer.textContent).toContain("p_Good / p_Bad");
    expect(drawer.textContent).toContain("+1.3445");
    expect(drawer.textContent).toContain("34 điểm");
    expect(drawer.textContent).not.toContain("WoE này sẽ nhân");
  });

  it("opens the pinned applicant's exact Champion group on demand", () => {
    journey.current = { journeyMode: "score", trackedFeature: "ExternalRiskEstimate",
      scored: { breakdown: [{ feature: "ExternalRiskEstimate", bucket_id: 5, raw_value: 90 }] } };
    try {
      show();
      expect(screen.getByText(/KH01/)).toBeTruthy();
      click(/Tra hồ sơ đang ghim/);
      expect(screen.getByRole("button", { name: /Truy ngược nguồn gốc WoE = -1.7618/ })).toBeTruthy();
    } finally {
      journey.current = null;
    }
  });
});

const journey = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../../context/CustomerJourneyContext", () => ({ useOptionalCustomerJourney: () => journey.current }));
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const show = () => render(<WoeIvTransformationLab scorecard={null} modeling={null} dark={false} />);
