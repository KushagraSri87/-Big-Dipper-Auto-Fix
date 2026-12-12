const Connection = require("./connection.model");
const { encrypt, decrypt } = require("./vault");

async function saveConnection(userId, token, { login, expiresAt }) {
  const tokenEnc = encrypt(token, userId);
  await Connection.findOneAndUpdate(
    { user: userId },
    { user: userId, login, expiresAt: expiresAt || null, tokenEnc },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

// without the token: safe to show
function getConnection(userId) {
  return Connection.findOne({ user: userId }).select("login expiresAt");
}

// the decrypted token, only for server-side GitHub calls; null if missing or unreadable
async function getToken(userId) {
  const c = await Connection.findOne({ user: userId }).select("+tokenEnc");
  if (!c) return null;
  try {
    return decrypt(c.tokenEnc, userId);
  } catch {
    return null;
  }
}

async function deleteConnection(userId) {
  await Connection.deleteOne({ user: userId });
}

module.exports = { saveConnection, getConnection, getToken, deleteConnection };