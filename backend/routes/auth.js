/**
 * routes/auth.js
 *
 * HTTP layer only. Responsibilities:
 *   - Parse and validate request inputs
 *   - Call the appropriate service function
 *   - Map service results to HTTP status codes + JSON responses
 *   - Manage the session (attach/destroy req.session.user)
 *
 * No business logic lives here.
 * No direct store access — that's otpService's job.
 *
 * Routes:
 *   POST /otp/request   → request an OTP
 *   POST /auth/login    → verify OTP, create session
 *   GET  /auth/status   → check session
 *   POST /auth/logout   → destroy session
 */

const express      = require("express");
const { v4: uuid } = require("uuid");
const otpService   = require("../services/otpService");
const emailService = require("../services/emailService");

const router = express.Router();

// Input helpers 

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(value) {
  return typeof value === "string" && EMAIL_RE.test(value.trim());
}

// POST /otp/request 

router.post("/otp/request", async (req, res) => {
  const { email } = req.body;

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: "A valid email address is required." });
  }

  const normalised = email.trim().toLowerCase();

  // 1. Generate & store OTP (pure logic, no email)
  const { code } = otpService.createOTP(normalised);

  // 2. Send email (side-effect, can fail independently)
  try {
    await emailService.sendOTP(normalised, code);
  } catch (err) {
    console.error("[auth route] Email send failed:", err.message);
    // Roll back the stored OTP so the user can try again cleanly
    otpService.createOTP.__rollback?.(normalised); // defensive: store.deleteOTP called below
    const store = require("../store/memoryStore");
    store.deleteOTP(normalised);
    return res.status(500).json({ error: "Failed to send OTP email. Check server configuration." });
  }

  return res.json({
    success: true,
    message: `OTP sent to ${normalised}. It expires in ${process.env.OTP_EXPIRY_MINUTES || 10} minutes.`,
  });
});

// POST /auth/login

router.post("/auth/login", (req, res) => {
  const { email, otp } = req.body;

  if (!isValidEmail(email) || !otp) {
    return res.status(400).json({ error: "Email and OTP are required." });
  }

  const normalised = email.trim().toLowerCase();
  const result     = otpService.verifyOTP(normalised, otp);

  if (!result.valid) {
    const status = result.error.includes("Too many") ? 429 : 401;
    return res.status(status).json({ error: result.error });
  }

  // Create session
  req.session.user = {
    email:   normalised,
    loginId: uuid(),
    loginAt: new Date().toISOString(),
  };

  console.log(`[auth route] Session created for ${normalised}`);

  return res.json({
    success: true,
    message: "Logged in successfully.",
    user:    req.session.user,
  });
});

// GET /auth/status 

router.get("/auth/status", (req, res) => {
  if (req.session?.user) {
    return res.json({ loggedIn: true, user: req.session.user });
  }
  return res.json({ loggedIn: false });
});

// POST /auth/logout

router.post("/auth/logout", (req, res) => {
  const email = req.session?.user?.email;

  req.session.destroy((err) => {
    if (err) {
      console.error("[auth route] Session destroy error:", err);
      return res.status(500).json({ error: "Logout failed." });
    }

    res.clearCookie("connect.sid");
    console.log(`[auth route] Session destroyed for ${email || "unknown"}`);
    return res.json({ success: true, message: "Logged out successfully." });
  });
});

module.exports = router;