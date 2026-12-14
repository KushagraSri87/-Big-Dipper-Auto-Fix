const express = require("express");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const User = require("./user.model");
const ghApp = require("./github.app");
const { redact } = require("./redact");
const { optionalAuth, signToken, publicUser } = require("./auth.middleware");
const { saveTokens } = require("./connection.store");

const router = express.Router();

const COOKIE = "autofix_gh_oauth";
const TTL = 10 * 60 * 1000;
const states = new Map(); // state -> { nonce, linkUserId, exp }, single use

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
});

// Compares hashes to avoid timing differences.
function sameSecret(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req, name) {
  const part = (req.headers.cookie || "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
}

function sweep() {
  const now = Date.now();
  for (const [k, v] of states) if (v.exp < now) states.delete(k);
}

// Step 1: the browser asks where to send the user. The state is tied to this browser by a cookie,
// so a sign-in link cannot be used from another browser (login CSRF).
router.post("/start", limiter, optionalAuth, (req, res) => {
  if (!ghApp.isConfigured()) {
    return res.status(503).json({ error: "GitHub sign-in is not set up on this server" });
  }

  sweep();
  if (states.size > 1000) return res.status(429).json({ error: "Too many sign-in attempts, try again later" });

  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  states.set(state, {
    nonce,
    linkUserId: req.user ? req.user.id : null, // signed in already: this links GitHub to that account
    exp: Date.now() + TTL,
  });

  res.cookie(COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    maxAge: TTL,
    path: "/api/auth/github",
  });

  res.json({ url: ghApp.authorizeUrl(state) });
});

// Step 2: GitHub sent the user back with a code. Exchange it, find or create the account, store the tokens.
router.post("/callback", limiter, async (req, res) => {
  const { code, state } = req.body || {};
  if (typeof code !== "string" || typeof state !== "string" || code.length > 200 || !/^[a-f0-9]{64}$/.test(state)) {
    return res.status(400).json({ error: "Invalid sign-in response. Please try again." });
  }

  const entry = states.get(state);
  states.delete(state); // one use only
  const nonce = readCookie(req, COOKIE);
  res.clearCookie(COOKIE, { path: "/api/auth/github" });

  if (!entry || entry.exp < Date.now() || !sameSecret(nonce, entry.nonce)) {
    return res.status(400).json({ error: "This sign-in link has expired. Please try again." });
  }

  try {
    const tokens = await ghApp.exchangeCode(code);
    const gh = await ghApp.getUser(tokens.accessToken);
    const githubId = String(gh.id); // the numeric id never changes, unlike the username

    let user;
    let created = false;
    let linked = false;

    if (entry.linkUserId) {
      const other = await User.findOne({ githubId });
      if (other && other.id !== entry.linkUserId) {
        return res.status(409).json({ error: "This GitHub account is already linked to another AutoFix account." });
      }

      user = await User.findByIdAndUpdate(
        entry.linkUserId,
        { githubId, githubLogin: gh.login },
        { new: true }
      );

      if (!user) return res.status(400).json({ error: "Account not found. Please log in again." });
      linked = true;
    } else {
      user = await User.findOne({ githubId });

      if (!user) {
        try {
          user = await User.create({
            name: String(gh.name || gh.login).slice(0, 60),
            email: User.placeholderEmail(githubId),
            githubId,
            githubLogin: gh.login,
            role: "user",
          });
          created = true;
        } catch (e) {
          if (e.code !== 11000) throw e;
          user = await User.findOne({ githubId }); // two requests raced, the other one won
        }
      } else if (user.githubLogin !== gh.login) {
        user.githubLogin = gh.login;
        await user.save();
      }
    }

    await saveTokens(user.id, { githubId, login: gh.login }, tokens);
    res.json({ token: signToken(user), user: publicUser(user), created, linked });
  } catch (e) {
    console.error("GitHub sign-in failed:", redact(e.message));
    res.status(400).json({ error: "GitHub did not accept the sign-in. Please try again." });
  }
});

module.exports = router;