import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import unusedImports from "eslint-plugin-unused-imports";

// React 19's new compiler-aware hook rules were introduced by the React 19 /
// Next 16 upgrade. The codebase has been refactored to fully comply with
// `react-hooks/purity`, `react-hooks/preserve-manual-memoization`,
// `react-hooks/refs`, `react-hooks/static-components`, and
// `react-hooks/immutability` — those rules now run at their default severity.
//
// `react-hooks/set-state-in-effect` also runs at its default severity. The
// previously surfaced ~141 occurrences (sync-prop-to-state mirrors, hydration
// of async/server data into local form state, derived list/pagination state
// in CRM, commerce, marketing, inbox, and community surfaces) have each been
// audited and either refactored or covered by a per-line
// `// eslint-disable-next-line react-hooks/set-state-in-effect -- <reason>`
// comment that documents the underlying pattern category (async hydration,
// loading flag lifecycle, prop/modal mirror reset, external subscription,
// client-only storage hydration, or transient toast feedback).
//
// `@typescript-eslint/no-explicit-any` is enforced as an error. The codebase
// is fully `any`-free; new `any` introductions trip the build. Prefer
// narrowing with proper backend/Prisma-derived types (or `unknown` + a runtime
// guard) over adding suppression comments.
const inheritedTechDebtRules = {
  "@typescript-eslint/no-explicit-any": "error",
};

// e2e selectors (FU-E2E-LINT-FLOATING-PROMISES, FU-E2E-LINT-GAPS): a member read on an expect chain
// (`expect(x).m`, `expect.soft(x).m`, and the same after up to two of `.not`, `.resolves`
// and `.rejects`), an uncalled matcher property (`.toX`) on a call/modifier chain (catching aliases of
// `expect` such as `const check = expect; check(x).toBeVisible`), and a call that swallows a rejection
// (`.catch(f)`, `["catch"](f)`, `.then(f, g)`, `.then(...handlers)`, or computed `"then"`).
const ON_EXPECT =
  ":matches([object.callee.name='expect'], [object.callee.object.name='expect'], [object.object.callee.name='expect'], [object.object.callee.object.name='expect'], [object.object.object.callee.name='expect'], [object.object.object.callee.object.name='expect'])";
const UNCALLED_MATCHER_CHAIN =
  ":matches([object.type='CallExpression'], [object.type='MemberExpression'][object.property.name=/^(not|resolves|rejects)$/])[property.name=/^to[A-Z]/]";
const SWALLOW =
  ":matches(" +
  "CallExpression[callee.property.name='catch'], " +
  "CallExpression[callee.computed=true][callee.property.value='catch'], " +
  "CallExpression[callee.computed=true][callee.property.type='TemplateLiteral'][callee.property.quasis.0.value.raw='catch'], " +
  "CallExpression[callee.property.name='then'][arguments.length>=2], " +
  "CallExpression[callee.property.name='then']:has(> SpreadElement.arguments), " +
  "CallExpression[callee.computed=true][callee.property.value='then'][arguments.length>=2], " +
  "CallExpression[callee.computed=true][callee.property.value='then']:has(> SpreadElement.arguments), " +
  "CallExpression[callee.computed=true][callee.property.type='TemplateLiteral'][callee.property.quasis.0.value.raw='then'][arguments.length>=2], " +
  "CallExpression[callee.computed=true][callee.property.type='TemplateLiteral'][callee.property.quasis.0.value.raw='then']:has(> SpreadElement.arguments)" +
  ")";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: { "unused-imports": unusedImports },
    rules: {
      ...inheritedTechDebtRules,
      // Auto-fixable removal of unused imports. Unused locals are still
      // flagged by @typescript-eslint/no-unused-vars (warning).
      "unused-imports/no-unused-imports": "warn",
      // Honor the leading-underscore convention for intentionally unused
      // identifiers (params, destructured siblings, caught errors). This
      // matches the cleanup convention used across the codebase after the
      // React 19 / Next 16 upgrade dead-code sweep.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  // Playwright E2E specs and config run in Node, not React components; keep
  // all TypeScript/JS correctness rules enforced while disabling React/Next
  // component rules that false-positive on Playwright's `use()` fixture API.
  {
    files: ["e2e/**/*.{ts,tsx,mts}", "playwright.config.ts"],
    rules: {
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/exhaustive-deps": "off",
      "@next/next/no-img-element": "off",
      "@next/next/no-html-link-for-pages": "off",
    },
  },
  // FU-E2E-LINT-FLOATING-PROMISES / FU-E2E-LINT-GAPS: a web-first wait that is
  // not awaited, or an expect that asserts nothing, lets a step read a screen
  // before it has loaded and still pass. Typed `no-floating-promises` catches
  // every un-awaited promise, including one reached through an alias of `expect`
  // or a named async arrow, and `void` is not accepted as a discard. The
  // selectors catch an expect with no matcher, a matcher named but not called
  // (including returned or via an alias), and an expect whose failure `.catch`,
  // computed/spread `.then`, or `try`/`catch` swallows.
  // src/__tests__/e2e-lint-floating-promises.test.ts and its fixtures in
  // src/__tests__/fixtures/e2e-lint pin both.
  {
    files: ["e2e/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./e2e/tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": ["error", { ignoreVoid: false }],
      "no-restricted-syntax": [
        "error",
        ...[
          "ExpressionStatement > CallExpression[callee.name='expect']",
          "AwaitExpression > CallExpression[callee.name='expect']",
          "ReturnStatement > CallExpression[callee.name='expect']",
          "ExpressionStatement > CallExpression[callee.object.name='expect'][callee.property.name=/^(soft|poll)$/]",
          "AwaitExpression > CallExpression[callee.object.name='expect'][callee.property.name=/^(soft|poll)$/]",
          "ReturnStatement > CallExpression[callee.object.name='expect'][callee.property.name=/^(soft|poll)$/]",
        ].map((selector) => ({ selector, message: "This expect has no matcher, so it asserts nothing." })),
        ...["ExpressionStatement", "AwaitExpression", "ReturnStatement", "ArrowFunctionExpression[expression=true]"].flatMap((parent) => [
          {
            selector: `${parent} > MemberExpression${ON_EXPECT}`,
            message: "This names a matcher without calling it, so it asserts nothing.",
          },
          {
            selector: `${parent} > MemberExpression${UNCALLED_MATCHER_CHAIN}`,
            message: "This names a matcher without calling it, so it asserts nothing.",
          },
        ]),
        ...[
          `${SWALLOW} > MemberExpression.callee CallExpression[callee.name='expect']`,
          `${SWALLOW} > MemberExpression.callee CallExpression[callee.object.name='expect']`,
        ].map((selector) => ({ selector, message: "This swallows the expect's failure, so it asserts nothing." })),
        ...[
          "TryStatement[handler!=null] > BlockStatement.block CallExpression[callee.name='expect']",
          "TryStatement[handler!=null] > BlockStatement.block CallExpression[callee.object.name='expect'][callee.property.name=/^(soft|poll)$/]",
        ].map((selector) => ({ selector, message: "This expect is wrapped in try/catch, which can swallow its failure." })),
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
