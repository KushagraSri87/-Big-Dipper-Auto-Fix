# Big Dipper AutoFix

**An AI-powered code repair agent that fixes failing tests, verifies changes in an isolated Docker sandbox, and prepares GitHub pull requests for human review.**

<sub>🚧 In development — core repair and review workflow implemented; features are still evolving.</sub>

AutoFix is more than a code-generation chatbot. It takes a bug description, examines the selected JavaScript file and its tests, proposes a fix, runs the tests, and lets a person decide what happens next.

## Screenshots

### Task dashboard

View tasks, repositories, statuses and repair attempts.

![AutoFix task dashboard](docs/screenshots/task-dashboard.webp)

### Repair workspace — Diff view

Compare the original and proposed code, follow agent activity, and inspect test output.

![AutoFix diff workspace](docs/screenshots/workspace-diff.webp)

### Repair workspace — File view

Inspect the updated source file alongside the verification results.

![AutoFix file workspace](docs/screenshots/workspace-file.webp)

### Another repair example

A second example showing the agent fixing an empty-cart calculation bug.

![AutoFix empty cart repair](docs/screenshots/empty-cart-repair.webp)

## How it works

1. **Describe the bug** and select a demo or GitHub repository.
2. **Retrieve the code** into a temporary task workspace.
3. **Run baseline tests** before making changes.
4. **Generate a fix** using the Groq API.
5. **Verify the change** by running Jest tests inside Docker.
6. **Retry if needed** — up to three repair attempts per run.
7. **Review the result** using the diff, test output and activity timeline.
8. **Approve or reject.** For GitHub tasks, approval opens a pull request; AutoFix does not merge it.

```mermaid
flowchart LR
    A[Bug description] --> B[Workspace]
    B --> C[Baseline tests]
    C --> D[AI repair]
    D --> E[Docker test run]
    E -->|Failed, attempts left| D
    E -->|Verified| F[Human review]
    F -->|Approve| G[GitHub pull request]
    F -->|Request changes| D
    F -->|Discard| H[Discard result]
```

## Key features

- AI-assisted JavaScript bug fixing through Groq.
- Docker-based test execution with network access disabled and resource limits.
- Baseline testing, repair attempts and structured test results.
- Task history and timestamped agent activity stored in MongoDB.
- Side-by-side code diff, file viewer and terminal output.
- Human approval, request-changes and discard workflow.
- GitHub repository integration and pull-request creation.
- Secret redaction and workspace path validation.

## Tech stack

| Area | Technologies |
|---|---|
| Frontend | React, Vite, React Router |
| Backend | Node.js, Express |
| Database | MongoDB Atlas, Mongoose |
| AI | Groq API |
| Code execution | Docker, Jest |
| GitHub | GitHub REST API, Git |

## Getting started

### Requirements

- Node.js 20 or newer
- Docker Desktop
- MongoDB Atlas connection string
- Groq API key

### Setup

```powershell
git clone https://github.com/KushagraSri87/Big-Dipper-Auto-Fix.git
cd Big-Dipper-Auto-Fix
npm install
cd client
npm install
cd ..
docker build -t autofix-sandbox ./sandbox
```

Create a `.env` file in the project root:

```env
MONGODB_URI=your_mongodb_connection_string
GROQ_API_KEY=your_groq_api_key

# Optional: for GitHub repository tasks
GITHUB_TOKEN=your_github_token
GITHUB_ALLOWED_REPOS=owner/repository
```

Start the backend from the project root:

```powershell
node server/src/server.js
```

In a second terminal, start the frontend:

```powershell
cd client
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Keep Docker Desktop running while executing tasks.

> Never commit your `.env` file or expose API keys and GitHub tokens.

## Current scope and limitations

AutoFix is an evolving prototype, not a universal autonomous software engineer.

- Currently focused on JavaScript projects using Jest.
- The sandbox has no network access, so it cannot install missing dependencies during a run.
- A task currently targets one source file at a time.
- GitHub access currently uses a server-configured token; per-user connections are planned.
- A passing test suite does not guarantee a bug-free change. Human review remains essential.
- There is no user login system yet. Run the development server locally; do not expose it publicly.

## Roadmap

- User accounts and task ownership.
- Per-user GitHub connections.
- Task cancellation and improved progress reporting.
- Stronger benchmark coverage, including multi-attempt repairs.
- Planning and broader repair capabilities.

## Author

**Kushagra Srivastava**  
[GitHub](https://github.com/KushagraSri87) · [Portfolio](https://kushagraportfolio87.netlify.app)

---

*Built as a learning and engineering project. Contributions and feedback are welcome as the project develops.*
