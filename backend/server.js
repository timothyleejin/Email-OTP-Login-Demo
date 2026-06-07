/**
 * Responsibilities:
 *   - Load environment variables
 *   - Mount middleware (JSON, CORS, session)
 *   - Register route modules
 *   - Start listening
 */

require("dotenv").config();

const express = require("express");
const session = require("express-session");
const cors    = require("cors");

const authRouter   = require("./routes/auth");

const app  = express();
const PORT = process.env.PORT || 3001;

// Middleware

app.use(express.json());

app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:5500",
      "http://127.0.0.1:5500",
      "http://localhost:8080",
      "null", // file:// when index.html is opened directly
    ],
    credentials: true,
  })
);

app.use(
  session({
    secret:            process.env.SESSION_SECRET || "dev-secret",
    resave:            false,
    saveUninitialized: false,
    cookie: {
      httpOnly:  true,
      secure:    false, // set true behind HTTPS in production
      sameSite:  "lax",
      maxAge:    24 * 60 * 60 * 1000, // 24 h
    },
  })
);

// Routes

app.use("/api", authRouter);

// Health check

app.get("/api/health", (_req, res) => {
  res.json({
    status:   "ok",
    provider: process.env.EMAIL_PROVIDER || "not configured",
    time:     new Date().toISOString(),
  });
});

// Start

app.listen(PORT, () => {
  console.log(`\n🔐 OTP backend running at http://localhost:${PORT}`);
  console.log(`   Provider : ${process.env.EMAIL_PROVIDER || "⚠️  EMAIL_PROVIDER not set"}`);
  console.log(`   Expiry   : ${process.env.OTP_EXPIRY_MINUTES || 10} min`);
  console.log(`   Health   : http://localhost:${PORT}/api/health\n`);
});