const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const User = require("./user.model");
const { requireAuth, signToken } = require("./auth.middleware");

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
});

// compared as hashes, so the check takes the same time wherever the first difference is
function sameSecret(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordProblem(p) {
  if (p.length < 8 || p.length > 64) return "Password must be 8 to 64 characters";
  if (Buffer.byteLength(p) > 72) return "Password is too long";
  if (/\s/.test(p)) return "Password cannot contain spaces";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p) || !/[^A-Za-z0-9]/.test(p)) {
    return "Password needs an uppercase letter, a lowercase letter, a digit and a special character";
  }
  return null;
}

// used when the email is unknown, so a wrong email and a wrong password take the same time
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

router.post("/register", limiter, async (req, res) => {
  const { name, email, password, inviteCode } = req.body || {};

  // only strings are accepted, which blocks query-operator tricks like {"$gt": ""}
  if (![name, email, password, inviteCode].every((v) => typeof v === "string")) {
    return res.status(400).json({ error: "Please fill in all fields" });
  }
  if (!process.env.INVITE_SECRET) {
    return res.status(403).json({ error: "Registration is closed" });
  }
  if (!sameSecret(inviteCode.trim(), process.env.INVITE_SECRET)) {
    return res.status(403).json({ error: "Invalid invite code" });
  }

  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) return res.status(400).json({ error: "Name is required" });
  if (cleanName.length > 60) return res.status(400).json({ error: "Name is too long (max 60 characters)" });
  if (!EMAIL_RE.test(cleanEmail)) return res.status(400).json({ error: "Enter a valid email address" });
  if (cleanEmail.length > 50) return res.status(400).json({ error: "Email must be at most 50 characters" });
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });

  const admin = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  let user;
  try {
    user = await User.create({
      name: cleanName,
      email: cleanEmail,
      passwordHash: await bcrypt.hash(password, 12),
      role: admin && cleanEmail === admin ? "admin" : "user",
    });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: "This email is already registered" });
    throw e;
  }
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post("/login", limiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Please enter your email and password" });
  }
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  // one message for both cases, so registered emails cannot be discovered
  if (!user || !ok) return res.status(401).json({ error: "Email or password is incorrect" });
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

module.exports = router;