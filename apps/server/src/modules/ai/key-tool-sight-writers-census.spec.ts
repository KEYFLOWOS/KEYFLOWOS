/**
 * GUARD-KEY-TOOL-SIGHT, rule K7 (RND-I-KEY-SURFACE section 3, widened by RND-KTDH-NESTED-PLAN option C;
 * FU-KTDH-NESTED-PLAN; D-399, D-388, D-392).
 *
 * WHAT IT COUNTS. Every write in the server's sources that can store a KEY tool name: a row of a model listed in
 * `KEY_TOOL_WRITER_MODELS` created directly (`create`, `createMany`, `createManyAndReturn`, `upsert`), created through
 * a nested relation write at any depth (`create`, `createMany`, `connectOrCreate`, `upsert` inside a relation field,
 * the relation map read from `packages/db/prisma/schema.prisma`, so a new relation path is followed with no code
 * change), an update whose data sets `toolName`, and raw SQL that inserts into, or sets `tool_name` on, their tables.
 * The delegate is recognised through any receiver (`this.prisma.client`, a transaction client, element access, an
 * alias, destructuring), and a `data` object is followed through variables, spreads, shorthand properties, `.map`
 * callbacks and conditionals in the same file. A value the census cannot follow is counted as a writer, never
 * dropped.
 *
 * WHAT IT REQUIRES. Each writer is pinned in `K7_WRITERS` by file, function, model and number of write sites: either with
 * the sight check its function calls before the write completes (a named sight API, a `.refusal` / `.offered` /
 * `.invocationRefusal` member call, or a same-file function that makes one; a member call counts only when a sight API
 * is also called, directly or through one same-file hop), or as an exemption with its reason. The found set and the
 * table must match both ways, and the exemptions have a ceiling, so they only shrink. Updates count when they set any
 * field a reader takes the tool from (`TOOL_IDENTITY_FIELDS`), not only `toolName`.
 *
 * KNOWN LIMITS (published, RND-KTDH-NESTED-PLAN section 7). Tool columns are recognised by name (`toolName` /
 * `tool_name`, K7-SCHEMA-01) plus `TOOL_IDENTITY_FIELDS`; models that keep a tool-like name under another column are
 * not steps and are not counted: `CommandItem.executionTool` (CommandService.execute only marks the item executed) and
 * `ProjectPlanEvent.automationTool` / `toolPayload` (the project plan executor has no executor wired). Writes that move
 * a stored tool to another plan or business (`planId`, `plan: { connect }`, `steps: { connect }`, `businessId`) are
 * not counted; none exists today. Rows stored before this guard are not filtered on read except the daily briefing's;
 * the plan executor's step check fails any such step it reaches. A new write of Business or User data the census
 * cannot read fails it on purpose: it is pinned in `K7_UNREADABLE_HUB_DATA` with a reviewed reason, and the ceiling
 * is raised only in that same reviewed change. A tool name held inside JSON (for example
 * `BusinessGoal.actions`) is not a step and is not counted: a reader that turns it into a step passes a listed writer.
 * Data built in another file, or returned by another function, is counted as unresolved (a writer), not followed;
 * a variable is matched by name, and a mutation of it (`x.k = v`, `x[k] = v`, `Object.assign(x, ...)`) counts only in
 * the function that makes it. Data of a model the census cannot read is counted only for the models that carry plans
 * or KEY rows (`unresolvedCarriers`), and is then pinned in `K7_UNREADABLE_HUB_DATA`. A write inside a named nested
 * arrow is checked against that arrow, not its outer function (fails closed: a false alarm, never a false pass).
 * A delegate is followed through a property access or literal element access by its delegate name, a variable or
 * class property that holds one, and destructuring; a delegate passed as an argument to another function, or reached
 * through a non-literal key (`tx[model]`), is not; nor a getter that returns a delegate, a method taken off a delegate
 * (`const { create } = tx.aiPlanStep`, `.create.call(...)`, `.bind(...)`), or raw SQL whose table name is built by
 * concatenation or interpolation (none of these exists in the server today). The writes the census does not follow
 * today, each read, none able to reach a KEY model: `KeyCortexActionsService.handleUpdateCrm`
 * (`(this.prisma as any)[modelName].update` over a fixed map of lead, contact, deal and customer: it reaches no model,
 * because `PrismaService` exposes only `.client`; were it switched to `.client`, its spread of tool-supplied `updates`
 * could carry a nested `business: { update: { aiPlans: ... } }` write and would need the sight), `KeyCortexSafeDatabaseService
 * .safeUpdate` (`client[camelCase(model)].update`, limited to `UPDATABLE_MODELS` and their scalar fields), and
 * `IdentityService`'s `upsertFor(delegate)` (the four guidance-profile delegates); `FlowOrchestratorService
 * .idWithinBusiness` reads only. A variable handed to another function before the write is unknown, except to the
 * read-only callees in `READ_ONLY_CALLEES` (judged by source position: a call after the write does not count; a
 * variable handed over inside an object or array literal, or to `new`, counts too). A mutation made in the use's
 * function or in any function nested in it counts. `KeyCortexActionsService.handleUpdateRecord`'s fallback
 * (`prisma[String(recordType)].update`) is a fifth unfollowed write: `PrismaService` exposes only `.client`, so it
 * reaches no model at all.
 * "Calls the check before the write" is checked by source position, not by data flow: the pinned table names the
 * exact check for each site, and the behaviour of the fixed writers is proved on real Postgres
 * (`test/key-tool-sight-writers.integration.test.ts`).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { STALE_QUOTE_TOOL } from '../commerce/quote-stale.listener';
import { v1HiddenModuleForTool, v1ToolRefusalReason } from './v1-tool-allowlist';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SERVER_SRC_DIR = path.join(REPO_ROOT, 'apps/server/src');
const SCHEMA_PATH = path.join(REPO_ROOT, 'packages/db/prisma/schema.prisma');

const SOURCE_FILE_EXT_RE = /\.(?:[cm]?ts|tsx)$/;
const TEST_OR_DECL_EXT_RE = /\.(?:spec|test|e2e-spec)\.(?:[cm]?ts|tsx)$|\.d\.[cm]?ts$/;

/** The models that store a KEY tool name a later reader shows, approves or runs: their writers must read the sight. */
export const KEY_TOOL_WRITER_MODELS = ['AiPlanStep', 'KeyActionProposal', 'AiApprovalItem'] as const;

/** Models with a tool-name column that are records of what already ran, with the reason they need no sight. */
export const KEY_TOOL_RECORD_MODELS: Readonly<Record<string, string>> = {
  AiExecutionLog:
    'a log of a tool execution that already happened (written by the executor after its own sight check); never shown as an action to approve or run',
  ToolOutcomeScore:
    'an aggregate score of past outcomes per tool name; never read as an action to approve or run',
};

/** Sight APIs of `key-tool-sight.ts`; a call to one counts as reading the sight. */
const SIGHT_API_NAMES: ReadonlySet<string> = new Set([
  'resolveKeyToolSight',
  'keyToolSightRefusal',
  'keyToolSightFor',
  'keyToolSightInvocationRefusal',
]);
/** Members of a `KeyToolSight`; a call to one counts as reading the sight. */
const SIGHT_MEMBER_NAMES: ReadonlySet<string> = new Set(['refusal', 'offered', 'invocationRefusal']);

const TOP_LEVEL_CREATE_METHODS: ReadonlySet<string> = new Set(['create', 'createMany', 'createManyAndReturn', 'upsert']);
const TOP_LEVEL_UPDATE_METHODS: ReadonlySet<string> = new Set(['update', 'updateMany', 'updateManyAndReturn']);

// ---------------------------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------------------------

export interface SchemaModel {
  name: string;
  table: string;
  /** Scalar and relation fields: field name -> type name (without `[]` / `?`). */
  fields: Map<string, string>;
  /** Field names whose column is `tool_name` (by name or by `@map`). */
  toolNameFields: string[];
  /** Field name -> column name (`@map`, else the field name). */
  columns: Map<string, string>;
}

export interface SchemaIndex {
  models: Map<string, SchemaModel>;
  delegateToModel: Map<string, string>;
  /** Models from which a KEY writer model can be reached through relation fields (themselves included). */
  reachesKeyModel: Set<string>;
  /**
   * Models whose data, when the census cannot follow it, is counted as a possible writer: the KEY models, the models
   * that reach one through list relations or the non-owning side of a relation (`Business`, `User`, `AiPlan`,
   * `AiGoal` today), and the models with a relation of their own to one of those other than `Business` and `User`
   * (`ProjectPlan`, `AiPlanResult`, `JourneyInstance` today). Read from the schema, so a new carrier is followed.
   * Data of any other model is still followed when it can be read; only a write the census cannot read on a model
   * whose model is not a carrier is not counted (published limit): that includes models that reach a KEY model through
   * other relation paths (e.g. `Project.projectPlans -> ProjectPlan.aiPlan -> AiPlan.steps`), whose readable data is
   * still followed.
   */
  unresolvedCarriers: Set<string>;
  /**
   * Per model, the KEY writer models its data can create or change through one or more relation fields, not passing
   * through `Business` or `User`. Data of a carrier the census cannot read is counted as a possible writer of each.
   */
  keyReach: Map<string, string[]>;
}

export function parseSchema(schemaText: string): SchemaIndex {
  const models = new Map<string, SchemaModel>();
  /** Per model, its relation fields that hold the foreign key (`@relation(fields: [...])`) and are not lists. */
  const owningRelations = new Map<string, Set<string>>();
  const lines = schemaText.split(/\r?\n/);
  let current: SchemaModel | null = null;
  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!current) {
      const m = /^model\s+(\w+)\s*\{/.exec(line);
      if (m) current = { name: m[1], table: m[1], fields: new Map(), toolNameFields: [], columns: new Map() };
      continue;
    }
    if (line.startsWith('}')) {
      models.set(current.name, current);
      current = null;
      continue;
    }
    const map = /^@@map\(\s*"([^"]+)"\s*\)/.exec(line);
    if (map) {
      current.table = map[1];
      continue;
    }
    const field = /^(\w+)\s+(\w+)(\[\])?(\?)?/.exec(line);
    if (!field || line.startsWith('@@')) continue;
    current.fields.set(field[1], field[2]);
    if (!field[3] && /@relation\([^)]*fields\s*:/.test(line)) {
      const set = owningRelations.get(current.name) ?? new Set<string>();
      set.add(field[1]);
      owningRelations.set(current.name, set);
    }
    const column = /@map\(\s*"([^"]+)"\s*\)/.exec(line)?.[1] ?? field[1];
    current.columns.set(field[1], column);
    if (field[1] === 'toolName' || field[1] === 'tool_name' || column === 'tool_name') {
      current.toolNameFields.push(field[1]);
    }
  }
  const delegateToModel = new Map<string, string>();
  for (const name of models.keys()) delegateToModel.set(name[0].toLowerCase() + name.slice(1), name);

  const keyModels = new Set<string>(KEY_TOOL_WRITER_MODELS);
  const closure = (follows: (owner: SchemaModel, field: string) => boolean): Set<string> => {
    const reached = new Set<string>(keyModels);
    let grew = true;
    while (grew) {
      grew = false;
      for (const model of models.values()) {
        if (reached.has(model.name)) continue;
        for (const [field, type] of model.fields) {
          if (reached.has(type) && follows(model, field)) {
            reached.add(model.name);
            grew = true;
            break;
          }
        }
      }
    }
    return reached;
  };
  const reachesKeyModel = closure(() => true);
  const down = closure((owner, field) => !owningRelations.get(owner.name)?.has(field) || keyModels.has(owner.fields.get(field)!));
  const hubs = new Set(['Business', 'User']);
  const unresolvedCarriers = new Set(down);
  for (const model of models.values()) {
    for (const type of model.fields.values()) {
      if (down.has(type) && !hubs.has(type)) unresolvedCarriers.add(model.name);
    }
  }
  const keyReach = new Map<string, string[]>();
  for (const model of models.values()) {
    const seen = new Set<string>();
    const queue = [model.name];
    const found = new Set<string>();
    while (queue.length) {
      const cur = models.get(queue.shift()!);
      if (!cur) continue;
      for (const type of cur.fields.values()) {
        if (!models.has(type) || hubs.has(type) || seen.has(type)) continue;
        seen.add(type);
        if (keyModels.has(type)) found.add(type);
        queue.push(type);
      }
    }
    keyReach.set(model.name, [...found].sort());
  }
  return { models, delegateToModel, reachesKeyModel, unresolvedCarriers, keyReach };
}

// ---------------------------------------------------------------------------------------------------------------
// Source scan
// ---------------------------------------------------------------------------------------------------------------

export interface KeyToolWrite {
  file: string;
  line: number;
  model: string;
  /** How the row is written, for the report. */
  shape: string;
  /** The enclosing named function (`Class.method`, `function`, or `<module>`). */
  fn: string;
  /** Sight-check callee names called in that function before the write completes. */
  checksBefore: string[];
}

function unwrapExpr(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (
    ts.isParenthesizedExpression(cur) ||
    ts.isNonNullExpression(cur) ||
    ts.isAsExpression(cur) ||
    ts.isSatisfiesExpression(cur) ||
    ts.isTypeAssertionExpression(cur)
  ) {
    cur = cur.expression;
  }
  return cur;
}

function staticKey(node: ts.PropertyName | ts.Expression): string | null {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isComputedPropertyName(node)) {
    // Only a literal is a static key: `{ [k]: v }` names whatever `k` holds (review round 2).
    const inner = unwrapExpr(node.expression);
    return ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner) || ts.isNumericLiteral(inner) ? inner.text : null;
  }
  return null;
}

function memberName(node: ts.Expression): string | null {
  const n = unwrapExpr(node);
  if (ts.isPropertyAccessExpression(n)) return n.name.text;
  if (ts.isElementAccessExpression(n)) {
    // Only a literal key is static: `x[k]` names whatever `k` holds, not a member called "k".
    const arg = unwrapExpr(n.argumentExpression);
    return ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg) || ts.isNumericLiteral(arg) ? arg.text : null;
  }
  return null;
}

function functionLabel(node: ts.Node, sf: ts.SourceFile): string | null {
  const className = (): string => {
    let p: ts.Node | undefined = node.parent;
    while (p && !ts.isClassLike(p)) p = p.parent;
    return p && (p as ts.ClassLikeDeclaration).name ? `${(p as ts.ClassLikeDeclaration).name!.text}.` : '';
  };
  if (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
    return `${className()}${staticKey(node.name) ?? '?'}`;
  }
  if (ts.isConstructorDeclaration(node)) return `${className()}constructor`;
  if (ts.isFunctionDeclaration(node)) return node.name ? node.name.text : '<default>';
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && node.parent) {
    const p = node.parent;
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
    if (ts.isPropertyDeclaration(p)) return `${className()}${staticKey(p.name) ?? '?'}`;
  }
  void sf;
  return null;
}

function enclosingFunction(node: ts.Node, sf: ts.SourceFile): { node: ts.Node; label: string } {
  let p: ts.Node | undefined = node.parent;
  while (p) {
    const label = functionLabel(p, sf);
    if (label) return { node: p, label };
    p = p.parent;
  }
  return { node: sf, label: '<module>' };
}

/**
 * What an expression is known to hold: object literals, plus properties assigned to a variable after it was declared
 * (`data.steps = ...`) and objects merged into it (`Object.assign(data, extra)`), and whether any part is unknown.
 */
/** `=` and every compound or logical assignment (`??=`, `||=`, `&&=`, `+=`, ...), review round 6. */
function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

/** Whether `outer` is `inner` or one of its ancestors. */
function isAncestor(outer: ts.Node, inner: ts.Node): boolean {
  for (let p: ts.Node | undefined = inner; p; p = p.parent) if (p === outer) return true;
  return false;
}

function depthOf(node: ts.Node): number {
  let d = 0;
  for (let p: ts.Node | undefined = node; p; p = p.parent) d += 1;
  return d;
}

/** The node a declaration is visible in: its block, function, loop, or the file. */
function blockScopeOf(node: ts.Node): ts.Node {
  for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
    if (ts.isBlock(p) || ts.isSourceFile(p) || ts.isModuleBlock(p) || ts.isCaseBlock(p) || ts.isForStatement(p) || ts.isFunctionLike(p)) return p;
  }
  return node.getSourceFile();
}

type Resolved = {
  objects: ts.ObjectLiteralExpression[];
  unresolved: boolean;
  extras: { key: string; value: ts.Expression }[];
  spreads: ts.Expression[];
};
/**
 * The variables an argument list hands over: a bare identifier, or one inside an object or array literal argument (a
 * property value, a shorthand property, an element, a spread), at any depth (review round 5).
 */
function handedIdentifiers(args: readonly ts.Expression[]): ts.Identifier[] {
  const out: ts.Identifier[] = [];
  const visit = (e: ts.Expression) => {
    const n = unwrapExpr(ts.isSpreadElement(e) ? e.expression : e);
    if (ts.isIdentifier(n)) out.push(n);
    else if (ts.isArrayLiteralExpression(n)) n.elements.forEach(visit);
    else if (ts.isObjectLiteralExpression(n)) {
      for (const p of n.properties) {
        if (ts.isPropertyAssignment(p)) visit(p.initializer);
        else if (ts.isShorthandPropertyAssignment(p)) out.push(p.name);
        else if (ts.isSpreadAssignment(p)) visit(p.expression);
      }
    }
  };
  args.forEach(visit);
  return out;
}

/** Callees that only read their arguments: passing a variable to one does not make it unknown. */
const READ_ONLY_CALLEES: readonly RegExp[] = [
  /^JSON\.stringify$/,
  /^console\.\w+$/,
  /^(this\.)?logger\.\w+$/,
  /^Object\.(keys|values|entries|freeze|isFrozen)$/,
  /^Array\.isArray$/,
  /^(String|Number|Boolean|BigInt)$/,
  /^structuredClone$/,
  /\.(includes|indexOf)$/,
];

const nothing = (): Resolved => ({ objects: [], unresolved: false, extras: [], spreads: [] });
const unknown = (): Resolved => ({ ...nothing(), unresolved: true });

/**
 * Per model, the fields a reader takes the stored tool from (the executor runs `toolName ?? action`; the proposal and
 * approval checks read `toolName ?? actionType` and walk the payload for wrapped tools). An update that sets any of
 * them changes the stored tool and is counted. The schema's tool-name columns are added to these.
 */
const TOOL_IDENTITY_FIELDS: Readonly<Record<string, readonly string[]>> = {
  AiPlanStep: ['toolName', 'action', 'inputPayload'],
  // The boundary takes the tool from capabilityName first and runs the action from its envelope (review round 3).
  KeyActionProposal: ['toolName', 'actionType', 'payload', 'inputPayload', 'capabilityName', 'actionEnvelope'],
  AiApprovalItem: ['toolName', 'inputPayload'],
};

/**
 * Delegate aliases per name, each with the scope it is visible in (a variable's block or function, a class for a
 * class property). A use reads the aliases of the nearest visible scope; if that scope gives the name more than one
 * model (reassigned), the one that can store a KEY tool wins (fails closed; review round 6).
 */
class ScopedAliases {
  private readonly map = new Map<string, { scope: ts.Node; model: string }[]>();
  set(name: string, model: string, scope: ts.Node): void {
    const list = this.map.get(name) ?? [];
    list.push({ scope, model });
    this.map.set(name, list);
  }
  get(name: string, use: ts.Node): string | undefined {
    const visible = (this.map.get(name) ?? []).filter((a) => isAncestor(a.scope, use));
    if (visible.length === 0) return undefined;
    const nearest = visible.reduce((a, b) => (depthOf(b.scope) > depthOf(a.scope) ? b : a)).scope;
    const models = visible.filter((a) => a.scope === nearest).map((a) => a.model);
    return models.find((m) => (KEY_TOOL_WRITER_MODELS as readonly string[]).includes(m)) ?? models[0];
  }
}

class ScopedMethodAliases {
  private readonly map = new Map<string, { scope: ts.Node; model: string; method: string }[]>();
  set(name: string, model: string, method: string, scope: ts.Node): void {
    const list = this.map.get(name) ?? [];
    list.push({ scope, model, method });
    this.map.set(name, list);
  }
  get(name: string, use: ts.Node): { model: string; method: string } | undefined {
    const visible = (this.map.get(name) ?? []).filter((a) => isAncestor(a.scope, use));
    if (visible.length === 0) return undefined;
    const nearest = visible.reduce((a, b) => (depthOf(b.scope) > depthOf(a.scope) ? b : a)).scope;
    const entries = visible.filter((a) => a.scope === nearest);
    return entries.find((e) => (KEY_TOOL_WRITER_MODELS as readonly string[]).includes(e.model)) ?? entries[0];
  }
}

function classOf(node: ts.Node): ts.Node {
  for (let p: ts.Node | undefined = node.parent; p; p = p.parent) if (ts.isClassLike(p)) return p;
  return node.getSourceFile();
}

class FileScanner {
  readonly writes: Omit<KeyToolWrite, 'checksBefore'>[] = [];
  private readonly writeNodes: { write: Omit<KeyToolWrite, 'checksBefore'>; call: ts.Node }[] = [];
  /**
   * Every binding of a name, with the scope it is visible in and what it was given: a variable's initializer, or null
   * for a value the census cannot know (a parameter, a destructured name, a for-of / for-in variable, a catch
   * variable, a variable declared with no initializer). A use reads the bindings of the nearest scope that holds it
   * (review round 2: a name is no longer matched across the whole file).
   */
  private readonly bindings = new Map<string, { scope: ts.Node; init: ts.Expression | null }[]>();
  /** `x = value` assignments, per name and the function they are made in. */
  private readonly assignments = new Map<string, { scope: ts.Node; value: ts.Expression }[]>();
  /**
   * Variables, and class properties read as `this.<name>`, that hold a delegate. A name can hold several (reused in
   * another function or class of the file); a use is read as the one that can store a KEY tool, if any (fails closed;
   * review round 6).
   */
  private readonly aliases = new ScopedAliases();
  private readonly thisAliases = new ScopedAliases();
  /** FU-GUARD-CENSUS-BACKSTOP: variables holding a write method destructured, aliased, or bound off a delegate. */
  private readonly methodAliases = new ScopedMethodAliases();
  private readonly localFunctions = new Map<string, ts.Node>();
  /**
   * Mutations, per variable name and the function they are made in (a variable is matched by name, so a mutation
   * counts only for uses in the same function): `x.key = value` assignments, `Object.assign(x, a, b)` sources, and
   * writes the census cannot read (`x[k] = v`, `x.a.b = v`).
   */
  private readonly assignedProps = new Map<string, { scope: ts.Node; key: string; value: ts.Expression }[]>();
  private readonly assignedSpreads = new Map<string, { scope: ts.Node; value: ts.Expression }[]>();
  /** `at`: for a variable handed to a call, the call's position (only a call before the use counts). */
  private readonly mutatedUnknown = new Map<string, { scope: ts.Node; at?: number }[]>();
  /** Elements added to an array with `push` / `unshift`, per name and function (review round 3). */
  private readonly pushedElements = new Map<string, { scope: ts.Node; value: ts.Expression }[]>();
  private readonly keyModels = new Set<string>(KEY_TOOL_WRITER_MODELS);
  private readonly keyTables: Map<string, string>;

  constructor(
    private readonly sf: ts.SourceFile,
    private readonly file: string,
    private readonly schema: SchemaIndex,
  ) {
    this.keyTables = new Map(
      [...this.keyModels].map((m) => [schema.models.get(m)?.table ?? m, m] as [string, string]),
    );
  }

  scan(): KeyToolWrite[] {
    this.collectDeclarations(this.sf);
    this.collectCallDelegateArgs(this.sf);
    this.visit(this.sf);
    return this.writeNodes.map(({ write, call }) => ({ ...write, checksBefore: this.checksBefore(call) }));
  }

  private bind(name: ts.BindingName, scope: ts.Node, init: ts.Expression | null): void {
    if (ts.isIdentifier(name)) {
      const list = this.bindings.get(name.text) ?? [];
      list.push({ scope, init });
      this.bindings.set(name.text, list);
      return;
    }
    for (const el of name.elements) {
      if (ts.isBindingElement(el)) this.bind(el.name, scope, null);
    }
  }

  /** The scope of the nearest binding of `id`'s name visible from it, if any. */
  private bindingScope(id: ts.Identifier): ts.Node | undefined {
    const visible = (this.bindings.get(id.text) ?? []).filter((b) => isAncestor(b.scope, id));
    if (visible.length === 0) return undefined;
    return visible.reduce((a, b) => (depthOf(b.scope) > depthOf(a.scope) ? b : a)).scope;
  }

  /** Delegates named in a destructuring pattern, at any depth (`{ client: { aiPlanStep } }`). */
  private patternAliases(pattern: ts.BindingName, scope: ts.Node): void {
    if (ts.isIdentifier(pattern)) return;
    for (const el of pattern.elements) {
      if (!ts.isBindingElement(el)) continue;
      if (!ts.isIdentifier(el.name)) {
        this.patternAliases(el.name, scope);
        continue;
      }
      const prop = el.propertyName ? staticKey(el.propertyName) : el.name.text;
      const model = prop ? this.schema.delegateToModel.get(prop) : undefined;
      if (model) this.aliases.set(el.name.text, model, scope);
    }
  }

  private collectDeclarations(node: ts.Node): void {
    if (ts.isVariableDeclaration(node)) {
      const list = node.parent;
      const loop = list && list.parent && (ts.isForOfStatement(list.parent) || ts.isForInStatement(list.parent));
      const scope = loop ? list.parent : blockScopeOf(node);
      this.bind(node.name, scope, loop ? null : node.initializer ?? null);
    }
    if (ts.isParameter(node) && node.parent) {
      this.bind(node.name, node.parent, null);
      // A delegate destructured from a parameter (`$transaction(async ({ aiPlanStep }) => ...)`, review round 5).
      if (!ts.isIdentifier(node.name)) {
        this.patternAliases(node.name, node.parent);
      } else {
        const typedModel = this.keyDelegateFromType(node.type);
        if (typedModel) this.aliases.set(node.name.text, typedModel, node.parent);
      }
    }
    if (ts.isCatchClause(node) && node.variableDeclaration) this.bind(node.variableDeclaration.name, node, null);
    if (ts.isPropertyDeclaration(node) && node.initializer) {
      // A delegate held in a class property (`private steps = this.prisma.client.aiPlanStep`), read as `this.steps`.
      const key = staticKey(node.name);
      const model = this.delegateModel(node.initializer);
      if (key && model) this.thisAliases.set(key, model, classOf(node));
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const scope = blockScopeOf(node);
      if (ts.isIdentifier(node.name)) {
        const model = this.delegateModel(node.initializer);
        if (model) this.aliases.set(node.name.text, model, scope);
        const wm = this.writeMethodFromExpr(node.initializer);
        if (wm) this.methodAliases.set(node.name.text, wm.model, wm.method, scope);
        if (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) {
          this.localFunctions.set(node.name.text, node.initializer);
        }
      } else {
        this.patternAliases(node.name, scope);
        const delModel = this.delegateModel(node.initializer);
        if (delModel && ts.isObjectBindingPattern(node.name)) {
          for (const el of node.name.elements) {
            if (!ts.isBindingElement(el) || !ts.isIdentifier(el.name)) continue;
            const prop = el.propertyName ? staticKey(el.propertyName) : el.name.text;
            if (prop && (TOP_LEVEL_CREATE_METHODS.has(prop) || TOP_LEVEL_UPDATE_METHODS.has(prop))) {
              this.methodAliases.set(el.name.text, delModel, prop, scope);
            }
          }
        }
      }
    }
    if (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind) && ts.isIdentifier(node.left)) {
      const list = this.assignments.get(node.left.text) ?? [];
      list.push({ scope: enclosingFunction(node, this.sf).node, value: node.right });
      this.assignments.set(node.left.text, list);
      const assignScope = this.bindingScope(node.left) ?? enclosingFunction(node, this.sf).node;
      // A delegate assigned to a variable after it was declared (`d = tx.aiPlanStep`).
      const model = this.delegateModel(node.right);
      // Stored at the scope of the binding it reassigns, so it joins that binding's aliases (review round 7).
      if (model) this.aliases.set(node.left.text, model, assignScope);
      const wm = this.writeMethodFromExpr(node.right);
      if (wm) this.methodAliases.set(node.left.text, wm.model, wm.method, assignScope);
    }
    // A delegate assigned to a class property (`this.steps = prisma.client.aiPlanStep`, e.g. in the constructor).
    if (
      ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind) &&
      ts.isPropertyAccessExpression(unwrapExpr(node.left)) &&
      unwrapExpr((unwrapExpr(node.left) as ts.PropertyAccessExpression).expression).kind === ts.SyntaxKind.ThisKeyword
    ) {
      const model = this.delegateModel(node.right);
      if (model) this.thisAliases.set((unwrapExpr(node.left) as ts.PropertyAccessExpression).name.text, model, classOf(node));
    }
    // Data built by mutation (security review, round 1): `x.key = v` adds a property; anything else written into `x`
    // (`x[k] = v` with a computed key, `x.a.b = v`) makes `x` unknown.
    if (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind)) {
      const left = unwrapExpr(node.left);
      if (ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) {
        const base = unwrapExpr(left.expression);
        const key = memberName(left);
        const scope = enclosingFunction(node, this.sf).node;
        const numericIndex = ts.isElementAccessExpression(left) && ts.isNumericLiteral(unwrapExpr(left.argumentExpression));
        if (ts.isIdentifier(base) && numericIndex) {
          // `xs[0] = v` adds an element to an array (review round 4).
          const list = this.pushedElements.get(base.text) ?? [];
          list.push({ scope, value: node.right });
          this.pushedElements.set(base.text, list);
        } else if (ts.isIdentifier(base) && key !== null) {
          const list = this.assignedProps.get(base.text) ?? [];
          list.push({ scope, key, value: node.right });
          this.assignedProps.set(base.text, list);
        } else {
          let root: ts.Expression = base;
          while (ts.isPropertyAccessExpression(root) || ts.isElementAccessExpression(root)) root = unwrapExpr(root.expression);
          if (ts.isIdentifier(root)) {
            const list = this.mutatedUnknown.get(root.text) ?? [];
            list.push({ scope });
            this.mutatedUnknown.set(root.text, list);
          }
        }
      }
    }
    if (ts.isCallExpression(node)) {
      // An array built in place: `xs.push(a)` / `xs.unshift(a)` add elements; any other in-place change
      // (`splice`, `fill`, `copyWithin`, `sort` with replacement) makes `xs` unknown.
      const arrCallee = unwrapExpr(node.expression);
      const scopeOfCall = enclosingFunction(node, this.sf).node;
      const markUnknown = (expr: ts.Expression | undefined, at?: number) => {
        let root = expr ? unwrapExpr(expr) : undefined;
        while (root && (ts.isPropertyAccessExpression(root) || ts.isElementAccessExpression(root))) root = unwrapExpr(root.expression);
        if (root && ts.isIdentifier(root)) {
          const list = this.mutatedUnknown.get(root.text) ?? [];
          list.push({ scope: scopeOfCall, at });
          this.mutatedUnknown.set(root.text, list);
        }
      };
      // In-place changes through a property path (`a.b.push(x)`, `Object.assign(a.b, x)`) or through Reflect /
      // defineProperty make the root variable unknown (review round 4).
      if (ts.isPropertyAccessExpression(arrCallee) && ['push', 'unshift', 'splice', 'fill', 'copyWithin'].includes(arrCallee.name.text)) {
        const recv = unwrapExpr(arrCallee.expression);
        if (!ts.isIdentifier(recv)) markUnknown(recv);
      }
      const calleeText = arrCallee.getText(this.sf);
      if (['Object.assign', 'Object.defineProperty', 'Object.defineProperties', 'Reflect.set', 'Reflect.defineProperty', 'Reflect.deleteProperty'].includes(calleeText)) {
        const first = node.arguments[0] ? unwrapExpr(node.arguments[0]) : undefined;
        if (first && !(calleeText === 'Object.assign' && ts.isIdentifier(first))) markUnknown(first);
      }
      // A variable handed to another function may be changed there (review round 4): unknown in this function, unless
      // the callee is one that reads only, or the call is itself a delegate write (its argument is read, not changed).
      const isWrite = (ts.isPropertyAccessExpression(arrCallee) || ts.isElementAccessExpression(arrCallee)) &&
        (TOP_LEVEL_CREATE_METHODS.has(memberName(arrCallee) ?? '') || TOP_LEVEL_UPDATE_METHODS.has(memberName(arrCallee) ?? '')) &&
        this.delegateModel(arrCallee.expression) !== null;
      if (!isWrite && !READ_ONLY_CALLEES.some((re) => re.test(calleeText)) && !(calleeText === 'Object.assign')) {
        for (const id of handedIdentifiers(node.arguments)) markUnknown(id, node.getStart(this.sf));
      }
      if (ts.isPropertyAccessExpression(arrCallee) && ts.isIdentifier(unwrapExpr(arrCallee.expression))) {
        const name = (unwrapExpr(arrCallee.expression) as ts.Identifier).text;
        const scope = enclosingFunction(node, this.sf).node;
        if (arrCallee.name.text === 'push' || arrCallee.name.text === 'unshift') {
          const list = this.pushedElements.get(name) ?? [];
          for (const a of node.arguments) list.push({ scope, value: a });
          this.pushedElements.set(name, list);
        } else if (['splice', 'fill', 'copyWithin'].includes(arrCallee.name.text)) {
          const list = this.mutatedUnknown.get(name) ?? [];
          list.push({ scope });
          this.mutatedUnknown.set(name, list);
        }
      }
      const callee = unwrapExpr(node.expression);
      const target = node.arguments[0] ? unwrapExpr(node.arguments[0]) : undefined;
      if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === 'assign' &&
        ts.isIdentifier(unwrapExpr(callee.expression)) &&
        (unwrapExpr(callee.expression) as ts.Identifier).text === 'Object' &&
        target &&
        ts.isIdentifier(target)
      ) {
        const scope = enclosingFunction(node, this.sf).node;
        const list = this.assignedSpreads.get(target.text) ?? [];
        list.push(...node.arguments.slice(1).map((value) => ({ scope, value })));
        this.assignedSpreads.set(target.text, list);
      }
    }
    // A variable handed to a constructor may be changed there too (review round 5).
    if (ts.isNewExpression(node) && node.arguments) {
      const scope = enclosingFunction(node, this.sf).node;
      for (const id of handedIdentifiers(node.arguments)) {
        const list = this.mutatedUnknown.get(id.text) ?? [];
        list.push({ scope, at: node.getStart(this.sf) });
        this.mutatedUnknown.set(id.text, list);
      }
    }
    if (ts.isFunctionDeclaration(node) && node.name) this.localFunctions.set(node.name.text, node);
    if (ts.isMethodDeclaration(node)) {
      const name = staticKey(node.name);
      if (name) this.localFunctions.set(name, node);
    }
    ts.forEachChild(node, (c) => this.collectDeclarations(c));
  }

  private delegateModel(expr: ts.Expression): string | null {
    const n = unwrapExpr(expr);
    if (ts.isIdentifier(n)) return this.aliases.get(n.text, n) ?? null;
    // A delegate chosen by a conditional (review round 3): either branch that is one.
    if (ts.isConditionalExpression(n)) return this.delegateModel(n.whenTrue) ?? this.delegateModel(n.whenFalse);
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(n.operatorToken.kind)) {
      return this.delegateModel(n.left) ?? this.delegateModel(n.right);
    }
    if (ts.isPropertyAccessExpression(n) && unwrapExpr(n.expression).kind === ts.SyntaxKind.ThisKeyword) {
      const held = this.thisAliases.get(n.name.text, n);
      if (held) return held;
    }
    const name = memberName(n);
    return name ? this.schema.delegateToModel.get(name) ?? null : null;
  }

  /** FU-GUARD-CENSUS-BACKSTOP: a parameter typed as a KEY Prisma delegate (e.g. `Prisma.AiPlanStepDelegate`). */
  private keyDelegateFromType(typeNode: ts.TypeNode | undefined): string | null {
    if (!typeNode) return null;
    const text = typeNode.getText(this.sf);
    for (const model of this.keyModels) {
      const delegate = model[0].toLowerCase() + model.slice(1);
      if (new RegExp(`\\b${model}Delegate\\b`).test(text)) return model;
      if (new RegExp(`['"]${delegate}['"]`).test(text)) return model;
    }
    return null;
  }

  /** FU-GUARD-CENSUS-BACKSTOP: a write method taken off a delegate (`tx.aiPlanStep.create` or `.bind(...)`). */
  private writeMethodFromExpr(expr: ts.Expression): { model: string; method: string } | null {
    const n = unwrapExpr(expr);
    if (ts.isCallExpression(n)) {
      const innerCallee = unwrapExpr(n.expression);
      if (
        (ts.isPropertyAccessExpression(innerCallee) || ts.isElementAccessExpression(innerCallee)) &&
        memberName(innerCallee) === 'bind'
      ) {
        return this.writeMethodFromExpr(innerCallee.expression);
      }
      return null;
    }
    if (!ts.isPropertyAccessExpression(n) && !ts.isElementAccessExpression(n)) return null;
    const method = memberName(n);
    if (!method || (!TOP_LEVEL_CREATE_METHODS.has(method) && !TOP_LEVEL_UPDATE_METHODS.has(method))) return null;
    const model = this.delegateModel(n.expression);
    return model ? { model, method } : null;
  }

  /** Resolve a direct call (`fn(...)` or `this.fn(...)`) to its same-file function declaration, if any. */
  private localFunctionForCall(call: ts.CallExpression): ts.SignatureDeclaration | null {
    const callee = unwrapExpr(call.expression);
    let name: string | null = null;
    if (ts.isIdentifier(callee)) name = callee.text;
    else if (ts.isPropertyAccessExpression(callee) && unwrapExpr(callee.expression).kind === ts.SyntaxKind.ThisKeyword) {
      name = callee.name.text;
    }
    if (!name) return null;
    const target = this.localFunctions.get(name);
    return target && ts.isFunctionLike(target) ? target : null;
  }

  /** FU-GUARD-CENSUS-BACKSTOP: propagate delegates passed positionally to same-file helpers into their parameters. */
  private collectCallDelegateArgs(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const local = this.localFunctionForCall(node);
      if (local) {
        node.arguments.forEach((arg, idx) => {
          const model = this.delegateModel(arg);
          const param = local.parameters[idx];
          if (model && param && ts.isIdentifier(param.name)) {
            this.aliases.set(param.name.text, model, local);
          }
        });
      }
    }
    ts.forEachChild(node, (c) => this.collectCallDelegateArgs(c));
  }

  /** KEY delegate models referenced directly or nested inside an object/array literal argument. */
  private keyDelegatesInExpr(expr: ts.Expression): string[] {
    const out: string[] = [];
    const walk = (e: ts.Expression): void => {
      const n = unwrapExpr(e);
      const model = this.delegateModel(n);
      if (model && this.keyModels.has(model)) {
        out.push(model);
        return;
      }
      if (ts.isObjectLiteralExpression(n)) {
        for (const p of n.properties) {
          if (ts.isPropertyAssignment(p)) walk(p.initializer);
          else if (ts.isShorthandPropertyAssignment(p)) walk(p.name);
          else if (ts.isSpreadAssignment(p)) walk(p.expression);
        }
      } else if (ts.isArrayLiteralExpression(n)) {
        for (const el of n.elements) {
          if (ts.isSpreadElement(el)) walk(el.expression);
          else if (!ts.isOmittedExpression(el)) walk(el);
        }
      }
    };
    walk(expr);
    return out;
  }

  private resolve(expr: ts.Expression | undefined, depth = 0, seen = new Set<ts.Node>()): Resolved {
    const out = nothing();
    if (!expr) return out;
    if (depth > 12 || seen.has(expr)) return unknown();
    seen.add(expr);
    const n = unwrapExpr(expr);
    const merge = (r: Resolved) => {
      out.objects.push(...r.objects);
      out.extras.push(...r.extras);
      out.spreads.push(...r.spreads);
      out.unresolved = out.unresolved || r.unresolved;
    };
    if (ts.isObjectLiteralExpression(n)) {
      out.objects.push(n);
    } else if (ts.isArrayLiteralExpression(n)) {
      for (const el of n.elements) {
        merge(this.resolve(ts.isSpreadElement(el) ? el.expression : el, depth + 1, seen));
      }
    } else if (ts.isIdentifier(n)) {
      if (n.text === 'undefined') return out;
      const visible = (this.bindings.get(n.text) ?? []).filter((b) => isAncestor(b.scope, n));
      if (visible.length === 0) return unknown();
      const nearest = visible.reduce((a, b) => (depthOf(b.scope) > depthOf(a.scope) ? b : a)).scope;
      const own = visible.filter((b) => b.scope === nearest);
      if (own.some((b) => b.init === null)) out.unresolved = true;
      for (const b of own) if (b.init) merge(this.resolve(b.init, depth + 1, seen));
      for (const a of this.assignments.get(n.text) ?? []) {
        if (isAncestor(a.scope, n) || isAncestor(nearest, a.scope)) merge(this.resolve(a.value, depth + 1, seen));
      }
      const scope = enclosingFunction(n, this.sf).node;
      // A mutation counts when it is made in the use's function or in a function nested in it (review round 5).
      const inScope = (m: { scope: ts.Node }) => m.scope === scope || isAncestor(scope, m.scope);
      const useAt = n.getStart(this.sf);
      for (const m of this.assignedProps.get(n.text) ?? []) if (inScope(m)) out.extras.push({ key: m.key, value: m.value });
      for (const m of this.assignedSpreads.get(n.text) ?? []) if (inScope(m)) out.spreads.push(m.value);
      for (const m of this.pushedElements.get(n.text) ?? []) {
        if (inScope(m)) merge(this.resolve(ts.isSpreadElement(m.value) ? m.value.expression : m.value, depth + 1, seen));
      }
      if ((this.mutatedUnknown.get(n.text) ?? []).some((m) => inScope(m) && (m.at === undefined || m.at < useAt))) out.unresolved = true;
    } else if (ts.isConditionalExpression(n)) {
      merge(this.resolve(n.whenTrue, depth + 1, seen));
      merge(this.resolve(n.whenFalse, depth + 1, seen));
    } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      // `a && b` is `a` only when `a` is falsy, and a falsy value holds no object (spreading it adds nothing).
      merge(this.resolve(n.right, depth + 1, seen));
    } else if (ts.isBinaryExpression(n) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(n.operatorToken.kind)) {
      merge(this.resolve(n.left, depth + 1, seen));
      merge(this.resolve(n.right, depth + 1, seen));
    } else if (ts.isAwaitExpression(n)) {
      merge(this.resolve(n.expression, depth + 1, seen));
    } else if (ts.isCallExpression(n)) {
      const callee = unwrapExpr(n.expression);
      const method = memberName(callee);
      if (method && ['map', 'flatMap'].includes(method) && n.arguments[0]) {
        const cb = unwrapExpr(n.arguments[0]);
        if (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) merge(this.returnsOf(cb, depth + 1, seen));
        else return unknown();
      } else if (method && ['filter', 'slice', 'concat', 'sort', 'reverse'].includes(method) && ts.isPropertyAccessExpression(callee)) {
        merge(this.resolve(callee.expression, depth + 1, seen));
        if (method === 'concat') for (const a of n.arguments) merge(this.resolve(a, depth + 1, seen));
      } else {
        return unknown();
      }
    } else if (n.kind === ts.SyntaxKind.NullKeyword || ts.isLiteralExpression(n) || ts.isPrefixUnaryExpression(n)) {
      return out;
    } else {
      return unknown();
    }
    return out;
  }

  private returnsOf(fn: ts.ArrowFunction | ts.FunctionExpression, depth: number, seen: Set<ts.Node>): Resolved {
    const out = nothing();
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return this.resolve(fn.body, depth, seen);
    const walk = (node: ts.Node) => {
      if (node !== fn && ts.isFunctionLike(node)) return;
      if (ts.isReturnStatement(node) && node.expression) {
        const r = this.resolve(node.expression, depth, seen);
        out.objects.push(...r.objects);
        out.extras.push(...r.extras);
        out.spreads.push(...r.spreads);
        out.unresolved = out.unresolved || r.unresolved;
      }
      ts.forEachChild(node, walk);
    };
    walk(fn.body);
    return out;
  }

  /** Each own property of the resolved objects (spreads followed). `unresolved` when any part could not be read. */
  private properties(expr: ts.Expression | undefined): { props: { key: string; value: ts.Expression }[]; unresolved: boolean } {
    const props: { key: string; value: ts.Expression }[] = [];
    let unresolved = false;
    const seen = new Set<ts.Node>();
    const take = (r: Resolved, depth: number) => {
      unresolved = unresolved || r.unresolved;
      props.push(...r.extras);
      for (const spread of r.spreads) {
        if (depth > 8) unresolved = true;
        else take(this.resolve(spread), depth + 1);
      }
      for (const obj of r.objects) {
        if (seen.has(obj)) continue;
        seen.add(obj);
        for (const p of obj.properties) {
          if (ts.isPropertyAssignment(p)) {
            const key = staticKey(p.name);
            if (key === null) unresolved = true;
            else props.push({ key, value: p.initializer });
          } else if (ts.isShorthandPropertyAssignment(p)) {
            props.push({ key: p.name.text, value: p.name });
          } else if (ts.isSpreadAssignment(p)) {
            if (depth > 8) unresolved = true;
            else take(this.resolve(p.expression), depth + 1);
          }
        }
      }
    };
    take(this.resolve(expr), 0);
    return { props, unresolved };
  }

  private prop(expr: ts.Expression | undefined, key: string): { value: ts.Expression | undefined; unresolved: boolean } {
    const { props, unresolved } = this.properties(expr);
    const found = props.filter((p) => p.key === key);
    if (found.length === 0) return { value: undefined, unresolved };
    if (found.length === 1) return { value: found[0].value, unresolved };
    const arr = ts.factory.createArrayLiteralExpression(found.map((f) => f.value));
    // Keep the synthesized array resolvable: its elements are real nodes of this file.
    return { value: arr, unresolved };
  }

  private setsToolName(model: string, data: ts.Expression | undefined): boolean {
    const fields = [...(this.schema.models.get(model)?.toolNameFields ?? []), ...(TOOL_IDENTITY_FIELDS[model] ?? ['toolName'])];
    const { props, unresolved } = this.properties(data);
    return unresolved || props.some((p) => fields.includes(p.key));
  }

  private record(call: ts.Node, at: ts.Node, model: string, shape: string): void {
    const { line } = this.sf.getLineAndCharacterOfPosition(at.getStart(this.sf));
    const fn = enclosingFunction(call, this.sf).label;
    const write = { file: this.file, line: line + 1, model, shape, fn };
    if (this.writeNodes.some((w) => w.write.line === write.line && w.write.model === model && w.write.shape === shape)) return;
    this.writeNodes.push({ write, call });
  }

  /** Counts a value of `model` the census cannot read as a possible writer of each KEY model it can reach. */
  private recordUnresolved(call: ts.Node, at: ts.Node, model: string, shape: string, skip?: string): void {
    if (!this.schema.unresolvedCarriers.has(model)) return;
    for (const key of this.schema.keyReach.get(model) ?? []) {
      if (key === skip) continue;
      this.record(call, at, key, `${shape} (via ${model}: unresolved, may hold a nested write)`);
    }
  }

  /** Walks a `data` value of `model`, following relation fields to nested writes. */
  private walkData(call: ts.Node, model: string, data: ts.Expression | undefined, path: string, depth: number, skip?: string): void {
    if (!data || depth > 10) return;
    const schemaModel = this.schema.models.get(model);
    const { props, unresolved } = this.properties(data);
    // A spread or value the census cannot read, at any depth (correctness review, round 1): counted, never dropped.
    if (unresolved) this.recordUnresolved(call, data, model, path, skip);
    for (const { key, value } of props) {
      const related = schemaModel?.fields.get(key);
      if (!related || !this.schema.models.has(related)) continue;
      if (!this.schema.reachesKeyModel.has(related)) continue;
      this.walkRelation(call, related, value, `${path}.${key}`, depth + 1);
    }
  }

  private walkRelation(call: ts.Node, model: string, value: ts.Expression, path: string, depth: number): void {
    const isKey = this.keyModels.has(model);
    const { props, unresolved } = this.properties(value);
    if (unresolved) {
      if (isKey) this.record(call, value, model, `${path} (unresolved nested write)`);
      this.recordUnresolved(call, value, model, path, isKey ? model : undefined);
    }
    // Each operation's value is read as the union of what it may hold (an object, or an array of them); a part
    // that cannot be read is counted where it is walked (walkData), never dropped.
    const items = (v: ts.Expression): ts.Expression[] => [v];
    for (const { key, value: opValue } of props) {
      switch (key) {
        case 'create':
          if (isKey) this.record(call, opValue, model, `nested ${path}: { create }`);
          for (const obj of items(opValue)) this.walkData(call, model, obj, `${path}.create`, depth);
          break;
        case 'createMany':
          if (isKey) this.record(call, opValue, model, `nested ${path}: { createMany }`);
          break;
        case 'connectOrCreate':
        case 'upsert':
          if (isKey) this.record(call, opValue, model, `nested ${path}: { ${key} }`);
          for (const obj of items(opValue)) {
            this.walkData(call, model, this.prop(obj, 'create').value, `${path}.${key}.create`, depth);
            if (key === 'upsert') {
              const upd = this.prop(obj, 'update').value;
              if (isKey && upd && this.setsToolName(model, upd)) {
                this.record(call, upd, model, `nested ${path}: { upsert: { update: toolName } }`);
              }
              this.walkData(call, model, upd, `${path}.upsert.update`, depth);
            }
          }
          break;
        case 'update':
        case 'updateMany':
          for (const obj of items(opValue)) {
            const hasData = this.properties(obj).props.some((p) => p.key === 'data' || p.key === 'where');
            const data = hasData ? this.prop(obj, 'data').value : obj;
            if (isKey && this.setsToolName(model, data)) {
              this.record(call, obj, model, `nested ${path}: { ${key}: toolName }`);
            }
            this.walkData(call, model, data, `${path}.${key}`, depth);
          }
          break;
        default:
          break;
      }
    }
  }

  private checkDelegateWrite(
    node: ts.CallExpression,
    model: string,
    method: string,
    arg: ts.Expression | undefined,
    forceUnresolved = false,
  ): void {
    const isCreate = TOP_LEVEL_CREATE_METHODS.has(method);
    const delegate = model[0].toLowerCase() + model.slice(1);
    const label = `${delegate}.${method}`;
    if (this.keyModels.has(model)) {
      const data = this.prop(arg, 'data');
      if (isCreate) this.record(node, node, model, label);
      else if (forceUnresolved || this.properties(arg).unresolved || data.unresolved) {
        this.record(node, node, model, `${label} (unreadable argument)`);
      } else if (this.setsToolName(model, data.value)) {
        this.record(node, node, model, `${label} (sets a tool field)`);
      }
      if (method === 'upsert' && this.setsToolName(model, this.prop(arg, 'update').value)) {
        this.record(node, node, model, `${label} (update sets a tool field)`);
      }
    }
    if (!this.schema.reachesKeyModel.has(model)) return;
    // A KEY model's own unreadable write is recorded above; here only the other KEY models it could reach count.
    const self = this.keyModels.has(model) ? model : undefined;
    const { unresolved } = this.properties(arg);
    if (forceUnresolved || unresolved) {
      this.recordUnresolved(node, node, model, label, self);
      return;
    }
    if (method === 'upsert') {
      this.walkData(node, model, this.prop(arg, 'create').value, `${delegate}.upsert.create`, 0);
      this.walkData(node, model, this.prop(arg, 'update').value, `${delegate}.upsert.update`, 0);
    } else {
      const data = this.prop(arg, 'data');
      if (data.unresolved) this.recordUnresolved(node, node, model, label, self);
      this.walkData(node, model, data.value, delegate, 0, self);
    }
  }

  private visitCall(node: ts.CallExpression): void {
    const callee = unwrapExpr(node.expression);

    // FU-GUARD-CENSUS-BACKSTOP: destructured, aliased, or .bind()-stored write method (`const { create } = tx.aiPlanStep; create(...)`).
    if (ts.isIdentifier(callee)) {
      const aliased = this.methodAliases.get(callee.text, callee);
      if (aliased) {
        this.checkDelegateWrite(node, aliased.model, aliased.method, node.arguments[0]);
        return;
      }
    }

    // FU-GUARD-CENSUS-BACKSTOP: immediately invoked `.bind(...)` (`tx.aiPlanStep.create.bind(tx.aiPlanStep)(args)`).
    if (ts.isCallExpression(callee)) {
      const bound = this.writeMethodFromExpr(callee);
      if (bound) {
        this.checkDelegateWrite(node, bound.model, bound.method, node.arguments[0]);
        return;
      }
    }

    if (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
      const method = memberName(callee);
      if (method === 'bind' && this.writeMethodFromExpr(callee.expression)) {
        // Creating a bound function alone does not write; calling it is flagged via methodAliases or the IIFE check above.
        return;
      }
      if (method === 'call' || method === 'apply') {
        const wm = this.writeMethodFromExpr(callee.expression);
        if (wm) {
          if (method === 'call') {
            this.checkDelegateWrite(node, wm.model, wm.method, node.arguments[1]);
          } else {
            const arr = node.arguments[1] ? unwrapExpr(node.arguments[1]) : undefined;
            const firstEl =
              arr && ts.isArrayLiteralExpression(arr) && arr.elements.length > 0 && !ts.isSpreadElement(arr.elements[0]) && !ts.isOmittedExpression(arr.elements[0])
                ? arr.elements[0]
                : undefined;
            this.checkDelegateWrite(node, wm.model, wm.method, firstEl, !firstEl);
          }
          return;
        }
      }
      if (method && (TOP_LEVEL_CREATE_METHODS.has(method) || TOP_LEVEL_UPDATE_METHODS.has(method))) {
        const model = this.delegateModel(callee.expression);
        if (model) {
          this.checkDelegateWrite(node, model, method, node.arguments[0]);
          return;
        }
      }
    }

    // FU-GUARD-CENSUS-BACKSTOP: coarse backstop when a KEY delegate is passed as an argument to another function
    // (or inside an object/array literal). Positional calls to a same-file helper are already bound to its parameter
    // in collectCallDelegateArgs so read-only local helpers do not false-positive while writes inside them are caught.
    const local = this.localFunctionForCall(node);
    const seenModels = new Set<string>();
    node.arguments.forEach((arg, idx) => {
      const directModel = this.delegateModel(arg);
      if (directModel && this.keyModels.has(directModel)) {
        const param = local?.parameters[idx];
        if (param && ts.isIdentifier(param.name)) return;
      }
      for (const model of this.keyDelegatesInExpr(arg)) {
        if (seenModels.has(model)) continue;
        seenModels.add(model);
        const delegate = model[0].toLowerCase() + model.slice(1);
        this.record(node, arg, model, `${delegate} passed as argument`);
      }
    });
  }

  /** The columns a reader takes the tool from (TOOL_IDENTITY_FIELDS and the tool-name columns, through `@map`). */
  private toolColumns(model: string): string[] {
    const m = this.schema.models.get(model);
    const fields = [...(m?.toolNameFields ?? []), ...(TOOL_IDENTITY_FIELDS[model] ?? ['toolName'])];
    return [...new Set(fields.map((f) => m?.columns.get(f) ?? f))];
  }

  private visitSql(node: ts.Node): void {
    let text: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node)) {
      text = [node.head.text, ...node.templateSpans.map((s) => ` $EXPR ${s.literal.text}`)].join('');
    }
    if (!text) return;
    const sql = text.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, ' ');
    for (const [table, model] of this.keyTables) {
      const ident = `(?:["\`]?\\w+["\`]?\\s*\\.\\s*)?["\`]?${table}["\`]?(?![A-Za-z0-9_])`;
      if (new RegExp(`\\b(?:INSERT\\s+INTO|MERGE\\s+INTO|COPY)\\s+${ident}`, 'i').test(sql)) {
        this.record(node, node, model, `raw SQL insert into ${table}`);
      }
      const cols = this.toolColumns(model).join('|');
      // Only the SET list counts (review round 3): a tool column named in WHERE sets nothing.
      const set = new RegExp(`\\bUPDATE(?:\\s+ONLY)?\\s+${ident}[\\s\\S]*?\\bSET\\b([\\s\\S]*?)(?:\\bWHERE\\b|\\bRETURNING\\b|\\bFROM\\b|;|$)`, 'i').exec(sql);
      if (set && new RegExp(`\\b(?:${cols})\\b`, 'i').test(set[1])) {
        this.record(node, node, model, `raw SQL update of a tool column of ${table}`);
      }
    }
  }

  private visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) this.visitCall(node);
    this.visitSql(node);
    ts.forEachChild(node, this.visit);
  };

  /**
   * Whether a call reads the sight, directly or through one same-file hop. `api` is true when it (or the function it
   * calls) calls a sight API, so a sight is actually resolved; a bare `.refusal` / `.offered` member call is not.
   */
  private sightCallee(call: ts.CallExpression, hop: number): { name: string; api: boolean } | null {
    const callee = unwrapExpr(call.expression);
    const direct = ts.isIdentifier(callee) ? callee.text : memberName(callee);
    if (!direct) return null;
    if (SIGHT_API_NAMES.has(direct)) return { name: direct, api: true };
    if (!ts.isIdentifier(callee) && SIGHT_MEMBER_NAMES.has(direct)) return { name: direct, api: false };
    if (hop > 0) return null;
    const local = this.localFunctions.get(direct);
    const isLocalCall =
      ts.isIdentifier(callee) ||
      (ts.isPropertyAccessExpression(callee) && unwrapExpr(callee.expression).kind === ts.SyntaxKind.ThisKeyword);
    if (!local || !isLocalCall) return null;
    let reads = false;
    let api = false;
    const walk = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const inner = this.sightCallee(n, hop + 1);
        if (inner) {
          reads = true;
          api = api || inner.api;
        }
      }
      ts.forEachChild(n, walk);
    };
    walk(local);
    return reads ? { name: direct, api } : null;
  }

  /**
   * The sight checks called in the write's function before the write completes. Empty unless one of them resolves a
   * sight (a sight API, or a same-file function that calls one): a `.refusal` on something else is not a check.
   */
  private checksBefore(call: ts.Node): string[] {
    const { node: fn } = enclosingFunction(call, this.sf);
    const end = call.getEnd();
    const found = new Set<string>();
    let api = false;
    const walk = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.getStart(this.sf) < end) {
        const hit = this.sightCallee(n, 0);
        if (hit) {
          found.add(hit.name);
          api = api || hit.api;
        }
      }
      ts.forEachChild(n, walk);
    };
    walk(fn);
    return api ? [...found].sort() : [];
  }
}

export function scanKeyToolWrites(source: string, file: string, schema: SchemaIndex): KeyToolWrite[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return new FileScanner(sf, file, schema).scan();
}

function listServerSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      out.push(...listServerSources(full));
    } else if (SOURCE_FILE_EXT_RE.test(entry.name) && !TEST_OR_DECL_EXT_RE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function censusOfServer(schema: SchemaIndex): KeyToolWrite[] {
  const writes: KeyToolWrite[] = [];
  for (const file of listServerSources(SERVER_SRC_DIR)) {
    const rel = path.relative(SERVER_SRC_DIR, file).split(path.sep).join('/');
    writes.push(...scanKeyToolWrites(fs.readFileSync(file, 'utf8'), rel, schema));
  }
  return writes;
}

// ---------------------------------------------------------------------------------------------------------------
// The pinned table (shrink-only for exemptions)
// ---------------------------------------------------------------------------------------------------------------

type K7Row =
  | { file: string; fn: string; model: string; sites?: number; check: string }
  | { file: string; fn: string; model: string; sites?: number; exempt: string };

/** Shrink-only: the number of exemptions in `K7_WRITERS` may go down, never up, without a reviewed change here. */
export const K7_EXEMPTION_CEILING = 3;

export const K7_WRITERS: readonly K7Row[] = [
  { file: 'modules/ai/feedback-loop.service.ts', fn: 'FeedbackLoopService.applyFeedbackToPlan', model: 'AiPlanStep', sites: 1, check: 'keyToolSightInvocationRefusal' },
  { file: 'modules/ai/journey-orchestrator.service.ts', fn: 'JourneyOrchestratorService.executeJourney', model: 'AiPlanStep', sites: 1, check: 'invocationRefusal' },
  { file: 'modules/key-cortex/key-cortex-planner.service.ts', fn: 'KeyCortexPlannerService.replanIfNeeded', model: 'AiPlanStep', sites: 1, check: 'invocationRefusal' },
  { file: 'modules/key-autonomy/key-action-proposal.service.ts', fn: 'KeyActionProposalService.create', model: 'KeyActionProposal', sites: 1, check: 'keyToolSightInvocationRefusal' },
  { file: 'modules/key-autonomy/action-boundary/key-action-boundary.service.ts', fn: 'KeyActionBoundaryService.prepare', model: 'KeyActionProposal', sites: 1, check: 'refusal' },
  { file: 'modules/ai/planner.service.ts', fn: 'PlannerService.createPlan', model: 'AiPlanStep', sites: 1, check: 'registryToolName' },
  { file: 'modules/ai/morning-briefing.service.ts', fn: 'MorningBriefingService.generateBriefing', model: 'AiPlanStep', sites: 1, check: 'invocationRefusal' },
  { file: 'modules/ai/workflow-template.service.ts', fn: 'WorkflowTemplateService.instantiateWorkflow', model: 'AiPlanStep', sites: 1, check: 'invocationRefusal' },
  { file: 'modules/ai/ai-oversight.service.ts', fn: 'AiOversightService.createApprovalItem', model: 'AiApprovalItem', sites: 1, check: 'keyToolSightInvocationRefusal' },
  {
    file: 'modules/commerce/quote-stale.listener.ts',
    fn: 'QuoteStaleListener.handleQuoteStale',
    model: 'AiApprovalItem',
    sites: 1,
    exempt:
      'stores only STALE_QUOTE_TOOL, a fixed v1 core tool (no hidden module, no v1 removal; pinned by K7-EXEMPT-01), so no business sight can refuse it',
  },
  {
    file: 'modules/key-autonomy/action-boundary/key-action-boundary.service.ts',
    fn: 'KeyActionBoundaryService.sealIfUnsealed',
    model: 'KeyActionProposal',
    sites: 1,
    exempt:
      'counted because it writes the seal of a stored proposal (sealProposal: capabilityName, capabilityVersion, executionSurface, requestedBy, proposedBy, actionEnvelope, actionFingerprint) and carriesMoney; capabilityName and the envelope are derived from the proposal\'s own stored tool and arguments (resolveInvocation of the record), never toolName or a new tool; the stored tool is re-checked by the boundary admit (K5)',
  },
  {
    file: 'modules/key-autonomy/key-action-proposal.service.ts',
    fn: 'KeyActionProposalService.writeIfStatus',
    model: 'KeyActionProposal',
    sites: 1,
    exempt:
      'counted because its data is a parameter the census cannot follow; its callers in the same file (reject, cancel, recordOutcome) pass status, rejection, outcome and carriesMoney fields only, never toolName',
  },
];

/**
 * Writes of `Business` data the census cannot read (computed column keys): `Business` has relations to KEY models
 * (`aiPlans`, `aiApprovalItems`), so such data could in principle carry a nested write, and each is counted. Each was
 * read: its keys come from a fixed list of scalar columns or typed DTO keys, and its values are strings, arrays or
 * dates, never a relation write. Shrink-only (`K7_UNREADABLE_HUB_DATA_CEILING`), separate from the sight exemptions.
 */
const hubRows = (file: string, fn: string, sites: number, exempt: string): K7Row[] =>
  (['AiApprovalItem', 'AiPlanStep'] as const).map((model) => ({ file, fn, model, sites, exempt }));

export const K7_UNREADABLE_HUB_DATA: readonly K7Row[] = [
  ...hubRows('core/connectors/google-suite.service.ts', 'GoogleSuiteService.handleCallback', 1,
    'unreadable Business data: data[fields.email | access | refresh | expiry] set from the Google service column map (token and email columns), values strings or a date'),
  ...hubRows('modules/business-genesis/business-genesis.service.ts', 'BusinessGenesisService.submitAnswers', 1,
    'unreadable Business data: businessUpdate[column] over GENESIS_BUSINESS_ANSWER_COLUMNS (name, businessIntent, country, currency), values trimmed strings'),
  ...hubRows('modules/connect/google-token.helper.ts', 'GoogleTokenHelper.getValidAccessToken', 2,
    'unreadable Business data: { [fields.access]: token, [fields.expiry]: date }, fields typed as the access-token and expiry column names'),
  ...hubRows('modules/identity/identity.service.ts', 'IdentityService.updateBusiness', 1,
    'unreadable Business data: data[key] over typed profile DTO field lists (strings, string arrays, numbers, booleans, JSON columns such as businessHours and complianceData, nullable trimmed strings), plus named scalar fields and metaData; every key is a scalar or JSON column, never a relation'),
];
/** Shrink-only: the number of functions in `K7_UNREADABLE_HUB_DATA`. */
export const K7_UNREADABLE_HUB_DATA_CEILING = 4;

const rowKey = (r: { file: string; fn: string; model: string }) => `${r.file} :: ${r.fn} :: ${r.model}`;

export interface K7Violations {
  /** Writers whose function calls no sight check before the write and that are not exempt. */
  unchecked: string[];
  /** Writers found that are not in the table. */
  unpinned: string[];
  /** Table rows no writer matches (the table only shrinks with the code). */
  stale: string[];
  /** Rows whose named check is not called before a write, and exemptions with no reason. */
  wrongRows: string[];
}

export function k7Violations(census: readonly KeyToolWrite[], rows: readonly K7Row[]): K7Violations {
  const exempt = new Set(rows.filter((r) => 'exempt' in r).map(rowKey));
  const pinned = new Set(rows.map(rowKey));
  const found = new Set(census.map(rowKey));
  const unchecked = census
    .filter((w) => w.checksBefore.length === 0 && !exempt.has(rowKey(w)))
    .map((w) => `${w.file}:${w.line} ${w.shape} in ${w.fn}`);
  const unpinned = [...found].filter((k) => !pinned.has(k)).sort();
  const stale = [...pinned].filter((k) => !found.has(k)).sort();
  const wrongRows: string[] = [];
  for (const row of rows) {
    if (row.sites !== undefined) {
      const lines = new Set(census.filter((w) => rowKey(w) === rowKey(row)).map((w) => w.line));
      if (lines.size !== row.sites) wrongRows.push(`${rowKey(row)}: ${lines.size} write sites, pinned ${row.sites}`);
    }
    if ('exempt' in row) {
      if (row.exempt.trim().length < 20) wrongRows.push(`${rowKey(row)}: exemption with no reason`);
      continue;
    }
    for (const site of census.filter((w) => rowKey(w) === rowKey(row))) {
      if (!site.checksBefore.includes(row.check)) {
        wrongRows.push(`${site.file}:${site.line} ${site.shape} in ${site.fn}: does not call ${row.check} before the write`);
      }
    }
  }
  return { unchecked, unpinned, stale, wrongRows };
}

// ---------------------------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------------------------

describe('GUARD-KEY-TOOL-SIGHT K7: every writer of a stored KEY tool reads the business tool sight', () => {
  const schema = parseSchema(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const census = censusOfServer(schema);

  it('[K7-SCHEMA-01] every model with a tool-name column is a KEY writer model or a record exempt with a reason', () => {
    const withToolName = [...schema.models.values()].filter((m) => m.toolNameFields.length > 0).map((m) => m.name).sort();
    const classified = new Set<string>([...KEY_TOOL_WRITER_MODELS, ...Object.keys(KEY_TOOL_RECORD_MODELS)]);
    expect(withToolName.filter((m) => !classified.has(m))).toEqual([]);
    for (const m of KEY_TOOL_WRITER_MODELS) expect(schema.models.has(m), m).toBe(true);
    for (const [m, reason] of Object.entries(KEY_TOOL_RECORD_MODELS)) {
      expect(schema.models.has(m), m).toBe(true);
      expect(reason.trim().length, m).toBeGreaterThan(20);
    }
  });

  const ALL_ROWS: readonly K7Row[] = [...K7_WRITERS, ...K7_UNREADABLE_HUB_DATA];
  const violations = k7Violations(census, ALL_ROWS);

  it('[K7-CENSUS-01] every writer, nested relation writes included, calls a sight check before it writes, or is exempt with a reason', () => {
    for (const w of census) {
      console.log(`CENSUS ${w.file}:${w.line} ${w.model} ${w.shape} in ${w.fn} checks=[${w.checksBefore.join(',')}]`);
    }
    expect(violations.unchecked).toEqual([]);
  });

  it('[K7-CENSUS-02] the writers found are exactly the pinned table (a new writer must be added; a gone one removed)', () => {
    expect({ unpinned: violations.unpinned, stale: violations.stale }).toEqual({ unpinned: [], stale: [] });
  });

  it('[K7-CENSUS-03] each pinned writer calls its named sight check before the write, and each exemption has a reason', () => {
    expect(violations.wrongRows).toEqual([]);
  });

  it('[K7-CENSUS-04] the exemptions only shrink (ceiling)', () => {
    expect(K7_WRITERS.filter((r) => 'exempt' in r).length).toBeLessThanOrEqual(K7_EXEMPTION_CEILING);
  });

  it('[K7-CENSUS-05] every pinned row states its number of write sites; the unreadable hub data list only shrinks', () => {
    expect(ALL_ROWS.filter((r) => r.sites === undefined).map(rowKey)).toEqual([]);
    expect(new Set(K7_UNREADABLE_HUB_DATA.map((r) => `${r.file} :: ${r.fn}`)).size).toBeLessThanOrEqual(K7_UNREADABLE_HUB_DATA_CEILING);
  });

  it('[K7-EXEMPT-01] the quote-stale listener stores a v1 core tool no sight can refuse', () => {
    expect(STALE_QUOTE_TOOL).toBe('commerce_send_quote_reminder');
    expect(v1HiddenModuleForTool(STALE_QUOTE_TOOL)).toBeNull();
    expect(v1ToolRefusalReason(STALE_QUOTE_TOOL)).toBeNull();
  });

  describe('negative controls: planted writers are found (and flagged unchecked), a false positive is not', () => {
    const plant = (src: string) => scanKeyToolWrites(src, 'planted.service.ts', schema);
    const unchecked = (src: string) => plant(src).filter((w) => w.checksBefore.length === 0);

    it('[K7-NC-01] a nested aiPlan.create({ steps: { create } }) through a transaction client', () => {
      const found = unchecked(`class S { async go(tx: any) {
        await this.prisma.client.$transaction(async (tx) => tx.aiPlan.create({ data: { businessId: 'b', steps: { create: [{ order: 1, toolName: 't' }] } } }));
      } }`);
      expect(found.map((w) => [w.model, w.fn])).toEqual([['AiPlanStep', 'S.go']]);
    });

    it("[K7-NC-02] tx['aiPlan']['upsert'] with create.steps.createMany", () => {
      const found = unchecked(`async function go(tx: any) {
        await tx['aiPlan']['upsert']({ where: { id: 'x' }, update: {}, create: { steps: { createMany: { data: [{ toolName: 't' }] } } } });
      }`);
      expect(found.map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-03] aiPlanStep.createMany', () => {
      expect(unchecked(`async function go(p: any) { await p.client.aiPlanStep.createMany({ data: [] }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-04] business.update({ aiPlans: { create: { steps: { create } } } })', () => {
      const found = unchecked(`async function go(p: any) {
        await p.client.business.update({ where: { id: 'b' }, data: { aiPlans: { create: { objective: 'o', steps: { create: { toolName: 't' } } } } } });
      }`);
      expect(found.map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-05] an aliased delegate, and data passed by variable, spread and shorthand', () => {
      const found = unchecked(`async function go(tx: any, rows: any[]) {
        const plans = tx.aiPlan;
        const steps = { create: rows.map((r) => ({ toolName: r.t })) };
        const base = { businessId: 'b' };
        const data = { ...base, steps };
        await plans.create({ data });
      }`);
      expect(found.map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-06] raw SQL INSERT INTO ai_plan_steps', () => {
      const found = unchecked('async function go(p: any) { await p.client.$executeRawUnsafe(`INSERT INTO "ai_plan_steps" (id, tool_name) VALUES ($1, $2)`); }');
      expect(found.map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-07] an aiPlanStep.update whose data sets toolName (and one that does not is not a writer)', () => {
      expect(unchecked(`async function go(p: any) { await p.client.aiPlanStep.update({ where: { id: 'x' }, data: { toolName: 'y' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(plant(`async function go(p: any) { await p.client.aiPlanStep.update({ where: { id: 'x' }, data: { status: 'failed' } }); }`)).toEqual([]);
    });

    it('[K7-NC-08] a writer whose sight call comes after the write is unchecked', () => {
      const found = plant(`async function go(p: any) {
        await p.client.keyActionProposal.create({ data: { toolName: 't' } });
        const sight = await resolveKeyToolSight(p, 'b');
        sight.refusal('t');
      }`);
      expect(found.map((w) => [w.model, w.checksBefore.length])).toEqual([['KeyActionProposal', 0]]);
      const checked = plant(`async function go(p: any) {
        const sight = await resolveKeyToolSight(p, 'b');
        if (sight.refusal('t')) return;
        await p.client.keyActionProposal.create({ data: { toolName: 't' } });
      }`);
      expect(checked.map((w) => w.checksBefore)).toEqual([['refusal', 'resolveKeyToolSight']]);
    });

    it('[K7-NC-09] a nested write whose data cannot be followed is counted, not dropped', () => {
      const found = unchecked(`async function go(p: any, steps: any) { await p.client.aiPlan.create({ data: { businessId: 'b', steps } }); }`);
      expect(found.map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-11] the table checks catch an unpinned writer, a stale row, a wrong check and an exemption with no reason', () => {
      const site = plant(`class P { async go(p: any) { await p.client.aiPlanStep.create({ data: { toolName: 't' } }); } }`);
      expect(k7Violations(site, []).unpinned).toEqual(['planted.service.ts :: P.go :: AiPlanStep']);
      expect(k7Violations(site, []).unchecked).toHaveLength(1);
      const rows: K7Row[] = [
        { file: 'planted.service.ts', fn: 'P.go', model: 'AiPlanStep', check: 'refusal' },
        { file: 'gone.ts', fn: 'G.go', model: 'AiPlanStep', exempt: '' },
      ];
      const v = k7Violations(site, rows);
      expect(v.stale).toEqual(['gone.ts :: G.go :: AiPlanStep']);
      expect(v.wrongRows).toEqual([
        'planted.service.ts:1 aiPlanStep.create in P.go: does not call refusal before the write',
        'gone.ts :: G.go :: AiPlanStep: exemption with no reason',
      ]);
    });

    it('[K7-NC-12] data built by mutation (property assignment, element assignment, Object.assign) is counted', () => {
      expect(unchecked(`async function go(tx: any, rows: any[]) {
        const data: any = { businessId: 'b' };
        data.steps = { create: rows.map((r) => ({ toolName: r })) };
        await tx.aiPlan.create({ data });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, t: string) {
        const data: any = {};
        data.toolName = t;
        await p.client.aiPlanStep.update({ where: { id: 'x' }, data });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, k: string, v: any) {
        const data: any = { businessId: 'b' };
        data[k] = v;
        await p.client.aiPlan.create({ data });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, extra: any) {
        const data: any = { businessId: 'b' };
        Object.assign(data, extra);
        await p.client.aiPlan.create({ data });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-13] a spread the census cannot follow inside data, and an upsert create or update given by variable, are counted', () => {
      expect(unchecked(`async function go(tx: any, input: any) { await tx.aiPlan.create({ data: { ...input, businessId: 'b' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(tx: any, input: any) { await tx.aiPlan.upsert({ where: { id: 'x' }, update: {}, create: input }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(tx: any, extra: any) { await tx.aiPlan.update({ where: { id: 'x' }, data: { status: 'draft', ...extra } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-14] an update that sets any field a reader takes the tool from (action, actionType, payload, inputPayload) is counted', () => {
      for (const src of [
        `async function go(p: any) { await p.client.aiPlanStep.update({ where: { id: 'x' }, data: { action: 'draft_campaign_bundle' } }); }`,
        `async function go(p: any) { await p.client.aiPlanStep.update({ where: { id: 'x' }, data: { inputPayload: { toolName: 'x' } } }); }`,
        `async function go(p: any) { await p.client.keyActionProposal.update({ where: { id: 'x' }, data: { actionType: 'EXECUTE_TOOL', payload: { toolName: 'x' } } }); }`,
        `async function go(p: any, x: any) { await p.client.aiApprovalItem.updateMany({ where: { id: 'x' }, data: { inputPayload: x } }); }`,
      ]) {
        expect(unchecked(src).length, src).toBe(1);
      }
    });

    it('[K7-NC-15] a member call named refusal on something that is not a resolved sight does not count as a check', () => {
      const found = plant(`class S { async go(p: any) {
        if (this.policy.refusal('t')) return;
        await p.client.aiPlanStep.create({ data: { toolName: 't' } });
      } }`);
      expect(found.map((w) => w.checksBefore)).toEqual([[]]);
    });

    it('[K7-NC-16] a row pins its number of write sites, so a second write in an exempt or checked function fails', () => {
      const two = plant(`class Q { async go(p: any) {
        await p.client.aiApprovalItem.create({ data: { toolName: 'a' } });
        await p.client.aiApprovalItem.create({ data: { toolName: 'b' } });
      } }`);
      const rows: K7Row[] = [{ file: 'planted.service.ts', fn: 'Q.go', model: 'AiApprovalItem', sites: 1, exempt: 'a fixed v1 core tool, pinned elsewhere by a test' }];
      expect(k7Violations(two, rows).wrongRows).toEqual(['planted.service.ts :: Q.go :: AiApprovalItem: 2 write sites, pinned 1']);
    });

    it('[K7-NC-17] a parameter, for-of or destructured name is unknown even when the file declares the same name elsewhere', () => {
      const shapes = [
        `class S { a() { const data = { status: 'done' }; return data; } async b(p: any, data: any) { await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); } }`,
        `class S { a() { const data = { status: 'done' }; return data; } async b(tx: any, data: any) { await tx.aiPlan.create({ data }); } }`,
        `class S { a() { const steps = { connect: [] }; return steps; } async b(tx: any, steps: any) { await tx.aiPlan.create({ data: { businessId: 'b', steps } }); } }`,
        `class S { a() { const step = { status: 'x' }; return step; } async b(p: any, steps: any[]) { for (const step of steps) await p.client.aiPlanStep.update({ where: { id: 'x' }, data: step }); } }`,
        `class S { a() { const data = { status: 'x' }; return data; } async b(p: any, input: any) { const { data } = input; await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); } }`,
      ];
      for (const src of shapes) expect(unchecked(src).map((w) => w.model), src).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-18] a computed key that is not a literal is unknown', () => {
      expect(unchecked(`async function go(tx: any, k: string) { await tx.aiPlan.create({ data: { [k]: { create: [] } } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`const STEPS = 'steps'; async function go(tx: any) { await tx.aiPlan.create({ data: { [STEPS]: { create: [] } } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-19] an update of a KEY model whose argument cannot be read is counted', () => {
      expect(unchecked(`async function go(p: any, args: any) { await p.client.aiApprovalItem.update(args); }`).map((w) => w.model)).toEqual(['AiApprovalItem']);
      expect(unchecked(`async function go(p: any, args: any) { await p.client.keyActionProposal.update({ ...args }); }`).map((w) => w.model)).toEqual(['KeyActionProposal']);
    });

    it('[K7-NC-20] a delegate held in a class property, or assigned to a variable later, is followed', () => {
      expect(unchecked(`class S { private steps = this.prisma.client.aiPlanStep; async go() { await this.steps.create({ data: { toolName: 't' } }); } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(tx: any) { let d: any; d = tx.aiPlanStep; await d.create({ data: { toolName: 't' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-21] raw SQL that updates any column a reader takes the tool from is counted', () => {
      for (const sql of ['UPDATE ai_plan_steps SET action = $1', 'UPDATE "ai_plan_steps" SET input_payload = $1', 'UPDATE key_action_proposals SET payload = $1', 'UPDATE ai_approval_items SET input_payload = $1']) {
        expect(unchecked('async function go(p: any) { await p.client.$executeRawUnsafe(`' + sql + '`); }').length, sql).toBe(1);
      }
    });

    it('[K7-NC-22] an array built with push or unshift is followed, and one changed by splice is unknown', () => {
      expect(unchecked(`async function go(p: any, rows: string[]) {
        const plans: any[] = [];
        for (const r of rows) plans.push({ objective: 'o', steps: { create: [{ toolName: r }] } });
        await p.client.business.update({ where: { id: 'b' }, data: { aiPlans: { create: plans } } });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, id: string, t: string) {
        const ups: any[] = [];
        ups.unshift({ where: { id }, data: { toolName: t } });
        await p.client.aiPlan.update({ where: { id: 'p' }, data: { steps: { update: ups } } });
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, x: any) {
        const plans: any[] = [];
        plans.splice(0, 0, x);
        await p.client.business.update({ where: { id: 'b' }, data: { aiPlans: { create: plans } } });
      }`).length).toBeGreaterThan(0);
    });

    it('[K7-NC-23] a delegate assigned to a class property in the constructor, or chosen by a conditional, is followed', () => {
      expect(unchecked(`class S { private steps: any; constructor(prisma: any) { this.steps = prisma.client.aiPlanStep; } async go() { await this.steps.create({ data: { toolName: 't' } }); } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(tx: any, c: boolean, other: any) { const d = c ? tx.aiPlanStep : other; await d.create({ data: { toolName: 't' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(tx: any, other: any) { const d = other ?? tx.aiPlanStep; await d.create({ data: { toolName: 't' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-24] a proposal update that sets capabilityName or actionEnvelope is counted', () => {
      expect(unchecked(`async function go(p: any) { await p.client.keyActionProposal.update({ where: { id: 'x' }, data: { capabilityName: 'c' } }); }`).length).toBe(1);
      expect(unchecked(`async function go(p: any, e: any) { await p.client.keyActionProposal.updateMany({ where: { id: 'x' }, data: { actionEnvelope: e } }); }`).length).toBe(1);
    });

    it('[K7-NC-25] FALSE POSITIVE: a raw SQL update that names a tool column only in its WHERE clause sets no tool', () => {
      expect(plant('async function go(p: any) { await p.client.$executeRawUnsafe(`UPDATE ai_plan_steps SET status = $1 WHERE action = $2`); }')).toEqual([]);
    });

    it('[K7-NC-26] a variable handed to another function before the write may have been changed there, so it is unknown', () => {
      expect(unchecked(`class S { async go(tx: any, rows: any[]) { const data: any = { objective: 'o' }; this.attachSteps(data, rows); await tx.aiPlan.create({ data }); } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`class S { async go(p: any, t: string) { const data: any = { status: 'x' }; this.applyTool(data, t); await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-27] changes through a property path, Reflect, or a literal index are not dropped', () => {
      expect(unchecked(`async function go(p: any, t: string) { const args: any = { where: { id: 'x' }, data: { status: 's' } }; Object.assign(args.data, { toolName: t }); await p.client.aiPlanStep.update(args); }`).length).toBe(1);
      expect(unchecked(`async function go(p: any, t: string) { const d: any = { steps: { update: [] } }; d.steps.update.push({ where: { id: 'x' }, data: { toolName: t } }); await p.client.aiPlan.update({ where: { id: 'p' }, data: d }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, t: string) { const data: any = { status: 's' }; Reflect.set(data, 'toolName', t); await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); }`).length).toBe(1);
      expect(unchecked(`async function go(p: any, r: string) { const plans: any[] = []; plans[0] = { steps: { create: [{ toolName: r }] } }; await p.client.business.update({ where: { id: 'b' }, data: { aiPlans: { create: plans } } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-28] FALSE POSITIVE: a variable handed to another function only after the write is not unknown for that write', () => {
      expect(plant(`class S { async go(b: string) { const data = { businessId: b, objective: 'x' }; await this.prisma.client.aiPlan.create({ data }); this.audit.record(data); } }`)).toEqual([]);
      expect(plant(`class S { async go() { const data = { status: 'done' }; await this.prisma.client.aiPlanStep.update({ where: { id: 'x' }, data }); this.events.emit('x', data); } }`)).toEqual([]);
    });

    it('[K7-NC-29] a variable handed over inside an object or array literal, to a constructor, or to push/get/has on any receiver, is unknown', () => {
      for (const src of [
        `class S { async go(tx: any) { const data: any = { objective: 'o' }; this.enrich({ plan: data }); await tx.aiPlan.create({ data }); } }`,
        `class S { async go(tx: any) { const data: any = { objective: 'o' }; this.enrich([data]); await tx.aiPlan.create({ data }); } }`,
        `class S { async go(tx: any) { const data: any = { objective: 'o' }; new Enricher(data); await tx.aiPlan.create({ data }); } }`,
        `class S { async go(tx: any) { const data: any = { objective: 'o' }; this.queue.push(data); await tx.aiPlan.create({ data }); } }`,
      ]) {
        expect(unchecked(src).map((w) => w.model), src).toEqual(['AiPlanStep']);
      }
    });

    it('[K7-NC-30] a mutation made in a named function nested in the writer counts', () => {
      expect(unchecked(`class S { async go(tx: any) {
        const data: any = { objective: 'o' };
        const add = () => { data.steps = { create: [{ toolName: 'draft_campaign_bundle' }] }; };
        add();
        await tx.aiPlan.create({ data });
      } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-31] a delegate taken by destructuring a parameter, or by nested destructuring, is followed', () => {
      for (const src of [
        `class S { async go() { await this.prisma.client.$transaction(async ({ aiPlanStep }: any) => aiPlanStep.create({ data: { toolName: 'x' } })); } }`,
        `class S { async go() { await this.prisma.client.$transaction(async ({ aiPlan }: any) => aiPlan.create({ data: { steps: { create: [{ toolName: 'x' }] } } })); } }`,
        `async function go({ keyActionProposal }: any) { await keyActionProposal.create({ data: { toolName: 'x' } }); }`,
        `class S { async go() { const { client: { aiApprovalItem } } = this.prisma; await aiApprovalItem.create({ data: { toolName: 'x' } }); } }`,
      ]) {
        expect(unchecked(src).length, src).toBe(1);
      }
    });

    it('[K7-NC-32] a logical or compound assignment (??=, ||=, &&=) is followed like =', () => {
      expect(unchecked(`async function go(p: any, rows: string[]) { const data: any = { objective: 'o' }; data.steps ??= { create: rows.map((r) => ({ toolName: r })) }; await p.client.aiPlan.create({ data }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`async function go(p: any, t: string) { const data: any = { status: 's' }; data.toolName ??= t; await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); }`).length).toBe(1);
      expect(unchecked(`async function go(p: any, t: string) { const data: any = { status: 's' }; data['toolName'] ||= t; await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); }`).length).toBe(1);
      expect(unchecked(`async function go(p: any, t: string) { let data: any = null; data ||= { toolName: t }; await p.client.aiPlanStep.update({ where: { id: 'x' }, data }); }`).length).toBe(1);
    });

    it('[K7-NC-33] a delegate alias name reused in the same file for another model does not hide the KEY writer', () => {
      expect(unchecked(`class S {
        async a(tx: any) { const repo = tx.aiPlanStep; await repo.create({ data: { toolName: 'x' } }); }
        async b(tx: any) { const repo = tx.contact; await repo.create({ data: { firstName: 'y' } }); }
      }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`class S { private steps = this.prisma.client.aiPlanStep; async go() { await this.steps.create({ data: { toolName: 'x' } }); } }
        class T { private steps = this.prisma.client.contact; async go() { await this.steps.create({ data: {} }); } }`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-34] a delegate variable reassigned in the same function to a KEY delegate is followed', () => {
      expect(unchecked(`async function go(tx: any) { let d = tx.booking; d = tx.aiPlanStep; await d.create({ data: { toolName: 't' } }); }`).map((w) => w.model)).toEqual(['AiPlanStep']);
      expect(unchecked(`const go = async (tx: any) => { let d = tx.booking; d = tx.aiPlanStep; await d.create({ data: { toolName: 't' } }); };`).map((w) => w.model)).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-10] FALSE POSITIVE: approvalRequest.create({ steps: { create } }) holds approval stages, not KEY tools', () => {
      expect(plant(`async function go(p: any) { await p.client.approvalRequest.create({ data: { steps: { create: [{ order: 1 }] } } }); }`)).toEqual([]);
    });

    it('[K7-NC-35] FU-GUARD-CENSUS-BACKSTOP: a write method destructured or aliased off a KEY delegate is flagged', () => {
      for (const src of [
        `async function go(tx: any) { const { create } = tx.aiPlanStep; await create({ data: { toolName: 't' } }); }`,
        `async function go(p: any) { const { create: add } = p.client.aiApprovalItem; await add({ data: { toolName: 't' } }); }`,
        `async function go(tx: any) { const fn = tx.keyActionProposal.create; await fn({ data: { toolName: 't' } }); }`,
        `async function go(tx: any, args: any) { const { update } = tx.aiPlanStep; await update(args); }`,
      ]) {
        expect(unchecked(src).length, src).toBe(1);
      }
    });

    it('[K7-NC-36] FU-GUARD-CENSUS-BACKSTOP: .bind/.call/.apply on a KEY delegate write method is flagged', () => {
      for (const src of [
        `async function go(tx: any) { const fn = tx.aiPlanStep.create.bind(tx.aiPlanStep); await fn({ data: { toolName: 't' } }); }`,
        `async function go(tx: any) { await tx.aiPlanStep.create.call(tx.aiPlanStep, { data: { toolName: 't' } }); }`,
        `async function go(tx: any, args: any) { await tx.aiApprovalItem.update.apply(tx.aiApprovalItem, [args]); }`,
      ]) {
        expect(unchecked(src).length, src).toBe(1);
      }
    });

    it('[K7-NC-37] FU-GUARD-CENSUS-BACKSTOP: a KEY delegate passed as an argument or received via a delegate-typed parameter is flagged', () => {
      expect(
        unchecked(`class S {
          async save(del: any) { await del.create({ data: { toolName: 't' } }); }
          async go(tx: any) { await this.save(tx.aiPlanStep); }
        }`).map((w) => w.model),
      ).toEqual(['AiPlanStep']);
      expect(
        unchecked(`async function go(tx: any) { await externalWrite(tx.aiApprovalItem, { data: { toolName: 't' } }); }`).map((w) => w.model),
      ).toEqual(['AiApprovalItem']);
      expect(
        unchecked(`async function go(tx: any) { await externalWrite({ delegate: tx.keyActionProposal }); }`).map((w) => w.model),
      ).toEqual(['KeyActionProposal']);
      expect(
        unchecked(`async function save(del: Prisma.AiPlanStepDelegate) { await del.create({ data: { toolName: 't' } }); }`).map((w) => w.model),
      ).toEqual(['AiPlanStep']);
    });

    it('[K7-NC-38] FALSE POSITIVE: non-KEY delegate arguments, read-only destructured methods, and read-only same-file helpers are not flagged', () => {
      expect(plant(`async function go(p: any) { await upsertFor(p.client.contact); }`)).toEqual([]);
      expect(plant(`async function go(tx: any) { const { findMany } = tx.aiPlanStep; await findMany({ where: {} }); }`)).toEqual([]);
      expect(
        plant(`class S {
          async countRows(del: any) { return del.count({ where: {} }); }
          async go(tx: any) { return this.countRows(tx.aiPlanStep); }
        }`),
      ).toEqual([]);
    });
  });
});
