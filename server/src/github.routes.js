const express = require("express");
const ghApp = require("./github.app");
const { getConnection, getAccessToken, removeConnection } = require("./connection.store");

const router = express.Router();

// Is GitHub connected for me? Tokens are never returned.
router.get("/status", async (req, res) => {
  const base = {
    configured: ghApp.isConfigured(),
    installUrl: ghApp.isConfigured() ? ghApp.installUrl() : null,
    manageUrl: "https://github.com/settings/installations",
  };
  const c = await getConnection(req.user.id);
  if (!c) return res.json({ connected: false, ...base });

  // a stored connection that cannot be used any more counts as not connected
  const token = await getAccessToken(req.user.id);
  if (!token) return res.json({ connected: false, needsReconnect: true, ...base });

  res.json({ connected: true, login: c.login, ...base });
});

// the repositories the user chose on GitHub
router.get("/repos", async (req, res) => {
  const token = await getAccessToken(req.user.id);
  if (!token) return res.json([]);
  try {
    res.json(await ghApp.listInstalledRepos(token));
  } catch {
    res.json([]);
  }
});

router.delete("/connection", async (req, res) => {
  await removeConnection(req.user.id);
  res.json({ connected: false });
});

module.exports = router;