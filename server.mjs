// KAKA 消痕工坊 · KaKa project maintenance.
// Rights and provenance: COPYRIGHT.md and THIRD_PARTY_NOTICES.md.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { PROVIDERS, getProvider } from "./lib/providers.mjs";
import { callLLM, testLLM, mergeUsage, parseJsonLoose } from "./lib/llm.mjs";
import { detectDocument } from "./lib/zhuque.mjs";
import { runPipeline } from "./lib/pipeline.mjs";
import { validateLine, splitLines } from "./lib/guards.mjs";
import { lineSystem, lineUser } from "./lib/prompts.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(__dirname, "data");
const runtimePath = path.join(__dirname, ".runtime.json");
const historyPath = path.join(dataDir, "history.json");

fs.mkdirSync(dataDir, { recursive: true });

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonFile(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf8");
}

const env = { ...parseEnvFile(path.join(__dirname, ".env")), ...process.env };
const runtime = readJsonFile(runtimePath, {});

const config = {
  port: Number(env.PORT || runtime.port || 5180),
  zhuqueKey: runtime.zhuqueKey || env.ZHUQUE_KEY || "",
  activeProvider: runtime.activeProvider || env.LLM_PROVIDER || "deepseek",
  profiles: { ...(runtime.profiles || {}) },
};

if (env.LLM_API_KEY && !config.profiles[config.activeProvider]?.apiKey) {
  const preset = getProvider(config.activeProvider);
  config.profiles[config.activeProvider] = {
    baseUrl: env.LLM_BASE_URL || preset.baseUrl,
    model: env.LLM_MODEL || preset.models?.[0] || "",
    apiKey: env.LLM_API_KEY,
  };
}

function persist() {
  writeJsonFile(runtimePath, {
    port: config.port,
    activeProvider: config.activeProvider,
    profiles: config.profiles,
    zhuqueKey: config.zhuqueKey,
  });
}

function activeProfile() {
  const preset = getProvider(config.activeProvider);
  const saved = config.profiles[config.activeProvider] || {};
  return {
    baseUrl: saved.baseUrl || preset.baseUrl || "",
    model: saved.model || preset.models?.[0] || "",
    apiKey: saved.apiKey || "",
  };
}

function mask(value) {
  if (!value) return "";
  if (value.length <= 10) return "已配置";
  return `${value.slice(0, 5)}…${value.slice(-4)}`;
}

function publicState() {
  const active = activeProfile();
  return {
    activeProvider: config.activeProvider,
    model: active.model,
    baseUrl: active.baseUrl,
    llmConfigured: Boolean(active.apiKey),
    apiKeyMasked: mask(active.apiKey),
    zhuqueConfigured: Boolean(config.zhuqueKey),
    zhuqueKeyMasked: mask(config.zhuqueKey),
    providers: PROVIDERS.map((provider) => {
      const saved = config.profiles[provider.id] || {};
      return {
        id: provider.id,
        label: provider.label,
        baseUrl: provider.baseUrl,
        models: provider.models,
        note: provider.note,
        configured: Boolean(saved.apiKey),
        savedBaseUrl: saved.baseUrl || "",
        savedModel: saved.model || "",
        apiKeyMasked: mask(saved.apiKey || ""),
      };
    }),
  };
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJson(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("JSON 格式错误"));
      }
    });
    req.on("error", reject);
  });
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, now: new Date().toISOString() });
  }

  if (req.method === "GET" && url.pathname === "/api/state") {
    return sendJson(res, 200, publicState());
  }

  if (req.method === "POST" && url.pathname === "/api/config") {
    const body = await readJson(req);
    const providerId = body.provider || config.activeProvider;
    const preset = getProvider(providerId);
    const current = config.profiles[providerId] || {};
    config.profiles[providerId] = {
      baseUrl: String(body.baseUrl ?? current.baseUrl ?? preset.baseUrl ?? "").trim(),
      model: String(body.model ?? current.model ?? preset.models?.[0] ?? "").trim(),
      apiKey: String(body.apiKey || current.apiKey || "").trim(),
    };
    config.activeProvider = providerId;
    if (typeof body.zhuqueKey === "string" && body.zhuqueKey.trim()) {
      config.zhuqueKey = body.zhuqueKey.trim();
    }
    persist();
    return sendJson(res, 200, publicState());
  }

  if (req.method === "POST" && url.pathname === "/api/test-llm") {
    const body = await readJson(req);
    const providerId = body.provider || config.activeProvider;
    const preset = getProvider(providerId);
    const saved = config.profiles[providerId] || {};
    const profile = {
      baseUrl: String(body.baseUrl || saved.baseUrl || preset.baseUrl || "").trim(),
      model: String(body.model || saved.model || preset.models?.[0] || "").trim(),
      apiKey: String(body.apiKey || saved.apiKey || "").trim(),
    };
    const result = await testLLM(profile);
    return sendJson(res, 200, result);
  }

  if (req.method === "POST" && url.pathname === "/api/detect") {
    const body = await readJson(req);
    const text = String(body.text || "").trim();
    if (!text) return sendJson(res, 400, { error: "待检测文本为空" });
    const started = Date.now();
    const result = await detectDocument(text, config.zhuqueKey, {
      detail: body.detail !== false,
      windows: Boolean(body.windows),
      maxSegments: Number(body.maxSegments || 80),
      merge: body.merge === true,
    });
    return sendJson(res, 200, {
      ...result,
      chars: text.replace(/\s/g, "").length,
      elapsedMs: Date.now() - started,
    });
  }

  if (req.method === "POST" && url.pathname === "/api/rewrite-line") {
    const body = await readJson(req);
    const line = String(body.text || "").trim();
    if (!line) return sendJson(res, 400, { error: "文本为空" });
    const glossary = body.glossary || {};
    const messages = [
      { role: "system", content: lineSystem({ type: body.type, level: body.level, glossary, style: body.style }) },
      { role: "user", content: lineUser(line, 0, 1) },
    ];
    const result = await callLLM(messages, activeProfile(), {
      timeoutMs: 120000,
      maxTokens: 2048,
      temperature: 0.9,
    });
    const output = String(result.content)
      .replace(/^\s*```[a-zA-Z]*\s*/g, "")
      .replace(/```\s*$/g, "")
      .trim();
    return sendJson(res, 200, {
      output,
      guard: validateLine(line, output, glossary),
      usage: result.usage || null,
    });
  }

  if (req.method === "POST" && url.pathname === "/api/pipeline") {
    const body = await readJson(req);
    const text = String(body.text || "").trim();
    if (!text) return sendJson(res, 400, { error: "待处理文本为空" });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    try {
      for await (const event of runPipeline({
        text,
        type: body.type || "novel",
        style: body.style || "deai",
        polish: body.polish === undefined ? undefined : Boolean(body.polish),
        version: body.version || "review",
        level: Number(body.level || 2),
        maxReviewRounds: Number(body.maxReviewRounds || 3),
        autoDetect: Boolean(body.autoDetect),
        autoFixRisky: Boolean(body.autoFixRisky),
        config: activeProfile(),
        zhuqueKey: config.zhuqueKey,
      })) {
        send(event);
        if (event.type === "done") {
          saveHistory({
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            type: body.type || "novel",
            version: body.version || "review",
            level: Number(body.level || 2),
            input: text,
            output: event.output,
            stats: event.stats,
          });
        }
      }
    } catch (error) {
      send({ type: "error", message: error.message || "处理失败", code: error.code || "PIPELINE_FAILED" });
    } finally {
      res.end();
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/history") {
    return sendJson(res, 200, { items: loadHistory() });
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/history/")) {
    const id = url.pathname.split("/").pop();
    const items = loadHistory().filter((item) => item.id !== id);
    writeJsonFile(historyPath, items);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: "接口不存在" });
}

function loadHistory() {
  const items = readJsonFile(historyPath, []);
  return Array.isArray(items) ? items : [];
}

function saveHistory(record) {
  const items = loadHistory();
  items.unshift(record);
  writeJsonFile(historyPath, items.slice(0, 60));
}

function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const filePath = path.join(publicDir, pathname);
  const relative = path.relative(publicDir, filePath);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    // Local browser requests only. Do not allow external pages to change keys,
    // redirect a saved provider endpoint, or launch billable API requests.
    const boundPort = server.address()?.port;
    const allowed = new Set([`127.0.0.1:${boundPort}`, `localhost:${boundPort}`]);
    const host = req.headers.host || "";
    if (!allowed.has(host) || req.headers["sec-fetch-site"] === "cross-site") {
      return sendJson(res, 403, { error: "仅允许本机同源访问" });
    }
    const origin = req.headers.origin;
    if (origin && ![...allowed].some(value => origin === `http://${value}`)) {
      return sendJson(res, 403, { error: "请求来源不受信任" });
    }
    const url = new URL(req.url, `http://${host}`);
    if (!allowed.has(url.host) || url.protocol !== "http:") {
      return sendJson(res, 403, { error: "请求目标不受信任" });
    }
    if (["POST", "PUT", "PATCH"].includes(req.method) &&
        (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") {
      return sendJson(res, 415, { error: "请使用 application/json" });
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}]`, error);
    if (!res.headersSent) {
      const status =
        error.code === "LLM_KEY_NOT_CONFIGURED" || error.code === "ZHUQUE_KEY_NOT_CONFIGURED" ? 401 : 500;
      sendJson(res, status, { error: error.message || "服务器错误", code: error.code || "INTERNAL_ERROR" });
    } else {
      res.end();
    }
  }
});

server.listen(config.port, "127.0.0.1", () => {
  const active = activeProfile();
  console.log(`KAKA 消痕工坊已启动：http://127.0.0.1:${config.port}`);
  console.log(`改写模型：${active.apiKey ? `${config.activeProvider} / ${active.model}` : "未配置"}`);
  console.log(`朱雀：${config.zhuqueKey ? "已配置" : "未配置"}`);
});
