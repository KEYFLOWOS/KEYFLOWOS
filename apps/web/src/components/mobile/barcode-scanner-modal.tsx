"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Flashlight, Keyboard, QrCode, X } from "lucide-react";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { playPosTone, triggerHaptic } from "@/lib/phone-bridge/device-runtime";

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

/**
 * Cross-device Camera Barcode & QR Scanner (phones, tablets, and laptops with webcams).
 * Uses native BarcodeDetector when available, supports camera torch illumination for dark storerooms,
 * and always provides a fast manual / USB-scanner input fallback on unsupported browsers.
 */
export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "Scan Barcode or QR",
}: BarcodeScannerModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");

  useOverlayLayer(open, dialogRef, onClose);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera unavailable in this browser — enter or scan SKU below.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const track = stream.getVideoTracks()[0] ?? null;
        trackRef.current = track;
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (!DetectorCtor) {
          setCameraError("Live auto-decode requires Chrome/Android or Capacitor — type or use a USB/BT scanner below.");
          return;
        }

        const detector = new DetectorCtor({
          formats: ["qr_code", "ean_13", "ean_8", "code_128", "upc_a", "upc_e"],
        });

        const loop = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const hits = await detector.detect(videoRef.current);
            const code = hits[0]?.rawValue?.trim();
            if (code) {
              triggerHaptic("light");
              playPosTone("scan");
              onDetected(code);
              onClose();
              return;
            }
          } catch (__nfErr) { console.warn(`[barcode-scanner-modal] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
            // Frame not ready yet
          }
          rafId = window.requestAnimationFrame(() => void loop());
        };

        rafId = window.requestAnimationFrame(() => void loop());
      } catch (__nfErr) { console.warn(`[barcode-scanner-modal] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
        if (!cancelled) {
          setCameraError("Camera permission declined — enter or scan SKU below.");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
      setTorchOn(false);
      setTorchSupported(false);
      setCameraError(null);
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch (__nfErr) { console.warn(`[barcode-scanner-modal] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setTorchSupported(false);
    }
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    triggerHaptic("light");
    playPosTone("scan");
    onDetected(cleaned);
    setManualCode("");
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="barcode-scanner-modal"
      className="fixed inset-0 z-[var(--kf-z-modal)] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <QrCode className="w-4 h-4 text-primary" />
            <span>{title}</span>
          </div>
          <div className="flex items-center gap-1">
            {torchSupported && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-label={torchOn ? "Turn off flashlight" : "Turn on flashlight"}
                className={`min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border ${
                  torchOn ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
                }`}
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanner"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-muted"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black/90 border border-border flex items-center justify-center">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="pointer-events-none absolute inset-6 border-2 border-primary/70 rounded-xl" />
            {cameraError && (
              <div
                data-testid="barcode-scanner-fallback-note"
                className="absolute inset-0 bg-background/90 p-4 flex flex-col items-center justify-center text-center gap-2"
              >
                <Camera className="w-6 h-6 text-muted-foreground" />
                <p className="text-xs text-muted-foreground max-w-xs">{cameraError}</p>
              </div>
            )}
          </div>

          <form onSubmit={submitManual} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Keyboard className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="barcode-manual-input"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Type or scan SKU / barcode..."
                className="kf-input w-full pl-8 min-h-[44px] text-sm"
              />
            </div>
            <button
              type="submit"
              data-testid="barcode-manual-submit"
              disabled={!manualCode.trim()}
              className="kf-btn-primary min-h-[44px] px-4 text-xs font-semibold disabled:opacity-50"
            >
              Use Code
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
