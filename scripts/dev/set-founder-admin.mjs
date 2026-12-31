#!/usr/bin/env node
/**
 * Reusable, Zero-Hardcoded Founder / SUPER_ADMIN Account Provisioner (D-388 compliant).
 *
 * Promotes ANY chosen email to `SUPER_ADMIN` in local PostgreSQL and updates the
 * local gitignored server `.env.local` with:
 *   - ADMIN_EMAIL
 *   - SUPER_ADMIN_EMAIL
 *   - ADMIN_PASSWORD_HASH (salted scrypt-64 matching AdminAuthService.verifyPassword)
 *   - ADMIN_JWT_SECRET (preserved if already set, generated if absent)
 *
 * Because nothing is hardcoded in source code, you can rotate/change your Founder
 * Admin email or password at any time with a single command:
 *
 *   node scripts/dev/set-founder-admin.mjs --email new@example.com --password "YourStrongPassword"
 *
 * Optional flags:
 *   --exclusive       Demote any other SUPER_ADMIN rows in local DB to USER
 *   --env-file <path> Target server .env.local file(s) (repeatable)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const requireFromDb = createRequire(path.join(REPO_ROOT, 'packages', 'db', 'package.json'));
const { Client } = requireFromDb('pg');

function parseArgs(argv) {
  const out = { email: '', password: '', exclusive: false, envFiles: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--email' && argv[i + 1]) out.email = argv[++i].trim().toLowerCase();
    else if (a === '--password' && argv[i + 1]) out.password = argv[++i];
    else if (a === '--exclusive') out.exclusive = true;
    else if (a === '--env-file' && argv[i + 1]) out.envFiles.push(path.resolve(argv[++i]));
  }
  return out;
}

function hashAdminPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function parseEnvFile(content) {
  const map = new Map();
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) map.set(m[1], m[2].replace(/^['"]|['"]$/g, ''));
  }
  return map;
}

function upsertEnvFile(filePath, updates) {
  const exists = fs.existsSync(filePath);
  const raw = exists ? fs.readFileSync(filePath, 'utf8') : '';
  const lines = raw ? raw.split(/\r?\n/) : [];
  const seen = new Set();

  const nextLines = lines.map((line) => {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      seen.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }
    return line;
  });

  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) nextLines.push(`${k}=${v}`);
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, { encoding: 'utf8', mode: 0o600 });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email)) {
    console.error('Usage: node scripts/dev/set-founder-admin.mjs --email <email> [--password <pw>] [--exclusive] [--env-file <path>]');
    process.exit(1);
  }

  const password = args.password || `KF-Admin-${crypto.randomBytes(9).toString('base64url')}`;
  if (password.length < 12) {
    console.error('Admin password must be at least 12 characters.');
    process.exit(1);
  }

  const envFiles =
    args.envFiles.length > 0
      ? args.envFiles
      : [
          path.join(REPO_ROOT, 'apps', 'server', '.env.local'),
          ...(process.env.KEYFLOW_EXTRA_ENV_FILE && fs.existsSync(process.env.KEYFLOW_EXTRA_ENV_FILE)
            ? [path.resolve(process.env.KEYFLOW_EXTRA_ENV_FILE)]
            : []),
        ];

  let databaseUrl = process.env.DATABASE_URL || '';
  let existingJwtSecret = process.env.ADMIN_JWT_SECRET || '';
  for (const f of envFiles) {
    if (!fs.existsSync(f)) continue;
    const parsed = parseEnvFile(fs.readFileSync(f, 'utf8'));
    if (!databaseUrl && parsed.get('DATABASE_URL')) databaseUrl = parsed.get('DATABASE_URL');
    if (!existingJwtSecret && parsed.get('ADMIN_JWT_SECRET')) existingJwtSecret = parsed.get('ADMIN_JWT_SECRET');
  }
  if (!databaseUrl) {
    console.error('DATABASE_URL not found in environment or target .env.local files.');
    process.exit(1);
  }

  const adminJwtSecret =
    existingJwtSecret && existingJwtSecret.length >= 32
      ? existingJwtSecret
      : crypto.randomBytes(48).toString('hex');
  const adminPasswordHash = hashAdminPassword(password);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const existing = await client.query(
      'SELECT id, email, role FROM users WHERE lower(email) = lower($1) LIMIT 1',
      [args.email],
    );

    if (args.exclusive) {
      await client.query(
        "UPDATE users SET role = 'USER' WHERE role = 'SUPER_ADMIN' AND lower(email) <> lower($1)",
        [args.email],
      );
    }

    let userId;
    if (existing.rows.length > 0) {
      userId = existing.rows[0].id;
      await client.query("UPDATE users SET role = 'SUPER_ADMIN' WHERE id = $1", [userId]);
    } else {
      userId = crypto.randomUUID();
      await client.query(
        "INSERT INTO users (id, email, role) VALUES ($1, $2, 'SUPER_ADMIN')",
        [userId, args.email],
      );
    }

    const updates = {
      ADMIN_EMAIL: args.email,
      SUPER_ADMIN_EMAIL: args.email,
      ADMIN_PASSWORD_HASH: adminPasswordHash,
      ADMIN_JWT_SECRET: adminJwtSecret,
    };

    for (const f of envFiles) {
      upsertEnvFile(f, updates);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          userId,
          email: args.email,
          role: 'SUPER_ADMIN',
          exclusive: args.exclusive,
          envFilesUpdated: envFiles,
          passwordSource: args.password ? 'provided' : 'generated-and-stored-hashed',
        },
        null,
        2,
      ),
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
