#!/usr/bin/env node
/**
 * test/flow.test.js
 *
 * End-to-end test for the OTP login flow.
 * Requires Node 18+ (built-in fetch).
 *
 * Usage:
 *   node test/flow.test.js <email>
 *
 * The test pauses at step 3 and prompts you to paste the OTP
 * that arrives in your inbox — this validates real email delivery.
 *
 * Exit code 0 = all assertions passed.
 * Exit code 1 = one or more assertions failed (or server unreachable).
 */

const readline = require("readline");

const BASE = "http://localhost:3001/api";

// ANSI colour helpers

const C = {
  reset:  "\x1b[0m",
  bold:   "\x1b[1m",
  dim:    "\x1b[2m",
  green:  "\x1b[32m",
  yellow: "\x1b[33m",
  red:    "\x1b[31m",
  cyan:   "\x1b[36m",
};

const log = {
  step:    (n, s)   => console.log(`\n${C.bold}[${n}] ${s}${C.reset}`),
  pass:    (s)      => console.log(`  ${C.green}✓${C.reset}  ${s}`),
  fail:    (s, d)   => console.log(`  ${C.red}✗${C.reset}  ${s}${d ? ` — ${d}` : ""}`),
  detail:  (s)      => console.log(`  ${C.dim}${s}${C.reset}`),
  info:    (s)      => console.log(`  ${C.cyan}→${C.reset}  ${s}`),
};

// Cookie jar (simulate a single browser session)

let jar = "";

function storeCookies(headers) {
  const cookies = headers.getSetCookie?.() ?? [];
  cookies.forEach(raw => {
    const [pair] = raw.split(";");
    const name   = pair.split("=")[0];
    if (!jar) { jar = pair; return; }
    const parts = jar.split("; ");
    const idx   = parts.findIndex(p => p.startsWith(name + "="));
    if (idx === -1) parts.push(pair); else parts[idx] = pair;
    jar = parts.join("; ");
  });
}

async function call(method, path, body) {
  const res  = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      Cookie: jar,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  storeCookies(res.headers);
  let json;
  try { json = await res.json(); } catch { json = {}; }
  return { status: res.status, ok: res.ok, json };
}

// Assertion helpers

let passed = 0, failed = 0;

function assert(cond, label, detail = "") {
  if (cond) { log.pass(label); passed++; }
  else       { log.fail(label, detail); failed++; }
}

// Stdin prompt

function prompt(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => rl.question(q, a => { rl.close(); res(a.trim()); }));
}

// Main

async function main() {
  const email = process.argv[2];

  console.log(`\n${C.bold}${C.cyan}${"─".repeat(44)}${C.reset}`);
  console.log(`${C.bold}  otp-login-demo — end-to-end test${C.reset}`);
  console.log(`${C.cyan}${"─".repeat(44)}${C.reset}`);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.log(`\n  ${C.red}Usage: node test/flow.test.js your@email.com${C.reset}\n`);
    process.exit(1);
  }

  log.info(`email : ${C.bold}${email}${C.reset}`);
  log.info(`base  : ${BASE}`);

  // 0. Health

  log.step(0, "Health check");
  try {
    const { ok, json } = await call("GET", "/health");
    assert(ok, "Backend is reachable");
    log.detail(`provider=${json.provider}  time=${json.time}`);
  } catch {
    log.fail("Cannot reach backend");
    console.log(`\n  ${C.red}Start the server first:  cd backend && npm start${C.reset}\n`);
    process.exit(1);
  }

  // 1. Status before login

  log.step(1, "Status before login  →  expect loggedIn: false");
  {
    const { json } = await call("GET", "/auth/status");
    log.detail(JSON.stringify(json));
    assert(json.loggedIn === false, "loggedIn is false before any login");
  }

  // 2. Request OTP

  log.step(2, `Request OTP  →  POST /otp/request`);
  {
    const { ok, status, json } = await call("POST", "/otp/request", { email });
    log.detail(`HTTP ${status}  ${JSON.stringify(json)}`);
    assert(ok,              "Response is 2xx");
    assert(json.success,    "success: true in body");
  }

  // 3. Collect OTP from inbox

  log.step(3, "Collect OTP from inbox");
  console.log(`\n  ${C.yellow}Open the email sent to ${C.bold}${email}${C.reset}${C.yellow} and paste the 6-digit code.${C.reset}\n`);
  const otp = await prompt(`  ${C.bold}OTP:${C.reset} `);
  assert(/^\d{6}$/.test(otp), `"${otp}" is a 6-digit number`);

  // 4. Login 

  log.step(4, "Login  →  POST /auth/login");
  let user;
  {
    const { ok, status, json } = await call("POST", "/auth/login", { email, otp });
    log.detail(`HTTP ${status}  ${JSON.stringify(json)}`);
    assert(ok,                                    "Response is 2xx");
    assert(json.success === true,                 "success: true in body");
    assert(json.user?.email === email.toLowerCase(), "Session email matches input");
    assert(typeof json.user?.loginId === "string",   "Session has a loginId UUID");
    assert(typeof json.user?.loginAt === "string",   "Session has a loginAt timestamp");
    user = json.user;
    if (user) log.detail(`loginId=${user.loginId}  loginAt=${user.loginAt}`);
  }

  // 5. Status while logged in

  log.step(5, "Status while logged in  →  expect loggedIn: true");
  {
    const { json } = await call("GET", "/auth/status");
    log.detail(JSON.stringify(json));
    assert(json.loggedIn === true,                    "loggedIn is true");
    assert(json.user?.email === email.toLowerCase(),  "Session email is correct");
    assert(json.user?.loginId === user?.loginId,      "loginId matches login response");
  }

  // 6. Replay OTP (should fail — single use)

  log.step(6, "Replay same OTP  →  expect 401 (single-use)");
  {
    const { status, json } = await call("POST", "/auth/login", { email, otp });
    log.detail(`HTTP ${status}  ${JSON.stringify(json)}`);
    assert(status === 401, "Replayed OTP is rejected with 401");
  }

  // 7. Logout 

  log.step(7, "Logout  →  POST /auth/logout");
  {
    const { ok, status, json } = await call("POST", "/auth/logout");
    log.detail(`HTTP ${status}  ${JSON.stringify(json)}`);
    assert(ok,           "Response is 2xx");
    assert(json.success, "success: true in body");
  }

  // 8. Status after logout 

  log.step(8, "Status after logout  →  expect loggedIn: false");
  {
    const { json } = await call("GET", "/auth/status");
    log.detail(JSON.stringify(json));
    assert(json.loggedIn === false, "loggedIn is false after logout");
    assert(!json.user,              "No user object in response");
  }

  // Summary 

  const total = passed + failed;
  const all   = failed === 0;

  console.log(`\n${all ? C.green : C.red}${C.bold}${"─".repeat(44)}${C.reset}`);
  console.log(`${C.bold}  ${passed}/${total} passed${all ? "  🎉" : `  (${failed} failed)`}${C.reset}`);
  console.log(`${all ? C.green : C.red}${"─".repeat(44)}${C.reset}\n`);

  process.exit(all ? 0 : 1);
}

main().catch(err => {
  console.error("\n  Unexpected error:", err.message);
  process.exit(1);
});