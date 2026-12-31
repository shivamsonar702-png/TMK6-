export const QR_SLOT_SECONDS = 10;
export const QR_PAYLOAD_PREFIX = 'TMK6QR';
export const QR_PAYLOAD_VERSION = 'v1';
export const QR_SECRET_LENGTH = 32;
export const QR_CONFIG_DOC_ID = 'live';
export const QR_MAX_SLOT_DRIFT = 1; // Current 10s slot ±1 for flip-boundary / tiny clock drift

const SECRET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface ParsedQrPayload {
  version: string;
  slot: number;
  token: string;
}

export type QrPunchAction = 'punch_in' | 'punch_out' | 'already_completed';

export type QrVerifyFailureReason =
  | 'inactive'
  | 'invalid_format'
  | 'expired'
  | 'invalid_token';

export interface QrVerifyResult {
  valid: boolean;
  reason?: QrVerifyFailureReason;
  slot?: number;
}

export function generateQrSecret(length: number = QR_SECRET_LENGTH): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += SECRET_ALPHABET[bytes[i] % SECRET_ALPHABET.length];
  }
  return out;
}

export function getQrSlot(nowMs: number = Date.now(), slotSeconds: number = QR_SLOT_SECONDS): number {
  return Math.floor(nowMs / (slotSeconds * 1000));
}

/**
 * Returns remaining whole seconds in the active 10-second window (1..slotSeconds).
 */
export function getQrSecondsRemaining(
  nowMs: number = Date.now(),
  slotSeconds: number = QR_SLOT_SECONDS,
): number {
  const periodMs = slotSeconds * 1000;
  const elapsedMs = ((nowMs % periodMs) + periodMs) % periodMs;
  const remainingMs = periodMs - elapsedMs;
  return Math.max(1, Math.min(slotSeconds, Math.ceil(remainingMs / 1000)));
}

/**
 * Returns smooth remaining ratio (0..1) inside the active 10-second window.
 */
export function getQrProgressRatio(
  nowMs: number = Date.now(),
  slotSeconds: number = QR_SLOT_SECONDS,
): number {
  const periodMs = slotSeconds * 1000;
  const elapsedMs = ((nowMs % periodMs) + periodMs) % periodMs;
  return Math.max(0, Math.min(1, (periodMs - elapsedMs) / periodMs));
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(digest);
}

export async function deriveQrToken(secret: string, slot: number): Promise<string> {
  const bytes = await sha256Bytes(`tmk6-qr-token:${secret}:${slot}`);
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
}

export async function deriveQrPin(secret: string, slot: number): Promise<string> {
  const bytes = await sha256Bytes(`tmk6-qr-pin:${secret}:${slot}`);
  const num =
    (((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0) % 1_000_000;
  return String(num).padStart(6, '0');
}

export function buildAttendanceQrPayload(slot: number, token: string): string {
  return `${QR_PAYLOAD_PREFIX}:${QR_PAYLOAD_VERSION}:${slot}:${token}`;
}

export function parseAttendanceQrPayload(raw: string): ParsedQrPayload | null {
  const trimmed = raw.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 4) return null;
  const [prefix, version, slotRaw, tokenRaw] = parts;
  if (prefix !== QR_PAYLOAD_PREFIX || version !== QR_PAYLOAD_VERSION) return null;
  if (!/^\d{5,15}$/.test(slotRaw)) return null;
  const token = tokenRaw.toUpperCase();
  if (!/^[A-Z2-9]{10}$/.test(token)) return null;
  const slot = Number.parseInt(slotRaw, 10);
  if (!Number.isSafeInteger(slot) || slot <= 0) return null;
  return { version, slot, token };
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyAttendanceQrPayload(params: {
  raw: string;
  secret: string;
  active: boolean;
  nowMs?: number;
  slotSeconds?: number;
  maxSlotDrift?: number;
}): Promise<QrVerifyResult> {
  if (!params.active || !params.secret) {
    return { valid: false, reason: 'inactive' };
  }
  const parsed = parseAttendanceQrPayload(params.raw);
  if (!parsed) {
    return { valid: false, reason: 'invalid_format' };
  }
  const currentSlot = getQrSlot(params.nowMs ?? Date.now(), params.slotSeconds ?? QR_SLOT_SECONDS);
  const maxDrift = params.maxSlotDrift ?? QR_MAX_SLOT_DRIFT;
  if (Math.abs(parsed.slot - currentSlot) > maxDrift) {
    return { valid: false, reason: 'expired', slot: parsed.slot };
  }
  const expected = await deriveQrToken(params.secret, parsed.slot);
  if (!constantTimeEqual(parsed.token, expected)) {
    return { valid: false, reason: 'invalid_token', slot: parsed.slot };
  }
  return { valid: true, slot: parsed.slot };
}

export async function verifyAttendanceQrPin(params: {
  pin: string;
  secret: string;
  active: boolean;
  nowMs?: number;
  slotSeconds?: number;
  maxSlotDrift?: number;
}): Promise<QrVerifyResult> {
  if (!params.active || !params.secret) {
    return { valid: false, reason: 'inactive' };
  }
  const cleanPin = params.pin.replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanPin)) {
    return { valid: false, reason: 'invalid_format' };
  }
  const currentSlot = getQrSlot(params.nowMs ?? Date.now(), params.slotSeconds ?? QR_SLOT_SECONDS);
  const maxDrift = params.maxSlotDrift ?? QR_MAX_SLOT_DRIFT;
  for (let delta = -maxDrift; delta <= maxDrift; delta += 1) {
    const candidateSlot = currentSlot + delta;
    const expectedPin = await deriveQrPin(params.secret, candidateSlot);
    if (constantTimeEqual(cleanPin, expectedPin)) {
      return { valid: true, slot: candidateSlot };
    }
  }
  return { valid: false, reason: 'expired' };
}

/**
 * Determines the exact next punch action using the same rules as manual Punch In / Punch Out:
 * - No punch-in today -> 'punch_in'
 * - Punched in, not punched out -> 'punch_out'
 * - Both punch-in and punch-out recorded -> 'already_completed'
 */
export function determineNextPunchAction(
  todayRecord: { punchInTime?: string; punchOutTime?: string } | null | undefined,
): QrPunchAction {
  const hasIn = Boolean(todayRecord?.punchInTime && todayRecord.punchInTime.trim().length > 0);
  const hasOut = Boolean(todayRecord?.punchOutTime && todayRecord.punchOutTime.trim().length > 0);
  if (!hasIn) return 'punch_in';
  if (!hasOut) return 'punch_out';
  return 'already_completed';
}
