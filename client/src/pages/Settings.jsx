import { useEffect, useState } from "react";
import { api } from "../api";

export default function Settings() {
  const [status, setStatus] = useState(null);
  const [repos, setRepos] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function load() {
    try {
      const s = await api.githubStatus();
      setStatus(s);
      setRepos(s.connected ? await api.githubRepos() : null);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function connect() {
    setBusy(true);
    setError("");
    try {
      const { url } = await api.githubStart({});
      window.location.assign(url);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      await api.githubDisconnect();
      setConfirming(false);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <div className="eyebrow blue">Big Dipper / AutoFix</div>
      <h1 className="xl">Settings</h1>
      <p className="lede">Choose which GitHub repositories AutoFix can work on.</p>

      <div className="card" style={{ marginTop: 28, maxWidth: 720 }}>
        <h2>GitHub</h2>
        {!status && !error && <p className="muted">Loading...</p>}
        {status && !status.configured && (
          <p className="error">GitHub sign-in is not set up on this server yet.</p>
        )}

        {status && status.configured && !status.connected && (
          <>
            {status.needsReconnect && (
              <p className="error" style={{ marginTop: 10 }}>
                Your GitHub connection ended, so please connect again.
              </p>
            )}
            <p className="muted" style={{ marginTop: 6 }}>
              Connect GitHub, then choose which repositories AutoFix may use. You never create or paste a token.
            </p>
            <div className="form-foot">
              <button onClick={connect} disabled={busy}>{busy ? "Please wait..." : "Connect GitHub"}</button>
            </div>
          </>
        )}

        {status && status.connected && (
          <>
            <p style={{ marginTop: 10 }}>Connected as <b>@{status.login}</b></p>
            <p className="muted small" style={{ marginTop: 6 }}>
              AutoFix can only use the repositories you choose on GitHub. Your sign-in tokens are stored encrypted
              and are never shown or sent to the AI model.
            </p>

            <div className="eyebrow" style={{ marginTop: 22 }}>Repositories AutoFix can use</div>
            {repos && repos.length > 0 ? (
              <ul className="repo-list">
                {repos.map((r) => (
                  <li key={r.name}>
                    <span>{r.name}</span>
                    <span className="muted">{r.private ? "private" : "public"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ marginTop: 8 }}>
                No repositories chosen yet. Choose at least one to run tasks on GitHub.
              </p>
            )}

            <div className="form-foot">
              <a className="btn-like" href={status.installUrl}>
                {repos && repos.length > 0 ? "Change repositories" : "Choose repositories"}
              </a>
              <a href={status.manageUrl} target="_blank" rel="noreferrer">Manage on GitHub</a>
            </div>

            <div className="form-foot" style={{ marginTop: 24 }}>
              {!confirming ? (
                <button className="danger" onClick={() => setConfirming(true)}>Disconnect</button>
              ) : (
                <>
                  <span className="muted small">Remove AutoFix's access to your repositories?</span>
                  <button className="danger" disabled={busy} onClick={disconnect}>Yes, disconnect</button>
                  <button className="grey" onClick={() => setConfirming(false)}>Cancel</button>
                </>
              )}
            </div>
          </>
        )}

        {error && <p className="error top">{error}</p>}
      </div>
    </main>
  );
}