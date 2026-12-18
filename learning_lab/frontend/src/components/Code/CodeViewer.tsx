import { lazy, Suspense, useEffect, useState } from "react";
import { FileCode2 } from "lucide-react";
import { fetchCodeSnippet } from "../../api/client";

const MonacoEditor = lazy(() => import("@monaco-editor/react"));

export function CodeViewer({
  path,
  startLine = 1,
  endLine = 80,
  highlightLines = [],
  dark = false,
  height = "280px",
}: {
  path: string;
  startLine?: number;
  endLine?: number;
  highlightLines?: number[];
  dark?: boolean;
  height?: string;
}) {
  const [code, setCode] = useState<string>("");
  const [actualStart, setActualStart] = useState<number>(startLine);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    setError(null);
    fetchCodeSnippet(path, startLine, endLine)
      .then((res) => {
        if (!alive) return;
        setCode(res.content);
        setActualStart(res.start_line);
      })
      .catch((err) => {
        if (!alive) return;
        setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, [path, startLine, endLine]);

  const lang = path.endsWith(".sql") ? "sql" : path.endsWith(".yaml") || path.endsWith(".yml") ? "yaml" : "python";
  const maxPx = Number.parseInt(height, 10) || 280;
  const lineCount = code ? code.split("\n").length : 6;
  const editorHeight = `${Math.min(maxPx, Math.max(96, lineCount * 19 + 16))}px`;

  return (
    <div className="self-start rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-mono">
        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <FileCode2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          {path}
        </span>
        <span className="text-slate-500">
          L{actualStart}–{endLine}
          {highlightLines.length > 0 ? ` (highlight L${highlightLines[0]}–${highlightLines[highlightLines.length - 1]})` : ""}
        </span>
      </div>
      {error ? (
        <div className="p-3 text-xs text-rose-600 font-mono">{error}</div>
      ) : (
        <Suspense
          fallback={
            <pre className="p-3 text-xs font-mono overflow-x-auto text-slate-800 dark:text-slate-200" style={{ maxHeight: editorHeight }}>
              {code || "Đang tải source code..."}
            </pre>
          }
        >
          <MonacoEditor
            height={editorHeight}
            language={lang}
            value={code}
            theme={dark ? "vs-dark" : "vs"}
            options={{
              readOnly: true,
              minimap: { enabled: false },
              fontSize: 12,
              fontFamily: '"JetBrains Mono NL Medium", "JetBrains Mono", monospace',
              lineNumbers: (n) => String(actualStart + n - 1),
              scrollBeyondLastLine: false,
              automaticLayout: true,
              wordWrap: "on",
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
