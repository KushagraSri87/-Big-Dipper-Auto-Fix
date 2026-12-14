import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

const RUNNING = ["queued", "retrieving", "testing", "editing", "fixing"];
const FILTERS = [
  { key: "all", label: "All", test: () => true },
  { key: "running", label: "Running", test: (s) => RUNNING.includes(s) },
  { key: "review", label: "Review ready", test: (s) => s === "awaiting_review" },
  { key: "accepted", label: "Accepted", test: (s) => s === "accepted" },
  { key: "failed", label: "Failed", test: (s) => s === "failed" },
];

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${m > 1 ? "s" : ""} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [bugs, setBugs] = useState([]);
  const [repos, setRepos] = useState([]);
  const [ghConnected, setGhConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState("all");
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
        if (!s.connected) return;
        api.githubRepos()
          .then((r) => { setRepos(r); setGhConnected(r.length > 0); })
          .catch(() => {});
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
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const active = FILTERS.find((f) => f.key === filter);
  const shown = tasks.filter((t) => active.test(t.state));

  return (
    <main className="page">
      <div className="title-row">
        <div>
          <div className="eyebrow blue">Big Dipper / AutoFix</div>
          <h1 className="xl">AutoFix Tasks</h1>
          <p className="lede">Manage and inspect your autonomous engineering runs.</p>
        </div>
        <button onClick={() => setShowForm((v) => !v)}>{showForm ? "Close" : "+ New task"}</button>
      </div>

      {showForm && (
        <form className="card form" onSubmit={submit}>
          <h2>New task</h2>
          <p className="muted">Runs in an isolated workspace.</p>

          <label>Source</label>
          <select value={form.source} onChange={set("source")}>
            <option value="demo">Demo repository</option>
            <option value="github" disabled={!ghConnected}>
              GitHub repository{ghConnected ? "" : " (connect GitHub in Settings)"}
            </option>
          </select>
          {!ghConnected && (
            <p className="muted small" style={{ marginTop: 6 }}>
              To fix your own repositories, <Link to="/settings">connect your GitHub account</Link>.
            </p>
          )}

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
              <input list="repos" placeholder="owner/repository" value={form.repo} onChange={set("repo")} />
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

          {error && <p className="error top">{error}</p>}
          <div className="form-foot">
            <button disabled={busy}>{busy ? "Starting..." : "Start task"}</button>
          </div>
        </form>
      )}

      {!showForm && error && <p className="error">{error}</p>}

      <div className="ftabs">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`ftab ${filter === f.key ? "on" : ""}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="tablecard">
        <table>
          <thead>
            <tr>
              <th>Task title</th><th>Repository</th><th>Status</th><th>Attempts</th><th>Created</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.id}>
                <td><Link to={`/tasks/${t.id}`} className="t-link">{t.title}</Link></td>
                <td>
                  <span className="mono small">{t.repository}</span>
                  <span className="src-tag">{t.source === "github" ? "GitHub" : "Demo"}</span>
                </td>
                <td><span className={`badge ${t.state}`}>{t.state.replace("_", " ")}</span></td>
                <td>{t.attempts} {t.attempts === 1 ? "attempt" : "attempts"}</td>
                <td className="muted">{timeAgo(t.createdAt)}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={5} className="muted empty-row">
                {tasks.length === 0 ? "No tasks yet. Choose “+ New task” to create your first one." : "No tasks in this view."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}