// ADR-0001 (EG-019): Canonical approval orchestration lives in modules/key-autonomy/.
// Kept as a re-export shim for internal key-cortex consumers and legacy test imports
// so the NestJS DI class token remains 100% identical.
export * from '../key-autonomy/key-approval-orchestrator.service';
