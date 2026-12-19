import { createHash } from 'node:crypto';
import { types as utilTypes } from 'node:util';
import { Logger } from '@nestjs/common';

const canonicalLogger = new Logger('KeyCortexEthicsService');

const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const REGEXP_FLAG_GETTERS: Array<[string, ((this: RegExp) => boolean) | undefined]> = [
  ['d', Object.getOwnPropertyDescriptor(RegExp.prototype, 'hasIndices')?.get],
  ['g', Object.getOwnPropertyDescriptor(RegExp.prototype, 'global')?.get],
  ['i', Object.getOwnPropertyDescriptor(RegExp.prototype, 'ignoreCase')?.get],
  ['m', Object.getOwnPropertyDescriptor(RegExp.prototype, 'multiline')?.get],
  ['s', Object.getOwnPropertyDescriptor(RegExp.prototype, 'dotAll')?.get],
  ['u', Object.getOwnPropertyDescriptor(RegExp.prototype, 'unicode')?.get],
  ['v', Object.getOwnPropertyDescriptor(RegExp.prototype, 'unicodeSets')?.get],
  ['y', Object.getOwnPropertyDescriptor(RegExp.prototype, 'sticky')?.get],
];
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const TYPED_ARRAY_LENGTH_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'length')?.get;
const DATA_VIEW_BUFFER_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer')?.get;
const DATA_VIEW_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteOffset')?.get;
const DATA_VIEW_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const CANONICAL_INDEX_RE = /^(?:0|[1-9]\d*)$/;
const MAX_BIGINT_MAGNITUDE = 1n << 16384n; // ~4,932 decimal digits — fails fast before BigInt.toString() allocation
const MIN_BIGINT_MAGNITUDE = -MAX_BIGINT_MAGNITUDE;

/**
 * Injective, surrogate-safe tenant prefix encoding: escapes every code unit
 * outside `[A-Za-z0-9._-]` so `:` / `%` cannot collide and lone UTF-16
 * surrogates never throw `URIError`.
 */
export function encodeTenantPrefix(businessId: string): string {
  let out = '';
  for (let i = 0; i < businessId.length; i += 1) {
    const code = businessId.charCodeAt(i);
    const ch = businessId[i];
    if (
      (code >= 0x30 && code <= 0x39) || // 0-9
      (code >= 0x41 && code <= 0x5a) || // A-Z
      (code >= 0x61 && code <= 0x7a) || // a-z
      ch === '.' ||
      ch === '_' ||
      ch === '-'
    ) {
      out += ch;
    } else if (code <= 0xff) {
      out += `%${code.toString(16).toUpperCase().padStart(2, '0')}`;
    } else {
      out += `%u${code.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return out;
}

/**
 * Direct type-tagged canonical serializer with O(N) DAG/cycle reference IDs
 * and bounded depth/node/byte caps. Eliminates `__proto__` drops, sentinel-object
 * collisions, `NaN`/`Infinity`/`-0` collapses, `Map`/`Set`/`RegExp`/boxed
 * primitive/cross-realm Error collapses, sparse-array and binary DoS, detached
 * buffer crashes, null-prototype built-in traps, `toJSON` traps, and extra
 * own-property drops on built-ins.
 */
export function serializeCanonical(
  root: unknown,
  maxDepth = 32,
  maxNodes = 2000,
  maxBytes = 65_536,
): { text: string; exceeded: boolean } {
  const refs = new Map<object, number>();
  let nextRefId = 1;
  let nodes = 0;
  let bytesRead = 0;
  let exceeded = false;

  const consumeBytes = (n: number): boolean => {
    if (!Number.isFinite(n) || n < 0 || n > maxBytes - bytesRead) {
      exceeded = true;
      return false;
    }
    bytesRead += n;
    return true;
  };

  const safeObjectKeys = (obj: object): string[] | null => {
    try {
      return Object.keys(obj);
    } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      exceeded = true;
      return null;
    }
  };

  const readRegExpFlags = (re: RegExp): string => {
    let flags = '';
    for (const [flag, getter] of REGEXP_FLAG_GETTERS) {
      if (getter && getter.call(re)) {
        flags += flag;
      }
    }
    return flags;
  };

  const encodeExtraProps = (
    obj: object,
    depth: number,
    skipIndexCount?: number,
    skipKeys?: Set<string>,
  ): string => {
    if (exceeded) return '';
    const rawKeys = safeObjectKeys(obj);
    if (!rawKeys) return '+<limit>';
    const extraKeys = rawKeys.filter((k) => {
      if (skipKeys?.has(k)) return false;
      if (skipIndexCount !== undefined && CANONICAL_INDEX_RE.test(k) && Number(k) < skipIndexCount) {
        return false;
      }
      return true;
    });
    if (extraKeys.length === 0) return '';
    if (extraKeys.length > maxNodes - nodes) {
      exceeded = true;
      return '+<limit>';
    }
    extraKeys.sort();
    const pairs: string[] = [];
    for (const k of extraKeys) {
      if (exceeded) break;
      if (!consumeBytes(k.length)) return '+<limit>';
      let propVal: unknown;
      try {
        propVal = (obj as Record<string, unknown>)[k];
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return '+<limit>';
      }
      pairs.push(`${JSON.stringify(k)}=${encode(propVal, depth + 1)}`);
    }
    return `+<${pairs.join(',')}>`;
  };

  const encode = (value: unknown, depth: number): string => {
    if (exceeded) return 'limit';
    nodes += 1;
    if (nodes > maxNodes || depth > maxDepth) {
      exceeded = true;
      return 'limit';
    }
    if (value === null) return 'null';
    if (value === undefined) return 'undef';
    const t = typeof value;
    if (t === 'boolean') return value ? 'b:1' : 'b:0';
    if (t === 'number') {
      const n = value as number;
      if (Number.isNaN(n)) return 'n:NaN';
      if (n === Infinity) return 'n:Inf';
      if (n === -Infinity) return 'n:-Inf';
      if (Object.is(n, -0)) return 'n:-0';
      return `n:${n}`;
    }
    if (t === 'bigint') {
      const bi = value as bigint;
      if (bi >= MAX_BIGINT_MAGNITUDE || bi <= MIN_BIGINT_MAGNITUDE) {
        exceeded = true;
        return 'limit';
      }
      const str = bi.toString();
      if (!consumeBytes(str.length)) return 'limit';
      return `bi:${str}`;
    }
    if (t === 'string') {
      const s = value as string;
      if (!consumeBytes(s.length)) return 'limit';
      return `s:${JSON.stringify(s)}`;
    }
    if (t === 'symbol') {
      const symStr = String(value);
      if (!consumeBytes(symStr.length)) return 'limit';
      return `sym:${JSON.stringify(symStr)}`;
    }

    const obj = value as object;
    const existingRef = refs.get(obj);
    if (existingRef !== undefined) {
      return `ref:${existingRef}`;
    }
    const refId = nextRefId++;
    refs.set(obj, refId);

    if (t === 'function') {
      let encodedName: string;
      try {
        const rawName = (obj as { name?: unknown }).name;
        if (typeof rawName === 'string') {
          const label = rawName || 'anonymous';
          if (!consumeBytes(label.length)) return 'limit';
          encodedName = JSON.stringify(label);
        } else {
          encodedName = encode(rawName, depth + 1);
          if (exceeded) return 'limit';
        }
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      return `fn@${refId}(${encodedName})${encodeExtraProps(obj, depth)}`;
    }

    if (utilTypes.isDate(obj)) {
      const ms = Date.prototype.getTime.call(obj);
      const iso = Number.isNaN(ms) ? 'Invalid' : Date.prototype.toISOString.call(obj);
      return `date@${refId}:${iso}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isRegExp(obj)) {
      const source = REGEXP_SOURCE_GETTER ? REGEXP_SOURCE_GETTER.call(obj) : '';
      const flags = readRegExpFlags(obj);
      if (!consumeBytes(source.length + flags.length)) return 'limit';
      return `re@${refId}:${JSON.stringify(source)}:${flags}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isNumberObject(obj)) {
      return `boxN@${refId}:${encode(Number.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isBooleanObject(obj)) {
      return `boxB@${refId}:${encode(Boolean.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isStringObject(obj)) {
      const prim = String.prototype.valueOf.call(obj);
      // Bound boxed String length BEFORE Object.keys() enumerates prim.length index keys.
      if (prim.length > maxNodes - nodes || !consumeBytes(prim.length)) {
        exceeded = true;
        return 'limit';
      }
      if (depth + 1 > maxDepth) {
        exceeded = true;
        return 'limit';
      }
      return `boxS@${refId}:s:${JSON.stringify(prim)}${encodeExtraProps(obj, depth, prim.length)}`;
    }
    if (utilTypes.isBigIntObject(obj)) {
      return `boxBI@${refId}:${encode(BigInt.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isSymbolObject(obj)) {
      const sym = Symbol.prototype.valueOf.call(obj);
      return `boxSym@${refId}:${encode(sym, depth + 1)}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isMap(obj)) {
      // Preserve JS spec-defined insertion order so traversal-assigned refIds stay canonical.
      const entries: string[] = [];
      for (const [k, v] of Map.prototype.entries.call(obj)) {
        if (exceeded) break;
        entries.push(`${encode(k, depth + 1)}=>${encode(v, depth + 1)}`);
      }
      return `map@${refId}{${entries.join(',')}}${encodeExtraProps(obj, depth)}`;
    }
    if (utilTypes.isSet(obj)) {
      // Preserve JS spec-defined insertion order so traversal-assigned refIds stay canonical.
      const items: string[] = [];
      for (const v of Set.prototype.values.call(obj)) {
        if (exceeded) break;
        items.push(encode(v, depth + 1));
      }
      return `set@${refId}{${items.join(',')}}${encodeExtraProps(obj, depth)}`;
    }

    let isErr: boolean;
    try {
      isErr = utilTypes.isNativeError(obj) || obj instanceof Error;
    } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      exceeded = true;
      return 'limit';
    }
    if (isErr) {
      let encodedName: string;
      let encodedMsg: string;
      let causeSuffix = '';
      let errorsSuffix = '';
      const skipKeys = new Set<string>();
      try {
        const rawName = (obj as { name?: unknown }).name;
        if (typeof rawName === 'string') {
          if (!consumeBytes(rawName.length)) return 'limit';
          encodedName = JSON.stringify(rawName);
        } else if (rawName === undefined) {
          encodedName = JSON.stringify('Error');
        } else {
          encodedName = encode(rawName, depth + 1);
          if (exceeded) return 'limit';
        }

        const rawMsg = (obj as { message?: unknown }).message;
        if (typeof rawMsg === 'string') {
          if (!consumeBytes(rawMsg.length)) return 'limit';
          encodedMsg = JSON.stringify(rawMsg);
        } else if (rawMsg === undefined) {
          encodedMsg = JSON.stringify('');
        } else {
          encodedMsg = encode(rawMsg, depth + 1);
          if (exceeded) return 'limit';
        }

        if (Object.prototype.hasOwnProperty.call(obj, 'cause')) {
          skipKeys.add('cause');
          causeSuffix = `,cause=${encode((obj as { cause?: unknown }).cause, depth + 1)}`;
          if (exceeded) return 'limit';
        }
        if (Object.prototype.hasOwnProperty.call(obj, 'errors')) {
          skipKeys.add('errors');
          errorsSuffix = `,errors=${encode((obj as { errors?: unknown }).errors, depth + 1)}`;
          if (exceeded) return 'limit';
        }
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      return `err@${refId}(${encodedName},${encodedMsg}${causeSuffix}${errorsSuffix})${encodeExtraProps(obj, depth, undefined, skipKeys)}`;
    }

    if (ArrayBuffer.isView(obj)) {
      const isDataView = utilTypes.isDataView(obj);
      let isBuf = false;
      if (!isDataView) {
        try {
          isBuf = Buffer.isBuffer(obj);
        } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
      }
      const tag = isDataView
        ? 'DataView'
        : isBuf
          ? 'Buffer'
          : String(TYPED_ARRAY_TO_STRING_TAG?.call(obj) ?? 'TypedArray');
      const buf = (isDataView
        ? DATA_VIEW_BUFFER_GETTER?.call(obj)
        : TYPED_ARRAY_BUFFER_GETTER?.call(obj)) as ArrayBufferLike | undefined;
      const isDetached =
        !buf ||
        (!utilTypes.isSharedArrayBuffer(buf) && ARRAY_BUFFER_DETACHED_GETTER?.call(buf) === true);
      if (isDetached) {
        return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
      }
      let byteOffset: number;
      let byteLength: number;
      let skipIndexCount: number | undefined;
      try {
        byteOffset = Number(
          isDataView ? DATA_VIEW_BYTE_OFFSET_GETTER?.call(obj) : TYPED_ARRAY_BYTE_OFFSET_GETTER?.call(obj),
        );
        byteLength = Number(
          isDataView ? DATA_VIEW_BYTE_LENGTH_GETTER?.call(obj) : TYPED_ARRAY_BYTE_LENGTH_GETTER?.call(obj),
        );
        skipIndexCount = isDataView ? undefined : Number(TYPED_ARRAY_LENGTH_GETTER?.call(obj) ?? 0);
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
      }
      if (!consumeBytes(byteLength)) return 'limit';
      try {
        const bytes = Buffer.from(buf, byteOffset, byteLength).toString('hex');
        return `bin@${refId}:${JSON.stringify(tag)}:${bytes}${encodeExtraProps(obj, depth, skipIndexCount)}`;
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
      }
    }
    if (utilTypes.isAnyArrayBuffer(obj)) {
      const isShared = utilTypes.isSharedArrayBuffer(obj);
      const tag = isShared ? 'sab' : 'ab';
      if (!isShared && ARRAY_BUFFER_DETACHED_GETTER?.call(obj) === true) {
        return `${tag}@${refId}:detached${encodeExtraProps(obj, depth)}`;
      }
      const byteLength = Number(
        isShared
          ? SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER?.call(obj)
          : ARRAY_BUFFER_BYTE_LENGTH_GETTER?.call(obj),
      );
      if (!consumeBytes(byteLength)) return 'limit';
      try {
        // Pin byteLength so a concurrently growable SharedArrayBuffer cannot exceed the checked budget.
        const bytes = Buffer.from(obj as ArrayBuffer, 0, byteLength).toString('hex');
        return `${tag}@${refId}:${bytes}${encodeExtraProps(obj, depth)}`;
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        return `${tag}@${refId}:detached${encodeExtraProps(obj, depth)}`;
      }
    }

    let isArr: boolean;
    try {
      isArr = Array.isArray(obj);
    } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      exceeded = true;
      return 'limit';
    }
    if (isArr) {
      let len: number;
      try {
        const rawLen = (obj as unknown as { length: unknown }).length;
        if (typeof rawLen !== 'number' || !Number.isInteger(rawLen) || rawLen < 0) {
          exceeded = true;
          return 'limit';
        }
        len = rawLen;
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      if (len > maxNodes - nodes) {
        exceeded = true;
        return 'limit';
      }
      const parts: string[] = [];
      for (let i = 0; i < len; i += 1) {
        if (exceeded) break;
        let hasIndex: boolean;
        try {
          hasIndex = Object.prototype.hasOwnProperty.call(obj, i);
        } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
        if (hasIndex) {
          let elem: unknown;
          try {
            elem = (obj as unknown[])[i];
          } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
            exceeded = true;
            return 'limit';
          }
          parts.push(encode(elem, depth + 1));
        } else {
          nodes += 1;
          if (nodes > maxNodes || depth + 1 > maxDepth) {
            exceeded = true;
            break;
          }
          parts.push('hole');
        }
      }
      return `arr@${refId}[${parts.join(',')}]${encodeExtraProps(obj, depth, len)}`;
    }

    const keys = safeObjectKeys(obj);
    if (!keys) return 'limit';
    if (keys.length > maxNodes - nodes) {
      exceeded = true;
      return 'limit';
    }
    keys.sort();
    const pairs: string[] = [];
    for (const k of keys) {
      if (exceeded) break;
      if (!consumeBytes(k.length)) return 'limit';
      let propVal: unknown;
      try {
        propVal = (obj as Record<string, unknown>)[k];
      } catch (err) { canonicalLogger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      pairs.push(`${JSON.stringify(k)}=${encode(propVal, depth + 1)}`);
    }
    return `obj@${refId}{${pairs.join(',')}}`;
  };

  const text = encode(root, 0);
  return { text, exceeded };
}

export function hashEthicalAction(action: string, params: Record<string, unknown>, businessId: string): string | null {
  const serialized = serializeCanonical(params);
  if (serialized.exceeded) {
    return null;
  }
  const preimage = `b=${JSON.stringify(businessId)};a=${JSON.stringify(action)};p=${serialized.text}`;
  const digest = createHash('sha256').update(preimage).digest('hex');
  return `ethics:${encodeTenantPrefix(businessId)}:${digest}`;
}

export function variance(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const squaredDiffs = values.map((v) => (v - mean) ** 2);
  return squaredDiffs.reduce((a, b) => a + b, 0) / squaredDiffs.length;
}
