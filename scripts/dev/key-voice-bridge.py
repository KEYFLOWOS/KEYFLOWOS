"""
KEYFLOWOS Local Sovereign Neural Voice Bridge ($0.00).

Runs on 127.0.0.1:8091 (proxied cleanly by Next.js /api/key/void-tts and /api/key/void-stt):
  - GET  /health -> readiness + active neural STT/TTS engines
  - POST /tts    -> Studio-grade Neural TTS MP3 via edge-tts (default: en-US-AvaMultilingualNeural)
  - POST /stt    -> Local Faster-Whisper (tiny.en, int8, built-in Silero VAD) transcription
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import av
import edge_tts
import numpy as np

DEFAULT_TTS_VOICE = os.environ.get("KEY_TTS_VOICE", "en-US-AvaMultilingualNeural")
DEFAULT_TTS_RATE = os.environ.get("KEY_TTS_RATE", "+4%")
DEFAULT_STT_MODEL = os.environ.get("KEY_STT_MODEL", "tiny.en")
PORT = int(os.environ.get("KEY_VOICE_BRIDGE_PORT", "8091"))

_whisper_model = None
_whisper_lock = threading.Lock()
_whisper_error: str | None = None


def get_whisper_model():
    global _whisper_model, _whisper_error
    if _whisper_model is not None:
        return _whisper_model
    with _whisper_lock:
        if _whisper_model is not None:
            return _whisper_model
        try:
            from faster_whisper import WhisperModel

            _whisper_model = WhisperModel(DEFAULT_STT_MODEL, device="cpu", compute_type="int8")
            _whisper_error = None
            return _whisper_model
        except Exception as exc:  # pragma: no cover
            _whisper_error = str(exc)
            return None


def decode_audio_to_16k_float32(raw_bytes: bytes) -> np.ndarray:
    """Decode any browser audio blob (webm/mp3/ogg/wav/m4a) to 16kHz mono float32 in memory via PyAV."""
    resampler = av.audio.resampler.AudioResampler(format="fltp", layout="mono", rate=16000)
    chunks: list[np.ndarray] = []
    with av.open(io.BytesIO(raw_bytes)) as container:
        audio_stream = next((s for s in container.streams if s.type == "audio"), None)
        if audio_stream is None:
            return np.zeros(0, dtype=np.float32)
        for frame in container.decode(audio_stream):
            for resampled in resampler.resample(frame):
                arr = resampled.to_ndarray()
                chunks.append(arr.reshape(-1).astype(np.float32, copy=False))
        for resampled in resampler.resample(None):
            arr = resampled.to_ndarray()
            chunks.append(arr.reshape(-1).astype(np.float32, copy=False))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks)


async def synthesize_mp3(text: str, voice: str, rate: str) -> bytes:
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio":
            data = chunk.get("data")
            if isinstance(data, (bytes, bytearray)):
                chunks.append(bytes(data))
    return b"".join(chunks)


class VoiceBridgeHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        # Compact structured log
        print(f"[key-voice-bridge] {fmt % args}", flush=True)

    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path.startswith("/health"):
            self._send_json(
                200,
                {
                    "ok": True,
                    "tts": f"edge-tts:{DEFAULT_TTS_VOICE}",
                    "stt": f"faster-whisper:{DEFAULT_STT_MODEL}",
                    "sttLoaded": _whisper_model is not None,
                    "sttError": _whisper_error,
                    "costUsd": 0,
                },
            )
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 15 * 1024 * 1024:
            self._send_json(400, {"ok": False, "error": "Invalid payload size"})
            return
        raw = self.rfile.read(length)

        if self.path.startswith("/tts"):
            t0 = time.perf_counter()
            try:
                data = json.loads(raw.decode("utf-8"))
                text = str(data.get("text", "")).strip()[:1200]
                raw_voice = str(data.get("voice") or DEFAULT_TTS_VOICE)
                voice = re.sub(r"[^A-Za-z0-9._-]", "", raw_voice)[:64] or DEFAULT_TTS_VOICE
                raw_rate = str(data.get("rate") or DEFAULT_TTS_RATE)
                rate = re.sub(r"[^0-9+%-]", "", raw_rate)[:12] or DEFAULT_TTS_RATE
                if not text:
                    self._send_json(400, {"ok": False, "error": "Text is required"})
                    return
                audio_bytes = asyncio.run(synthesize_mp3(text, voice, rate))
                if not audio_bytes:
                    self._send_json(502, {"ok": False, "error": "No audio returned"})
                    return
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Content-Length", str(len(audio_bytes)))
                self.send_header("X-Voice-Engine", f"edge-tts:{voice}")
                self.send_header("X-Latency-Ms", str(int((time.perf_counter() - t0) * 1000)))
                self.end_headers()
                self.wfile.write(audio_bytes)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if self.path.startswith("/stt"):
            t0 = time.perf_counter()
            model = get_whisper_model()
            if model is None:
                self._send_json(503, {"ok": False, "error": _whisper_error or "Whisper unavailable"})
                return
            try:
                audio_np = decode_audio_to_16k_float32(raw)
                if audio_np.size == 0:
                    self._send_json(200, {"ok": True, "text": "", "engine": f"faster-whisper:{DEFAULT_STT_MODEL}", "latencyMs": 0, "costUsd": 0})
                    return
                segments, _info = model.transcribe(
                    audio_np,
                    language="en",
                    beam_size=1,
                    vad_filter=True,
                    vad_parameters={"min_silence_duration_ms": 400},
                )
                transcript = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "text": transcript,
                        "engine": f"faster-whisper:{DEFAULT_STT_MODEL}",
                        "latencyMs": int((time.perf_counter() - t0) * 1000),
                        "costUsd": 0,
                    },
                )
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"ok": False, "error": "Not found"})


def main() -> None:
    # Pre-warm Whisper model on a background thread so server binds instantly
    threading.Thread(target=get_whisper_model, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), VoiceBridgeHandler)
    print(f"[key-voice-bridge] Listening on http://127.0.0.1:{PORT} (TTS={DEFAULT_TTS_VOICE}, STT={DEFAULT_STT_MODEL})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
