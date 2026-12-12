const express = require("express");
const rateLimit = require("express-rate-limit");
const github = require("./github.service");
const { saveConnection, getConnection, getToken, deleteConnection } = require("./connection.store");

const router = express.Router();

const connectLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
});

// Is GitHub connected for me? The token itself is never returned.
router.get("/status", async (req, res) => {
  const c = await getConnection(req.user.id);
  if (!c) return res.json({ connected: false });

  // a stored token that cannot be decrypted (for example the key was changed) counts as not connected
  const token = await getToken(req.user.id);
  if (!token) return res.json({ connected: false, needsReconnect: true });

  res.json({
    connected: true,
    login: c.login,
    expiresAt: c.expiresAt,
    expired: Boolean(c.expiresAt && c.expiresAt < new Date()),
  });
});

router.post("/connect", connectLimiter, async (req, res) => {
  const token = req.body && typeof req.body.token === "string" ? req.body.token.trim() : "";
  try {
    const info = await github.verifyToken(token);
    await saveConnection(req.user.id, token, info);
    res.json({ connected: true, login: info.login, expiresAt: info.expiresAt });
  } catch (e) {
    res.status(400).json({ error: github.redact(e.message, token) });
  }
});

router.delete("/connection", async (req, res) => {
  await deleteConnection(req.user.id);
  res.json({ connected: false });
});

// repositories my own token can reach
router.get("/repos", async (req, res) => {
  const token = await getToken(req.user.id);
  if (!token) return res.json([]);
  try {
    res.json(await github.listRepos(token));
  } catch {
    res.json([]);
  }
});

module.exports = router;