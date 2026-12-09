import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../assets/api";

function Diff({ text }) {
  if (!text) return <p className="muted">No changes.</p>;
  return (
    <pre className="diff">
      {text.split("\n").map((line, i) => {
        const cls =
          line.startsWith("+") && !line.startsWith("+++") ? "add"
          : line.startsWith("-") && !line.startsWith("---") ? "del" : "";
        return <div key={i} className={cls}>{line || " "}</div>;
      })}
    </pre>
  );
}

export default function TaskDetail() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");

  const load = () => api.task(id).then(setTask).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [id]);

  async function decide(action) {
    try {
      setError("");
      await api.decide(id, action, comment);
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  if (!task) return <p>{error || "Loading..."}</p>;

  const review = task.state === "awaiting_review";
  const last = task.attempts[task.attempts.length - 1];
  const c = last && last.counts;

  return (
    <>
      <Link to="/">← All tasks</Link>
      <h1>{task.title} <span className={`badge ${task.state}`}>{task.state.replace("_", " ")}</span></h1>
      <p className="muted">{task.benchmark} · {task.file}</p>
      <p>{task.description}</p>

      <div className="card">
        <h2>Agent activity</h2>
        <ul className="timeline">
          {task.events.map((ev, i) => (
            <li key={i}>
              <b>{ev.state.replace("_", " ")}</b>
              <span className="muted"> {new Date(ev.at).toLocaleTimeString()} {ev.detail}</span>
            </li>
          ))}
        </ul>
      </div>

      {c && (
        <div className="card">
          <h2>Test results</h2>
          <p>{c.passed} passed · {c.failed} failed · {c.skipped} skipped · {c.notRun} not run</p>
          <p className="muted">Attempts used: {task.attempts.length}</p>
          {task.limitation && <p className="error">{task.limitation}</p>}
        </div>
      )}

      {task.diff && (
        <div className="card">
          <h2>Proposed change</h2>
          <Diff text={task.diff} />
        </div>
      )}

      {last && (
        <div className="card">
          <h2>Terminal output (last attempt)</h2>
          <pre className="term">{last.output}</pre>
        </div>
      )}

      {review && (
        <div className="card">
          <h2>Your decision</h2>
          <textarea
            rows={2}
            placeholder="Comment (required when requesting changes)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button className="danger" onClick={() => decide("discard")}>Discard</button>
            <button className="ghost" onClick={() => decide("request-changes")}>Request changes</button>
            <button disabled={!task.checksPassed} onClick={() => decide("approve")}>Approve</button>
          </div>
          <p className="muted">Approving never merges or deploys anything.</p>
        </div>
      )}
    </>
  );
}