import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../assets/api";
export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [bugs, setBugs] = useState([]);
  const [repos, setRepos] = useState([]);
  const [ghConnected, setGhConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    title: "", description: "", source: "demo", benchmark: "", repo: "", branch: "", file: "",
  });

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const load = () => api.tasks().then(setTasks).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    api.benchmarks().then((b) => {
      setBugs(b);
      setForm((f) => ({ ...f, benchmark: b[0]?.id || "" }));
    });
    api.githubStatus()
      .then((s) => {
        setGhConnected(s.connected);
        if (s.connected) api.githubRepos().then(setRepos).catch(() => {});
      })
      .catch(() => {});
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const base = { title: form.title, description: form.description, source: form.source };
      const payload =
        form.source === "demo"
          ? { ...base, benchmark: form.benchmark, file: bugs.find((b) => b.id === form.benchmark)?.file }
          : { ...base, repo: form.repo.trim(), branch: form.branch.trim(), file: form.file.trim() };
      await api.createTask(payload);
      setForm({ ...form, title: "", description: "" });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Tasks</h1>

      <form className="card" onSubmit={submit}>
        <h2>New task</h2>

        <label>Source</label>
        <select value={form.source} onChange={set("source")}>
          <option value="demo">Demo repository</option>
          <option value="github" disabled={!ghConnected}>
            GitHub repository{ghConnected ? "" : " (add GITHUB_TOKEN to .env)"}
          </option>
        </select>

        {form.source === "demo" ? (
          <>
            <label>Demo repository</label>
            <select value={form.benchmark} onChange={set("benchmark")}>
              {bugs.map((b) => (
                <option key={b.id} value={b.id}>{b.id}</option>
              ))}
            </select>
          </>
        ) : (
          <>
            <label>Repository (owner/name)</label>
            <input list="repos" placeholder="KushagraSri87/autofix-demo" value={form.repo} onChange={set("repo")} />
            <datalist id="repos">
              {repos.map((r) => <option key={r.name} value={r.name} />)}
            </datalist>
            <label>Branch (empty = default branch)</label>
            <input value={form.branch} onChange={set("branch")} />
            <label>File to fix (path in the repository)</label>
            <input placeholder="leap.js" value={form.file} onChange={set("file")} />
          </>
        )}

        <label>Title</label>
        <input maxLength={100} value={form.title} onChange={set("title")} />
        <label>Description (20 to 2000 characters)</label>
        <textarea rows={4} value={form.description} onChange={set("description")} />
        <p className="muted">Runs in an isolated workspace</p>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Starting..." : "Start task"}</button>
      </form>

      <table>
        <thead>
          <tr><th>Title</th><th>Repository</th><th>State</th><th>Attempts</th><th>Created</th></tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id}>
              <td><Link to={`/tasks/${t.id}`}>{t.title}</Link></td>
              <td>{t.repository}</td>
              <td><span className={`badge ${t.state}`}>{t.state.replace("_", " ")}</span></td>
              <td>{t.attempts}</td>
              <td>{new Date(t.createdAt).toLocaleString()}</td>
            </tr>
          ))}
          {tasks.length === 0 && (
            <tr><td colSpan={5} className="muted">No tasks yet. Create one above.</td></tr>
          )}
        </tbody>
      </table>
    </>
  );
}