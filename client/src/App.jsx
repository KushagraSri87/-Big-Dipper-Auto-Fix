import { BrowserRouter, Routes, Route, Link, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import Login from "./pages/Login";
import GithubCallback from "./pages/GithubCallback";
import Tasks from "./pages/Tasks";
import TaskDetail from "./pages/TaskDetail";
import Settings from "./pages/Settings";

function Shell() {
  const { user, ready, logout } = useAuth();

  if (!ready) {
    return <main className="page"><p className="muted">Loading...</p></main>;
  }

  return (
    <BrowserRouter>
      <header className="nav">
        <div className="nav-in">
          <Link to="/" className="brand">
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <g fill="currentColor">
                <circle cx="3" cy="14" r="1.4" />
                <circle cx="8" cy="11" r="1.4" />
                <circle cx="13" cy="9" r="1.4" />
                <circle cx="18" cy="5" r="1.4" />
                <circle cx="19" cy="12" r="1.4" />
              </g>
            </svg>
            Big Dipper <span className="sep">|</span> <span className="product">AutoFix</span>
          </Link>
          {user ? (
            <div className="userbox">
              <Link to="/settings" className="nav-link">Settings</Link>
              <span className="muted small">{user.name}</span>
              <button className="linkbtn" onClick={logout}>Log out</button>
            </div>
          ) : (
            <span className="status-pill"><i /> In development</span>
          )}
        </div>
      </header>

      <Routes>
        <Route path="/auth/github/callback" element={<GithubCallback />} />
        {user && <Route path="/" element={<Tasks />} />}
        {user && <Route path="/tasks/:id" element={<TaskDetail />} />}
        {user && <Route path="/settings" element={<Settings />} />}
        <Route path="*" element={user ? <Navigate to="/" replace /> : <Login />} />
      </Routes>
    </BrowserRouter>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}