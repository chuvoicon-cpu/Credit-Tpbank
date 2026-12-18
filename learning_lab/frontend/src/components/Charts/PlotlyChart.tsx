import { useEffect, useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { ChartReadingGuide, type ChartGuide } from "./ChartReadingGuide";

interface PlotlyChartProps {
  data: any[];
  layout?: Record<string, any>;
  config?: Record<string, any>;
  dark?: boolean;
  height?: number;
  title?: string;
  guide?: ChartGuide;
}

export function PlotlyChart({ data, layout = {}, config = {}, dark = false, height = 340, title, guide }: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let mounted = true;
    let resizeObs: ResizeObserver | null = null;

    import("plotly.js-dist-min").then((mod) => {
      const Plotly = mod.default || mod;
      if (!mounted || !containerRef.current) return;

      const rawTitle = title ?? layout.title;
      const normalizedTitle =
        typeof rawTitle === "string"
          ? { text: rawTitle, x: 0.01, xanchor: "left", y: 0.97, font: { size: 13 } }
          : rawTitle && typeof rawTitle === "object"
            ? { x: 0.01, xanchor: "left", y: 0.97, font: { size: 13 }, ...rawTitle }
            : undefined;

      const themedLayout = {
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: dark ? "rgba(15,23,42,0.45)" : "rgba(248,250,252,0.85)",
        font: {
          family: '"Inter", system-ui, sans-serif',
          color: dark ? "#cbd5e1" : "#1e293b",
          size: 12,
        },
        ...layout,
        margin: { t: 48, r: 30, b: 48, l: 56, ...(layout.margin ?? {}) },
        xaxis: {
          gridcolor: dark ? "rgba(148,163,184,0.14)" : "rgba(148,163,184,0.28)",
          zerolinecolor: dark ? "rgba(148,163,184,0.25)" : "rgba(148,163,184,0.45)",
          ...(layout.xaxis ?? {}),
        },
        yaxis: {
          gridcolor: dark ? "rgba(148,163,184,0.14)" : "rgba(148,163,184,0.28)",
          zerolinecolor: dark ? "rgba(148,163,184,0.25)" : "rgba(148,163,184,0.45)",
          ...(layout.yaxis ?? {}),
        },
        title: normalizedTitle,
      };

      Plotly.react(containerRef.current, data, themedLayout, {
        responsive: true,
        displayModeBar: false,
        displaylogo: false,
        ...config,
      });

      resizeObs = new ResizeObserver(() => {
        if (containerRef.current) {
          Plotly.Plots.resize(containerRef.current);
        }
      });
      resizeObs.observe(containerRef.current);
    });

    return () => {
      mounted = false;
      resizeObs?.disconnect();
    };
  }, [data, layout, config, dark, title, full]);

  const chartEl = (
    <div className="relative w-full">
      <button
        type="button"
        onClick={() => setFull((v) => !v)}
        title="Phóng to biểu đồ"
        className="absolute right-2 top-2 z-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        {full ? <X className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
      </button>
      <div ref={containerRef} style={{ width: "100%", height: full ? "76vh" : `${height}px` }} />
      {guide && <ChartReadingGuide guide={guide} />}
    </div>
  );

  if (full) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-slate-950 p-6 flex flex-col justify-center">
        {chartEl}
      </div>
    );
  }
  return chartEl;
}
