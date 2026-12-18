import { JourneyStrip } from "./JourneyStrip";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Focus,
  Layers,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  UserCheck,
  X,
} from "lucide-react";
import { CHAPTERS, KNOWLEDGE_SEARCH_INDEX } from "../../data/curriculum";
import { ConceptGlossaryModal } from "../Common/ConceptGlossary";
import { useOptionalCustomerJourney } from "../../context/CustomerJourneyContext";

interface AppShellProps {
  activeChapterId: string;
  onSelectChapter: (id: string) => void;
  completedIds: string[];
  onToggleComplete: (id: string) => void;
  dark: boolean;
  onToggleDark: () => void;
  children: ReactNode;
}

const SIDEBAR_COLLAPSED_KEY = "cr_learning_lab_sidebar_collapsed_v1";

export function AppShell({
  activeChapterId,
  onSelectChapter,
  completedIds,
  onToggleComplete,
  dark,
  onToggleDark,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1"
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [query, setQuery] = useState("");
  const journey = useOptionalCustomerJourney();

  const activeIdx = CHAPTERS.findIndex((c) => c.id === activeChapterId);
  const activeChapter = CHAPTERS[activeIdx] ?? CHAPTERS[0];
  const progressPct = Math.round((completedIds.length / CHAPTERS.length) * 100);
  const compact = collapsed && !sidebarOpen;

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setGlossaryOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matches = KNOWLEDGE_SEARCH_INDEX.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.tags.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q)
    );
  });

  const isCompleted = completedIds.includes(activeChapter.id);
  const phases = Array.from(new Set(CHAPTERS.map((c) => c.phase)));

  return (
    <div className="min-h-screen flex bg-white dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Curriculum Sidebar (Collapsible on Desktop, hidden in Focus Mode) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 ${
          focusMode ? "lg:hidden" : compact ? "lg:w-16" : "lg:w-64"
        } shrink-0 flex flex-col border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0c121d] transition-[width,transform] duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex items-center h-14 border-b border-slate-200/70 dark:border-slate-800 ${
            compact ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 shrink-0 rounded-md bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center font-semibold text-xs">
              CR
            </div>
            {!compact && (
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                  Credit Risk Scorecard
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Interactive Learning Lab</div>
              </div>
            )}
          </div>
          {!compact && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label="Đóng menu"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Mobile Journey Switcher inside slide-over sidebar */}
        {journey && !compact && (
          <div className="lg:hidden px-3 pt-3">
            <div
              className="grid grid-cols-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px]"
              role="group"
              aria-label="Chọn hành trình học trên di động"
            >
              <button
                type="button"
                onClick={() => {
                  journey.setJourneyMode("build");
                  setSidebarOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 font-medium transition ${
                  journey.journeyMode === "build"
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Layers className="h-3 w-3" />
                Xây mô hình
              </button>
              <button
                type="button"
                onClick={() => {
                  journey.setJourneyMode("score");
                  setSidebarOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 font-medium transition ${
                  journey.journeyMode === "score"
                    ? "bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <UserCheck className="h-3 w-3" />
                Chấm hồ sơ
              </button>
            </div>
          </div>
        )}

        {/* Grouped Chapter Navigation */}
        <nav className={`flex-1 overflow-y-auto ${compact ? "px-1.5 py-3 space-y-1" : "px-3 py-4 space-y-5"}`}>
          {phases.map((phase) => (
            <div key={phase}>
              {!compact && (
                <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {phase}
                </div>
              )}
              <div className="space-y-0.5">
                {CHAPTERS.filter((c) => c.phase === phase).map((ch) => {
                  const active = ch.id === activeChapterId;
                  const done = completedIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      title={ch.shortTitle}
                      aria-label={`Chương ${ch.number}: ${ch.shortTitle}`}
                      onClick={() => {
                        onSelectChapter(ch.id);
                        setSidebarOpen(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className={`w-full flex border-l-2 transition ${
                        compact
                          ? "items-center justify-center rounded-md px-1 py-2 text-[13px]"
                          : "items-start gap-2 rounded-r-md px-2.5 py-1.5 text-left text-[13.5px] leading-snug"
                      } ${
                        active
                          ? "border-[#0f4c81] dark:border-sky-400 bg-white dark:bg-slate-800/60 text-[#0f4c81] dark:text-sky-300 font-medium shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                          : "border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {compact ? (
                        <span className="tabular-nums">{ch.number}</span>
                      ) : (
                        <>
                          <span className="text-slate-400 dark:text-slate-500 tabular-nums w-5 shrink-0 pt-px">
                            {ch.number}
                          </span>
                          <span className="flex-1">{ch.shortTitle}</span>
                          {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Progress & Scope Footer */}
        <div
          className={`border-t border-slate-200/70 dark:border-slate-800 ${
            compact ? "px-2.5 py-3" : "px-4 py-3 space-y-2"
          }`}
        >
          {!compact && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Tiến độ lộ trình</span>
              <span className="font-medium tabular-nums text-[#0f4c81] dark:text-sky-400">
                {completedIds.length}/{CHAPTERS.length} ({progressPct}%)
              </span>
            </div>
          )}
          <div
            className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
            title={`Tiến độ: ${completedIds.length}/${CHAPTERS.length} (${progressPct}%)`}
          >
            <div
              className="h-full bg-[#0f4c81] dark:bg-sky-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {!compact && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              FICO HELOC · không phải mô hình Basel
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Glass Topbar */}
        <header className="sticky top-0 z-20 h-14 flex items-center justify-between gap-2.5 sm:gap-4 border-b border-slate-200/70 dark:border-slate-800 bg-white/90 dark:bg-[#090d16]/90 backdrop-blur-md px-3 sm:px-8">
          <div className="flex items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden shrink-0 rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300"
              aria-label="Mở menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
              title={collapsed ? "Mở rộng thanh bên (Ctrl+B)" : "Thu gọn thanh bên (Ctrl+B)"}
              className="hidden lg:inline-flex shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-full min-w-0 max-w-md inline-flex items-center justify-between gap-2 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-2.5 sm:px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 transition"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">Tìm công thức, thuật toán…</span>
              </span>
              <kbd className="hidden sm:inline shrink-0 rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] border border-slate-200 dark:border-slate-700 text-slate-400">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Two Parallel Journeys Toggle */}
            {journey && (
              <div
                className="hidden lg:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-[11px]"
                role="group"
                aria-label="Chọn hành trình học"
              >
                <button
                  type="button"
                  onClick={() => journey.setJourneyMode("build")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    journey.journeyMode === "build"
                      ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Xây mô hình
                </button>
                <button
                  type="button"
                  onClick={() => journey.setJourneyMode("score")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    journey.journeyMode === "score"
                      ? "bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                  }`}
                >
                  <UserCheck className="h-3 w-3" />
                  Chấm hồ sơ mới
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGlossaryOpen(true)}
              aria-label="Mở từ điển thuật ngữ"
              title="Từ điển thuật ngữ & ký hiệu"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#0f4c81] dark:text-sky-400" />
              <span className="hidden md:inline">Từ điển</span>
            </button>

            <button
              type="button"
              onClick={() => setFocusMode((v) => !v)}
              aria-label={focusMode ? "Thoát chế độ tập trung" : "Bật chế độ tập trung"}
              title={focusMode ? "Thoát Focus Mode" : "Bật Focus Mode (ẩn thanh bên)"}
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                focusMode
                  ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{focusMode ? "Thoát tập trung" : "Tập trung"}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleComplete(activeChapter.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                isCompleted
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isCompleted ? "Đã hoàn thành" : "Hoàn thành chương"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Đổi giao diện Sáng/Tối"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
            </button>
          </div>
        </header>

        {journey?.journeyMode === "score" && <JourneyStrip chapter={activeChapterId} navigate={onSelectChapter} />}

        {/* Body (Wide Fluid Canvas maximizing learning & visualization space) */}
        <div className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-7 py-6 ${focusMode ? "max-w-none" : "max-w-[1840px]"}`}>
          <main className="flex-1 min-w-0 w-full space-y-7">
            {/* Editorial Chapter Hero Header */}
            <div className="pb-4 border-b border-slate-200/70 dark:border-slate-800">
              <div className="text-sm font-medium text-[#0f4c81] dark:text-sky-400 mb-2">
                Chương {activeChapter.number} · {activeChapter.phase}
              </div>
              <h1 className="font-display text-[32px] sm:text-[34px] font-semibold leading-tight text-slate-900 dark:text-white">
                {activeChapter.title}
              </h1>
              <p className="mt-1.5 text-[15px] text-slate-600 dark:text-slate-300 max-w-5xl leading-relaxed">
                {activeChapter.subtitle}
              </p>
            </div>

            {children}

            {/* Stripe-style Prev/Next Link Cards */}
            <div className="grid gap-4 sm:grid-cols-2 pt-8 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => {
                  onSelectChapter(CHAPTERS[activeIdx - 1].id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex flex-col items-start gap-1 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/40 px-5 py-4 text-left disabled:opacity-40 hover:border-[#0f4c81] dark:hover:border-sky-400 transition"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Trước
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeIdx > 0
                    ? `Chương ${CHAPTERS[activeIdx - 1].number}: ${CHAPTERS[activeIdx - 1].shortTitle}`
                    : "Đầu giáo trình"}
                </span>
              </button>

              <button
                type="button"
                disabled={activeIdx >= CHAPTERS.length - 1}
                onClick={() => {
                  onSelectChapter(CHAPTERS[activeIdx + 1].id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex flex-col items-end gap-1 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/40 px-5 py-4 text-right disabled:opacity-40 hover:border-[#0f4c81] dark:hover:border-sky-400 transition"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Tiếp theo
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm font-semibold text-[#0f4c81] dark:text-sky-400">
                  {activeIdx < CHAPTERS.length - 1
                    ? `Chương ${CHAPTERS[activeIdx + 1].number}: ${CHAPTERS[activeIdx + 1].shortTitle}`
                    : "Hoàn tất 13 Chương"}
                </span>
              </button>
            </div>
          </main>
        </div>
      </div>

      {/* Interactive Concept Glossary Modal */}
      <ConceptGlossaryModal
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        onSelectChapter={(id) => {
          onSelectChapter(id);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      {/* Knowledge Search Command Palette */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 backdrop-blur-xs p-4 pt-20">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm công thức, thuật toán, WoE, DeLong, SHAP, PSI..."
                className="flex-1 bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400"
              >
                ESC
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {matches.map((m, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onSelectChapter(m.chapterId);
                    setSearchOpen(false);
                    setQuery("");
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0f4c81] dark:text-sky-400">{m.title}</span>
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500 uppercase">
                      {m.chapterId}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{m.summary}</p>
                </button>
              ))}
              {matches.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500">Không tìm thấy từ khóa phù hợp.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
