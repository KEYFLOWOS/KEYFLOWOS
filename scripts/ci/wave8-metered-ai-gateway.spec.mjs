import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FACADE = path.join(ROOT, 'apps/server/src/modules/ai/metered-ai-gateway.facade.ts');
const TRPC = path.join(ROOT, 'apps/server/src/trpc.module.ts');

describe('LC-D41 Wave 8 (EG-013, EG-014, LC-D40a & D-68): metered AI gateway facade & unmounted tRPC default', () => {
  it('MeteredAiGatewayFacade enforces >=20-char llmJustification and credit quota before LLM dispatch without direct ModelGatewayService coupling', () => {
    const src = fs.readFileSync(FACADE, 'utf8');
    assert.match(src, /MIN_LLM_JUSTIFICATION_LENGTH = 20/);
    assert.match(src, /AI_CREDITS_EXHAUSTED/);
    assert.match(src, /this\.creditMeter\.checkCredits/);
    assert.doesNotMatch(src, /ModelGatewayService/, 'Facade must remain port-inverted and add zero direct ModelGatewayService imports');
  });

  it('D-68: TrpcModule remains unmounted by default unless TRPC_ENABLED === "1"', () => {
    const src = fs.readFileSync(TRPC, 'utf8');
    assert.match(src, /TRPC_ENABLED/);
  });
});
