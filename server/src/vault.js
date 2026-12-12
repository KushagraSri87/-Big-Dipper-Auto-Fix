const crypto = require("crypto");

function key() {
  const hex = process.env.TOKEN_ENC_KEY || "";
  if (!/^[0-9a-f]{64}$/i.test(hex)) {
    throw new Error("TOKEN_ENC_KEY must be 64 hex characters (32 bytes)");
  }
  return Buffer.from(hex, "hex");
}

function keyIsValid() {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

// AES-256-GCM. The user id is bound to the ciphertext (AAD), so a stored value
// copied into another user's record will not decrypt.
function encrypt(plain, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(String(aad)));
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, data].map((b) => b.toString("base64")).join(".");
}

function decrypt(blob, aad) {
  const [iv, tag, data] = String(blob).split(".").map((s) => Buffer.from(s, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(String(aad)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

module.exports = { encrypt, decrypt, keyIsValid };