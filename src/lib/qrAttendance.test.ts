import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAttendanceQrPayload,
  constantTimeEqual,
  deriveQrPin,
  deriveQrToken,
  determineNextPunchAction,
  generateQrSecret,
  getQrProgressRatio,
  getQrSecondsRemaining,
  getQrSlot,
  parseAttendanceQrPayload,
  QR_SLOT_SECONDS,
  verifyAttendanceQrPayload,
  verifyAttendanceQrPin,
} from './qrAttendance';

test('generateQrSecret creates unique 32-char alphanumeric secrets', () => {
  const s1 = generateQrSecret();
  const s2 = generateQrSecret();
  assert.equal(s1.length, 32);
  assert.match(s1, /^[A-Za-z0-9]{32}$/);
  assert.notEqual(s1, s2);
});

test('getQrSlot, seconds remaining, and progress ratio rotate every 10 seconds', () => {
  const base = 1_767_200_000_000; // divisible by 10_000
  assert.equal(QR_SLOT_SECONDS, 10);
  assert.equal(getQrSlot(base), 176_720_000);
  assert.equal(getQrSlot(base + 9_999), 176_720_000);
  assert.equal(getQrSlot(base + 10_000), 176_720_001);

  assert.equal(getQrSecondsRemaining(base), 10);
  assert.equal(getQrSecondsRemaining(base + 1_000), 9);
  assert.equal(getQrSecondsRemaining(base + 9_500), 1);

  assert.equal(getQrProgressRatio(base), 1);
  assert.equal(getQrProgressRatio(base + 5_000), 0.5);
});

test('deriveQrToken and parseAttendanceQrPayload round-trip cleanly', async () => {
  const secret = 'AbCdEfGhIjKlMnOpQrStUvWxYz234567';
  const slot = 176_720_000;
  const token1 = await deriveQrToken(secret, slot);
  const token2 = await deriveQrToken(secret, slot + 1);
  assert.match(token1, /^[A-Z2-9]{10}$/);
  assert.notEqual(token1, token2);

  const payload = buildAttendanceQrPayload(slot, token1);
  const parsed = parseAttendanceQrPayload(payload);
  assert.deepEqual(parsed, { version: 'v1', slot, token: token1 });

  assert.equal(parseAttendanceQrPayload('https://example.com'), null);
  assert.equal(parseAttendanceQrPayload('TMK6QR:v2:176720000:ABCDEFGHJK'), null);
  assert.equal(parseAttendanceQrPayload('TMK6QR:v1:abc:ABCDEFGHJK'), null);
  assert.equal(constantTimeEqual(token1, token1), true);
  assert.equal(constantTimeEqual(token1, token2), false);
});

test('verifyAttendanceQrPayload enforces active flag, 10s slot drift, and secret integrity', async () => {
  const secret = 'AbCdEfGhIjKlMnOpQrStUvWxYz234567';
  const nowMs = 1_767_200_005_000;
  const currentSlot = getQrSlot(nowMs);
  const currentToken = await deriveQrToken(secret, currentSlot);
  const prevToken = await deriveQrToken(secret, currentSlot - 1);
  const staleToken = await deriveQrToken(secret, currentSlot - 3);

  // Current slot succeeds
  const ok = await verifyAttendanceQrPayload({
    raw: buildAttendanceQrPayload(currentSlot, currentToken),
    secret,
    active: true,
    nowMs,
  });
  assert.equal(ok.valid, true);

  // Immediately previous 10s slot succeeds (grace window across flip boundary)
  const grace = await verifyAttendanceQrPayload({
    raw: buildAttendanceQrPayload(currentSlot - 1, prevToken),
    secret,
    active: true,
    nowMs,
  });
  assert.equal(grace.valid, true);

  // Stale QR (30s old) is rejected
  const stale = await verifyAttendanceQrPayload({
    raw: buildAttendanceQrPayload(currentSlot - 3, staleToken),
    secret,
    active: true,
    nowMs,
  });
  assert.equal(stale.valid, false);
  assert.equal(stale.reason, 'expired');

  // Wrong secret is rejected
  const wrongSecret = await verifyAttendanceQrPayload({
    raw: buildAttendanceQrPayload(currentSlot, currentToken),
    secret: 'DifferentSecret12345678901234567',
    active: true,
    nowMs,
  });
  assert.equal(wrongSecret.valid, false);
  assert.equal(wrongSecret.reason, 'invalid_token');

  // Paused QR desk is rejected
  const paused = await verifyAttendanceQrPayload({
    raw: buildAttendanceQrPayload(currentSlot, currentToken),
    secret,
    active: false,
    nowMs,
  });
  assert.equal(paused.valid, false);
  assert.equal(paused.reason, 'inactive');
});

test('verifyAttendanceQrPin accepts current/previous 6-digit code and rejects stale codes', async () => {
  const secret = 'AbCdEfGhIjKlMnOpQrStUvWxYz234567';
  const nowMs = 1_767_200_005_000;
  const currentSlot = getQrSlot(nowMs);
  const pin = await deriveQrPin(secret, currentSlot);
  const oldPin = await deriveQrPin(secret, currentSlot - 4);
  assert.match(pin, /^\d{6}$/);

  assert.equal(
    (await verifyAttendanceQrPin({ pin, secret, active: true, nowMs })).valid,
    true,
  );
  assert.equal(
    (await verifyAttendanceQrPin({ pin: oldPin, secret, active: true, nowMs })).valid,
    false,
  );
  assert.equal(
    (await verifyAttendanceQrPin({ pin: '123', secret, active: true, nowMs })).reason,
    'invalid_format',
  );
});

test('determineNextPunchAction maps punch state to punch_in -> punch_out -> already_completed', () => {
  assert.equal(determineNextPunchAction(null), 'punch_in');
  assert.equal(determineNextPunchAction({ punchInTime: '', punchOutTime: '' }), 'punch_in');
  assert.equal(determineNextPunchAction({ punchInTime: '09:00', punchOutTime: '' }), 'punch_out');
  assert.equal(
    determineNextPunchAction({ punchInTime: '09:00', punchOutTime: '18:00' }),
    'already_completed',
  );
});
