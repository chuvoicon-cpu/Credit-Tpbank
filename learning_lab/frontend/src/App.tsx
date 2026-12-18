import { lazy, Suspense, useEffect, useState } from "react";
import { AppShell } from "./components/Layout/AppShell";
import { CustomerJourneyProvider } from "./context/CustomerJourneyContext";

const CHAPTER_LOADERS: Record<string, () => Promise<unknown>> = {
  ch01: () => import("./chapters/Ch01Overview"),
  ch02: () => import("./chapters/Ch02DataUnderstanding"),
  ch03: () => import("./chapters/Ch03DataProcessing"),
  ch04: () => import("./chapters/Ch04MathStats"),
  ch05: () => import("./chapters/Ch05Binning"),
  ch06: () => import("./chapters/Ch06WoeIvSelection"),
  ch07: () => import("./chapters/Ch07MlPlayground"),
  ch08: () => import("./chapters/Ch08BenchmarkEval"),
  ch09: () => import("./chapters/Ch09CreditScorecard"),
  ch10: () => import("./chapters/Ch10CalibrationDecision"),
  ch11: () => import("./chapters/Ch11ExplainableAi"),
  ch12: () => import("./chapters/Ch12Governance"),
  ch13: () => import("./chapters/Ch13InterviewPrep"),
};
const CHAPTER_ORDER = Object.keys(CHAPTER_LOADERS);

const Ch01Overview = lazy(() => import("./chapters/Ch01Overview"));
const Ch02DataUnderstanding = lazy(() => import("./chapters/Ch02DataUnderstanding"));
const Ch03DataProcessing = lazy(() => import("./chapters/Ch03DataProcessing"));
const Ch04MathStats = lazy(() => import("./chapters/Ch04MathStats"));
const Ch05Binning = lazy(() => import("./chapters/Ch05Binning"));
const Ch06WoeIvSelection = lazy(() => import("./chapters/Ch06WoeIvSelection"));
const Ch07MlPlayground = lazy(() => import("./chapters/Ch07MlPlayground"));
const Ch08BenchmarkEval = lazy(() => import("./chapters/Ch08BenchmarkEval"));
const Ch09CreditScorecard = lazy(() => import("./chapters/Ch09CreditScorecard"));
const Ch10CalibrationDecision = lazy(() => import("./chapters/Ch10CalibrationDecision"));
const Ch11ExplainableAi = lazy(() => import("./chapters/Ch11ExplainableAi"));
const Ch12Governance = lazy(() => import("./chapters/Ch12Governance"));
const Ch13InterviewPrep = lazy(() => import("./chapters/Ch13InterviewPrep"));

const STORAGE_PROGRESS_KEY = "cr_learning_lab_completed_v1";
const STORAGE_CHAPTER_KEY = "cr_learning_lab_active_ch_v1";
const STORAGE_THEME_KEY = "cr_learning_lab_dark_v1";

export function App() {
  const [activeChapterId, setActiveChapterId] = useState<string>(() => {
    if (location.hash === "#ch05-row-trace") return "ch05";
    const param = new URLSearchParams(window.location.search).get("ch");
    if (param && /^ch(0[1-9]|1[0-3])$/.test(param)) {
      return param;
    }
    return localStorage.getItem(STORAGE_CHAPTER_KEY) || "ch01";
  });

  useEffect(() => {
    const followTrace = () => {
      if (location.hash === "#ch05-row-trace") setActiveChapterId("ch05");
    };
    window.addEventListener("hashchange", followTrace);
    return () => window.removeEventListener("hashchange", followTrace);
  }, []);

  function navigate(id: string) {
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.set("ch", id);
    history.replaceState(null, "", url);
    setActiveChapterId(id);
  }

  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [dark, setDark] = useState<boolean>(() => {
    const param = new URLSearchParams(window.location.search).get("dark");
    if (param === "1") return true;
    if (param === "0") return false;
    return localStorage.getItem(STORAGE_THEME_KEY) === "1";
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_CHAPTER_KEY, activeChapterId);
    // Prefetch adjacent chapters in background after active chapter settles (browser only)
    const idx = CHAPTER_ORDER.indexOf(activeChapterId);
    if (idx < 0 || typeof window === "undefined") return;
    const nextIds = [CHAPTER_ORDER[idx + 1], CHAPTER_ORDER[idx - 1]].filter(Boolean);
    const timer = window.setTimeout(() => {
      for (const id of nextIds) {
        CHAPTER_LOADERS[id]?.().catch(() => {});
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [activeChapterId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(completedIds));
  }, [completedIds]);

  useEffect(() => {
    localStorage.setItem(STORAGE_THEME_KEY, dark ? "1" : "0");
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const toggleComplete = (id: string) => {
    setCompletedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const renderChapter = () => {
    switch (activeChapterId) {
      case "ch01":
        return <Ch01Overview dark={dark} onNavigate={navigate} />;
      case "ch02":
        return <Ch02DataUnderstanding dark={dark} />;
      case "ch03":
        return <Ch03DataProcessing dark={dark} />;
      case "ch04":
        return <Ch04MathStats dark={dark} />;
      case "ch05":
        return <Ch05Binning dark={dark} />;
      case "ch06":
        return <Ch06WoeIvSelection dark={dark} />;
      case "ch07":
        return <Ch07MlPlayground dark={dark} />;
      case "ch08":
        return <Ch08BenchmarkEval dark={dark} />;
      case "ch09":
        return <Ch09CreditScorecard dark={dark} />;
      case "ch10":
        return <Ch10CalibrationDecision dark={dark} />;
      case "ch11":
        return <Ch11ExplainableAi dark={dark} />;
      case "ch12":
        return <Ch12Governance dark={dark} />;
      case "ch13":
        return <Ch13InterviewPrep onNavigate={navigate} />;
      default:
        return <Ch01Overview dark={dark} onNavigate={navigate} />;
    }
  };

  return (
    <CustomerJourneyProvider>
      <AppShell
        activeChapterId={activeChapterId}
        onSelectChapter={navigate}
        completedIds={completedIds}
        onToggleComplete={toggleComplete}
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
      >
        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs font-mono text-slate-500">
              Đang nạp mô-đun chương học...
            </div>
          }
        >
          {renderChapter()}
        </Suspense>
      </AppShell>
    </CustomerJourneyProvider>
  );
}

export default App;
