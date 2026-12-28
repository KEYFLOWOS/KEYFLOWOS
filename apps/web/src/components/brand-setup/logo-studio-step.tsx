"use client";

import { useRef, useState } from "react";
import { Check, Download, ImagePlus, Loader2, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { useUpload } from "@/hooks/use-upload";
import {
  BRAND_PALETTE_PRESETS,
  svgToDataUri,
  synthesizeStudioLogoSvg,
  type BrandSetupDraft,
  type LogoFontId,
  type LogoShapeId,
  type LogoStyleId,
} from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

const LOGO_STYLES: ReadonlyArray<{ id: LogoStyleId; label: string; desc: string }> = [
  { id: "monogram", label: "Monogram", desc: "Bold gradient initials" },
  { id: "geometric", label: "Geometric", desc: "Faceted prism crest" },
  { id: "emblem", label: "Emblem Seal", desc: "Orbital ring + brand" },
  { id: "wordmark", label: "Wordmark", desc: "Wide typographic lockup" },
];

const LOGO_SHAPES: ReadonlyArray<{ id: LogoShapeId; label: string }> = [
  { id: "squircle", label: "Squircle" },
  { id: "circle", label: "Circle" },
  { id: "hexagon", label: "Hexagon" },
  { id: "shield", label: "Shield" },
];

const LOGO_FONTS: ReadonlyArray<{ id: LogoFontId; label: string }> = [
  { id: "modern", label: "Modern Sans" },
  { id: "editorial", label: "Editorial Serif" },
  { id: "mono", label: "Tech Mono" },
  { id: "bold", label: "Bold Display" },
];

const ACCEPTED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);

export function LogoStudioStep({
  draft,
  onChange,
}: {
  draft: BrandSetupDraft;
  onChange: (patch: Partial<BrandSetupDraft>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewSurface, setPreviewSurface] = useState<"dark" | "light">("dark");
  const [localUploadPreview, setLocalUploadPreview] = useState<string | null>(null);
  const { uploadFile, isUploading } = useUpload();

  const svgMarkup = synthesizeStudioLogoSvg({
    businessName: draft.businessName || "Your Brand",
    primaryColor: draft.primaryColor,
    secondaryColor: draft.secondaryColor,
    style: draft.logo.style,
    shape: draft.logo.shape,
    font: draft.logo.font,
    monogramOverride: draft.logo.monogramOverride,
  });
  const synthesizedUri = svgToDataUri(svgMarkup);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    if (!ACCEPTED_LOGO_TYPES.has(file.type)) {
      toast.error("Please upload a PNG, JPG, WebP, or SVG logo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Logo file must be under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setLocalUploadPreview(reader.result);
    };
    reader.readAsDataURL(file);

    const res = await uploadFile(file);
    if (res?.objectPath) {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const resolvedUrl = /^https?:\/\//i.test(res.objectPath)
        ? res.objectPath
        : `${origin}${res.objectPath.startsWith("/") ? "" : "/"}${res.objectPath}`;
      onChange({
        logo: { ...draft.logo, mode: "upload", uploadedUrl: resolvedUrl },
      });
      toast.success("Logo uploaded and attached to your workspace.");
    } else {
      onChange({ logo: { ...draft.logo, mode: "upload" } });
      toast.info("Preview ready — configure cloud storage or use Studio SVG to persist URL.");
    }
  };

  const downloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(draft.slug || draft.businessName || "brand-logo").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const img = new Image();
    img.onload = () => {
      const w = draft.logo.style === "wordmark" ? 840 : 512;
      const h = draft.logo.style === "wordmark" ? 280 : 512;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `${(draft.slug || draft.businessName || "brand-logo").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
    };
    img.src = synthesizedUri;
  };

  const activePreviewSrc =
    draft.logo.mode === "upload"
      ? draft.logo.uploadedUrl || localUploadPreview || synthesizedUri
      : synthesizedUri;

  return (
    <div className="space-y-5">
      {/* Mode Switch: Create vs Upload */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange({ logo: { ...draft.logo, mode: "create" } })}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-sm font-semibold transition-all",
            draft.logo.mode === "create"
              ? "border-orange-400/60 bg-orange-500/15 text-orange-200 shadow-[0_0_24px_-8px_rgba(249,115,22,0.5)]"
              : "border-white/[0.1] bg-white/[0.025] text-neutral-300 hover:border-white/25",
          )}
        >
          <Sparkles className="h-4 w-4 text-orange-400 shrink-0" />
          <span>Create Logo</span>
        </button>
        <button
          type="button"
          onClick={() => onChange({ logo: { ...draft.logo, mode: "upload" } })}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-sm font-semibold transition-all",
            draft.logo.mode === "upload"
              ? "border-teal-400/60 bg-teal-500/15 text-teal-200 shadow-[0_0_24px_-8px_rgba(20,184,166,0.45)]"
              : "border-white/[0.1] bg-white/[0.025] text-neutral-300 hover:border-white/25",
          )}
        >
          <Upload className="h-4 w-4 text-teal-400 shrink-0" />
          <span>Upload Logo</span>
        </button>
      </div>

      {/* Live Preview Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 flex flex-col items-center justify-between gap-4">
          <div className="w-full flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400">
              Live Brand Mark
            </span>
            <div className="inline-flex rounded-full border border-white/[0.1] bg-black/50 p-0.5 text-[11px]">
              {(["dark", "light"] as const).map((surf) => (
                <button
                  key={surf}
                  type="button"
                  onClick={() => setPreviewSurface(surf)}
                  className={cn(
                    "px-2.5 py-0.5 rounded-full capitalize transition-colors",
                    previewSurface === surf ? "bg-white/15 text-white" : "text-neutral-400",
                  )}
                >
                  {surf}
                </button>
              ))}
            </div>
          </div>

          <div
            className={cn(
              "w-full min-h-[190px] rounded-2xl border flex items-center justify-center p-6 transition-colors",
              previewSurface === "dark"
                ? "border-white/[0.08] bg-[radial-gradient(circle_at_50%_40%,rgba(249,115,22,0.14),#05060a_72%)]"
                : "border-neutral-200 bg-white",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- live SVG data URI / uploaded preview */}
            <img
              src={activePreviewSrc}
              alt={`${draft.businessName || "Brand"} logo preview`}
              className={cn(
                "object-contain transition-all",
                draft.logo.mode === "create" && draft.logo.style === "wordmark"
                  ? "max-h-28 w-full max-w-[300px]"
                  : "h-36 w-36 rounded-2xl",
              )}
            />
          </div>

          {draft.logo.mode === "create" && (
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={downloadSvg}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-neutral-200 hover:border-orange-400/40 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-orange-400" />
                Download SVG
              </button>
              <button
                type="button"
                onClick={downloadPng}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-neutral-200 hover:border-teal-400/40 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-teal-400" />
                Download PNG
              </button>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="lg:col-span-7 space-y-4">
          {draft.logo.mode === "upload" ? (
            <div className="rounded-2xl border border-dashed border-teal-400/35 bg-teal-500/[0.04] p-5 space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
              />
              <div className="flex flex-col items-center text-center gap-2 py-4">
                <div className="h-12 w-12 rounded-2xl border border-teal-400/30 bg-teal-500/15 flex items-center justify-center text-teal-300">
                  {isUploading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-5 w-5" />
                  )}
                </div>
                <div className="text-sm font-semibold text-white">
                  {isUploading ? "Uploading your logo…" : "Upload your existing logo"}
                </div>
                <p className="text-xs text-neutral-400 max-w-sm">
                  PNG, SVG, JPG, or WebP up to 5 MB. Used automatically across your storefront, invoices, quotes, and social kits.
                </p>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 transition-all"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Choose Logo File
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-400">Or paste a direct logo image URL</label>
                <input
                  type="url"
                  value={draft.logo.uploadedUrl}
                  onChange={(e) =>
                    onChange({ logo: { ...draft.logo, uploadedUrl: e.target.value } })
                  }
                  placeholder="https://cdn.yourbrand.com/logo.png"
                  className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-teal-400/60 outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-400">Business / Brand Name</label>
                  <input
                    type="text"
                    value={draft.businessName}
                    onChange={(e) => onChange({ businessName: e.target.value })}
                    placeholder="e.g. Nova Studio"
                    className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-orange-400/60 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-400">Monogram Initials (optional)</label>
                  <input
                    type="text"
                    maxLength={3}
                    value={draft.logo.monogramOverride}
                    onChange={(e) =>
                      onChange({ logo: { ...draft.logo, monogramOverride: e.target.value.toUpperCase() } })
                    }
                    placeholder="Auto (e.g. NS)"
                    className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm uppercase tracking-widest text-white placeholder:text-neutral-500 focus:border-orange-400/60 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-400">Logo Style</label>
                <div className="grid grid-cols-2 gap-2">
                  {LOGO_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onChange({ logo: { ...draft.logo, style: st.id } })}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left transition-all",
                        draft.logo.style === st.id
                          ? "border-orange-400/60 bg-orange-500/12 text-white"
                          : "border-white/[0.08] bg-white/[0.02] text-neutral-300 hover:border-white/20",
                      )}
                    >
                      <div className="text-xs font-semibold">{st.label}</div>
                      <div className="text-[10px] text-neutral-400">{st.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {draft.logo.style !== "wordmark" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-400">Container Shape</label>
                  <div className="grid grid-cols-4 gap-2">
                    {LOGO_SHAPES.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => onChange({ logo: { ...draft.logo, shape: sh.id } })}
                        className={cn(
                          "rounded-xl border py-2 text-xs font-medium transition-all",
                          draft.logo.shape === sh.id
                            ? "border-teal-400/60 bg-teal-500/15 text-teal-200"
                            : "border-white/[0.08] bg-white/[0.02] text-neutral-300 hover:border-white/20",
                        )}
                      >
                        {sh.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-400">Typography &amp; Brand Colors</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {LOGO_FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onChange({ logo: { ...draft.logo, font: f.id } })}
                      className={cn(
                        "rounded-xl border py-1.5 px-2 text-xs font-medium transition-all",
                        draft.logo.font === f.id
                          ? "border-orange-400/50 bg-orange-500/12 text-orange-200"
                          : "border-white/[0.08] bg-white/[0.02] text-neutral-300",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  {BRAND_PALETTE_PRESETS.map((p) => {
                    const selected =
                      draft.primaryColor.toUpperCase() === p.primaryHex.toUpperCase() &&
                      draft.secondaryColor.toUpperCase() === p.secondaryHex.toUpperCase();
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          onChange({ primaryColor: p.primaryHex, secondaryColor: p.secondaryHex })
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-all",
                          selected
                            ? "border-white/50 bg-white/10 text-white"
                            : "border-white/[0.09] bg-white/[0.02] text-neutral-300",
                        )}
                      >
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ background: `linear-gradient(135deg, ${p.primaryHex}, ${p.secondaryHex})` }}
                        />
                        <span>{p.name}</span>
                        {selected && <Check className="h-3 w-3 text-teal-300" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
