#!/usr/bin/env node
/**
 * Founder-Only Disposable Dummy Account Postgres Helper
 *
 * Creates, lists, mints non-admin USER sessions for, and hard-deletes
 * disposable sandbox accounts with full free access to user features
 * (KEYFLOW/FLOW/FREE plans, price_monthly = 0) and ZERO admin rights
 * (users.role = 'USER').
 *
 * Strictly invoked from the Founder-gated Next.js route
 * `/api/founder-chamber/dummy-accounts`. Reads JSON payload on stdin
 * and emits JSON on stdout.
 */
import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const DUMMY_EMAIL_DOMAIN = "dummy.keyflow.local";

function resolveRepoRoot() {
  const cwd = process.cwd();
  const candidates = [
    cwd,
    path.resolve(cwd, ".."),
    path.resolve(cwd, "../.."),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "packages", "db", "package.json"))) {
      return dir;
    }
  }
  return cwd;
}

function readEnvKeyFromFile(filePath, key) {
  if (!fs.existsSync(filePath)) return "";
  try {
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (trimmed.startsWith(`${key}=`)) {
        return trimmed.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    return "";
  }
  return "";
}

function resolveEnvVar(repoRoot, key) {
  const fromEnv = (process.env[key] || "").trim();
  if (fromEnv) return fromEnv;
  const searchFiles = [
    path.join(repoRoot, "apps", "server", ".env.local"),
    path.join(repoRoot, "apps", "server", ".env"),
    path.join(repoRoot, ".env.local"),
    path.join(repoRoot, ".env"),
  ];
  for (const f of searchFiles) {
    const val = readEnvKeyFromFile(f, key);
    if (val) return val;
  }
  return "";
}

function loadPgClient(repoRoot) {
  const pgPath = path.join(repoRoot, "packages", "db", "node_modules", "pg");
  if (fs.existsSync(pgPath)) {
    return require(pgPath).Client;
  }
  return require("pg").Client;
}

function sanitizeSlug(raw, fallback = "user") {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  return cleaned || fallback;
}

function buildDummyEmail(label, nonce) {
  return `dummy-${sanitizeSlug(label, "user")}-${sanitizeSlug(nonce, "0001").slice(0, 8)}@${DUMMY_EMAIL_DOMAIN}`;
}

function isSafeDummyEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  return (
    normalized.startsWith("dummy-") &&
    normalized.endsWith(`@${DUMMY_EMAIL_DOMAIN}`) &&
    !normalized.includes("..") &&
    !normalized.includes(" ")
  );
}

function isEligibleForDelete(row) {
  if (!row || !isSafeDummyEmail(row.email)) return false;
  if (row.role !== "USER") return false;
  const meta = row.meta_data;
  return Boolean(meta && typeof meta === "object" && !Array.isArray(meta) && meta.founderDummy === true);
}

function buildDummyUserJwt(user, secret) {
  if (!secret) {
    throw new Error("ADMIN_JWT_SECRET is not configured on this host.");
  }
  if (!isSafeDummyEmail(user.email)) {
    throw new Error("Refusing to mint session for a non-dummy account.");
  }
  const now = Date.now();
  const payload = {
    sub: user.id,
    email: user.email,
    role: "USER",
    iat: now,
    exp: now + 24 * 60 * 60 * 1000,
    type: "admin",
    jti: randomUUID(),
    dummySandbox: true,
  };
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function formatRecord(row) {
  const meta = row.meta_data && typeof row.meta_data === "object" ? row.meta_data : {};
  const startMode = meta.startMode === "ready_workspace" ? "ready_workspace" : "fresh_onboarding";
  return {
    userId: row.user_id,
    businessId: row.business_id || "",
    email: row.email,
    displayName: row.user_name || "Dummy User",
    businessName: row.business_name || "Sandbox Business",
    role: "USER",
    plan: row.plan || meta.plan || "KEYFLOW",
    archetype: row.archetype || meta.archetype || "LOCAL_SERVICE",
    startMode,
    onboardingComplete: Boolean(row.onboarding_complete),
    createdAt: meta.createdAt || row.business_created_at || new Date().toISOString(),
    recommendedPath: startMode === "ready_workspace" ? "/app/key/void" : "/app/onboarding",
  };
}

async function listDummyAccounts(client) {
  const res = await client.query(`
    SELECT
      u.id AS user_id,
      u.email,
      u.name AS user_name,
      u.role,
      u.meta_data,
      b.id AS business_id,
      b.name AS business_name,
      b.archetype,
      b.onboarding_complete,
      b.created_at AS business_created_at,
      s.plan
    FROM users u
    LEFT JOIN memberships m ON m.user_id = u.id
    LEFT JOIN businesses b ON b.id = m.business_id
    LEFT JOIN LATERAL (
      SELECT plan FROM subscriptions sub
      WHERE sub.business_id = b.id AND sub.status = 'ACTIVE'
      ORDER BY sub.created_at DESC
      LIMIT 1
    ) s ON true
    WHERE u.role = 'USER'
      AND u.email LIKE 'dummy-%@dummy.keyflow.local'
      AND (u.meta_data->>'founderDummy') = 'true'
      AND u.deleted_at IS NULL
    ORDER BY b.created_at DESC NULLS LAST, u.id DESC
    LIMIT 100
  `);
  return res.rows.map(formatRecord);
}

async function createDummyAccount(client, secret, input) {
  const nonce = randomBytes(4).toString("hex");
  const archetype = ["LOCAL_SERVICE", "ECOMMERCE", "AGENCY", "DIGITAL_PRODUCT", "CLINIC"].includes(input.archetype)
    ? input.archetype
    : "LOCAL_SERVICE";
  const plan = ["KEYFLOW", "FLOW", "FREE"].includes(input.plan) ? input.plan : "KEYFLOW";
  const startMode = input.startMode === "ready_workspace" ? "ready_workspace" : "fresh_onboarding";
  const displayName = String(input.displayName || "").trim() || `Sandbox User ${nonce.slice(0, 4).toUpperCase()}`;
  const businessName = String(input.businessName || "").trim() || `Sandbox ${archetype.replace("_", " ")} ${nonce.slice(0, 4).toUpperCase()}`;
  const [firstName, ...restName] = displayName.split(/\s+/);
  const lastName = restName.join(" ") || "Tester";

  const userId = `dummy_usr_${nonce}_${randomBytes(3).toString("hex")}`;
  const businessId = `dummy_biz_${nonce}_${randomBytes(3).toString("hex")}`;
  const membershipId = `dummy_mem_${nonce}_${randomBytes(3).toString("hex")}`;
  const subscriptionId = `dummy_sub_${nonce}_${randomBytes(3).toString("hex")}`;
  const email = buildDummyEmail(businessName, nonce);
  const slug = `dummy-${sanitizeSlug(businessName, "biz")}-${nonce}`;
  const now = new Date();
  const tenYearsOut = new Date(now.getTime() + 10 * 365 * 24 * 60 * 60 * 1000);
  const onboardingComplete = startMode === "ready_workspace";
  const onboardingStep = onboardingComplete ? "complete" : "welcome";

  const userMeta = {
    founderDummy: true,
    createdByFounder: true,
    startMode,
    archetype,
    plan,
    createdAt: now.toISOString(),
  };

  await client.query("BEGIN");
  try {
    await client.query(
      `INSERT INTO users (id, email, name, first_name, last_name, role, meta_data)
       VALUES ($1, $2, $3, $4, $5, 'USER', $6::jsonb)`,
      [userId, email, displayName, firstName || "Sandbox", lastName, JSON.stringify(userMeta)],
    );

    await client.query(
      `INSERT INTO businesses (
         id, name, owner_id, slug, timezone, currency, email,
         business_stage, archetype, onboarding_complete, onboarding_step,
         meta_data, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, 'America/Port_of_Spain', 'TTD', $5,
         'GROWTH', $6, $7, $8,
         $9::jsonb, $10, $10
       )`,
      [
        businessId,
        businessName,
        userId,
        slug,
        email,
        archetype,
        onboardingComplete,
        onboardingStep,
        JSON.stringify({ founderDummy: true, plan }),
        now,
      ],
    );

    await client.query(
      `INSERT INTO memberships (id, role, user_id, business_id, created_at)
       VALUES ($1, 'OWNER', $2, $3, $4)`,
      [membershipId, userId, businessId, now],
    );

    await client.query(
      `INSERT INTO subscriptions (
         id, business_id, plan, status, currency, price_monthly,
         current_period_start, current_period_end, created_at, updated_at
       ) VALUES ($1, $2, $3, 'ACTIVE', 'TTD', 0, $4, $5, $4, $4)`,
      [subscriptionId, businessId, plan, now, tenYearsOut],
    );

    if (startMode === "ready_workspace") {
      const sampleContacts = [
        ["Maya", "Clarke", "maya.clarke@example.test", "CLIENT"],
        ["Devon", "Charles", "devon.charles@example.test", "PROSPECT"],
        ["Aaliyah", "Persad", "aaliyah.persad@example.test", "LEAD"],
      ];
      for (const [fn, ln, em, status] of sampleContacts) {
        const cid = `dummy_ct_${randomBytes(5).toString("hex")}`;
        await client.query(
          `INSERT INTO contacts (id, first_name, last_name, email, status, business_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
          [cid, fn, ln, em, status, businessId, now],
        );
      }
      const sampleProducts = [
        ["Signature Consultation", 450, "SERVICE"],
        ["Premium Package", 1250, "PACKAGE"],
      ];
      for (const [pname, price, category] of sampleProducts) {
        const pid = `dummy_pr_${randomBytes(5).toString("hex")}`;
        await client.query(
          `INSERT INTO products (id, name, price, currency, category, is_active, business_id, created_at, updated_at)
           VALUES ($1, $2, $3, 'TTD', $4, true, $5, $6, $6)`,
          [pid, pname, price, category, businessId, now],
        );
      }
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }

  const sessionToken = buildDummyUserJwt({ id: userId, email }, secret);
  return {
    account: {
      userId,
      businessId,
      email,
      displayName,
      businessName,
      role: "USER",
      plan,
      archetype,
      startMode,
      onboardingComplete,
      createdAt: now.toISOString(),
      recommendedPath: startMode === "ready_workspace" ? "/app/key/void" : "/app/onboarding",
    },
    sessionToken,
  };
}

async function mintDummySession(client, secret, userId) {
  const res = await client.query(
    `SELECT u.id AS user_id, u.email, u.name AS user_name, u.role, u.meta_data,
            b.id AS business_id, b.name AS business_name, b.archetype, b.onboarding_complete,
            b.created_at AS business_created_at,
            (SELECT plan FROM subscriptions s WHERE s.business_id = b.id AND s.status = 'ACTIVE' ORDER BY s.created_at DESC LIMIT 1) AS plan
     FROM users u
     LEFT JOIN memberships m ON m.user_id = u.id
     LEFT JOIN businesses b ON b.id = m.business_id
     WHERE u.id = $1 AND u.deleted_at IS NULL
     LIMIT 1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row || !isEligibleForDelete(row)) {
    throw new Error("Target account is not an eligible Founder dummy account.");
  }
  const sessionToken = buildDummyUserJwt({ id: row.user_id, email: row.email }, secret);
  return { account: formatRecord(row), sessionToken };
}

async function deleteDummyUserRows(client, rows) {
  let deletedUsers = 0;
  let deletedBusinesses = 0;
  await client.query("BEGIN");
  try {
    for (const row of rows) {
      if (!isEligibleForDelete(row)) {
        throw new Error(`Safety guard refused deletion of non-dummy user ${row.id}`);
      }
      const bizRes = await client.query(
        `SELECT id FROM businesses WHERE owner_id = $1`,
        [row.id],
      );
      for (const b of bizRes.rows) {
        const delBiz = await client.query(`DELETE FROM businesses WHERE id = $1`, [b.id]);
        deletedBusinesses += delBiz.rowCount || 0;
      }
      await client.query(`DELETE FROM memberships WHERE user_id = $1`, [row.id]);
      const delUsr = await client.query(
        `DELETE FROM users WHERE id = $1 AND role = 'USER' AND email LIKE 'dummy-%@dummy.keyflow.local'`,
        [row.id],
      );
      deletedUsers += delUsr.rowCount || 0;
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
  return { deletedUsers, deletedBusinesses };
}

async function deleteDummyAccount(client, userId) {
  const res = await client.query(
    `SELECT id, email, role, meta_data FROM users WHERE id = $1`,
    [userId],
  );
  if (res.rows.length === 0) {
    return { deletedUsers: 0, deletedBusinesses: 0 };
  }
  return deleteDummyUserRows(client, res.rows);
}

async function deleteAllDummyAccounts(client) {
  const res = await client.query(`
    SELECT id, email, role, meta_data
    FROM users
    WHERE role = 'USER'
      AND email LIKE 'dummy-%@dummy.keyflow.local'
      AND (meta_data->>'founderDummy') = 'true'
  `);
  if (res.rows.length === 0) {
    return { deletedUsers: 0, deletedBusinesses: 0 };
  }
  return deleteDummyUserRows(client, res.rows);
}

async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

async function main() {
  const repoRoot = resolveRepoRoot();
  const databaseUrl = resolveEnvVar(repoRoot, "DATABASE_URL");
  const jwtSecret = resolveEnvVar(repoRoot, "ADMIN_JWT_SECRET");
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured in environment.");
  }

  const req = await readStdinJson();
  const Client = loadPgClient(repoRoot);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    if (req.action === "list") {
      const accounts = await listDummyAccounts(client);
      process.stdout.write(JSON.stringify({ ok: true, accounts }));
      return;
    }
    if (req.action === "create") {
      const created = await createDummyAccount(client, jwtSecret, req.input || {});
      process.stdout.write(JSON.stringify({ ok: true, ...created }));
      return;
    }
    if (req.action === "impersonate") {
      const minted = await mintDummySession(client, jwtSecret, String(req.userId || ""));
      process.stdout.write(JSON.stringify({ ok: true, ...minted }));
      return;
    }
    if (req.action === "delete") {
      const result = await deleteDummyAccount(client, String(req.userId || ""));
      process.stdout.write(JSON.stringify({ ok: true, ...result }));
      return;
    }
    if (req.action === "delete-all") {
      const result = await deleteAllDummyAccounts(client);
      process.stdout.write(JSON.stringify({ ok: true, ...result }));
      return;
    }
    throw new Error(`Unsupported action: ${String(req.action)}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  process.stderr.write(String(err?.message || err));
  process.exit(1);
});
