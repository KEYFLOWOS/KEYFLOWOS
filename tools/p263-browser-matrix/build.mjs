import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
const [, , srcRoot, outfile, entry = "harness.tsx", platform = "browser"] = process.argv;
// esbuild is the web checkout's own (installed with its toolchain): ESBUILD_MODULE if set, else resolved from the
// checkout, else the newest esbuild in its pnpm store
const requireFromRepo = createRequire(path.join(path.resolve(srcRoot), "apps/web/package.json"));
function esbuildPath() {
  if (process.env.ESBUILD_MODULE) return process.env.ESBUILD_MODULE;
  try { return requireFromRepo.resolve("esbuild"); } catch { /* not a direct dependency */ }
  const store = path.join(path.resolve(srcRoot), "node_modules/.pnpm");
  const found = fs.readdirSync(store).filter((d) => /^esbuild@\d/.test(d)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
  if (!found) throw new Error(`no esbuild in ${store}; set ESBUILD_MODULE to esbuild's main.js`);
  return path.join(store, found, "node_modules/esbuild/lib/main.js");
}
const { build } = requireFromRepo(esbuildPath());
const here = path.dirname(new URL(import.meta.url).pathname);
const web = path.join(srcRoot, "apps/web");
const stubs = {
  "next/navigation": path.join(here, "stubs/next-navigation.tsx"),
  "next/link": path.join(here, "stubs/next-link.tsx"),
  "next/image": path.join(here, "stubs/next-image.tsx"),
  "next/headers": path.join(here, "stubs/next-server.ts"),
  "next/server": path.join(here, "stubs/next-server.ts"),
  "@sentry/nextjs": path.join(here, "stubs/sentry.ts"),
  "@/hooks/use-upload": path.join(here, "stubs/use-upload.ts"),
  "@/hooks/use-drive-upload": path.join(here, "stubs/use-drive-upload.ts"),
};
const alias = {
  name: "alias",
  setup(b) {
    b.onResolve({ filter: /^(@sentry\/nextjs|next\/(navigation|link|image|headers|server)|@\/hooks\/use-(drive-)?upload)$/ }, (a) => ({ path: stubs[a.path] }));
    b.onResolve({ filter: /^next($|\/)/ }, (a) => { if (!stubs[a.path]) console.error("UNSTUBBED", a.path, "from", a.importer); return undefined; });
    b.onResolve({ filter: /^@\// }, async (a) => b.resolve("./" + a.path.slice(2), { resolveDir: path.join(web, "src"), kind: a.kind }));
    b.onResolve({ filter: /^@keyflow\/(ui|shared)$/ }, async (a) => b.resolve("./src", { resolveDir: path.join(srcRoot, "packages", a.path.split("/")[1]), kind: a.kind }));
  },
};
await build({
  entryPoints: [path.join(here, entry)],
  bundle: true, outfile, format: platform === "node" ? "cjs" : "esm", jsx: "automatic", target: "es2022", platform,
  plugins: [alias],
  nodePaths: [path.join(path.resolve(srcRoot), "apps/web/node_modules"), path.join(path.resolve(srcRoot), "node_modules")],
  define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://api.invalid"', "process.env": "{}" },
  loader: { ".svg": "dataurl", ".png": "dataurl", ".css": "empty" },
  logLevel: "error",
});
console.log("built", outfile);
