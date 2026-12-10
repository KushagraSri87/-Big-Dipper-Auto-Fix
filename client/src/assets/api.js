async function request(path, options) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export const api = {
  benchmarks: () => request("/api/benchmarks"),
  githubStatus: () => request("/api/github/status"),
  githubRepos: () => request("/api/github/repos"),
  tasks: () => request("/api/tasks"),
  task: (id) => request(`/api/tasks/${id}`),
  files: (id) => request(`/api/tasks/${id}/files`),
  file: (id, path) => request(`/api/tasks/${id}/file?path=${encodeURIComponent(path)}`),
  createTask: (body) => request("/api/tasks", { method: "POST", body: JSON.stringify(body) }),
  decide: (id, action, comment) =>
    request(`/api/tasks/${id}/${action}`, { method: "POST", body: JSON.stringify({ comment }) }),
};