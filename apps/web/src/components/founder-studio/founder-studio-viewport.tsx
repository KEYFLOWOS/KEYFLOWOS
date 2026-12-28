"use client";

import { useMemo, useState } from "react";
import { Check, Code2, Copy, Download, Eye, Monitor, Smartphone, Tablet } from "lucide-react";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { SovereignRenderArtifact, ThreeDRenderState } from "@/lib/founder-studio/render-studio-engine";

type PreviewFrame = "desktop" | "tablet" | "mobile";

export function FounderStudioViewport({
  artifact,
  onThreeDChange,
}: {
  artifact: SovereignRenderArtifact;
  onThreeDChange: (next: ThreeDRenderState) => void;
}) {
  const [frame, setFrame] = useState<PreviewFrame>("desktop");
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const svgDataUri = useMemo(() => {
    if (!artifact.svgMarkup) return null;
    return `data:image/svg+xml;utf8,${encodeURIComponent(artifact.svgMarkup)}`;
  }, [artifact.svgMarkup]);

  const frameWidth = frame === "mobile" ? "390px" : frame === "tablet" ? "768px" : "100%";

  const copyText = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const downloadHtml = () => {
    if (!artifact.htmlPreview) return;
    const blob = new Blob([artifact.htmlPreview], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.mode}-${artifact.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#030407] overflow-hidden">
      {/* Stage Top Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-black/80">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate">{artifact.title}</div>
          <div className="font-mono text-[10px] text-teal-300 truncate">{artifact.engineLabel}</div>
        </div>

        <div className="flex items-center gap-1.5">
          {(artifact.mode === "ui" || artifact.mode === "website") && (
            <div className="inline-flex items-center rounded-full border border-white/[0.1] bg-white/[0.03] p-0.5">
              {(
                [
                  { id: "desktop", Icon: Monitor, label: "Desktop" },
                  { id: "tablet", Icon: Tablet, label: "Tablet" },
                  { id: "mobile", Icon: Smartphone, label: "Mobile" },
                ] as const
              ).map(({ id, Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFrame(id)}
                  aria-label={`${label} preview`}
                  className={`rounded-full p-1.5 transition-colors ${
                    frame === id ? "bg-orange-500 text-[#14110f]" : "text-white/55 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {artifact.codeSnippet && (
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:text-white"
            >
              {showCode ? <Eye className="h-3 w-3" /> : <Code2 className="h-3 w-3" />}
              <span>{showCode ? "Preview" : "Code"}</span>
            </button>
          )}

          {artifact.svgMarkup && svgDataUri && (
            <a
              href={svgDataUri}
              download={`${artifact.id}.svg`}
              className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
            >
              <Download className="h-3 w-3" />
              <span>Export SVG</span>
            </a>
          )}

          {artifact.htmlPreview && (
            <button
              type="button"
              onClick={downloadHtml}
              className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
            >
              <Download className="h-3 w-3" />
              <span>Export HTML</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Canvas Body */}
      <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center">
        {showCode && artifact.codeSnippet ? (
          <div className="w-full h-full max-w-4xl flex flex-col rounded-2xl border border-white/[0.1] bg-[#06080e] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08]">
              <span className="font-mono text-[10px] text-white/55">Generated Source</span>
              <button
                type="button"
                onClick={() => copyText(artifact.codeSnippet!)}
                className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:text-white"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-white/80 whitespace-pre-wrap break-all">
              {artifact.codeSnippet}
            </pre>
          </div>
        ) : artifact.mode === "3d" && artifact.threeD ? (
          <div className="w-full max-w-2xl flex flex-col items-center gap-4">
            <div className="relative flex items-center justify-center rounded-3xl border border-white/[0.09] bg-black/80 p-6 shadow-[0_30px_90px_-30px_rgba(249,115,22,0.3)]">
              <KeyHologram3DLazy
                size={artifact.threeD.size}
                state={artifact.threeD.npcState}
                mood={artifact.threeD.mood}
                exploded={artifact.threeD.exploded}
                voiceLevel={artifact.threeD.voiceEnergy}
                preset="obsidian-void-keyhole"
                enableZoom
              />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(["amber", "teal", "violet", "emerald"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onThreeDChange({ ...artifact.threeD!, mood: m })}
                  className={`rounded-full px-3 py-1 text-xs font-medium border capitalize ${
                    artifact.threeD!.mood === m
                      ? "border-orange-400/60 bg-orange-500/20 text-orange-200"
                      : "border-white/[0.1] bg-white/[0.03] text-white/65"
                  }`}
                >
                  {m}
                </button>
              ))}
              {(["idle", "listening", "thinking", "speaking"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onThreeDChange({ ...artifact.threeD!, npcState: st })}
                  className={`rounded-full px-3 py-1 text-xs font-medium border capitalize ${
                    artifact.threeD!.npcState === st
                      ? "border-teal-400/60 bg-teal-500/20 text-teal-200"
                      : "border-white/[0.1] bg-white/[0.03] text-white/65"
                  }`}
                >
                  {st}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onThreeDChange({ ...artifact.threeD!, exploded: !artifact.threeD!.exploded })}
                className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1 text-xs font-semibold text-white"
              >
                {artifact.threeD.exploded ? "Assemble 3D" : "Explode 3D"}
              </button>
            </div>
          </div>
        ) : artifact.mode === "image" && svgDataUri ? (
          <div className="w-full max-w-3xl flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={svgDataUri}
              alt={artifact.title}
              className="max-h-[68dvh] w-auto rounded-2xl border border-white/[0.12] shadow-2xl"
            />
          </div>
        ) : (artifact.mode === "ui" || artifact.mode === "website") && artifact.htmlPreview ? (
          <div
            className="h-full min-h-[480px] rounded-2xl border border-white/[0.12] bg-black overflow-hidden shadow-2xl transition-all duration-300"
            style={{ width: frameWidth, maxWidth: "100%" }}
          >
            <iframe
              title={artifact.title}
              srcDoc={artifact.htmlPreview}
              sandbox="allow-scripts"
              className="h-full w-full border-0 bg-black"
            />
          </div>
        ) : artifact.mode === "content" && artifact.contentBlocks ? (
          <div className="w-full max-w-3xl space-y-3 self-start">
            {artifact.contentBlocks.map((b, i) => (
              <div key={`${b.channel}-${i}`} className="rounded-2xl border border-white/[0.1] bg-[#07090f] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-orange-300">{b.channel}</span>
                  <button
                    type="button"
                    onClick={() => copyText(`${b.headline}\n\n${b.body}`)}
                    className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:text-white"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <h3 className="text-sm font-bold text-white">{b.headline}</h3>
                <p className="whitespace-pre-line text-xs leading-relaxed text-white/75">{b.body}</p>
              </div>
            ))}
          </div>
        ) : artifact.softwarePlan ? (
          <div className="w-full max-w-3xl rounded-2xl border border-white/[0.1] bg-[#07090f] p-5 space-y-4 self-start">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-teal-300 mb-1">
                Sovereign Software Architecture
              </div>
              <p className="text-sm text-white/90 leading-relaxed">{artifact.softwarePlan.architecture}</p>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-orange-300 mb-1.5">Modules</div>
              <ul className="space-y-1">
                {artifact.softwarePlan.modules.map((m) => (
                  <li key={m} className="font-mono text-xs text-white/80">
                    • {m}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-teal-300 mb-1.5">API Contracts</div>
              <ul className="space-y-1">
                {artifact.softwarePlan.apiEndpoints.map((ep) => (
                  <li key={ep} className="font-mono text-xs text-white/80">
                    • {ep}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-orange-400/25 bg-orange-500/10 p-3 text-xs text-orange-200">
              {artifact.softwarePlan.nextCommand}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
