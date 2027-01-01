/**
 * Wave 2 — Production Compose Security, Non-Superuser RLS Role & Redis Auth Gate.
 *
 * Pure Node 22 ESM (zero third-party deps). Enforces:
 *   1. `api` and `voice-agent` connect via non-owner `keyflow_app` (NOBYPASSRLS), never superuser `keyflow`.
 *   2. `redis` requires `--requirepass` and `api`, `livekit`, and `chatwoot` authenticate to Redis.
 *   3. `voice-agent` forwards all 4 model-egress kill switches (`KEY_DISABLED`, `ALL_MODEL_EGRESS_DISABLED`,
 *      `LLM_DISABLED`, `SPEECH_MODELS_DISABLED`).
 *   4. `compute-engine` sets `COMPUTE_ENGINE_ENV: production`.
 *   5. `infrastructure/postgres/01-init-rls-app-role.sh` creates `keyflow_app` with `NOBYPASSRLS` and
 *      `ALTER ROLE keyflow_app SET app.rls_strict = 'on'`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('Wave 2: Production Docker Compose RLS, Redis Auth & Kill-Switch Invariants', () => {
  let composeSrc = '';
  let envTemplateSrc = '';
  const initScriptPath = path.join(ROOT, 'infrastructure/postgres/01-init-rls-app-role.sh');

  before(() => {
    composeSrc = fs.readFileSync(path.join(ROOT, 'docker-compose.production.yml'), 'utf8');
    envTemplateSrc = fs.readFileSync(path.join(ROOT, 'infrastructure/production.env.template'), 'utf8');
  });

  function serviceBlock(name) {
    const lines = composeSrc.split(/\r?\n/);
    const startIdx = lines.findIndex((l) => new RegExp(`^  ${name}:(?:\\s+&[a-zA-Z0-9_-]+)?\\s*$`).test(l));
    assert.ok(startIdx >= 0, `Expected service '${name}' in docker-compose.production.yml`);
    let endIdx = lines.length;
    for (let i = startIdx + 1; i < lines.length; i += 1) {
      if (/^  [a-zA-Z0-9_-]+:/.test(lines[i]) || /^[a-zA-Z0-9_-]+:/.test(lines[i])) {
        endIdx = i;
        break;
      }
    }
    return lines.slice(startIdx + 1, endIdx).join('\n');
  }

  it('api and voice-agent use non-superuser keyflow_app for DATABASE_URL (enforcing PostgreSQL FORCE RLS)', () => {
    for (const svc of ['api', 'voice-agent']) {
      const block = serviceBlock(svc);
      assert.match(
        block,
        /DATABASE_URL:\s*postgresql:\/\/keyflow_app:\$\{POSTGRES_APP_PASSWORD/,
        `${svc} must connect as keyflow_app with POSTGRES_APP_PASSWORD`,
      );
      assert.doesNotMatch(
        block,
        /DATABASE_URL:\s*postgresql:\/\/keyflow:/,
        `${svc} must NEVER connect as table-owner superuser 'keyflow'`,
      );
    }
  });

  it('redis enforces --requirepass, bounded --maxmemory/eviction policy, and api, livekit, and chatwoot authenticate with REDIS_PASSWORD', () => {
    const redisBlock = serviceBlock('redis');
    assert.match(redisBlock, /--requirepass/, 'redis must enable --requirepass');
    assert.match(redisBlock, /--maxmemory/, 'redis must cap --maxmemory below container mem_limit (CULTURE-013)');
    assert.match(redisBlock, /--maxmemory-policy/, 'redis must set explicit --maxmemory-policy (CULTURE-013)');
    assert.match(redisBlock, /REDIS_PASSWORD/, 'redis must require REDIS_PASSWORD');

    assert.match(serviceBlock('api'), /REDIS_URL:\s*redis:\/\/:\$\{REDIS_PASSWORD/, 'api REDIS_URL must authenticate');
    assert.match(serviceBlock('livekit'), /LIVEKIT_REDIS_PASSWORD:\s*\$\{REDIS_PASSWORD/, 'livekit must pass LIVEKIT_REDIS_PASSWORD');
    assert.match(serviceBlock('chatwoot'), /REDIS_URL:\s*redis:\/\/:\$\{REDIS_PASSWORD/, 'chatwoot REDIS_URL must authenticate');
  });

  it('voice-agent receives all 4 U05-R1 kill switches and compute-engine runs in production mode', () => {
    const voiceBlock = serviceBlock('voice-agent');
    for (const envVar of [
      'KEY_DISABLED',
      'ALL_MODEL_EGRESS_DISABLED',
      'LLM_DISABLED',
      'SPEECH_MODELS_DISABLED',
    ]) {
      assert.match(voiceBlock, new RegExp(`\\b${envVar}:`), `voice-agent missing ${envVar}`);
    }
    assert.match(
      serviceBlock('compute-engine'),
      /COMPUTE_ENGINE_ENV:\s*production/,
      'compute-engine must set COMPUTE_ENGINE_ENV: production',
    );
  });

  it('postgres init script bootstraps keyflow_app NOBYPASSRLS role and template documents new secrets', () => {
    assert.equal(fs.existsSync(initScriptPath), true, '01-init-rls-app-role.sh must exist');
    const initSql = fs.readFileSync(initScriptPath, 'utf8');
    assert.match(initSql, /NOBYPASSRLS/, 'init script must create NOBYPASSRLS role');
    assert.match(initSql, /ALTER ROLE keyflow_app SET app\.rls_strict = 'on'/, 'init script must enforce strict RLS');
    assert.match(serviceBlock('db'), /01-init-rls-app-role\.sh/, 'db service must mount 01-init-rls-app-role.sh');
    assert.match(envTemplateSrc, /^POSTGRES_APP_PASSWORD=/m, 'production.env.template must include POSTGRES_APP_PASSWORD');
    assert.match(envTemplateSrc, /^REDIS_PASSWORD=/m, 'production.env.template must include REDIS_PASSWORD');
  });

  it('deploy.sh runs prisma migrate deploy as schema owner keyflow, enforces pre-build disk guard + post-deploy prune, and web keeps least-privilege env with R31 Edge ADMIN_JWT_SECRET', () => {
    const deploySh = fs.readFileSync(path.join(ROOT, 'scripts/deploy.sh'), 'utf8');
    assert.match(
      deploySh,
      /postgresql:\/\/keyflow:.*prisma migrate deploy/,
      'scripts/deploy.sh must run prisma migrate deploy with schema-owner keyflow credentials (keyflow_app is DML-only)',
    );
    assert.match(
      deploySh,
      /check_disk_before_build/,
      'scripts/deploy.sh must enforce a pre-build free-disk guard before building images (CULTURE-013)',
    );
    assert.match(
      deploySh,
      /docker image prune -f/,
      'scripts/deploy.sh must safely prune dangling Docker images after healthy deploys (CULTURE-013)',
    );
    assert.match(
      deploySh,
      /docker builder prune -f --keep-storage=/,
      'scripts/deploy.sh must bound BuildKit cache growth after healthy deploys (CULTURE-013)',
    );
    const webBlock = serviceBlock('web');
    assert.doesNotMatch(webBlock, /^\s+env_file:/m, 'web must NOT mount wholesale env_file: .env.production');
    assert.match(webBlock, /ADMIN_JWT_SECRET:\s*\$\{ADMIN_JWT_SECRET:-}/, 'web should pass ADMIN_JWT_SECRET for R31 Edge HS256 verification');
  });
});
