"use client";

import React, { useEffect, useId, useState } from "react";
import { CopyButton } from "@/components/CopyButton";

interface MermaidDiagramProps {
  code: string;
  title: string;
}

export function MermaidDiagram({ code, title }: MermaidDiagramProps) {
  const rawId = useId();
  const renderId = `mmd_${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [svg, setSvg] = useState<string>("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [themeKey, setThemeKey] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const readTheme = () => {
      const attr = document.documentElement.getAttribute("data-theme");
      setThemeKey(attr === "light" ? "light" : "dark");
    };
    readTheme();

    const observer = new MutationObserver(readTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function renderChart() {
      if (!code.trim()) {
        setSvg("");
        setRenderError("Diagram belum tersedia.");
        return;
      }

      try {
        const mermaidMod = await import("mermaid");
        const mermaid = mermaidMod.default;
        const isLight = themeKey === "light";
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: isLight
            ? {
                darkMode: false,
                background: "#f7f6f2",
                primaryColor: "#ffffff",
                primaryTextColor: "#18181b",
                primaryBorderColor: "#64748b",
                secondaryColor: "#efece5",
                secondaryTextColor: "#18181b",
                secondaryBorderColor: "#94a3b8",
                tertiaryColor: "#fff7ed",
                tertiaryTextColor: "#18181b",
                tertiaryBorderColor: "#c2410c",
                lineColor: "#334155",
                textColor: "#18181b",
                edgeLabelBackground: "#ffffff",
                clusterBkg: "#f1f5f9",
                clusterBorder: "#94a3b8",
              }
            : {
                darkMode: true,
                background: "#111317",
                primaryColor: "#20242c",
                primaryTextColor: "#f3f4f6",
                primaryBorderColor: "#6b768b",
                secondaryColor: "#181b21",
                secondaryTextColor: "#f3f4f6",
                secondaryBorderColor: "#4b5563",
                tertiaryColor: "#2b211a",
                tertiaryTextColor: "#f3f4f6",
                tertiaryBorderColor: "#fb923c",
                lineColor: "#9ca3af",
                textColor: "#f3f4f6",
                edgeLabelBackground: "#181b21",
                clusterBkg: "#181b21",
                clusterBorder: "#2b303b",
              },
          fontFamily: "var(--font-sans), ui-sans-serif, system-ui, sans-serif",
        });

        const uniqueId = `${renderId}_${Date.now()}`;
        const result = await mermaid.render(uniqueId, code);
        if (!cancelled) {
          setSvg(result.svg);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvg("");
          setRenderError(
            err instanceof Error
              ? err.message
              : "Diagram Mermaid gagal dirender. Lihat kode sumber di bawah."
          );
        }
      }
    }

    void renderChart();
    return () => {
      cancelled = true;
    };
  }, [code, renderId, themeKey]);

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {title}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {!showCode && !renderError && (
            <div className="inline-flex rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {[75, 100, 125].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setZoomPct(pct)}
                  className={`min-h-[28px] px-2 rounded text-[11px] font-medium ${
                    zoomPct === pct
                      ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="min-h-[32px] px-2.5 rounded text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {showCode ? "Lihat Diagram" : "Kode Mermaid"}
          </button>

          <CopyButton text={code} label="Salin Mermaid" />
        </div>
      </div>

      {showCode || renderError ? (
        <div className="p-4 space-y-2 bg-[var(--bg-canvas)]">
          {renderError && (
            <p className="text-xs text-[var(--warning)]">
              Catatan render diagram: {renderError}
            </p>
          )}
          <pre className="p-3 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] overflow-auto max-h-[480px] whitespace-pre-wrap">
            {code}
          </pre>
        </div>
      ) : (
        <div className="p-4 bg-[var(--bg-canvas)] overflow-auto min-h-[320px] flex justify-center items-start">
          {!svg ? (
            <div className="py-12 text-xs text-[var(--text-muted)]">
              Merender diagram {title}...
            </div>
          ) : (
            <div
              style={{
                transform: `scale(${zoomPct / 100})`,
                transformOrigin: "top center",
              }}
              className="max-w-full [&>svg]:max-w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          )}
        </div>
      )}
    </div>
  );
}
