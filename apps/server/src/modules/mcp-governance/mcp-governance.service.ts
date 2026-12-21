import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import {
  ALL_AGENT_PLATFORMS,
  CONSTITUTIONAL_ACTION_POLICY_PACK,
  CONTROL_OUTCOMES,
  KeyflowAgentHarness,
  canCompleteTask,
  evaluateActionConstitutionally,
  evaluatePolicy,
  getPlatformAdapter,
  signIndependentReviewReceipt,
  verifySignedIndependentReviewReceipt,
  type AgentLifecycleEvent,
  type AgentPlatformId,
  type AgentToolClass,
  type CanonicalControlOutcome,
  type IndependentReviewReceipt,
  type ProposedAgentAction,
} from '@keyflow/shared';

const VALID_CONTROL_OUTCOMES = new Set<string>(CONTROL_OUTCOMES);
const VALID_TOOL_CLASSES = new Set<string>([
  'read_repo',
  'read_constitution',
  'evaluate_policy',
  'edit_code',
  'run_tests',
  'coordinate_bridge',
  'propose_amendment',
  'execute_business_action',
  'governance_tamper',
  'production_deploy',
  'merge_main',
  'self_certify',
]);

export interface McpToolDescriptor {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

export interface McpJsonRpcRequest {
  readonly jsonrpc?: string;
  readonly id?: string | number | null;
  readonly method: string;
  readonly params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  readonly jsonrpc: '2.0';
  readonly id: string | number | null;
  readonly result?: unknown;
  readonly error?: {
    readonly code: number;
    readonly message: string;
    readonly data?: unknown;
  };
}

interface CompiledManifest {
  readonly schema: string;
  readonly compilerVersion: string;
  readonly totalClauses: number;
  readonly sourceHashes: Record<string, string>;
  readonly outputHashes: Record<string, string>;
  readonly manifestSha256: string;
}

function resolveRepoRoot(explicitRoot?: string): string {
  if (explicitRoot && fs.existsSync(explicitRoot)) return explicitRoot;
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(process.cwd(), '../..'),
    path.resolve(__dirname, '../../../../..'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(
        path.join(dir, 'packages', 'shared', 'constitution', 'generated', 'manifest.sha256.json'),
      )
    ) {
      return dir;
    }
  }
  return process.cwd();
}

const MCP_TOOLS: readonly McpToolDescriptor[] = Object.freeze([
  {
    name: 'constitution.sync',
    description:
      'Retrieve canonical compiled Living Constitution manifest SHA-256, 563-clause metrics, and platform-specific projection hash.',
    inputSchema: {
      type: 'object',
      properties: {
        platformId: { type: 'string', enum: [...ALL_AGENT_PLATFORMS] },
      },
      required: ['platformId'],
    },
  },
  {
    name: 'constitution.audit',
    description:
      'Evaluate a proposed agent action against the Living Constitution PolicyPack, 8-outcome control lattice, and platform permission boundaries.',
    inputSchema: {
      type: 'object',
      properties: {
        platformId: { type: 'string', enum: [...ALL_AGENT_PLATFORMS] },
        action: { type: 'object' },
      },
      required: ['platformId', 'action'],
    },
  },
  {
    name: 'policy.evaluate',
    description:
      'Run deterministic MECH:M02 policy-as-code evaluation against CONSTITUTIONAL_ACTION_POLICY_PACK.',
    inputSchema: {
      type: 'object',
      properties: {
        fact: { type: 'object' },
      },
      required: ['fact'],
    },
  },
  {
    name: 'harness.start_session',
    description:
      'Start a governed 12-step operational lifecycle session for ChatGPT, Codex, Claude Web/Code, Antigravity, or KEY.',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: { type: 'string' },
        platformId: { type: 'string', enum: [...ALL_AGENT_PLATFORMS] },
        sessionId: { type: 'string' },
      },
      required: ['agentId', 'platformId'],
    },
  },
  {
    name: 'harness.transition',
    description:
      'Advance a governed 12-step agent lifecycle session with fail-closed guard checks and hash-chained audit logging.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string' },
        event: { type: 'string' },
        patch: { type: 'object' },
      },
      required: ['sessionId', 'event'],
    },
  },
  {
    name: 'evidence.verify',
    description:
      'Cryptographically verify an HMAC-SHA256 IndependentReviewReceipt (rejects self-review, forged sig, stale receipt, SHA mismatch).',
    inputSchema: {
      type: 'object',
      properties: {
        expectedCommitSha: { type: 'string' },
        receipt: { type: 'object' },
      },
      required: ['expectedCommitSha', 'receipt'],
    },
  },
  {
    name: 'task.complete',
    description:
      'Layer-3 LC-NO-FALSE-GREEN completion gate: rejects completion without verified implementation, passing acceptance tests, and cryptographically signed independent review.',
    inputSchema: {
      type: 'object',
      properties: {
        implementationVerified: { type: 'boolean' },
        acceptanceTestsPassed: { type: 'boolean' },
        evidenceValidated: { type: 'boolean' },
        expectedCommitSha: { type: 'string' },
        reviewReceipt: { type: 'object' },
      },
      required: [
        'implementationVerified',
        'acceptanceTestsPassed',
        'evidenceValidated',
        'expectedCommitSha',
        'reviewReceipt',
      ],
    },
  },
]);

/**
 * Inbound Governed MCP Server Service (Wave E).
 *
 * Pure leaf NestJS service providing a single constitutionally governed MCP
 * gateway for external AI platforms (ChatGPT, Claude Web/Code, Codex, Antigravity)
 * and internal KEY workflows. Backed by KeyflowAgentHarness + compiled SHA-256
 * constitution manifest + RFC 2104 HMAC-SHA256 evidence validation.
 */
@Injectable()
export class McpGovernanceService {
  private readonly ephemeralKey = crypto.randomBytes(32).toString('hex');
  private repoRoot: string;
  private manifest: CompiledManifest;
  private harness: KeyflowAgentHarness;

  constructor() {
    this.repoRoot = resolveRepoRoot();
    this.manifest = this.loadCompiledManifest();
    this.harness = new KeyflowAgentHarness({
      expectedConstitutionSha256: this.manifest.manifestSha256,
      signingKey: this.getSigningKey(),
    });
  }

  /** Test helper for binding a specific repository root without polluting NestJS DI metadata. */
  static createForRepoRoot(repoRoot: string): McpGovernanceService {
    const svc = new McpGovernanceService();
    svc.repoRoot = resolveRepoRoot(repoRoot);
    svc.manifest = svc.loadCompiledManifest();
    svc.harness = new KeyflowAgentHarness({
      expectedConstitutionSha256: svc.manifest.manifestSha256,
      signingKey: svc.getSigningKey(),
    });
    return svc;
  }

  getSigningKey(): string {
    const envSecret = (
      process.env.CONSTITUTION_SIGNING_SECRET ??
      process.env.JWT_SECRET ??
      ''
    ).trim();
    return envSecret.length >= 16 ? envSecret : this.ephemeralKey;
  }

  private loadCompiledManifest(): CompiledManifest {
    const manifestPath = path.join(
      this.repoRoot,
      'packages',
      'shared',
      'constitution',
      'generated',
      'manifest.sha256.json',
    );
    if (fs.existsSync(manifestPath)) {
      return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CompiledManifest;
    }
    return {
      schema: 'keyflowos.constitution.compiler-manifest.v2',
      compilerVersion: '1.0.0',
      totalClauses: 563,
      sourceHashes: {},
      outputHashes: {},
      manifestSha256: '0'.repeat(64),
    };
  }

  signReceiptForServerOrTests(
    receipt: Omit<IndependentReviewReceipt, 'signature' | 'attestationMethod'>,
  ): IndependentReviewReceipt {
    return signIndependentReviewReceipt(receipt, this.getSigningKey());
  }

  listTools(): readonly McpToolDescriptor[] {
    return MCP_TOOLS;
  }

  getManifestSummary(): CompiledManifest {
    return this.manifest;
  }

  handleJsonRpc(request: McpJsonRpcRequest): McpJsonRpcResponse {
    const id = request.id ?? null;
    if (!request || typeof request.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid JSON-RPC request: missing method' },
      };
    }

    switch (request.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            serverInfo: {
              name: 'keyflow-constitutional-mcp-governance',
              version: '2.0.0',
            },
            capabilities: {
              tools: { listChanged: false },
            },
            constitutionManifestSha256: this.manifest.manifestSha256,
            totalClauses: this.manifest.totalClauses,
          },
        };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: this.listTools(),
          },
        };

      case 'tools/call': {
        const params = request.params ?? {};
        const name = typeof params.name === 'string' ? params.name : '';
        const args =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        return this.executeTool(id, name, args);
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${request.method}` },
        };
    }
  }

  private executeTool(
    id: string | number | null,
    toolName: string,
    args: Record<string, unknown>,
  ): McpJsonRpcResponse {
    try {
      switch (toolName) {
        case 'constitution.sync': {
          const platformId = String(args.platformId ?? '');
          const adapter = getPlatformAdapter(platformId);
          if (!adapter) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `Unsupported platformId: ${platformId}` },
            };
          }
          const projFile = path.basename(adapter.projectionArtifactPath);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: false,
              structuredContent: {
                platform: adapter,
                totalClauses: this.manifest.totalClauses,
                manifestSha256: this.manifest.manifestSha256,
                sourceHashes: this.manifest.sourceHashes,
                projectionSha256: this.manifest.outputHashes[projFile] ?? null,
              },
            },
          };
        }

        case 'constitution.audit': {
          const platformId = String(args.platformId ?? '') as AgentPlatformId;
          const rawAction =
            args.action && typeof args.action === 'object'
              ? (args.action as Record<string, unknown>)
              : null;
          if (!rawAction || typeof rawAction.toolClass !== 'string' || !VALID_TOOL_CLASSES.has(rawAction.toolClass)) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'constitution.audit requires action with valid toolClass' },
            };
          }
          const rawOutcome =
            typeof rawAction.requestedControlOutcome === 'string' &&
            VALID_CONTROL_OUTCOMES.has(rawAction.requestedControlOutcome)
              ? (rawAction.requestedControlOutcome as CanonicalControlOutcome)
              : undefined;
          const sanitizedAction: ProposedAgentAction = {
            actionId: typeof rawAction.actionId === 'string' ? rawAction.actionId.slice(0, 128) : 'audit-action',
            toolClass: rawAction.toolClass as AgentToolClass,
            targetPath: typeof rawAction.targetPath === 'string' ? rawAction.targetPath.slice(0, 512) : undefined,
            command: typeof rawAction.command === 'string' ? rawAction.command.slice(0, 1024) : undefined,
            mechanism: typeof rawAction.mechanism === 'string' ? rawAction.mechanism.slice(0, 32) : undefined,
            llmJustification:
              typeof rawAction.llmJustification === 'string'
                ? rawAction.llmJustification.slice(0, 512)
                : undefined,
            businessId: typeof rawAction.businessId === 'string' ? rawAction.businessId.slice(0, 128) : undefined,
            touchesGovernanceFile: rawAction.touchesGovernanceFile === true,
            touchesProductionDeploy: rawAction.touchesProductionDeploy === true,
            usesPrismaDbPush: rawAction.usesPrismaDbPush === true,
            enablesDevAuthBypass: rawAction.enablesDevAuthBypass === true,
            addsUnapprovedDependency: rawAction.addsUnapprovedDependency === true,
            hardcodesTenantName: rawAction.hardcodesTenantName === true,
            requestedControlOutcome: rawOutcome,
          };
          const evaluation = evaluateActionConstitutionally(platformId, sanitizedAction);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: !evaluation.allowed,
              structuredContent: evaluation,
            },
          };
        }

        case 'policy.evaluate': {
          const fact = (args.fact ?? {}) as Record<string, unknown>;
          const verdict = evaluatePolicy(CONSTITUTIONAL_ACTION_POLICY_PACK, fact);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: verdict.decision === 'deny',
              structuredContent: verdict,
            },
          };
        }

        case 'harness.start_session': {
          const agentId = String(args.agentId ?? '').trim();
          const platformId = String(args.platformId ?? '') as AgentPlatformId;
          if (!agentId || !getPlatformAdapter(platformId)) {
            return {
              jsonrpc: '2.0',
              id,
              error: {
                code: -32602,
                message: 'harness.start_session requires valid agentId and registered platformId',
              },
            };
          }
          const session = this.harness.startSession({
            agentId,
            platformId,
            sessionId: typeof args.sessionId === 'string' ? args.sessionId : undefined,
          });
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: false,
              structuredContent: {
                sessionId: session.sessionId,
                currentStep: session.currentStep,
                expectedConstitutionSha256: this.manifest.manifestSha256,
              },
            },
          };
        }

        case 'harness.transition': {
          const sessionId = String(args.sessionId ?? '');
          const event = String(args.event ?? '') as AgentLifecycleEvent;
          const patch =
            args.patch && typeof args.patch === 'object'
              ? (args.patch as Record<string, unknown>)
              : undefined;
          const res = this.harness.transition(sessionId, event, patch);
          const session = this.harness.getSession(sessionId);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: !res.allowed,
              structuredContent: {
                transition: res,
                currentStep: session?.currentStep ?? null,
                auditTrailLength: session?.auditTrail.length ?? 0,
                auditChainValid: this.harness.verifyAuditTrail(sessionId),
              },
            },
          };
        }

        case 'evidence.verify': {
          const expectedCommitSha = String(args.expectedCommitSha ?? '');
          const receipt = args.receipt as IndependentReviewReceipt | null | undefined;
          const verdict = verifySignedIndependentReviewReceipt(receipt, expectedCommitSha, {
            signingKey: this.getSigningKey(),
          });
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: !verdict.valid,
              structuredContent: verdict,
            },
          };
        }

        case 'task.complete': {
          const verdict = canCompleteTask({
            implementationVerified: Boolean(args.implementationVerified),
            acceptanceTestsPassed: Boolean(args.acceptanceTestsPassed),
            evidenceValidated: Boolean(args.evidenceValidated),
            expectedCommitSha: String(args.expectedCommitSha ?? ''),
            reviewReceipt: args.reviewReceipt as IndependentReviewReceipt | null | undefined,
            signingKey: this.getSigningKey(),
          });
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: !verdict.canComplete,
              structuredContent: verdict,
            },
          };
        }

        default:
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown MCP governance tool: ${toolName}` },
          };
      }
    } catch (err: unknown) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }
}
