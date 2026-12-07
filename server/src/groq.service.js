require("dotenv").config();

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "openai/gpt-oss-120b"
async function generatePatch({ bugDescription, files, testOutput }) {
  const fileText = files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join("\n\n");

  const system =
    "You are a careful software engineer. You fix bugs in JavaScript code. " +
    "Reply with ONLY a JSON object, no markdown, in this exact shape: " +
    '{"path": "<file path>", "content": "<the COMPLETE corrected file>"}. ' +
    "Change only what is needed to fix the bug. Do not edit test files.";

  const user =
    `Bug description:\n${bugDescription}\n\n` +
    `Source files:\n${fileText}\n\n` +
    `Failing test output:\n${testOutput}`;

  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Groq API error ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  const patch = JSON.parse(data.choices[0].message.content);

  if (!patch.path || typeof patch.content !== "string") {
    throw new Error("Model returned an invalid patch shape");
  }
  return patch;
}

module.exports = { generatePatch };