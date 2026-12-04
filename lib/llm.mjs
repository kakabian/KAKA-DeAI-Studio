const RETRYABLE = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

function joinUrl(baseUrl, pathname) {
  return `${String(baseUrl || "").replace(/\/+$/, "")}${pathname}`;
}

export function stripFences(text) {
  return String(text || "")
    .replace(/^\s*```[a-zA-Z]*\s*/g, "")
    .replace(/```\s*$/g, "")
    .trim();
}

export function parseJsonLoose(text) {
  const raw = stripFences(text);
  const candidates = [raw];
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function callLLM(
  messages,
  config,
  { timeoutMs = 120000, maxTokens = 4096, temperature = 0.8, topP = 0.95, json = false, retries = 2 } = {}
) {
  if (!config.apiKey) {
    const error = new Error("未配置改写模型 API Key");
    error.code = "LLM_KEY_NOT_CONFIGURED";
    throw error;
  }
  if (!config.baseUrl || !config.model) {
    const error = new Error("请先填写 Base URL 和模型名");
    error.code = "BAD_REQUEST";
    throw error;
  }

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(joinUrl(config.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature,
          top_p: topP,
          max_tokens: maxTokens,
          ...(json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      lastError =
        error.name === "AbortError"
          ? Object.assign(new Error("改写模型超时"), { code: "LLM_TIMEOUT" })
          : error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
    clearTimeout(timer);

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) {
      const message =
        payload?.error?.message ||
        payload?.message ||
        `改写模型调用失败（HTTP ${response.status}）`;
      lastError = Object.assign(new Error(message), {
        code: response.status === 401 ? "LLM_KEY_INVALID" : "LLM_REQUEST_FAILED",
        status: response.status,
      });
      if (RETRYABLE.has(response.status) && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }

    const content =
      payload.choices?.[0]?.message?.content ??
      payload.output?.text ??
      payload.result ??
      "";
    if (!String(content).trim()) {
      lastError = Object.assign(new Error("改写模型返回空内容"), { code: "LLM_EMPTY_RESPONSE" });
      if (attempt < retries) continue;
      throw lastError;
    }
    return { content: String(content), usage: payload.usage || null };
  }
  throw lastError || new Error("改写模型调用失败");
}

export async function testLLM(profile) {
  const started = Date.now();
  const result = await callLLM(
    [
      { role: "system", content: "你是连通性测试助手。" },
      { role: "user", content: "只回复两个字：可用" },
    ],
    profile,
    { timeoutMs: 30000, maxTokens: 16, temperature: 0, topP: 1, retries: 0 }
  );
  return {
    ok: true,
    content: result.content.trim(),
    model: profile.model,
    baseUrl: profile.baseUrl,
    latencyMs: Date.now() - started,
  };
}

export function mergeUsage(a, b) {
  const result = { ...(a || {}) };
  for (const [key, value] of Object.entries(b || {})) {
    if (typeof value === "number") result[key] = (result[key] || 0) + value;
  }
  return result;
}
