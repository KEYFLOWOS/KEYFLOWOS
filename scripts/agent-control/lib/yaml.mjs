/**
 * Minimal YAML subset codec for KEYFLOWOS agent-control artifacts.
 *
 * Deliberately dependency-free: the control-plane scripts must run on a bare
 * `node` in any GitHub runner or developer shell without a pnpm install, and
 * the repository declares no YAML dependency at the root.
 *
 * Supported subset (this is the whole contract — anything else throws):
 *   - block mappings with 2-space nesting
 *   - block sequences of scalars and of mappings
 *   - inline flow sequences: [a, b, c]
 *   - folded (>) and literal (|) block scalars
 *   - scalars: null/~/empty, true/false, integers, floats, quoted and plain strings
 *   - '#' comments on their own line or after a value
 *
 * Not supported, by design: anchors, aliases, tags, multi-document streams,
 * complex keys, flow mappings. These throw rather than parse to something
 * plausible-but-wrong, because this codec parses admission evidence.
 */

const INDENT = '  ';

// ---------------------------------------------------------------- parsing

function isYamlWhite(ch) {
  return ch === ' ' || ch === '\t';
}

function yamlTrim(str) {
  return str.replace(/^[ \t]+|[ \t]+$/g, '');
}

// Exported so the issue #80 envelope parser (lib/control-envelope.mjs) reads
// inline comments and quoting exactly as this codec does.
export function stripComment(text, { strictPlainComments = false, inPlainScalar = false } = {}) {
  // Only strip a '#' that starts a token (preceded by YAML 1.2 horizontal
  // whitespace: space or tab), so URLs and SHAs survive.
  // In strictPlainComments mode (YAML 1.2 §7.3.3), quotes only start a quoted
  // token at the start of the scalar or at element start inside a [...] flow
  // sequence — quotes mid-plain-scalar (or on continuation lines of a plain
  // scalar) are literal and never suppress '#'.
  let quote = null;
  let inFlowSeq = false;
  let allowQuoteHere = !inPlainScalar;
  let seenNonWhite = Boolean(inPlainScalar);

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (quote === '"' && ch === '\\') i += 1;
      else if (quote === "'" && ch === "'" && text[i + 1] === "'") i += 1;
      else if (ch === quote) quote = null;
      continue;
    }

    if (strictPlainComments) {
      if (isYamlWhite(ch)) continue;
      if (!seenNonWhite) {
        seenNonWhite = true;
        if (ch === '[') {
          inFlowSeq = true;
          allowQuoteHere = true;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          allowQuoteHere = false;
          continue;
        }
        allowQuoteHere = false;
      } else if (inFlowSeq) {
        if (ch === ']') {
          inFlowSeq = false;
          allowQuoteHere = false;
          continue;
        }
        if (ch === ',') {
          allowQuoteHere = true;
          continue;
        }
        if (allowQuoteHere && (ch === '"' || ch === "'")) {
          quote = ch;
          allowQuoteHere = false;
          continue;
        }
        allowQuoteHere = false;
      }
      if (ch === '#' && (i === 0 || isYamlWhite(text[i - 1]))) return text.slice(0, i);
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#' && (i === 0 || isYamlWhite(text[i - 1]))) return text.slice(0, i);
  }
  return text;
}

function stripCommentWithFlag(text, opts) {
  const stripped = stripComment(text, opts);
  return [stripped, stripped.length !== text.length];
}

function decodeDoubleQuoted(inner) {
  let out = '';
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    if (i + 1 >= inner.length) {
      throw new Error('yaml: truncated escape sequence in double-quoted scalar');
    }
    const esc = inner[++i];
    switch (esc) {
      case '0': out += '\0'; break;
      case 'a': out += '\x07'; break;
      case 'b': out += '\b'; break;
      case 't':
      case '\t': out += '\t'; break;
      case 'n': out += '\n'; break;
      case 'v': out += '\v'; break;
      case 'f': out += '\f'; break;
      case 'r': out += '\r'; break;
      case 'e': out += '\x1b'; break;
      case ' ': out += ' '; break;
      case '"': out += '"'; break;
      case '/': out += '/'; break;
      case '\\': out += '\\'; break;
      case 'N': out += '\u0085'; break;
      case '_': out += '\u00a0'; break;
      case 'L': out += '\u2028'; break;
      case 'P': out += '\u2029'; break;
      case 'x': {
        const hex = inner.slice(i + 1, i + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
          throw new Error('yaml: invalid \\x escape sequence in double-quoted scalar');
        }
        out += String.fromCharCode(parseInt(hex, 16));
        i += 2;
        break;
      }
      case 'u': {
        const hex = inner.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw new Error('yaml: invalid \\u escape sequence in double-quoted scalar');
        }
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
        break;
      }
      case 'U': {
        const hex = inner.slice(i + 1, i + 9);
        if (!/^[0-9a-fA-F]{8}$/.test(hex)) {
          throw new Error('yaml: invalid \\U escape sequence in double-quoted scalar');
        }
        const cp = parseInt(hex, 16);
        if (cp > 0x10ffff) {
          throw new Error(`yaml: \\U code point out of Unicode range: ${hex}`);
        }
        out += String.fromCodePoint(cp);
        i += 8;
        break;
      }
      default:
        throw new Error(`yaml: unrecognized escape sequence \\${esc} in double-quoted scalar`);
    }
  }
  return out;
}

export function parseScalar(raw, opts = {}) {
  const text = yamlTrim(stripComment(raw, opts));
  if (text === '' || text === '~' || text === 'null') return null;
  if (text === 'true') return true;
  if (text === 'false') return false;
  // Double-quoted scalars process escapes; single-quoted ones are literal
  // except for a doubled ''. Stripping the quotes without decoding would leave
  // a literal backslash in the value, which silently corrupts anything matched
  // against real file text.
  if (text.startsWith('"')) {
    if (text.length < 2) throw new Error(`yaml: unterminated double-quoted scalar: ${text}`);
    let closedAt = -1;
    for (let i = 1; i < text.length; i += 1) {
      if (text[i] === '\\') {
        i += 1;
        continue;
      }
      if (text[i] === '"') {
        closedAt = i;
        break;
      }
    }
    if (closedAt !== text.length - 1) {
      throw new Error(`yaml: invalid or unterminated double-quoted scalar: ${text}`);
    }
    return decodeDoubleQuoted(text.slice(1, -1));
  }
  if (text.startsWith("'")) {
    if (text.length < 2) throw new Error(`yaml: unterminated single-quoted scalar: ${text}`);
    let closedAt = -1;
    for (let i = 1; i < text.length; i += 1) {
      if (text[i] === "'") {
        if (text[i + 1] === "'") {
          i += 1;
          continue;
        }
        closedAt = i;
        break;
      }
    }
    if (closedAt !== text.length - 1) {
      throw new Error(`yaml: invalid or unterminated single-quoted scalar: ${text}`);
    }
    return text.slice(1, -1).replace(/''/g, "'");
  }
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) throw new Error(`yaml: unterminated flow sequence: ${text}`);
    const inner = yamlTrim(text.slice(1, -1));
    if (inner === '') return [];
    return inner.split(',').map((part) => parseScalar(part, opts));
  }
  // Only the empty flow mapping is supported, because the serializer emits it
  // to distinguish "an empty map" from "null". A populated one still throws.
  if (text === '{}') return {};
  if (text.startsWith('{')) throw new Error(`yaml: non-empty flow mappings are not supported: ${text}`);
  if (text.startsWith('&') || text.startsWith('*') || text.startsWith('!')) {
    throw new Error(`yaml: anchors/aliases/tags are not supported: ${text}`);
  }
  if (/^-?\d+$/.test(text)) return Number(text);
  if (/^-?\d*\.\d+$/.test(text)) return Number(text);
  return text;
}

function indentOf(line) {
  return line.length - line.replace(/^ +/, '').length;
}

function isBlank(line) {
  const t = yamlTrim(line);
  return t === '' || t.startsWith('#');
}

/** Consume a `>`/`|` block scalar starting after the marker line at `start`. */
function readBlockScalar(lines, start, parentIndent, style, chomp = '', hasTrailingNewline = true) {
  const collected = [];
  let i = start;
  let bodyIndent = null;
  let maxLeadingSpaceLen = 0;
  let maxLeadingSpaceLine = -1;
  while (i < lines.length) {
    const line = lines[i];
    if (yamlTrim(line) === '') {
      if (bodyIndent === null) {
        if (line.length > maxLeadingSpaceLen) {
          maxLeadingSpaceLen = line.length;
          maxLeadingSpaceLine = i;
        }
        collected.push('');
      } else if (line.length <= bodyIndent) {
        collected.push('');
      } else {
        // YAML 1.2 §8.1.3: an all-space line longer than bodyIndent is a
        // more-indented content line, not an empty line.
        collected.push(line.slice(bodyIndent));
      }
      i += 1;
      continue;
    }
    const ind = indentOf(line);
    if (ind <= parentIndent) break;
    if (bodyIndent === null) {
      if (maxLeadingSpaceLen > ind) {
        throw new Error(
          `yaml: leading all-space line (${maxLeadingSpaceLen} spaces) exceeds block indent (${ind}) at line ${maxLeadingSpaceLine + 1}`,
        );
      }
      bodyIndent = ind;
    }
    if (ind < bodyIndent) {
      throw new Error(`yaml: block scalar line indented less than block indent at line ${i + 1}`);
    }
    collected.push(line.slice(bodyIndent));
    i += 1;
  }

  let trailingBlanks = 0;
  while (collected.length && collected[collected.length - 1] === '') {
    collected.pop();
    trailingBlanks += 1;
  }

  const endedWithNewline = i < lines.length || hasTrailingNewline;
  const suffix =
    chomp === '+'
      ? collected.length === 0
        ? endedWithNewline
          ? '\n'.repeat(trailingBlanks)
          : '\n'.repeat(Math.max(0, trailingBlanks - 1))
        : endedWithNewline
          ? '\n'.repeat(1 + trailingBlanks)
          : '\n'.repeat(trailingBlanks)
      : '';

  if (style === '|') return [collected.join('\n') + suffix, i];

  // YAML 1.2 §8.1.3 folded scalar:
  // - More-indented lines (starting with space/tab after stripping bodyIndent)
  //   keep their leading spaces and never fold: newlines before and after them
  //   are preserved (`blankCount + 1`).
  // - Two consecutive normal-indented lines fold into a single space when
  //   `blankCount === 0`, or `'\n'.repeat(blankCount)` when separated by blank lines.
  let out = '';
  let prevWasMoreIndented = null;
  let blankCount = 0;
  for (const line of collected) {
    if (line === '') {
      blankCount += 1;
      continue;
    }
    const isMoreIndented = line.startsWith(' ') || line.startsWith('\t');
    if (prevWasMoreIndented === null) {
      if (blankCount > 0) out += '\n'.repeat(blankCount);
    } else if (prevWasMoreIndented || isMoreIndented) {
      out += '\n'.repeat(blankCount + 1);
    } else if (blankCount === 0) {
      out += ' ';
    } else {
      out += '\n'.repeat(blankCount);
    }
    out += line;
    prevWasMoreIndented = isMoreIndented;
    blankCount = 0;
  }
  return [out + suffix, i];
}

/**
 * Absorb continuation lines of a multi-line plain scalar.
 *
 * YAML folds a plain scalar that continues on more-indented lines:
 *   - whether the gate applies to chore/*,
 *     which today keys on impl/*
 * The real control artifacts use this, so it is part of the supported subset.
 * A continuation is any deeper line that is not a new list item and not a key.
 * An inline `#` comment terminates the plain scalar immediately.
 */
function absorbContinuation(lines, start, indent, initial, opts = {}) {
  const parts = [initial];
  let i = start;
  const contOpts =
    opts.strictPlainComments && !initial.startsWith('[')
      ? { ...opts, inPlainScalar: true }
      : opts;
  while (i < lines.length) {
    const line = lines[i];
    const trimmedLine = yamlTrim(line);
    if (trimmedLine === '') break;
    if (trimmedLine.startsWith('#')) break;
    const ind = indentOf(line);
    if (ind <= indent) break;
    const body = line.slice(ind);
    if (body.startsWith('- ')) break;
    if (matchKey(body, opts)) break;
    const [stripped, hadComment] = stripCommentWithFlag(body, contOpts);
    parts.push(yamlTrim(stripped));
    i += 1;
    if (hadComment) break;
  }
  return [parts.join(' '), i];
}

function parseNode(lines, start, indent, hasTrailingNewline = true, opts = {}) {
  let i = start;
  while (i < lines.length && isBlank(lines[i])) i += 1;
  if (i >= lines.length) return [null, i];

  const ind = indentOf(lines[i]);
  if (ind < indent) return [null, i];

  const rest = lines[i].slice(ind);
  const isSequence = rest.startsWith('- ') || yamlTrim(rest) === '-';
  return isSequence
    ? parseSequence(lines, i, ind, hasTrailingNewline, opts)
    : parseMapping(lines, i, ind, hasTrailingNewline, opts);
}

function parseSequence(lines, start, indent, hasTrailingNewline = true, opts = {}) {
  const out = [];
  let i = start;
  while (i < lines.length) {
    if (isBlank(lines[i])) {
      i += 1;
      continue;
    }
    const ind = indentOf(lines[i]);
    if (ind < indent) break;
    const body = lines[i].slice(ind);
    if (!body.startsWith('- ') && yamlTrim(body) !== '-') break;
    if (ind > indent) throw new Error(`yaml: unexpected indent in sequence at line ${i + 1}`);

    const rest = yamlTrim(body) === '-' ? '' : yamlTrim(body.slice(2));
    i += 1;

    if (rest === '') {
      const [value, next] = parseNode(lines, i, indent + 1, hasTrailingNewline, opts);
      out.push(value);
      i = next;
      continue;
    }

    // "- >" / "- |" open a block scalar as the sequence item itself.
    const [seqRaw, seqHadComment] = stripCommentWithFlag(rest, opts);
    const seqHeader = yamlTrim(seqRaw);
    if (
      seqHeader === '>' ||
      seqHeader === '|' ||
      seqHeader === '>-' ||
      seqHeader === '|-' ||
      seqHeader === '>+' ||
      seqHeader === '|+'
    ) {
      const [value, next] = readBlockScalar(
        lines,
        i,
        indent,
        seqHeader[0],
        seqHeader[1] ?? '',
        hasTrailingNewline,
      );
      out.push(value);
      i = next;
      continue;
    }

    // "- key: value" opens a mapping whose first key sits at indent + 2.
    const kv = matchKey(rest, opts);
    if (kv) {
      const itemLines = [' '.repeat(indent + 2) + rest, ...lines.slice(i)];
      const [value, consumed] = parseMapping(itemLines, 0, indent + 2, hasTrailingNewline, opts);
      out.push(value);
      i += consumed - 1;
      continue;
    }

    if (seqHeader.startsWith('"') || seqHeader.startsWith("'")) {
      out.push(parseScalar(seqHeader, opts));
      continue;
    }

    if (seqHadComment) {
      out.push(parseScalar(seqHeader, opts));
      continue;
    }

    const [folded, next] = absorbContinuation(lines, i, indent, seqHeader, opts);
    i = next;
    out.push(parseScalar(folded, opts));
  }
  return [out, i];
}

function matchKey(text, opts = {}) {
  // A quoted key ends at its closing quote, not at an escaped one, so a key
  // holding a quote or a colon reads back whole. A plain key never starts with
  // a quote, so a quoted scalar holding ": " is a value, not a key
  // (CORRECTION-010 C10-F1).
  const m = text.match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|(?!["'])[^:#]+?):([ \t]|$)/);
  if (!m) return null;
  const key = parseScalar(m[1], opts);
  return { key: String(key), rest: yamlTrim(text.slice(m[0].length - (m[2] === '' ? 0 : m[2].length))) };
}

/** Define `key` as an own data property, so `__proto__` is a key like any other. */
function setOwn(out, key, value, { rejectDuplicateKeys = true } = {}) {
  if (rejectDuplicateKeys && Object.prototype.hasOwnProperty.call(out, key)) {
    throw new Error(`yaml: duplicate mapping key ${JSON.stringify(key)}`);
  }
  Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
}

function parseMapping(lines, start, indent, hasTrailingNewline = true, opts = {}) {
  const out = {};
  let i = start;
  while (i < lines.length) {
    if (isBlank(lines[i])) {
      i += 1;
      continue;
    }
    const ind = indentOf(lines[i]);
    if (ind < indent) break;
    if (ind > indent) throw new Error(`yaml: unexpected indent at line ${i + 1}: ${lines[i]}`);

    const body = lines[i].slice(ind);
    if (body.startsWith('- ')) break;

    const kv = matchKey(body, opts);
    if (!kv) throw new Error(`yaml: cannot parse mapping entry at line ${i + 1}: ${lines[i]}`);

    const [rawValue, hadComment] = stripCommentWithFlag(kv.rest, opts);
    const valueText = yamlTrim(rawValue);
    i += 1;

    if (
      valueText === '>' ||
      valueText === '|' ||
      valueText === '>-' ||
      valueText === '|-' ||
      valueText === '>+' ||
      valueText === '|+'
    ) {
      const [value, next] = readBlockScalar(
        lines,
        i,
        ind,
        valueText[0],
        valueText[1] ?? '',
        hasTrailingNewline,
      );
      setOwn(out, kv.key, value, opts);
      i = next;
      continue;
    }

    if (valueText === '') {
      const [value, next] = parseNode(lines, i, ind + 1, hasTrailingNewline, opts);
      setOwn(out, kv.key, value, opts);
      i = next;
      continue;
    }

    if (valueText.startsWith('"') || valueText.startsWith("'") || hadComment) {
      setOwn(out, kv.key, parseScalar(valueText, opts), opts);
      continue;
    }

    const [folded, next] = absorbContinuation(lines, i, ind, valueText, opts);
    i = next;
    setOwn(out, kv.key, parseScalar(folded, opts), opts);
  }
  return [out, i];
}

export function parseYaml(text, options = {}) {
  if (typeof text !== 'string') throw new TypeError('parseYaml expects a string');
  if (text.includes('\uFEFF')) {
    throw new Error('yaml: BOM characters are not permitted');
  }
  if (/\r(?!\n)/.test(text)) {
    throw new Error('yaml: bare CR line endings are not permitted');
  }
  if (/[\u0085\u2028\u2029]/.test(text)) {
    throw new Error('yaml: Unicode line-break characters (NEL/LS/PS) are not permitted');
  }
  const opts = {
    strictPlainComments: Boolean(options?.strictPlainComments ?? options?.strict ?? false),
    rejectDuplicateKeys: options?.rejectDuplicateKeys ?? true,
  };
  const hasTrailingNewline = /\r?\n$/.test(text);
  const lines = hasTrailingNewline ? text.replace(/\r?\n$/, '').split(/\r?\n/) : text.split(/\r?\n/);
  if (lines.some((l) => l.includes('\t'))) throw new Error('yaml: tabs are not permitted for indentation');
  const [value, next] = parseNode(lines, 0, 0, hasTrailingNewline, opts);
  let idx = next;
  while (idx < lines.length && isBlank(lines[idx])) idx += 1;
  if (idx < lines.length) {
    throw new Error(`yaml: unexpected trailing content at line ${idx + 1}: ${lines[idx]}`);
  }
  return value === null ? {} : value;
}

// ------------------------------------------------------------ serializing

const PLAIN_SAFE = /^[A-Za-z0-9_./:@+-][A-Za-z0-9 _./:@+-]*$/;

/**
 * A mapping key in the form the parser reads back as the same key
 * (CORRECTION-010 C10-F1, Copilot r4171689174). A hold is keyed by its packet
 * id, and a packet id is any non-blank text. A key is written plain only when
 * matchKey() returns exactly that key for it, so `:`, `a:b`, `a: b`, `- z` and
 * `1.50` are quoted, never emitted as a line that fails to parse or that
 * parses to a different key.
 */
function formatKey(key) {
  const plain = PLAIN_SAFE.test(key) && !/^\d+$/.test(key) && !key.startsWith('- ') && matchKey(`${key}:`)?.key === key;
  return plain ? key : JSON.stringify(key);
}

function formatScalar(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('yaml: cannot serialize non-finite number');
    return String(value);
  }
  const text = String(value);
  if (text === '') return '""';
  if (text.includes('\n')) return null; // caller switches to a literal block
  const reserved = ['null', 'true', 'false', '~'];
  // The parser trims a plain scalar, so one that ends in a space is quoted.
  if (reserved.includes(text) || !PLAIN_SAFE.test(text) || text.endsWith(' ') || /^-?\d+(\.\d+)?$/.test(text)) {
    return JSON.stringify(text);
  }
  return text;
}

function serialize(value, depth, lines) {
  const pad = INDENT.repeat(depth);

  if (Array.isArray(value)) {
    if (value.length === 0) {
      lines[lines.length - 1] += ' []';
      return;
    }
    for (const item of value) {
      if (item !== null && typeof item === 'object') {
        lines.push(`${pad}-`);
        const before = lines.length;
        serialize(item, depth + 1, lines);
        // Fold "-" and the first key onto one line for readability.
        if (lines.length > before) {
          lines[before - 1] = `${pad}- ${lines[before].trim()}`;
          lines.splice(before, 1);
        }
      } else {
        const scalar = formatScalar(item);
        // "- a: b" opens a mapping, so a plain item the parser would read as a key is quoted.
        const ambiguous = scalar === null || (typeof item === 'string' && !scalar.startsWith('"') && matchKey(scalar) !== null);
        lines.push(`${pad}- ${ambiguous ? JSON.stringify(String(item)) : scalar}`);
      }
    }
    return;
  }

  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    const safeKey = formatKey(key);
    if (item !== null && typeof item === 'object') {
      const empty = Array.isArray(item) ? item.length === 0 : Object.keys(item).length === 0;
      if (empty) {
        lines.push(`${safeKey ? pad + safeKey + ':' : pad}${Array.isArray(item) ? ' []' : ' {}'}`);
        continue;
      }
      lines.push(`${pad}${safeKey}:`);
      serialize(item, depth + 1, lines);
      continue;
    }
    const scalar = formatScalar(item);
    if (scalar === null) {
      lines.push(`${pad}${safeKey}: |`);
      for (const line of String(item).split('\n')) lines.push(`${pad}${INDENT}${line}`);
      continue;
    }
    lines.push(`${pad}${safeKey}: ${scalar}`);
  }
}

export function stringifyYaml(value) {
  if (value === null || typeof value !== 'object') {
    throw new TypeError('stringifyYaml expects an object or array at the document root');
  }
  const lines = [];
  serialize(value, 0, lines);
  return lines.join('\n') + '\n';
}

export default { parseYaml, stringifyYaml };
