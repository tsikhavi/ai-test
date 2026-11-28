import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));

const TOPICS = new Set(["delivery", "pricing", "other"]);
const AI_TIMEOUT_MS = 300;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

function validText(text) {
  return typeof text === "string" && text.trim().length > 0;
}

function validResult(value) {
  return (
    value &&
    typeof value === "object" &&
    TOPICS.has(value.topic) &&
    typeof value.draft === "string" &&
    value.draft.trim().length > 0
  );
}

async function runAi(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const raw = await classify(text, { signal: controller.signal });
    const parsed = JSON.parse(raw);
    return validResult(parsed) ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handleTriage(request, response) {
  const body = await readJsonBody(request);

  // empty / missing / non-string / broken JSON
  if (!body || !validText(body.text)) {
    return json(response, 400, { status: "invalid_input" });
  }

  const result = await runAi(body.text);

  // timeout / model error / bad JSON / bad topic / empty draft
  if (!result) {
    return json(response, 200, { status: "manual_review", topic: null, draft: null });
  }

  return json(response, 200, {
    status: "ready",
    topic: result.topic,
    draft: result.draft,
  });
}

createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }

  if (request.method !== "POST" || request.url !== "/api/triage") {
    return json(response, 404, { status: "not_found" });
  }

  try {
    await handleTriage(request, response);
  } catch {
    json(response, 500, { status: "server_error" });
  }
}).listen(Number(process.env.PORT || 3000), "127.0.0.1");