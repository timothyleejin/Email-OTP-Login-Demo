/**
 * A thin wrapper around a Map that acts as the OTP store.
 * Record shape:
 *   {
 *     code:      string,   // 6-digit OTP
 *     expiresAt: number,   // Date.now() + expiry ms
 *     attempts:  number,   // failed verification count
 *   }
 */

const store = new Map();

/**
 * Save an OTP record for an email address.
 * Overwrites any existing record.
 */
function setOTP(email, record) {
  store.set(email.toLowerCase(), record);
}

/**
 * Retrieve the OTP record for an email address.
 * Returns undefined if not found.
 */
function getOTP(email) {
  return store.get(email.toLowerCase());
}

/**
 * Delete the OTP record for an email address.
 * Safe to call even if the record doesn't exist.
 */
function deleteOTP(email) {
  store.delete(email.toLowerCase());
}

/**
 * Remove all records whose expiresAt is in the past.
 * Called lazily before each OTP request — no background timer needed
 * at this scale.
 */
function cleanupExpired() {
  const now = Date.now();
  for (const [email, record] of store.entries()) {
    if (record.expiresAt < now) store.delete(email);
  }
}

/**
 * Wipe the entire store.
 * Used in tests to reset state between runs.
 */
function clear() {
  store.clear();
}

module.exports = { setOTP, getOTP, deleteOTP, cleanupExpired, clear };