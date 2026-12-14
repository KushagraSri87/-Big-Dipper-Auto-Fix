const API = "https://api.github.com";

const clientId = () => process.env.GITHUB_APP_CLIENT_ID;
const clientSecret = () => process.env.GITHUB_APP_CLIENT_SECRET;
const slug = () => process.env.GITHUB_APP_SLUG;

const isConfigured = () => Boolean(clientId() && clientSecret() && slug());
const redirectUri = () => `${process.env.CLIENT_ORIGIN || "http://localhost:5173"}/auth/github/callback`;
const installUrl = () => `https://github.com/apps/${slug()}/installations/new`;

function authorizeUrl(state) {
  const params = new URLSearchParams({ client_id: clientId(), redirect_uri: redirectUri(), state });
  return `https://github.com/login/oauth/authorize?${params}`;
}

function normalize(d) {
  const now = Date.now();
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token || null,
    accessExpiresAt: d.expires_in ? new Date(now + d.expires_in * 1000) : null,
    refreshExpiresAt: d.refresh_token_expires_in ? new Date(now + d.refresh_token_expires_in * 1000) : null,
  };
}

async function tokenRequest(params) {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "big-dipper-autofix" },
    body: JSON.stringify({ client_id: clientId(), client_secret: clientSecret(), ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.access_token) {
    const err = new Error(data.error_description || data.error || `GitHub error ${res.status}`);
    err.fatal = Boolean(data.error); // GitHub itself said no (bad or expired code or refresh token)
    throw err;
  }
  return normalize(data);
}

const exchangeCode = (code) => tokenRequest({ code, redirect_uri: redirectUri() });
const refresh = (refreshToken) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

async function ghGet(token, pathname) {
  const res = await fetch(`${API}${pathname}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "big-dipper-autofix",
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      res.status === 401 ? "GitHub rejected your session. Reconnect GitHub in Settings." : `GitHub error ${res.status}`
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

const getUser = (token) => ghGet(token, "/user");

// Repositories that the user AND the app installation both cover. This is what the user picked on GitHub.
async function listInstalledRepos(token) {
  const inst = await ghGet(token, "/user/installations?per_page=100");
  const out = new Map();
  for (const i of inst.installations || []) {
    const r = await ghGet(token, `/user/installations/${i.id}/repositories?per_page=100`);
    for (const repo of r.repositories || []) {
      if (repo.archived || repo.disabled) continue;
      if (repo.permissions && repo.permissions.push === false) continue;
      out.set(repo.full_name.toLowerCase(), {
        name: repo.full_name,
        defaultBranch: repo.default_branch,
        private: repo.private,
      });
    }
  }
  return [...out.values()];
}

// Best effort: take the authorization away on GitHub too
async function revokeGrant(token) {
  if (!token || !isConfigured()) return;
  const basic = Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64");
  try {
    await fetch(`${API}/applications/${clientId()}/grant`, {
      method: "DELETE",
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "big-dipper-autofix",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ access_token: token }),
    });
  } catch {}
}

module.exports = {
  isConfigured, installUrl, authorizeUrl, exchangeCode, refresh, getUser, listInstalledRepos, revokeGrant,
};