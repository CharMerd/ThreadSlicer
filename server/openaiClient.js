const OpenAI = require("openai");

const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function summarizeThread(threadText) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY not configured");
  }
  const basePrompt = buildPrompt(threadText);
  const response = await client.chat.completions.create({
    model: MODEL,
    temperature: 0.2,
    messages: basePrompt,
    response_format: { type: "json_object" },
  });
  const content = response.choices?.[0]?.message?.content?.trim();
  const parsed = parseStructured(content);
  return parsed;
}

function buildPrompt(threadText) {
  return [
    {
      role: "system",
      content: "You are an expert assistant that analyzes email threads and extracts key information in a structured way.",
    },
    {
      role: "user",
      content: `You will be given the text of an email thread.\n\nYour tasks:\n1. Summarize the entire thread in 4–6 sentences, focusing on what was discussed and outcomes.\n2. Extract all action items (who needs to do what).\n3. Extract all deadlines, including relative ones (\"by Friday\", \"ASAP\") and turn them into explicit text.\n4. Extract all decisions that were made.\n5. Extract any open questions that still need an answer.\n\nImportant:\n- Ignore email signatures, legal disclaimers, and quoted previous messages as much as possible.\n- Be concise but specific.\n\nReturn your answer in valid JSON in this exact structure:\n{\n  \"summary\": \"string\",\n  \"actions\": [\"string\"],\n  \"deadlines\": [\"string\"],\n  \"decisions\": [\"string\"],\n  \"open_questions\": [\"string\"]\n}\n\nHere is the email thread:\n---\n${threadText}\n---`,
    },
  ];
}

function parseStructured(text) {
  if (!text) throw new Error("Empty response from OpenAI");
  try {
    const json = JSON.parse(text);
    return normalize(json);
  } catch (err) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1) {
      return normalize(JSON.parse(text.slice(start, end + 1)));
    }
    throw new Error("Unable to parse OpenAI response as JSON");
  }
}

function normalize(payload) {
  return {
    summary: payload.summary || "",
    actions: Array.isArray(payload.actions) ? payload.actions : [],
    deadlines: Array.isArray(payload.deadlines) ? payload.deadlines : [],
    decisions: Array.isArray(payload.decisions) ? payload.decisions : [],
    open_questions: Array.isArray(payload.open_questions) ? payload.open_questions : [],
    model: MODEL,
  };
}

module.exports = { summarizeThread };
