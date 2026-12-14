import { useState } from "react";
import { useAuth } from "../AuthContext";
import { api } from "../api";

function GithubMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", inviteCode: "" });
  const [ghInvite, setGhInvite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const signup = mode === "register";

  async function github() {
    setError("");
    setBusy(true);
    try {
      const { url } = await api.githubStart({ inviteCode: ghInvite.trim() });
      window.location.assign(url);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (signup && !form.name.trim()) return setError("Name is required");
    if (!form.email.trim()) return setError("Please enter your email");
    if (!form.password) return setError("Please enter your password");
    if (signup && !form.inviteCode.trim()) return setError("Enter your invite code");

    setBusy(true);
    try {
      if (signup) {
        await register({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          inviteCode: form.inviteCode.trim(),
        });
      } else {
        await login(form.email.trim(), form.password);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="eyebrow blue">Big Dipper / AutoFix</div>
      <h1>{signup ? "Create your account" : "Log in"}</h1>
      <p className="lede">From a failing test to a reviewed pull request.</p>

      <div className="card">
        <button type="button" className="gh-btn" onClick={github} disabled={busy}>
          <GithubMark /> Continue with GitHub
        </button>
        <label>Invite code (first time only)</label>
        <input value={ghInvite} onChange={(e) => setGhInvite(e.target.value)} autoComplete="off" />
        <p className="muted small" style={{ marginTop: 8 }}>
          You choose which repositories AutoFix can see on GitHub. No token to create or paste.
        </p>

        <div className="divider">or use email</div>

        <form onSubmit={submit} noValidate>
          {signup && (
            <>
              <label>Name</label>
              <input value={form.name} onChange={set("name")} autoComplete="name" />
            </>
          )}
          <label>Email</label>
          <input type="email" value={form.email} onChange={set("email")} autoComplete="email" />
          <label>Password</label>
          <input
            type="password"
            value={form.password}
            onChange={set("password")}
            autoComplete={signup ? "new-password" : "current-password"}
          />
          {signup && (
            <>
              <label>Invite code</label>
              <input value={form.inviteCode} onChange={set("inviteCode")} autoComplete="off" />
            </>
          )}
          {error && <p className="error top">{error}</p>}
          <button className="auth-btn" disabled={busy}>
            {busy ? "Please wait..." : signup ? "Sign up" : "Log in"}
          </button>

          <p className="auth-switch">
            {signup ? "Already have an account? " : "Don't have an account? "}
            <button
              type="button"
              className="linkbtn"
              onClick={() => { setMode(signup ? "login" : "register"); setError(""); }}
            >
              {signup ? "Log in" : "Sign up"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}