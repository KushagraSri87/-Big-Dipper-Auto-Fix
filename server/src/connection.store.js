const Connection = require("./connection.model");
const { encrypt, decrypt } = require("./vault");
const ghApp = require("./github.app");

const REFRESH_MARGIN_MS = 5 * 60 * 1000; // refresh when less than 5 minutes are left
const locks = new Map(); // one refresh at a time per user: a refresh token can only be used once

// access and refresh tokens are bound to the user AND to their purpose
const aad = (userId, kind) => `${userId}:${kind}`;

async function saveTokens(userId, { githubId, login }, t) {
  const set = {
    user: userId,
    githubId,
    login,
    accessEnc: encrypt(t.accessToken, aad(userId, "access")),
    accessExpiresAt: t.accessExpiresAt,
  };
  if (t.refreshToken) {
    set.refreshEnc = encrypt(t.refreshToken, aad(userId, "refresh"));
    set.refreshExpiresAt = t.refreshExpiresAt;
  }
  await Connection.findOneAndUpdate({ user: userId }, set, { upsert: true, new: true, setDefaultsOnInsert: true });
}

// safe to show: never contains a token
async function getConnection(userId) {
  const c = await Connection.findOne({ user: userId }).select("login +accessEnc");
  return c && c.accessEnc ? { login: c.login } : null;
}

async function doRefresh(userId) {
  const c = await Connection.findOne({ user: userId }).select("+refreshEnc");
  if (!c || !c.refreshEnc) return null;
  if (c.refreshExpiresAt && c.refreshExpiresAt < new Date()) {
    await Connection.deleteOne({ user: userId });
    return null;
  }
  let refreshToken;
  try {
    refreshToken = decrypt(c.refreshEnc, aad(userId, "refresh"));
  } catch {
    return null;
  }
  try {
    const t = await ghApp.refresh(refreshToken);
    await saveTokens(userId, { githubId: c.githubId, login: c.login }, t);
    return t.accessToken;
  } catch (e) {
    // GitHub refused the refresh token, so the connection is dead and the user must sign in again
    if (e.fatal) await Connection.deleteOne({ user: userId });
    return null;
  }
}

function refreshOnce(userId) {
  const key = String(userId);
  if (!locks.has(key)) {
    locks.set(key, doRefresh(key).finally(() => locks.delete(key)));
  }
  return locks.get(key);
}

// The user's GitHub token, refreshed when needed. Only for server-side GitHub calls.
async function getAccessToken(userId) {
  const c = await Connection.findOne({ user: userId }).select("+accessEnc");
  if (!c || !c.accessEnc) return null;
  const fresh = !c.accessExpiresAt || c.accessExpiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS;
  if (fresh) {
    try {
      return decrypt(c.accessEnc, aad(userId, "access"));
    } catch {
      return null;
    }
  }
  return refreshOnce(userId);
}

async function removeConnection(userId) {
  const c = await Connection.findOneAndDelete({ user: userId }).select("+accessEnc");
  if (!c || !c.accessEnc) return;
  let token = null;
  try {
    token = decrypt(c.accessEnc, aad(userId, "access"));
  } catch {}
  await ghApp.revokeGrant(token);
}

module.exports = { saveTokens, getConnection, getAccessToken, removeConnection };