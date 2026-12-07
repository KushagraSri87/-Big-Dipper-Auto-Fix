require("dotenv").config();

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "openai/gpt-oss-120b";
const MAX_RETRIES = 6;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Call Groq, waiting and retrying when we hit the rate limit (HTTP 429)
async function callGroq(body) {
  for (let i = 1; i <= MAX_RETRIES; i++) {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429) {
      const text = await res.text();
      const m = text.match(/try again in ([\d.]+)(ms|s)/i);
      let wait = 5000;
      if (m) {
        const n = parseFloat(m[1]);
        wait = (m[2].toLowerCase() === "ms" ? n : n * 1000) + 1000;
      }
      console.log(`Rate limited, waiting ${Math.round(wait / 1000)}s (retry ${i}/${MAX_RETRIES})...`);
      await sleep(wait);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Groq API error ${res.status}: ${await res.text()}`);
    }
    return res.json();
  }
  throw new Error("Groq rate limit: gave up after retries");
}

// Take the first complete { ... } object and ignore any text after it
function extractJson(raw) {
  const text = raw.replace(/```json|```/g, "");
  const start = text.indexOf("{");
  if (start === -1) throw new Error("No JSON object in model reply");

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }
  throw new Error("Incomplete JSON in model reply");
}

async function generatePatch({ bugDescription, files, testFiles = [], testOutput }) {
  const fileText = files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join("\n\n");

  const testText = testFiles
    .map((f) => `--- TEST FILE (read-only): ${f.path} ---\n${f.content}`)
    .join("\n\n");

  const system =
    "You are a careful software engineer. You fix bugs in JavaScript code. " +
    "Reply with ONLY a JSON object, no markdown, in this exact shape: " +
    '{"path": "<file path>", "content": "<the COMPLETE corrected file>"}. ' +
    "Change only what is needed to fix the bug. Do not edit test files.";

  const user =
    `Bug description:\n${bugDescription}\n\n` +
    `Source files:\n${fileText}\n\n` +
    `Tests (do not modify):\n${testText}\n\n` +
    `Failing test output:\n${testOutput}`;

  const body = {
    model: MODEL,
    temperature: 0.2,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };

  // If the reply can't be parsed, ask again (up to 3 tries)
  let lastError;
  for (let i = 1; i <= 3; i++) {
    const data = await callGroq(body);
    try {
      const patch = extractJson(data.choices[0].message.content);
      if (!patch.path || typeof patch.content !== "string") {
        throw new Error("Model returned an invalid patch shape");
      }
      return patch;
    } catch (e) {
      lastError = e;
      console.log(`Bad model reply (${e.message}), asking again...`);
    }
  }
  throw lastError;
}

module.exports = { generatePatch };