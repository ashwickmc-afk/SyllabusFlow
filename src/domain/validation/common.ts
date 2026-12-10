import type { BaseRecord, IsoTimestamp, LocalDate } from '../../types/models';
import { isValidId } from '../ids';
import { isValidIsoTimestamp, isValidLocalDate } from '../dates';

export type FieldErrors = Record<string, string[]>;
export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: FieldErrors };
export type Validator<T> = (value: unknown) => ValidationResult<T>;

export class ValidationError extends Error {
  readonly errors: FieldErrors;

  constructor(message: string, errors: FieldErrors) {
    super(message);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

export class FieldCollector {
  readonly errors: FieldErrors = {};

  add(field: string, message: string): void {
    const messages = this.errors[field] ?? [];
    messages.push(message);
    this.errors[field] = messages;
  }

  get hasErrors(): boolean {
    return Object.keys(this.errors).length > 0;
  }

  ok<T>(value: T): ValidationResult<T> {
    return { ok: true, value };
  }

  fail<T>(): ValidationResult<T> {
    return { ok: false, errors: this.errors };
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readBaseRecord(
  value: Record<string, unknown>,
  collector: FieldCollector
): BaseRecord | null {
  const id = requiredString(value, 'id', collector, { max: 200 });
  if (id !== undefined && !isValidId(id)) {
    collector.add('id', 'must be a non-empty string without leading or trailing whitespace');
  }
  const createdAt = requiredIsoTimestamp(value, 'createdAt', collector);
  const updatedAt = requiredIsoTimestamp(value, 'updatedAt', collector);

  if (id === undefined || createdAt === undefined || updatedAt === undefined) return null;
  return { id, createdAt, updatedAt };
}

interface StringOptions {
  min?: number;
  max?: number;
  allowEmpty?: boolean;
}

export function requiredString(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector,
  options: StringOptions = {}
): string | undefined {
  const value = object[field];
  const min = options.min ?? 1;
  const max = options.max ?? 10_000;

  if (value === undefined || value === null) {
    collector.add(field, 'is required');
    return undefined;
  }
  if (typeof value !== 'string') {
    collector.add(field, 'must be a string');
    return undefined;
  }
  if (!options.allowEmpty && value.trim().length === 0) {
    collector.add(field, 'must not be empty');
    return undefined;
  }
  if (value.length < min) {
    collector.add(field, `must be at least ${min} character${min === 1 ? '' : 's'}`);
  }
  if (value.length > max) {
    collector.add(field, `must be at most ${max} characters`);
  }
  return value;
}

export function optionalString(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector,
  options: StringOptions = {}
): string | undefined {
  if (object[field] === undefined) return undefined;
  if (object[field] === null) {
    collector.add(field, 'must be a string when provided');
    return undefined;
  }
  return requiredString(object, field, collector, options);
}

export function requiredEnum<T extends string>(
  object: Record<string, unknown>,
  field: string,
  allowed: readonly T[],
  collector: FieldCollector
): T | undefined {
  const value = object[field];
  if (value === undefined || value === null) {
    collector.add(field, `is required (one of: ${allowed.join(', ')})`);
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    collector.add(field, `must be one of: ${allowed.join(', ')}`);
    return undefined;
  }
  return value as T;
}

export function requiredBoolean(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): boolean | undefined {
  const value = object[field];
  if (value === undefined || value === null) {
    collector.add(field, 'is required');
    return undefined;
  }
  if (typeof value !== 'boolean') {
    collector.add(field, 'must be true or false');
    return undefined;
  }
  return value;
}

export function optionalBoolean(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): boolean | undefined {
  if (object[field] === undefined) return undefined;
  return requiredBoolean(object, field, collector);
}

export function requiredInteger(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector,
  min: number,
  max: number
): number | undefined {
  const value = object[field];
  if (value === undefined || value === null) {
    collector.add(field, 'is required');
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    collector.add(field, 'must be an integer');
    return undefined;
  }
  if (value < min || value > max) {
    collector.add(field, `must be between ${min} and ${max}`);
    return undefined;
  }
  return value;
}

export function optionalInteger(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector,
  min: number,
  max: number
): number | undefined {
  if (object[field] === undefined) return undefined;
  return requiredInteger(object, field, collector, min, max);
}

export function requiredIsoTimestamp(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): IsoTimestamp | undefined {
  const value = object[field];
  if (value === undefined || value === null) {
    collector.add(field, 'is required');
    return undefined;
  }
  if (!isValidIsoTimestamp(value)) {
    collector.add(field, 'must be a UTC ISO timestamp such as 2026-01-31T09:30:00.000Z');
    return undefined;
  }
  return value;
}

export function optionalIsoTimestamp(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): IsoTimestamp | undefined {
  if (object[field] === undefined) return undefined;
  return requiredIsoTimestamp(object, field, collector);
}

export function requiredLocalDate(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): LocalDate | undefined {
  const value = object[field];
  if (value === undefined || value === null) {
    collector.add(field, 'is required');
    return undefined;
  }
  if (!isValidLocalDate(value)) {
    collector.add(field, 'must be a valid local date in YYYY-MM-DD form');
    return undefined;
  }
  return value;
}

export function optionalLocalDate(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector
): LocalDate | undefined {
  if (object[field] === undefined) return undefined;
  return requiredLocalDate(object, field, collector);
}

export function optionalStringArray(
  object: Record<string, unknown>,
  field: string,
  collector: FieldCollector,
  minLength: number,
  maxLength: number
): string[] | undefined {
  const value = object[field];
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    collector.add(field, 'must be an array of strings');
    return undefined;
  }
  if (value.length < minLength || value.length > maxLength) {
    collector.add(field, `must contain between ${minLength} and ${maxLength} items`);
  }
  const strings: string[] = [];
  value.forEach((item, index) => {
    if (typeof item !== 'string' || item.trim().length === 0) {
      collector.add(field, `item ${index + 1} must be a non-empty string`);
    } else if (item.length > 2_000) {
      collector.add(field, `item ${index + 1} must be at most 2000 characters`);
    } else {
      strings.push(item);
    }
  });
  return strings;
}

export function hasDuplicateValues(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}
