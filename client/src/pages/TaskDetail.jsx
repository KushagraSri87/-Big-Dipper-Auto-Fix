import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DiffEditor, Editor } from "@monaco-editor/react";
import { api } from "../assets/api";

const RUNNING = ["queued", "retrieving", "testing", "editing", "fixing"];

const LANGS = {
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  ts: "typescript", tsx: "typescript", json: "json", md: "markdown",
  css: "css", html: "html", yml: "yaml", yaml: "yaml",
};
const langOf = (p) => LANGS[(p.split(".").pop() || "").toLowerCase()] || "plaintext";

function defineTheme(monaco) {
  monaco.editor.defineTheme("autofix", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#0d1117",
      "editorGutter.background": "#0d1117",
      "editor.lineHighlightBackground": "#161b22",
      "diffEditor.insertedTextBackground": "#2ea04340",
      "diffEditor.removedTextBackground": "#f8514940",
      "diffEditor.insertedLineBackground": "#2ea04326",
      "diffEditor.removedLineBackground": "#f8514926",
    },
  });
}

const BASE = {
  readOnly: true,
  minimap: { enabled: false },
  fontSize: 13,
  fontFamily: "JetBrains Mono, Consolas, monospace",
  scrollBeyondLastLine: false,
  automaticLayout: true,
};
const DIFF_OPTIONS = {
  ...BASE,
  renderSideBySide: true,
  renderSideBySideInlineBreakpoint: 400,
  useInlineViewWhenSpaceIsLimited: false,
};

function fmt(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function countLines(diff) {
  let add = 0;
  let del = 0;
  (diff || "").split("\n").forEach((l) => {
    if (l.startsWith("+") && !l.startsWith("+++")) add++;
    else if (l.startsWith("-") && !l.startsWith("---")) del++;
  });
  return { add, del };
}

function icon(ev, isLast, running, checksPassed) {
  if (isLast && running) return { ch: "●", cls: "run" };
  if (ev.state === "failed") return { ch: "✕", cls: "bad" };
  if (ev.state === "discarded") return { ch: "✕", cls: "mute" };
  if (ev.state === "changes_requested") return { ch: "!", cls: "warn" };
  if (ev.state === "awaiting_review" && !checksPassed) return { ch: "!", cls: "warn" };
  return { ch: "✓", cls: "ok" };
}

function footStatus(task, running) {
  if (running) return "Agent working";
  if (task.state === "awaiting_review") return task.checksPassed ? "Ready for review" : "Checks did not pass";
  if (task.state === "accepted") return task.prUrl ? "Pull request opened" : "Accepted";
  if (task.state === "failed") return "Failed";
  return task.state.replace("_", " ");
}

// plain-text fallback for tasks created before the editor view existed
function Diff({ text }) {
  if (!text) return <p className="empty">No changes.</p>;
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

function TestBox({ counts }) {
  if (!counts) return null;
  if (counts.ran === false) return <div className="tbox warn">Tests did not run</div>;
  const total = counts.passed + counts.failed + counts.skipped;
  return <div className={`tbox ${counts.failed ? "bad" : ""}`}>{counts.passed} / {total} tests passed</div>;
}

export default function TaskDetail() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [files, setFiles] = useState(null);
  const [filesError, setFilesError] = useState("");
  const [tabs, setTabs] = useState([]);
  const [active, setActive] = useState("");
  const [view, setView] = useState("diff");
  const [contents, setContents] = useState({});
  const [attemptIdx, setAttemptIdx] = useState(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  const state = task ? task.state : null;
  const running = state ? RUNNING.includes(state) : true;

  const load = () => api.task(id).then(setTask).catch((e) => setError(e.message));

  useEffect(() => { load(); }, [id]);

  // poll only while the agent is working
  useEffect(() => {
    if (!running || (!task && error)) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [id, running, error]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // file list of the task workspace, once the run has finished
  useEffect(() => {
    if (!state || RUNNING.includes(state)) return;
    api.files(id)
      .then((f) => { setFiles(f); setFilesError(""); })
      .catch((e) => setFilesError(e.message));
  }, [id, state]);

  useEffect(() => {
    if (task && tabs.length === 0) {
      setTabs([task.file]);
      setActive(task.file);
    }
  }, [task]);

  function openFile(path) {
    setTabs((t) => (t.includes(path) ? t : [...t, path]));
    setActive(path);
    if (path !== task.file && !contents[path]) {
      api.file(id, path)
        .then((f) => setContents((c) => ({ ...c, [path]: { text: f.content } })))
        .catch((e) => setContents((c) => ({ ...c, [path]: { error: e.message } })));
    }
  }

  function closeTab(path) {
    setTabs((t) => t.filter((p) => p !== path));
    if (active === path) setActive(task.file);
  }

  async function decide(action) {
    setBusy(true);
    setError("");
    try {
      await api.decide(id, action, comment);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!task) {
    return <main className="page"><p className={error ? "error" : "muted"}>{error || "Loading..."}</p></main>;
  }

  const github = task.source === "github";
  const review = state === "awaiting_review";
  const noChange = task.changed === false;
  const prLink = task.prUrl && task.prUrl.startsWith("https://github.com/");
  const repoLabel = github ? `${task.repo}@${task.branch}` : task.benchmark;
  const { add, del } = countLines(task.diff);
  const filesChanged = task.changed ? 1 : 0;

  const startMs = new Date(task.events[0].at).getTime();
  const endMs = running ? now : new Date(task.events[task.events.length - 1].at).getTime();

  const last = task.attempts[task.attempts.length - 1];
  const finalCounts = last && last.counts;
  const current = task.attempts[attemptIdx ?? task.attempts.length - 1];
  const counts = current && current.counts;

  function renderEditor() {
    if (running) {
      return <p className="empty">The agent is working. The change appears here when it finishes.</p>;
    }
    if (active === task.file) {
      if (view === "diff") {
        if (task.originalContent != null && task.fixedContent != null) {
          return (
            <DiffEditor
              key={`diff-${task.id}`}
              original={task.originalContent}
              modified={task.fixedContent}
              language={langOf(task.file)}
              theme="autofix"
              beforeMount={defineTheme}
              options={DIFF_OPTIONS}
              height="100%"
            />
          );
        }
        return <div className="scroll"><Diff text={task.diff} /></div>;
      }
      if (task.fixedContent != null) {
        return (
          <Editor
            key={`file-${task.file}`}
            value={task.fixedContent}
            language={langOf(task.file)}
            theme="autofix"
            beforeMount={defineTheme}
            options={BASE}
            height="100%"
          />
        );
      }
      return <p className="empty">No file content was saved for this task.</p>;
    }
    const c = contents[active];
    if (!c) return <p className="empty">Loading...</p>;
    if (c.error) return <p className="empty error">{c.error}</p>;
    return (
      <Editor
        key={`file-${active}`}
        value={c.text}
        language={langOf(active)}
        theme="autofix"
        beforeMount={defineTheme}
        options={BASE}
        height="100%"
      />
    );
  }

  return (
    <main className="page wide">
      <Link to="/" className="eyebrow crumb">← AutoFix / Tasks</Link>

      <div className="title-row">
        <div>
          <div className="eyebrow blue">{github ? "GitHub repository" : "Demo repository"}</div>
          <h1>{task.title}</h1>
          <p className="sub mono">{repoLabel} · {task.file}</p>
        </div>
        <span className={`badge ${state}`}>{state.replace("_", " ")}</span>
      </div>

      {prLink && (
        <div className="notice ok">
          <b>Pull request opened.</b>{" "}
          <a href={task.prUrl} target="_blank" rel="noreferrer">#{task.prNumber} · {task.prUrl}</a>
          <span className="muted"> Merging stays with you. AutoFix never merges.</span>
        </div>
      )}
      {state === "failed" && <div className="notice bad">{task.error || "The task failed."}</div>}

      <section className="window">
        <div className="win-bar">
          <div className="win-l">
            <span className="dots"><i /><i /><i /></span>
            <b>AutoFix</b>
            <span className="dmuted">/ {repoLabel}</span>
          </div>
          <div className="win-r mono">
            {state === "testing" && <span className="live">● Sandbox active · </span>}
            {fmt(endMs - startMs)}
          </div>
        </div>

        <div className="win-body">
          <aside className="pane left">
            <div className="block">
              <div className="eyebrow">Task</div>
              <h2 className="t-title">{task.title}</h2>
              <p className="t-desc">{task.description}</p>
            </div>

            <div className="block">
              <div className="eyebrow">Attempts</div>
              {task.attempts.length === 0 && (
                <p className="dmuted small">{running ? "Waiting for the first attempt..." : "No attempts."}</p>
              )}
              {task.attempts.map((a, i) => (
                <button
                  key={a.attempt}
                  className={`attempt ${a.passed ? "ok" : "bad"} ${current === a ? "sel" : ""}`}
                  onClick={() => setAttemptIdx(i)}
                >
                  <span>Attempt {a.attempt}</span>
                  <span className="dmuted">
                    {a.counts ? `${a.counts.passed} passed · ${a.counts.failed} failed` : "rejected"}
                  </span>
                </button>
              ))}
              {task.headBranch && <div className="branch mono">⎇ {task.headBranch}</div>}
            </div>

            <div className="block">
              <div className="eyebrow">Files</div>
              {!files && !filesError && (
                <p className="dmuted small">{running ? "Available when the run finishes." : "Loading..."}</p>
              )}
              {filesError && <p className="dmuted small">Workspace files are no longer available.</p>}
              {files && files.files.map((f) => (
                <button
                  key={f}
                  className={`file ${active === f ? "active" : ""}`}
                  onClick={() => openFile(f)}
                >
                  <span>{f}</span>
                  {f === files.changedFile && <span className="m">M</span>}
                </button>
              ))}
              {files && files.excluded > 0 && (
                <p className="dmuted small">{files.excluded} secret-looking file(s) hidden</p>
              )}
            </div>
          </aside>

          <section className="centre">
            <div className="tabs">
              {tabs.map((p, i) => (
                <div key={p} className={`tab ${active === p ? "active" : ""}`} onClick={() => setActive(p)}>
                  <span className="mono">{p}</span>
                  {p === task.file && <span className="m">M</span>}
                  {i > 0 && (
                    <span className="x" onClick={(e) => { e.stopPropagation(); closeTab(p); }}>×</span>
                  )}
                </div>
              ))}
              {active === task.file && !running && (
                <div className="seg">
                  <button className={view === "diff" ? "on" : ""} onClick={() => setView("diff")}>Diff</button>
                  <button className={view === "file" ? "on" : ""} onClick={() => setView("file")}>File</button>
                </div>
              )}
            </div>

            <div className="editor">{renderEditor()}</div>

            <div className="terminal">
              <div className="term-head">
                <span className="eyebrow">Terminal</span>
                <span className="mono dmuted small">$ jest --ci --json (sandbox, no network)</span>
                {current && current.exitCode !== undefined && (
                  <span className={`exit ${current.exitCode === 0 ? "ok" : "bad"}`}>exit {current.exitCode}</span>
                )}
              </div>
              <pre className="term">
                {current
                  ? current.output
                  : task.error
                  ? task.error
                  : running
                  ? "Waiting for the first test run..."
                  : "No test output."}
              </pre>
            </div>
          </section>

          <aside className="pane right">
            <div className="eyebrow">Agent activity</div>
            <ul className="act">
              {task.events.map((ev, i) => {
                const ic = icon(ev, i === task.events.length - 1, running, task.checksPassed);
                return (
                  <li key={i}>
                    <span className={`ic ${ic.cls}`}>{ic.ch}</span>
                    <div>
                      <div>{ev.state.replace("_", " ")} <span className="dmuted mono small">{new Date(ev.at).toLocaleTimeString()}</span></div>
                      {ev.detail && <div className="dmuted small">{ev.detail}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <TestBox counts={counts} />
          </aside>
        </div>

        <div className="win-foot mono">
          <span>Isolated environment · Node.js 20</span>
          <span className={state === "awaiting_review" && task.checksPassed ? "gtxt" : ""}>
            {filesChanged} file{filesChanged === 1 ? "" : "s"} changed · +{add} −{del} · {footStatus(task, running)}
          </span>
        </div>
      </section>

      {!running && (
        <section className="review">
          <div className="cards">
            <div className="stat">
              <h3>{filesChanged} File{filesChanged === 1 ? "" : "s"} Changed</h3>
              <p className="sub mono">(+{add} / −{del} lines)</p>
            </div>
            <div className="stat">
              <h3>Test Classification</h3>
              {finalCounts ? (
                <p className="sub">
                  <span className="g">{finalCounts.passed} Passed</span>,{" "}
                  <span className={finalCounts.failed ? "r" : ""}>{finalCounts.failed} Failed</span>,{" "}
                  {finalCounts.skipped} Skipped, {finalCounts.notRun} Not Run
                </p>
              ) : (
                <p className="sub">No test results</p>
              )}
            </div>
            <div className="stat">
              <h3>Stated Limitations</h3>
              <ul className="limits">
                <li>Full CI: not run</li>
                {task.limitation && <li className="r">{task.limitation}</li>}
                {noChange && <li>The agent made no changes</li>}
              </ul>
            </div>
          </div>

          {review && (
            <div className="decision">
              <textarea
                rows={2}
                placeholder="Comment (required when requesting changes)"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              {error && <p className="error">{error}</p>}
              <div className="actions">
                <span className="muted small grow">Approving never merges or deploys anything.</span>
                <button className="danger" disabled={busy} onClick={() => decide("discard")}>Discard</button>
                <button className="grey" disabled={busy} onClick={() => decide("request-changes")}>Request Changes</button>
                <button disabled={busy || !task.checksPassed || noChange} onClick={() => decide("approve")}>
                  {busy ? "Working..." : github ? "Approve & Create PR" : "Approve"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}