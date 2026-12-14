const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const User = require("./user.model");
const { requireAuth, signToken, publicUser } = require("./auth.middleware");

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
});

// used when the email is unknown, so a wrong email and a wrong password take the same time
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

router.post("/login", limiter, async (req, res) => {
  const { email, password } = req.body || {};

  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Please enter your email and password" });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");

  // accounts created with GitHub have no password, so they can never pass this check
  const hash = user && user.passwordHash ? user.passwordHash : DUMMY_HASH;
  const ok = await bcrypt.compare(password, hash);

  // one message for every failure, so registered emails cannot be discovered
  if (!user || !user.passwordHash || !ok) {
    return res.status(401).json({ error: "Email or password is incorrect" });
  }

  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

module.exports = router;