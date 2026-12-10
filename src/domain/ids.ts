/** Random ID factory with graceful fallbacks for environments without
 * crypto.randomUUID (older browsers, non-secure contexts, test doubles). */

export interface IdSource {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

function uuidFromBytes(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  // RFC 4122 version 4 and variant bits.
  const chars = hex.split('');
  chars[12] = '4';
  const variant = Number.parseInt(chars[16] ?? '0', 16);
  chars[16] = ((variant & 0x3) | 0x8).toString(16);
  const value = chars.join('');
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(
    16,
    20
  )}-${value.slice(20, 32)}`;
}

export function createId(source: IdSource = globalThis.crypto): string {
  if (typeof source.randomUUID === 'function') {
    return source.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof source.getRandomValues === 'function') {
    source.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return uuidFromBytes(bytes);
}

/** IDs are entity-scoped opaque strings, but must be non-empty and bounded. */
export function isValidId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    value.trim() === value
  );
}

/** Current UTC timestamp in the canonical format used throughout the app. */
export function nowIso(clock: () => Date = () => new Date()): string {
  return clock().toISOString();
}
