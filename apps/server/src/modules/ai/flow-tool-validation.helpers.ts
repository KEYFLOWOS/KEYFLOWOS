/**
 * D04 — Extracted Flow Tool Validation & Coercion Helpers (from FlowOrchestratorService).
 *
 * Pure deterministic JSON-schema validation, portal access allowlist redaction,
 * and typed argument guards (dates, enums, string arrays, report periods, accounting basis).
 */
import { BadRequestException } from '@nestjs/common';
import { getToolByName } from './flow-tool-registry';

export interface ToolJsonPropertySchema {
  type?: string;
  enum?: readonly string[];
  properties?: Record<string, ToolJsonPropertySchema>;
  required?: string[];
  items?: ToolJsonPropertySchema;
}

export function redactPortalAccessRow(row: Record<string, unknown>) {
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(String(row.expiresAt));
  const live = row.enabled === true && expiresAt.getTime() > Date.now();
  return {
    id: row.id,
    contactId: row.contactId,
    enabled: row.enabled,
    settings: row.settings,
    expiresAt: row.expiresAt,
    lastAccessedAt: row.lastAccessedAt ?? null,
    accessCount: row.accessCount ?? 0,
    hasLiveLink: live,
    createdAt: row.createdAt,
  };
}

export function parsePortalSettingsArgs(args: Record<string, unknown>): Record<string, boolean> {
  const settings: Record<string, boolean> = {};
  for (const key of ['invoices', 'projects', 'bookings', 'documents']) {
    const value = args[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      throw new Error(`${key} must be true or false — got ${JSON.stringify(value)}`);
    }
    settings[key] = value;
  }
  return settings;
}

export function requireIsoDateArg(raw: unknown, field: string): Date {
  const date = new Date(String(raw));
  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `${field} is not a date I can read: ${JSON.stringify(raw)}. Use an ISO date like 2026-01-01.`,
    );
  }
  return date;
}

export function requireEnumArg(value: unknown, allowed: readonly string[], field: string): string {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new Error(
      `${field} must be one of ${allowed.join(', ')} — got ${JSON.stringify(value)}`,
    );
  }
  return value;
}

export function requireStringArrayArg(raw: unknown, field: string): string[] {
  if (!Array.isArray(raw) || raw.some((t) => typeof t !== 'string')) {
    throw new Error(
      `${field} must be an array of strings — got ${JSON.stringify(raw)}`,
    );
  }
  return raw as string[];
}

export function parseReportDateRange(rawFrom: unknown, rawTo: unknown): { from: Date; to: Date } {
  const from = new Date(String(rawFrom));
  const to = new Date(String(rawTo));

  if (Number.isNaN(from.getTime())) {
    throw new Error(
      `'from' is not a date I can read: ${JSON.stringify(rawFrom)}. Use an ISO date like 2026-01-01.`,
    );
  }
  if (Number.isNaN(to.getTime())) {
    throw new Error(
      `'to' is not a date I can read: ${JSON.stringify(rawTo)}. Use an ISO date like 2026-03-31.`,
    );
  }
  if (from > to) {
    throw new Error(
      `The period runs backwards: 'from' (${from.toISOString()}) is after 'to' (${to.toISOString()}). ` +
        'That would report zero for everything.',
    );
  }
  return { from, to };
}

export function parseAccountingBasis(raw: unknown): 'accrual' | 'cash' {
  const basis = String(raw ?? 'accrual').toLowerCase();
  if (basis !== 'accrual' && basis !== 'cash') {
    throw new Error(`basis must be 'accrual' or 'cash' — got ${JSON.stringify(raw)}`);
  }
  return basis;
}

export function validateFlowToolObjectSchema(
  toolName: string,
  obj: unknown,
  schema: {
    properties?: Record<string, ToolJsonPropertySchema>;
    required?: string[];
  },
  pathPrefix: string,
  allowedExtras: Set<string> | null,
): void {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new BadRequestException(
      pathPrefix
        ? `Field "${pathPrefix}" for ${toolName} must be an object`
        : `Arguments for ${toolName} must be an object`,
    );
  }

  const record = obj as Record<string, unknown>;
  const declaredProps = schema.properties;
  const hasDeclaredProps =
    !!declaredProps && typeof declaredProps === 'object' && !Array.isArray(declaredProps);
  if (!hasDeclaredProps) {
    return;
  }

  const requiredList = Array.isArray(schema.required) ? schema.required : [];
  const requiredSet = new Set(requiredList);
  const formatField = (key: string) => (pathPrefix ? `${pathPrefix}.${key}` : key);

  // Pass 1 (read-only): reject every undeclared key BEFORE mutating `record`
  for (const key of Object.keys(record)) {
    if (!Object.prototype.hasOwnProperty.call(declaredProps, key)) {
      if (allowedExtras?.has(key)) continue;
      throw new BadRequestException(`Field "${formatField(key)}" is not a parameter of ${toolName}`);
    }
  }

  // Pass 2: strip shrink-only exempt extra keys and strict-mode nulls on optional declared parameters
  for (const key of Object.keys(record)) {
    if (!Object.prototype.hasOwnProperty.call(declaredProps, key)) {
      if (allowedExtras?.has(key)) {
        delete record[key];
      }
      continue;
    }
    if (record[key] === null && !requiredSet.has(key)) {
      delete record[key];
    }
  }

  const missing = requiredList.filter(
    (field) => record[field] === undefined || record[field] === null || record[field] === '',
  );
  if (missing.length > 0) {
    const formattedMissing = missing.map((field) => formatField(field));
    throw new BadRequestException(`Missing required fields for ${toolName}: ${formattedMissing.join(', ')}`);
  }

  for (const [key, value] of Object.entries(record)) {
    if (!Object.prototype.hasOwnProperty.call(declaredProps, key)) continue;
    const propSchema = declaredProps[key];
    if (!propSchema || value === undefined) continue;
    const fieldPath = formatField(key);

    if (propSchema.type === 'string' && typeof value !== 'string') {
      throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be a string`);
    }
    if (propSchema.type === 'number') {
      const num = typeof value === 'number' ? value : Number(value);
      if (
        typeof value === 'boolean' ||
        (typeof value === 'string' && value.trim() === '') ||
        !Number.isFinite(num)
      ) {
        throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be a number`);
      }
      record[key] = num;
    }
    if (propSchema.type === 'integer') {
      const num = typeof value === 'number' ? value : Number(value);
      if (typeof value === 'boolean' || (typeof value === 'string' && value.trim() === '') || !Number.isInteger(num)) {
        throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be a whole number`);
      }
      record[key] = num;
    }
    if (propSchema.type === 'boolean' && typeof value !== 'boolean') {
      if (value === 'true') record[key] = true;
      else if (value === 'false') record[key] = false;
      else throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be a boolean`);
    }
    if (propSchema.type === 'object') {
      validateFlowToolObjectSchema(toolName, value, propSchema, fieldPath, null);
    }
    if (propSchema.type === 'array') {
      if (!Array.isArray(value)) {
        throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be an array`);
      }
      const itemSchema = propSchema.items;
      const itemType = itemSchema?.type;
      if (itemType === 'string' || itemType === 'number' || itemType === 'integer' || itemType === 'boolean') {
        for (let i = 0; i < value.length; i++) {
          const item = value[i];
          if (itemType === 'string' && typeof item !== 'string') {
            throw new BadRequestException(`Field "${fieldPath}[${i}]" for ${toolName} must be a string`);
          }
          if (itemType === 'number' && (typeof item !== 'number' || !Number.isFinite(item))) {
            throw new BadRequestException(`Field "${fieldPath}[${i}]" for ${toolName} must be a number`);
          }
          if (itemType === 'integer' && (typeof item !== 'number' || !Number.isInteger(item))) {
            throw new BadRequestException(`Field "${fieldPath}[${i}]" for ${toolName} must be a whole number`);
          }
          if (itemType === 'boolean' && typeof item !== 'boolean') {
            throw new BadRequestException(`Field "${fieldPath}[${i}]" for ${toolName} must be a boolean`);
          }
        }
      } else if (itemType === 'object' && itemSchema) {
        for (let i = 0; i < value.length; i++) {
          validateFlowToolObjectSchema(toolName, value[i], itemSchema, `${fieldPath}[${i}]`, null);
        }
      }
    }
    if (propSchema.enum && typeof value === 'string' && !propSchema.enum.includes(value)) {
      throw new BadRequestException(`Field "${fieldPath}" for ${toolName} must be one of: ${propSchema.enum.join(', ')}`);
    }
  }
}

export function validateFlowToolInput(
  toolName: string,
  args: Record<string, unknown>,
  options?: { allowExtraKeys?: readonly string[] },
): void {
  const tool = getToolByName(toolName);
  if (!tool) return;
  const allowedExtras = options?.allowExtraKeys ? new Set(options.allowExtraKeys) : null;
  validateFlowToolObjectSchema(
    toolName,
    args,
    tool.parameters as { properties?: Record<string, ToolJsonPropertySchema>; required?: string[] },
    '',
    allowedExtras,
  );
}
