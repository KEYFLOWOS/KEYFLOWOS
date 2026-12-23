"use client";

export default function EvolutionStudioError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 max-w-xl mx-auto space-y-3">
      <h2 className="text-base font-semibold text-red-200">Founder Evolution Studio could not load</h2>
      <p className="text-xs text-red-100/80">{error.message || "An unexpected error occurred."}</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/30"
      >
        Try again
      </button>
    </div>
  );
}
