import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import Tasks from "./pages/Tasks";
import TaskDetail from "./pages/TaskDetail";

export default function App() {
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
          <span className="status-pill"><i /> In development</span>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Tasks />} />
        <Route path="/tasks/:id" element={<TaskDetail />} />
      </Routes>
    </BrowserRouter>
  );
}