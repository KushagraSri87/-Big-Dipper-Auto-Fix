import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../assets/api";

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [bugs, setBugs] = useState([]);
  const [form, setForm] = useState({ title: "", description: "", benchmark: "" });
  const [error, setError] = useState("");

  const load = () => api.tasks().then(setTasks).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    api.benchmarks().then((b) => {
      setBugs(b);
      setForm((f) => ({ ...f, benchmark: b[0]?.id || "" }));
    });
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  async function submit(e) {
    e.preventDefault();
    const bug = bugs.find((b) => b.id === form.benchmark);
    try {
      setError("");
      await api.createTask({ ...form, file: bug.file });
      setForm({ ...form, title: "", description: "" });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Tasks</h1>

      <form className="card" onSubmit={submit}>
        <h2>New task</h2>
        <label>Repository</label>
        <select value={form.benchmark} onChange={(e) => setForm({ ...form, benchmark: e.target.value })}>
          {bugs.map((b) => (
            <option key={b.id} value={b.id}>{b.id}</option>
          ))}
        </select>
        <label>Title</label>
        <input
          maxLength={100}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
        <label>Description (20 to 2000 characters)</label>
        <textarea
          rows={4}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
        <p className="muted">Runs in an isolated workspace</p>
        {error && <p className="error">{error}</p>}
        <button>Start task</button>
      </form>

      <table>
        <thead>
          <tr><th>Title</th><th>Repository</th><th>State</th><th>Attempts</th><th>Created</th></tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id}>
              <td><Link to={`/tasks/${t.id}`}>{t.title}</Link></td>
              <td>{t.benchmark}</td>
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