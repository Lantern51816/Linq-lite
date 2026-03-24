const http = require("http");
const https = require("https");
const fs = require("fs/promises");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = 3000;
const ROOT = __dirname;
const DB_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DB_DIR, "words-db.json");
const AI_CONFIG_FILE = path.join(DB_DIR, "ai-config.json");
const AI_LOG_FILE = path.join(DB_DIR, "ai-debug.log");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon"
};

async function ensureDb() {
  await fs.mkdir(DB_DIR, { recursive: true });
  try {
    await fs.access(DB_FILE);
  } catch {
    await fs.writeFile(DB_FILE, JSON.stringify({ words: {} }, null, 2));
  }

  try {
    await fs.access(AI_CONFIG_FILE);
  } catch {
    await fs.writeFile(
      AI_CONFIG_FILE,
      JSON.stringify(
        {
          baseUrl: "https://api.moleapi.com/v1/chat/completions",
          apiKey: "",
          model: "gpt-5-mini"
        },
        null,
        2
      )
    );
  }

  try {
    await fs.access(AI_LOG_FILE);
  } catch {
    await fs.writeFile(AI_LOG_FILE, "");
  }
}

async function readDb() {
  await ensureDb();
  const raw = await fs.readFile(DB_FILE, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed.words || typeof parsed.words !== "object") {
    parsed.words = {};
  }
  return parsed;
}

async function writeDb(data) {
  await ensureDb();
  await fs.writeFile(DB_FILE, JSON.stringify(data, null, 2));
}

async function readAiConfig() {
  await ensureDb();
  const raw = await fs.readFile(AI_CONFIG_FILE, "utf8");
  const parsed = JSON.parse(raw);
  return {
    baseUrl: parsed.baseUrl || "https://api.moleapi.com/v1/chat/completions",
    apiKey: parsed.apiKey || "",
    model: parsed.model || "gpt-5-mini"
  };
}

async function writeAiConfig(config) {
  await ensureDb();
  await fs.writeFile(
    AI_CONFIG_FILE,
    JSON.stringify(
      {
        baseUrl: config.baseUrl || "https://api.moleapi.com/v1/chat/completions",
        apiKey: config.apiKey || "",
        model: config.model || "gpt-5-mini"
      },
      null,
      2
    )
  );
}

async function appendAiLog(message, extra = null) {
  await ensureDb();
  const line = [
    `[${new Date().toISOString()}]`,
    message,
    extra ? JSON.stringify(extra) : ""
  ]
    .filter(Boolean)
    .join(" ");
  await fs.appendFile(AI_LOG_FILE, `${line}\n`);
}

async function readRecentAiLogs(limit = 80) {
  await ensureDb();
  const raw = await fs.readFile(AI_LOG_FILE, "utf8");
  return raw.split(/\r?\n/).filter(Boolean).slice(-limit);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": CONTENT_TYPES[".json"] });
  res.end(JSON.stringify(payload));
}

async function serveStatic(req, res) {
  const reqPath = req.url === "/" ? "/index.html" : req.url;
  const filePath = path.join(ROOT, decodeURIComponent(reqPath));
  if (!filePath.startsWith(ROOT)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  try {
    const file = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[ext] || "application/octet-stream"
    });
    res.end(file);
  } catch {
    sendJson(res, 404, { error: "Not found" });
  }
}

async function handleWordsApi(req, res) {
  if (req.method === "GET") {
    const db = await readDb();
    sendJson(res, 200, db);
    return;
  }

  if (req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", async () => {
      try {
        const payload = body ? JSON.parse(body) : {};
        const updates = Array.isArray(payload.words) ? payload.words : [];
        const db = await readDb();

        updates.forEach((entry) => {
          if (!entry.word) {
            return;
          }
          db.words[entry.word] = {
            original: entry.original || entry.word,
            status: entry.status === "learning" ? "learning" : "known",
            meaning: entry.meaning || "",
            analysis: entry.analysis || "",
            context: entry.context || "",
            reviewAddedAt: entry.reviewAddedAt || 0
          };
        });

        await writeDb(db);
        sendJson(res, 200, db);
      } catch {
        sendJson(res, 400, { error: "Invalid payload" });
      }
    });
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
}

function postJson(targetUrl, payload, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(targetUrl);
    const body = JSON.stringify(payload);
    const transport = parsedUrl.protocol === "http:" ? http : https;
    const request = transport.request(
      parsedUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          ...headers
        }
      },
      (response) => {
        let data = "";
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => {
          resolve({
            statusCode: response.statusCode || 500,
            body: data
          });
        });
      }
    );

    request.on("error", reject);
    request.write(body);
    request.end();
  });
}

function extractOutputText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text) {
    return payload.output_text;
  }

  const outputs = Array.isArray(payload.output) ? payload.output : [];
  for (const item of outputs) {
    const contentItems = Array.isArray(item.content) ? item.content : [];
    for (const content of contentItems) {
      if (typeof content.text === "string" && content.text) {
        return content.text;
      }
    }
  }

  return "";
}

function extractChatCompletionText(payload) {
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
  return choice?.message?.content || "";
}

async function handleAiConfig(req, res) {
  if (req.method === "GET") {
    const config = await readAiConfig();
    sendJson(res, 200, config);
    return;
  }

  if (req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", async () => {
      try {
        const payload = body ? JSON.parse(body) : {};
        const config = {
          baseUrl: (payload.baseUrl || "").trim() || "https://api.moleapi.com/v1/chat/completions",
          apiKey: (payload.apiKey || "").trim(),
          model: (payload.model || "").trim() || "gpt-5-mini"
        };
        await writeAiConfig(config);
        await appendAiLog("AI config saved", {
          baseUrl: config.baseUrl,
          model: config.model,
          hasApiKey: Boolean(config.apiKey)
        });
        sendJson(res, 200, config);
      } catch {
        sendJson(res, 400, { error: "Invalid AI config" });
      }
    });
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
}

async function handleAiLogs(req, res) {
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const logs = await readRecentAiLogs();
  sendJson(res, 200, { logs });
}

async function handleExplainWord(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });

  req.on("end", async () => {
    try {
      const payload = body ? JSON.parse(body) : {};
      const word = (payload.word || "").trim();
      const sentence = (payload.sentence || "").trim();
      const lessonTitle = (payload.lessonTitle || "").trim();
      const aiConfig = await readAiConfig();
      const apiKey = aiConfig.apiKey || process.env.OPENAI_API_KEY || "";

      if (!word) {
        await appendAiLog("AI explain rejected: missing word");
        sendJson(res, 400, { error: "Word is required" });
        return;
      }

      if (!apiKey) {
        await appendAiLog("AI explain rejected: missing API key");
        sendJson(res, 400, { error: "AI API key is not configured" });
        return;
      }

      const baseUrl = aiConfig.baseUrl || "https://api.moleapi.com/v1/chat/completions";
      const usesChatCompletions = /\/chat\/completions\/?$/i.test(baseUrl);
      await appendAiLog("AI explain started", {
        word,
        model: aiConfig.model || "gpt-5-mini",
        baseUrl,
        mode: usesChatCompletions ? "chat_completions" : "responses"
      });
      const schema = {
        type: "object",
        additionalProperties: false,
        properties: {
          chinese_meaning: { type: "string" },
          analysis: { type: "string" }
        },
        required: ["chinese_meaning", "analysis"]
      };

      const responsePayload = usesChatCompletions
        ? {
            model: aiConfig.model || "gpt-5-mini",
            messages: [
              {
                role: "system",
                content:
                  "You explain vocabulary for Chinese learners using the provided sentence context. Return only JSON with keys chinese_meaning and analysis. chinese_meaning should be the meaning of the word in this sentence, in concise Chinese. analysis should focus on in-context usage: part of speech and what it means here. If the sentence meaning is close to the word's common/core meaning, just explain it normally and keep analysis minimal. Do not explicitly compare it to the common meaning unless there is a meaningful contextual difference. Only add detailed explanation when the context clearly changes the nuance, tone, or implied meaning. Keep analysis under 120 Chinese characters when possible."
              },
              {
                role: "user",
                content: `Word: ${word}\nLesson: ${lessonTitle}\nSentence: ${sentence}`
              }
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "word_explanation",
                strict: true,
                schema
              }
            }
          }
        : {
            model: aiConfig.model || "gpt-5-mini",
            reasoning: { effort: "low" },
            input: [
              {
                role: "developer",
                content:
                  "You explain vocabulary for Chinese learners using the provided sentence context. Return only JSON with keys chinese_meaning and analysis. chinese_meaning should be the meaning of the word in this sentence, in concise Chinese. analysis should focus on in-context usage: part of speech and what it means here. If the sentence meaning is close to the word's common/core meaning, just explain it normally and keep analysis minimal. Do not explicitly compare it to the common meaning unless there is a meaningful contextual difference. Only add detailed explanation when the context clearly changes the nuance, tone, or implied meaning. Keep analysis under 120 Chinese characters when possible."
              },
              {
                role: "user",
                content: `Word: ${word}\nLesson: ${lessonTitle}\nSentence: ${sentence}`
              }
            ],
            text: {
              format: {
                type: "json_schema",
                name: "word_explanation",
                strict: true,
                schema
              }
            }
          };

      const response = await postJson(baseUrl, responsePayload, {
        Authorization: `Bearer ${apiKey}`
      });

      if (response.statusCode < 200 || response.statusCode >= 300) {
        let detail = "";
        try {
          const parsedError = JSON.parse(response.body);
          detail = parsedError.error?.message || parsedError.error || "";
        } catch {
          detail = response.body || "";
        }
        await appendAiLog("AI upstream error", {
          statusCode: response.statusCode,
          detail
        });
        sendJson(res, 502, { error: detail || "AI request failed" });
        return;
      }

      const parsed = JSON.parse(response.body);
      const outputText = usesChatCompletions ? extractChatCompletionText(parsed) : extractOutputText(parsed);
      await appendAiLog("AI raw response received", {
        outputPreview: outputText.slice(0, 400)
      });
      const result = JSON.parse(outputText);
      await appendAiLog("AI explain succeeded", {
        word,
        chinese_meaning: result.chinese_meaning,
        analysis: result.analysis
      });
      sendJson(res, 200, result);
    } catch (error) {
      await appendAiLog("AI explain failed", {
        message: error.message || "unknown error",
        stack: error.stack || ""
      });
      sendJson(res, 500, { error: error.message || "Failed to explain word" });
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/words")) {
    await handleWordsApi(req, res);
    return;
  }

  if (req.url.startsWith("/api/ai-config")) {
    await handleAiConfig(req, res);
    return;
  }

  if (req.url.startsWith("/api/ai-logs")) {
    await handleAiLogs(req, res);
    return;
  }

  if (req.url.startsWith("/api/explain-word")) {
    await handleExplainWord(req, res);
    return;
  }

  await serveStatic(req, res);
});

ensureDb()
  .then(() => {
    server.listen(PORT, HOST, () => {
      process.stdout.write(`LingQ Lite server running at http://${HOST}:${PORT}\n`);
    });
  })
  .catch((error) => {
    process.stderr.write(`${error.stack || error}\n`);
    process.exit(1);
  });
