import { useEffect, useRef } from "react";
import katex from "katex";

interface KaTeXFormulaProps {
  latex: string;
  block?: boolean;
  className?: string;
}

export function KaTeXFormula({ latex, block = false, className = "" }: KaTeXFormulaProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    try {
      katex.render(latex, ref.current, {
        displayMode: block,
        throwOnError: false,
        strict: false,
      });
    } catch {
      if (ref.current) ref.current.textContent = latex;
    }
  }, [latex, block]);

  return (
    <span
      ref={ref}
      className={`${block ? "block overflow-x-auto py-2" : "inline-block align-middle"} ${className}`}
    />
  );
}
