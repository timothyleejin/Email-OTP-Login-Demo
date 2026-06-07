/**
 * services/emailService.js
 *
 * Knows how to send an OTP email.
 * Delegates provider-specific transport to config/*.js or nodemailer.
 *
 * Single exported function:
 *   sendOTP(toEmail, code) → Promise<void>
 *
 * Provider is selected via EMAIL_PROVIDER in .env:
 *   "brevo"    → config/brevo.js
 *   "sendgrid" → native fetch to SendGrid REST API
 *   "smtp"     → nodemailer (Gmail, Mailgun SMTP, etc.)
 */

const nodemailer      = require("nodemailer");
const { sendViaBrevo } = require("../config/brevo");

const PROVIDER  = (process.env.EMAIL_PROVIDER || "").toLowerCase();
const FROM_EMAIL = process.env.EMAIL_FROM      || "noreply@example.com";
const FROM_NAME  = process.env.EMAIL_FROM_NAME || "OTP Demo";

// Email template

function buildTemplate(code) {
  const expiry = process.env.OTP_EXPIRY_MINUTES || 10;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body  { font-family: 'Helvetica Neue', Arial, sans-serif; background: #f5f5f5; margin: 0; padding: 40px 20px; }
    .card { background: #fff; border-radius: 12px; max-width: 480px; margin: 0 auto; padding: 48px 40px; }
    .label{ font-size: 11px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; color: #999; margin-bottom: 24px; }
    h1    { font-size: 22px; font-weight: 600; color: #111; margin: 0 0 10px; }
    p     { font-size: 15px; color: #555; line-height: 1.6; margin: 0 0 24px; }
    .box  { background: #f8f8f8; border: 2px dashed #ddd; border-radius: 8px; padding: 28px; text-align: center; margin: 28px 0; }
    .code { font-size: 44px; font-weight: 800; letter-spacing: .3em; color: #111; font-family: 'Courier New', monospace; }
    .exp  { font-size: 13px; color: #aaa; margin-top: 8px; }
    .foot { font-size: 12px; color: #ccc; border-top: 1px solid #eee; padding-top: 20px; margin-top: 32px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="label">🔐 OTP Demo</div>
    <h1>Your login code</h1>
    <p>Use the code below to sign in. It's valid for ${expiry} minutes and can only be used once.</p>
    <div class="box">
      <div class="code">${code}</div>
      <div class="exp">Expires in ${expiry} minutes</div>
    </div>
    <p>If you didn't request this, you can safely ignore this email.</p>
    <div class="foot">Automated message — please do not reply.</div>
  </div>
</body>
</html>`;

  const text    = `Your OTP login code: ${code}\n\nExpires in ${expiry} minutes. Do not share it.\n\nIf you didn't request this, ignore this email.`;
  const subject = `Your login code: ${code}`;

  return { html, text, subject };
}

// Provider implementations

async function sendViaBrevoProvider(toEmail, code) {
  const { html, text, subject } = buildTemplate(code);

  await sendViaBrevo(
    {
      sender:      { name: FROM_NAME, email: FROM_EMAIL },
      to:          [{ email: toEmail }],
      subject,
      htmlContent: html,
      textContent: text,
    },
    process.env.BREVO_API_KEY
  );
}

async function sendViaSendGrid(toEmail, code) {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) throw new Error("SENDGRID_API_KEY is not set in .env");

  const { html, text, subject } = buildTemplate(code);

  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: toEmail }] }],
      from:    { email: FROM_EMAIL, name: FROM_NAME },
      subject,
      content: [
        { type: "text/plain", value: text },
        { type: "text/html",  value: html },
      ],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`SendGrid API error ${response.status}: ${body}`);
  }

  console.log("[sendgrid] Email accepted for delivery");
}

async function sendViaSMTP(toEmail, code) {
  const transporter = nodemailer.createTransport({
    host:   process.env.SMTP_HOST || "smtp.gmail.com",
    port:   parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const { html, text, subject } = buildTemplate(code);

  const info = await transporter.sendMail({
    from: `"${FROM_NAME}" <${FROM_EMAIL}>`,
    to:   toEmail,
    subject, text, html,
  });

  console.log(`[smtp] Email sent — messageId: ${info.messageId}`);
}

// ── Public API ────────────────────────────────────────────────

async function sendOTP(toEmail, code) {
  console.log(`[emailService] Sending via "${PROVIDER}" to ${toEmail}`);

  switch (PROVIDER) {
    case "brevo":    return sendViaBrevoProvider(toEmail, code);
    case "sendgrid": return sendViaSendGrid(toEmail, code);
    case "smtp":     return sendViaSMTP(toEmail, code);
    default:
      throw new Error(
        `EMAIL_PROVIDER="${PROVIDER}" is not recognised. ` +
        `Set it to "brevo", "sendgrid", or "smtp" in your .env file.`
      );
  }
}

module.exports = { sendOTP };