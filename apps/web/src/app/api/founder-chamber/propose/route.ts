import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { inspectRepoFile, type FileInspectionReport } from "@/lib/founder-chamber/codebase-scanner";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";

export const dynamic = "force-dynamic";

function buildDeterministicAnalysis(report: FileInspectionReport, question: string) {
  const summary = `${report.relPath} is a ${report.boundary.toUpperCase()} module (${report.lines} lines) exporting ${report.exports.length} symbol(s) and consuming ${report.imports.length} import(s).`;
  const ioSummary =
    report.ioSignals.length > 0
      ? `Detected I/O boundaries: ${report.ioSignals.join(", ")}.`
      : "Pure computational / declarative module with no direct external I/O detected.";
  const risks =
    report.flags.length > 0
      ? report.flags
      : ["No structural monolith or circular-DI conflict flags detected in Tier 0 static scan."];

  const proposalSteps: string[] = [];
  if (report.lines > 1000) {
    proposalSteps.push(
      `Split ${report.name} (${report.lines}L) into focused sub-modules (<400L each) per DM-01..DM-10 de-monolithization rules.`,
    );
  }
  if (report.flags.some((f) => f.includes("Circular"))) {
    proposalSteps.push(
      "Extract shared interfaces/events into a neutral contract file to remove `forwardRef()` circular dependency.",
    );
  }
  if (proposalSteps.length === 0) {
    proposalSteps.push(
      "Keep changes isolated to exported pure functions, run Vitest + ESLint, and verify via Playwright E2E before merging.",
    );
  }

  return {
    engine: "Tier 0 Deterministic Code Analyzer (LC-D40a)",
    model: "static-ast-v1",
    costUsd: 0,
    explanation: `${summary} ${ioSummary}${question ? ` Focus: "${question}".` : ""}`,
    risks,
    governedProposal: {
      title: `Governed Proposal for ${report.name}`,
      readOnlyNotice: "Read-only proposal drafted by KEY — zero files were modified.",
      steps: proposalSteps,
    },
  };
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    relPath?: string;
    startLine?: number;
    endLine?: number;
    question?: string;
    useLocalAi?: boolean;
  };
  if (!body.relPath) {
    return NextResponse.json({ error: "relPath is required." }, { status: 400 });
  }

  const inspected = inspectRepoFile(body.relPath, body.startLine ?? 1, body.endLine ?? 120);
  if (!inspected.ok) {
    return NextResponse.json({ error: inspected.error }, { status: 403 });
  }

  const report = inspected.report;
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 300) : "";
  const fallback = buildDeterministicAnalysis(report, question);

  if (body.useLocalAi) {
    const status = await probeKeyMeshStatus();
    const ollama = status.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
    if (ollama && status.host.thermalHealthy) {
      const model = ollama.models[0];
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 22000);
        const prompt = [
          `File: ${report.relPath} (${report.lines}L, boundary=${report.boundary})`,
          `Exports: ${report.exports.slice(0, 15).join(", ")}`,
          `I/O: ${report.ioSignals.join(", ") || "pure"}`,
          `Static Flags: ${report.flags.join("; ") || "none"}`,
          `Question: ${question || "Explain what this code does, any conflicts/risks, and a governed refactor proposal."}`,
          `Lines ${report.snippet.startLine}-${report.snippet.endLine}:\n${report.snippet.content.slice(0, 3500)}`,
          "Respond concisely in JSON: {explanation: string, risks: string[], proposalSteps: string[]}.",
        ].join("\n");

        const res = await fetch(`${ollama.endpoint}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            format: "json",
            messages: [
              { role: "system", content: "You are KEY, the Sovereign Code Architect of KEYFLOWOS. Return valid JSON only." },
              { role: "user", content: prompt },
            ],
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string } };
          if (data?.message?.content) {
            const parsed = JSON.parse(data.message.content) as {
              explanation?: string;
              risks?: string[];
              proposalSteps?: string[];
            };
            return NextResponse.json(
              {
                analysis: {
                  engine: "Ollama Local AI (Tier 1 · $0)",
                  model,
                  costUsd: 0,
                  explanation: parsed.explanation || fallback.explanation,
                  risks: Array.isArray(parsed.risks) && parsed.risks.length > 0 ? parsed.risks : fallback.risks,
                  governedProposal: {
                    title: `KEY Governed Proposal for ${report.name}`,
                    readOnlyNotice: "Read-only proposal drafted by Local AI — zero files were modified.",
                    steps:
                      Array.isArray(parsed.proposalSteps) && parsed.proposalSteps.length > 0
                        ? parsed.proposalSteps
                        : fallback.governedProposal.steps,
                  },
                },
              },
              { status: 200 },
            );
          }
        }
      } catch {
        // Fall back cleanly to Tier 0 Deterministic
      }
    }
  }

  return NextResponse.json({ analysis: fallback }, { status: 200 });
}
