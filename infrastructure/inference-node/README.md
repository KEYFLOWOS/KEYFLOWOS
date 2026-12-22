# KEYFLOWOS Zero-Dollar Federated Inference Node Onboarding Kit (`FED-INF-02`)

Add any laptop (Llama / Qwen via Ollama), stronger desktop GPU rig (vLLM + XGrammar), Apple Silicon cluster (`exo`), or independent OpenAI-compatible model endpoint to KEYFLOWOS in under 3 minutes — with **zero open public ports**, **zero prompt logging to host disk**, **hard-blocked admin mutation routes**, and **D-393 PHI hardware fencing**.

## Security Guarantees Enforced by This Kit
1. **Zero Public Exposure:** Containers never publish `11434` or `8000` on `0.0.0.0`. Inference traffic flows strictly over an outbound-only zero-trust tunnel (`tailscale-wireguard`, self-hosted `headscale-wireguard`, `cloudflare-tunnel`, or `mtls-private-vpc`).
2. **Hard-Blocked Model Mutation:** `Caddyfile` returns `403 Forbidden` on `/api/pull`, `/api/delete`, `/api/create`, `/api/push`, `/api/copy`, `/api/blobs*`, `/api/ps`, `/api/show`, and `/api/tags` — even if a request carries an inference bearer token.
3. **Read-Only Container Isolation:** Every inference and proxy container runs with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, zero host `/` or `$HOME` mounts, and an isolated `internal: true` Docker network.
4. **Zero Prompt Disk Persistence:** Caddy sets `log { output discard }` and `Cache-Control: no-store`; `vLLM` runs with `--disable-log-requests`.
5. **5-Check Fail-Closed Admission Probe:** KEYFLOWOS refuses to route traffic to any node until `scripts/inference/verify-node.mjs` returns `VERIFIED_READY`.

---

## 3-Minute Quick Start

### Step 1: Generate a 32-Byte Node Secret
```bash
export KF_NODE_AUTH_TOKEN="$(openssl rand -hex 32)"
```

### Step 2: Launch Your Hardware Stack + Zero-Trust Tunnel

**Option A — Founder Laptop / Consumer GPU (Ollama + Tailscale or Headscale)**
```bash
cd infrastructure/inference-node
export TS_AUTHKEY="tskey-auth-..."            # For Headscale also set: export TS_EXTRA_ARGS="--login-server=https://headscale.yourdomain.com"
docker compose -f docker-compose.ollama.yml --profile tailscale up -d
docker compose -f docker-compose.ollama.yml exec ollama ollama pull qwen2.5:7b-instruct-q4_K_M
```

**Option B — Founder Laptop / Consumer GPU (Ollama + Cloudflare Tunnel)**
```bash
cd infrastructure/inference-node
export CLOUDFLARE_TUNNEL_TOKEN="eyJhIjoi..."  # Point tunnel ingress to http://caddy-auth:8443
docker compose -f docker-compose.ollama.yml --profile cloudflare up -d
docker compose -f docker-compose.ollama.yml exec ollama ollama pull qwen2.5:7b-instruct-q4_K_M
```

**Option C — Stronger Desktop / Office GPU Rig (vLLM + XGrammar)**
```bash
cd infrastructure/inference-node
export KF_VLLM_MODEL="Qwen/Qwen2.5-32B-Instruct-AWQ"
docker compose -f docker-compose.vllm.yml --profile tailscale up -d
# (or --profile cloudflare)
```

### Step 3: Run the 5-Check Admission Probe & TPS Benchmark
```bash
node scripts/inference/verify-node.mjs \
  --url https://kf-laptop-node.tailnet-example.ts.net:8443 \
  --token "$KF_NODE_AUTH_TOKEN" \
  --model qwen2.5:7b-instruct-q4_K_M
```
Only when `status === "VERIFIED_READY"` is the node eligible to join the KEYFLOWOS federated pool (using either `LOCAL_ONLY_FAIL_CLOSED` or `BOUNDED_CLOUD_OVERFLOW` as shown in `node.manifest.example.json`).
