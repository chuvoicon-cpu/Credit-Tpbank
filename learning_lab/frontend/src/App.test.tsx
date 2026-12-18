import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { KaTeXFormula } from "./components/Math/KaTeXFormula";
import { AlgorithmPlayer } from "./components/Visualizer/AlgorithmPlayer";
import { DataSourceBadge } from "./components/Common/DataSourceBadge";
import { AppShell } from "./components/Layout/AppShell";
import type { AlgorithmTraceResponse } from "./types/lab";

const MOCK_TRACE: AlgorithmTraceResponse = {
  algorithm: "test_algo",
  data_source: "toy_demo",
  summary: {},
  steps: [
    {
      step_index: 0,
      title: "Bước 1 Test",
      explanation: "Giải thích bước 1",
      why: "Lý do bước 1",
      formula_latex: "x = 1",
      intermediates: { k: 1 },
      table: [{ col: "A", val: 10 }],
      chart_data: {},
      code_file: "",
      highlight_lines: [],
    },
    {
      step_index: 1,
      title: "Bước 2 Test",
      explanation: "Giải thích bước 2",
      why: "Lý do bước 2",
      formula_latex: "x = 2",
      intermediates: { k: 2 },
      table: [{ col: "B", val: 20 }],
      chart_data: {},
      code_file: "",
      highlight_lines: [],
    },
  ],
};

describe("Learning Lab Core Components", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders KaTeX formula cleanly", () => {
    const { container } = render(<KaTeXFormula latex="\\mathrm{PD}^*=\\frac{m}{m+\\mathrm{LGD}}" />);
    expect(container.querySelector(".katex")).not.toBeNull();
  });

  it("renders DataSourceBadge labels accurately", () => {
    render(<DataSourceBadge source="real_experiment" />);
    expect(screen.getByText("Thực nghiệm FICO HELOC")).toBeTruthy();
  });

  it("steps through AlgorithmPlayer Next, Previous, and Reset", () => {
    render(<AlgorithmPlayer trace={MOCK_TRACE} />);
    expect(screen.getByText("Bước 1 Test")).toBeTruthy();
    expect(screen.getByText("Bước 1 / 2")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Next Step"));
    expect(screen.getByText("Bước 2 Test")).toBeTruthy();
    expect(screen.getByText("Bước 2 / 2")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Previous Step"));
    expect(screen.getByText("Bước 1 Test")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Next Step"));
    fireEvent.click(screen.getByLabelText("Reset"));
    expect(screen.getByText("Bước 1 Test")).toBeTruthy();
  });

  it("collapses sidebar cleanly and omits right TOC in AppShell", () => {
    localStorage.clear();
    render(
      <AppShell
        activeChapterId="ch01"
        onSelectChapter={() => {}}
        completedIds={[]}
        onToggleComplete={() => {}}
        dark={false}
        onToggleDark={() => {}}
      >
        <div>body</div>
      </AppShell>
    );

    expect(screen.queryByText("Trên trang này")).toBeNull();
    const collapseBtn = screen.getByLabelText("Thu gọn thanh bên");
    fireEvent.click(collapseBtn);
    expect(screen.getByLabelText("Mở rộng thanh bên")).toBeTruthy();
    expect(localStorage.getItem("cr_learning_lab_sidebar_collapsed_v1")).toBe("1");
  });

  it("opens Glossary modal and toggles Focus Mode in AppShell", () => {
    render(
      <AppShell
        activeChapterId="ch06"
        onSelectChapter={() => {}}
        completedIds={[]}
        onToggleComplete={() => {}}
        dark={false}
        onToggleDark={() => {}}
      >
        <div>body</div>
      </AppShell>
    );

    // Open & close interactive glossary
    fireEvent.click(screen.getByLabelText("Mở từ điển thuật ngữ"));
    expect(screen.getByRole("dialog", { name: /Từ điển thuật ngữ Credit Risk/i })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Đóng từ điển"));
    expect(screen.queryByRole("dialog", { name: /Từ điển thuật ngữ Credit Risk/i })).toBeNull();

    // Toggle Focus Mode
    fireEvent.click(screen.getByLabelText("Bật chế độ tập trung"));
    expect(screen.getByLabelText("Thoát chế độ tập trung")).toBeTruthy();
  });
});
