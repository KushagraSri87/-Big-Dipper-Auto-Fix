import { useEffect, useState } from "react";
import { api } from "../assets/api";

export default function Settings() {
  const [status, setStatus] = useState(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = () => api.githubStatus().then(setStatus).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function connect(e) {
    e.preventDefault();
    setError("");
    if (!token.trim()) return setError("Paste your token first");
    setBusy(true);
    try {
      await api.githubConnect(token.trim());
      setToken("");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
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
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const connected = status && status.connected;

  return (
    <main className="page">
      <div className="eyebrow blue">Big Dipper / AutoFix</div>
      <h1 className="xl">Settings</h1>
      <p className="lede">Connect your own GitHub access so AutoFix can work on your repositories.</p>

      <div className="card" style={{ marginTop: 28, maxWidth: 720 }}>
        <h2>GitHub connection</h2>

        {!status && <p className="muted">Loading...</p>}

        {status && connected && (
          <>
            <p style={{ marginTop: 10 }}>
              Connected as <b>@{status.login}</b>
            </p>
            {status.expiresAt && (
              <p className={status.expired ? "error" : "muted"}>
                {status.expired ? "This token has expired. Disconnect and connect a new one." : `Token expires on ${new Date(status.expiresAt).toLocaleDateString()}.`}
              </p>
            )}
            <p className="muted small" style={{ marginTop: 10 }}>
              Your token is stored encrypted on the server. It is never shown again and never sent to the AI model.
              Disconnecting deletes it from AutoFix. To fully revoke it, also delete it on GitHub under Settings,
              Developer settings, Personal access tokens.
            </p>
            <div className="form-foot">
              {!confirming ? (
                <button className="danger" onClick={() => setConfirming(true)}>Disconnect</button>
              ) : (
                <>
                  <span className="muted small">Remove your GitHub connection?</span>
                  <button className="danger" disabled={busy} onClick={disconnect}>Yes, disconnect</button>
                  <button className="grey" onClick={() => setConfirming(false)}>Cancel</button>
                </>
              )}
            </div>
          </>
        )}

        {status && !connected && (
          <form onSubmit={connect} noValidate>
            {status.needsReconnect && (
              <p className="error" style={{ marginTop: 10 }}>
                Your saved connection could not be read, so please connect again.
              </p>
            )}
            <p className="muted" style={{ marginTop: 6 }}>Create a fine-grained token that covers only what AutoFix needs:</p>
            <ol className="steps">
              <li>
                Open{" "}
                <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                  GitHub, new fine-grained token
                </a>
                .
              </li>
              <li>Repository access: choose <b>Only select repositories</b> and pick the repositories you want to fix.</li>
              <li>Permissions, Repository: <b>Contents: Read and write</b> and <b>Pull requests: Read and write</b>.</li>
              <li>Set a short expiry, for example 30 days.</li>
              <li>Generate the token, copy it (it starts with <span className="mono">github_pat_</span>) and paste it below.</li>
            </ol>

            <label>GitHub token</label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="github_pat_..."
            />
            {error && <p className="error top">{error}</p>}
            <div className="form-foot">
              <button disabled={busy}>{busy ? "Checking..." : "Connect GitHub"}</button>
            </div>
          </form>
        )}

        {status && connected && error && <p className="error top">{error}</p>}
      </div>
    </main>
  );
}