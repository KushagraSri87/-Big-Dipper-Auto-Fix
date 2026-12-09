import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import Tasks from "./pages/Tasks";
import TaskDetail from "./pages/TaskDetail";

export default function App() {
  return (
    <BrowserRouter>
      <header className="top">
        <Link to="/">Big Dipper AutoFix</Link>
        <span className="muted">In development</span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Tasks />} />
          <Route path="/tasks/:id" element={<TaskDetail />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}