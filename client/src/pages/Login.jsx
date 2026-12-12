import { useState } from "react";
import { useAuth } from "../AuthContext";

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", inviteCode: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const signup = mode === "register";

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

      <form className="card" onSubmit={submit} noValidate>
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
  );
}