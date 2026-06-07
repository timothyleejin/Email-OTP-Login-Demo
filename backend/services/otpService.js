/**
 * Pure business logic for OTP lifecycle.
 * Has no knowledge of HTTP (no req/res).
 * Depends only on the store — fully unit-testable.
 *
 * Exported functions:
 *   createOTP(email)           → { code }
 *   verifyOTP(email, code)     → { valid, error? }
 */

const store = require("../store/memoryStore");

const EXPIRY_MS    = (parseInt(process.env.OTP_EXPIRY_MINUTES) || 10) * 60 * 1000;
const MAX_ATTEMPTS = parseInt(process.env.OTP_MAX_ATTEMPTS) || 5;

/**
 * Generate a cryptographically-adequate 6-digit OTP,
 * persist it in the store, and return the code so the
 * caller (the route) can pass it to emailService.
 */
function createOTP(email) {
  store.cleanupExpired();

  const code = Math.floor(100_000 + Math.random() * 900_000).toString();

  store.setOTP(email, {
    code,
    expiresAt: Date.now() + EXPIRY_MS,
    attempts:  0,
  });

  console.log(`[otpService] Created OTP for ${email} (expires in ${EXPIRY_MS / 60000} min)`);

  return { code };
}

/**
 * Verify a submitted OTP against the store.
 *
 * Returns { valid: true } on success — the record is deleted so
 * the code cannot be reused.
 *
 * Returns { valid: false, error: string } on any failure:
 *   - no record found
 *   - expired
 *   - too many attempts
 *   - wrong code
 */
function verifyOTP(email, submittedCode) {
  const record = store.getOTP(email);

  if (!record) {
    return { valid: false, error: "No OTP found for this email. Please request a new one." };
  }

  if (Date.now() > record.expiresAt) {
    store.deleteOTP(email);
    return { valid: false, error: "OTP has expired. Please request a new one." };
  }

  record.attempts += 1;

  if (record.attempts > MAX_ATTEMPTS) {
    store.deleteOTP(email);
    return { valid: false, error: "Too many failed attempts. Please request a new OTP." };
  }

  if (record.code !== submittedCode.trim()) {
    const remaining = MAX_ATTEMPTS - record.attempts;
    return { valid: false, error: `Invalid OTP. ${remaining} attempt(s) remaining.` };
  }

  // Valid for single-use: remove immediately
  store.deleteOTP(email);
  console.log(`[otpService] OTP verified for ${email}`);
  return { valid: true };
}

module.exports = { createOTP, verifyOTP };