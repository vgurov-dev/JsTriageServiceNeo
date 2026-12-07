import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));

const MODEL_TIMEOUT_MS = 300;
const TOPICS = ["delivery", "pricing", "other"];
const INVALID_INPUT = { status: "invalid_input" };
const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };
const NOT_FOUND = { status: "not_found" };
const SERVER_ERROR = { status: "server_error" };
const ready = (topic, draft) => ({ status: "ready", topic, draft });

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

// Читает тело запроса целиком и парсит JSON. Битый JSON бросает SyntaxError.
async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// Единственное место, где проверяется ответ AI.
function isValidModelResult(result) {
  return TOPICS.includes(result?.topic) && isNonEmptyString(result?.draft);
}

// Любой сбой модели (таймаут, ошибка, не-JSON) превращается в null.
async function askModel(text) {
  try {
    const raw = await classify(text, { signal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function handleTriage(request, response) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return json(response, 400, INVALID_INPUT);
  }

  const text = body?.text;
  if (!isNonEmptyString(text)) {
    return json(response, 400, INVALID_INPUT);
  }

  const result = await askModel(text);
  if (!isValidModelResult(result)) {
    return json(response, 200, MANUAL_REVIEW);
  }

  return json(response, 200, ready(result.topic, result.draft));
}

export const server = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (request.method !== "POST" || request.url !== "/api/triage") {
    return json(response, 404, NOT_FOUND);
  }
  try {
    await handleTriage(request, response);
  } catch {
    json(response, 500, SERVER_ERROR);
  }
});
