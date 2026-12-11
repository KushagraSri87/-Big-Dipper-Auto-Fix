// Removes secrets from anything that is logged, stored, shown in the UI or sent to the model.

// environment variables whose values must never appear anywhere
const SECRET_ENV_NAME = /TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|_KEY$|URI$/i;

// strong: a very specific format, so a match is almost certainly a real secret
const PATTERNS = [
  {
    name: "private key", strong: true,
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    to: "[REDACTED PRIVATE KEY]",
  },
  {
    name: "GitHub token", strong: true,
    re: /\b(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{30,})\b/g,
    to: "[REDACTED]",
  },
  { name: "Groq API key", strong: true, re: /\bgsk_[A-Za-z0-9]{20,}\b/g, to: "[REDACTED]" },
  { name: "API key (sk-)", strong: true, re: /\bsk-[A-Za-z0-9_-]{20,}\b/g, to: "[REDACTED]" },
  { name: "AWS access key", strong: true, re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, to: "[REDACTED]" },
  { name: "Slack token", strong: true, re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, to: "[REDACTED]" },
  { name: "Google API key", strong: true, re: /\bAIza[0-9A-Za-z_-]{35}\b/g, to: "[REDACTED]" },
  {
    name: "JSON web token", strong: true,
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    to: "[REDACTED]",
  },
  {
    name: "password in a connection string", strong: true,
    re: /\b([a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:)[^\s@\/]{6,}(@)/gi,
    to: "$1[REDACTED]$2",
  },
  // weaker patterns: good for hiding things in logs, too noisy for blocking a file
  {
    name: "hard-coded credential", strong: false,
    re: /((?:api|private|secret|access)[_-]?key|secret|token|passw(?:or)?d|pwd)(["']?\s*[:=]\s*)(["'])[^"'\s]{8,}\3/gi,
    to: "$1$2$3[REDACTED]$3",
  },
  {
    name: "secret in an env-style line", strong: false,
    re: /^([A-Z0-9_]{0,40}(?:TOKEN|KEY|SECRET|PASSWORD)[A-Z0-9_]{0,40}=)\S{8,}$/gm,
    to: "$1[REDACTED]",
  },
];

// the exact secret values this server knows about, longest first
function exactSecrets() {
  const values = new Set();
  for (const [name, value] of Object.entries(process.env)) {
    if (value && value.length >= 8 && SECRET_ENV_NAME.test(name)) values.add(value);
  }
  const gh = process.env.GITHUB_TOKEN;
  if (gh) values.add(Buffer.from(`x-access-token:${gh}`).toString("base64"));
  return [...values].sort((a, b) => b.length - a.length);
}

// strongOnly: leave the weaker patterns alone (used for test files, so fixtures stay intact)
function redact(text, { strongOnly = false } = {}) {
  let out = String(text ?? "");
  for (const secret of exactSecrets()) {
    if (out.includes(secret)) out = out.split(secret).join("[REDACTED]");
  }
  for (const p of PATTERNS) {
    if (strongOnly && !p.strong) continue;
    out = out.replace(p.re, p.to);
  }
  return out;
}

// names of the high-confidence secrets found in a text (empty list = nothing found)
function findSecrets(text) {
  const s = String(text ?? "");
  const found = [];
  if (exactSecrets().some((e) => s.includes(e))) found.push("a secret from the server configuration");
  for (const p of PATTERNS) {
    if (p.strong && s.search(p.re) !== -1) found.push(p.name);
  }
  return found;
}

module.exports = { redact, findSecrets };