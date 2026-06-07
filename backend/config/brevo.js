/**
 * config/brevo.js
 *
 * Brevo-specific configuration and the low-level send function.
 *
 * Why a separate config file?
 *   - Provider initialisation (API key validation, client setup)
 *     is isolated here.
 *   - emailService.js imports this; it never touches process.env directly.
 *   - Adding a second provider means adding config/sendgrid.js and
 *     updating emailService — this file stays untouched.
 */

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

/**
 * Send a transactional email via the Brevo REST API.
 *
 * @param {object} payload  - Brevo-shaped message object
 * @param {string} apiKey   - Brevo API key (passed in, not read here)
 * @returns {Promise<void>}
 * @throws  {Error} on non-2xx response
 */
async function sendViaBrevo(payload, apiKey) {
  if (!apiKey) {
    throw new Error("Brevo API key is missing. Set BREVO_API_KEY in .env");
  }

  const response = await fetch(BREVO_API_URL, {
    method:  "POST",
    headers: {
      "api-key":      apiKey,
      "Content-Type": "application/json",
      "Accept":       "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Brevo API error ${response.status}: ${body}`);
  }

  const result = await response.json();
  console.log(`[brevo] Email sent — messageId: ${result.messageId}`);
}

module.exports = { sendViaBrevo };