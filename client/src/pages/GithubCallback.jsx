import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";

// a sign-in code works only once, and React's dev mode runs effects twice
const handled = new Set();

export default function GithubCallback() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const code = p.get("code");
    const state = p.get("state");

    if (p.get("error")) {
      setError(p.get("error") === "access_denied" ? "You cancelled the GitHub sign-in." : "GitHub sign-in failed.");
      return;
    }
    if (!code || !state) {
      setError("Missing sign-in details. Please try again.");
      return;
    }
    if (handled.has(state)) return;
    handled.add(state);

    api.githubCallback(code, state)
      .then((r) => {
        setSession(r.token, r.user);
        navigate(r.created || r.linked ? "/settings" : "/", { replace: true });
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="auth-wrap">
      <div className="eyebrow blue">Big Dipper / AutoFix</div>
      <h1>Signing in with GitHub</h1>
      {error ? (
        <>
          <p className="error top">{error}</p>
          <p style={{ marginTop: 16 }}><Link to="/">Back</Link></p>
        </>
      ) : (
        <p className="lede">Please wait...</p>
      )}
    </div>
  );
}