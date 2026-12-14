const TOKEN_KEY = "autofix_token";

export const auth = {
  token: () => localStorage.getItem(TOKEN_KEY),
  save: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

async function request(path, options = {}) {
  const token = auth.token();
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    // the session ended: drop the token and show the login page
    auth.clear();
    window.dispatchEvent(new Event("autofix:logout"));
  }
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export const api = {
  register: (body) => request("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  login: (body) => request("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  me: () => request("/api/auth/me"),
  githubStart: (body) => request("/api/auth/github/start", { method: "POST", body: JSON.stringify(body || {}) }),
  githubCallback: (code, state) =>
    request("/api/auth/github/callback", { method: "POST", body: JSON.stringify({ code, state }) }),
  benchmarks: () => request("/api/benchmarks"),
  githubStatus: () => request("/api/github/status"),
  githubRepos: () => request("/api/github/repos"),
  githubDisconnect: () => request("/api/github/connection", { method: "DELETE" }),
  tasks: () => request("/api/tasks"),
  task: (id) => request(`/api/tasks/${id}`),
  files: (id) => request(`/api/tasks/${id}/files`),
  file: (id, path) => request(`/api/tasks/${id}/file?path=${encodeURIComponent(path)}`),
  createTask: (body) => request("/api/tasks", { method: "POST", body: JSON.stringify(body) }),
  decide: (id, action, comment) =>
    request(`/api/tasks/${id}/${action}`, { method: "POST", body: JSON.stringify({ comment }) }),
};