"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Check, Eraser, PenTool } from "lucide-react";

export interface SignaturePadProps {
  /** Label shown above the signature surface. */
  label?: string;
  /** Called with a PNG data URL when the customer confirms their signature. */
  onSave: (pngDataUrl: string) => void;
  /** Optional cancel callback. */
  onCancel?: () => void;
}

/**
 * Universal Finger / Stylus / Mouse Signature Pad (phones, tablets, touch laptops, desktop).
 * Captures client job sign-off or delivery confirmation as a lightweight PNG data URL.
 */
export function SignaturePad({
  label = "Customer Sign-Off",
  onSave,
  onCancel,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  const getPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext?.("2d");
    if (!canvas || !ctx) {
      // Allow environments without 2d context (e.g. jsdom) to still track stroke intent cleanly
      drawingRef.current = true;
      setHasStroke(true);
      return;
    }
    canvas.setPointerCapture?.(e.pointerId);
    const { x, y } = getPoint(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext?.("2d");
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext?.("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
  };

  const handleConfirm = () => {
    if (!hasStroke) return;
    const canvas = canvasRef.current;
    const dataUrl =
      canvas && typeof canvas.toDataURL === "function"
        ? canvas.toDataURL("image/png")
        : "data:image/png;base64,";
    onSave(dataUrl);
  };

  return (
    <div data-testid="signature-pad" className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-primary" />
          {label}
        </span>
        <button
          type="button"
          data-testid="signature-pad-clear"
          onClick={handleClear}
          disabled={!hasStroke}
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <Eraser className="w-3 h-3" />
          Clear
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={560}
        height={180}
        data-testid="signature-pad-canvas"
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: "none" }}
        className="w-full h-36 rounded-xl border border-dashed border-border bg-white cursor-crosshair"
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="signature-pad-confirm"
          disabled={!hasStroke}
          onClick={handleConfirm}
          className="kf-btn-primary flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold disabled:opacity-40"
        >
          <Check className="w-3.5 h-3.5" />
          Confirm Sign-Off
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="kf-btn-secondary min-h-[44px] px-4 text-xs font-semibold"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
