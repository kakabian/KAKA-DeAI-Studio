import crypto from "node:crypto";

const ENDPOINT = "https://ai-gateway.edgeone.link/v1/providers/zhuque-text/classify";
const CACHE_TTL_MS = 20 * 60 * 1000;
const cache = new Map();

function cacheKey(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

export function splitForDetect(text, maxChars = 900) {
  const normalized = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const raw = normalized.split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
  const result = [];
  for (const paragraph of raw.length ? raw : [normalized]) {
    if (paragraph.length <= maxChars) {
      result.push(paragraph);
      continue;
    }
    const sentences = paragraph.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [paragraph];
    let buffer = "";
    for (const sentence of sentences) {
      if ((buffer + sentence).length > maxChars && buffer) {
        result.push(buffer.trim());
        buffer = "";
      }
      buffer += sentence;
    }
    if (buffer.trim()) result.push(buffer.trim());
  }
  return result;
}

export function packParagraphs(text, target = 700) {
  const raw = String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const result = [];
  let buffer = [];
  let size = 0;
  for (const paragraph of raw) {
    if (size + paragraph.length > target && buffer.length) {
      result.push(buffer.join("\n\n"));
      buffer = [];
      size = 0;
    }
    buffer.push(paragraph);
    size += paragraph.length + 2;
  }
  if (buffer.length) result.push(buffer.join("\n\n"));
  return result;
}

export function bandOf(aigc) {
  if (aigc >= 0.99) return "ai";
  if (aigc >= 0.5) return "suspected";
  return "human";
}

function normalize(raw) {
  const labels = raw?.labels_ratio || {};
  const human = Number(labels["0"] ?? 0);
  const ai = Number(labels["1"] ?? 0);
  const suspected = Number(labels["2"] ?? 0);
  const softmax = Number(raw?.softmax_confidence ?? 0);
  const ratioConfidence = Number(raw?.ratio_confidence ?? ai + suspected);
  const segments = Array.isArray(raw?.segment_labels) ? raw.segment_labels : [];
  return {
    human,
    ai,
    suspected,
    confidence: softmax,
    softmax,
    ratioConfidence,
    aigc: ratioConfidence,
    band: bandOf(ratioConfidence),
    label: bandOf(ratioConfidence),
    segments,
    raw,
  };
}

export async function detectOne(text, key, { timeoutMs = 45000, isMerge = true } = {}) {
  if (!key) {
    throw Object.assign(new Error("未配置朱雀 API Key"), { code: "ZHUQUE_KEY_NOT_CONFIGURED" });
  }
  const trimmed = String(text || "").trim();
  if (!trimmed) {
    throw Object.assign(new Error("待检测文本为空"), { code: "EMPTY_TEXT" });
  }
  const hash = `${isMerge ? 1 : 0}:${cacheKey(trimmed)}`;
  const cached = cache.get(hash);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: trimmed, is_merge: isMerge }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw Object.assign(new Error("朱雀检测超时"), { code: "ZHUQUE_TIMEOUT" });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.status !== "success") {
    const message =
      payload?.error?.message ||
      payload?.msg ||
      payload?.message ||
      `朱雀检测失败（HTTP ${response.status}）`;
    const quota = /quota/i.test(message) || response.status === 402;
    throw Object.assign(
      new Error(
        quota
          ? `朱雀额度不足：${String(message).replace(/[.。]\s*$/, "")}。请到腾讯云 EdgeOne Makers 控制台查看 Makers 免费 token 用量，或换一个 Key。`
          : message
      ),
      {
        code: quota
          ? "ZHUQUE_QUOTA"
          : response.status === 401
            ? "ZHUQUE_KEY_INVALID"
            : "ZHUQUE_REQUEST_FAILED",
        status: response.status,
      }
    );
  }
  const normalized = normalize(payload);
  cache.set(hash, { at: Date.now(), value: normalized });
  return normalized;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function toParagraph(segment, index) {
  const conf = Number(segment?.conf ?? 0);
  const text = String(segment?.text || "").trim();
  const band = bandOf(conf);
  return {
    index,
    text,
    chars: text.replace(/\s/g, "").length,
    label: band,
    band,
    aigc: conf,
    confidence: conf,
    human: band === "human" ? 1 : 0,
    ai: band === "ai" ? 1 : 0,
    suspected: band === "suspected" ? 1 : 0,
    error: null,
  };
}

async function detectPackedWindows(text, key, maxWindows) {
  const windows = packParagraphs(text, 700).slice(0, maxWindows);
  return mapLimit(windows, 2, async (windowText, index) => {
    try {
      const result = await detectOne(windowText, key, { isMerge: false });
      const score = result.weightedAigc ?? result.aigc;
      return {
        index,
        text: windowText,
        chars: windowText.replace(/\s/g, "").length,
        aigc: score,
        band: bandOf(score),
        label: bandOf(score),
        confidence: result.confidence,
        above: score >= 0.5,
        error: null,
      };
    } catch (error) {
      return { index, text: windowText, chars: windowText.length, aigc: 0, band: "human", label: "human", error: error.message };
    }
  });
}

export async function detectDocument(
  text,
  key,
  { detail = true, maxSegments = 80, windows = false, maxWindows = 12, merge = false } = {}
) {
  const overall = await detectOne(text, key, { isMerge: merge });
  const source = String(text || "");

  let paragraphs = [];
  if (detail) {
    const segments = overall.segments || [];
    if (segments.length) {
      paragraphs = segments
        .filter((segment) => String(segment?.text || "").trim())
        .map((segment, index) => toParagraph(segment, index));
    } else {
      const packed = packParagraphs(source, 700).slice(0, maxSegments);
      paragraphs = (
        await mapLimit(packed, 2, async (windowText, index) => {
          try {
            const result = await detectOne(windowText, key, { isMerge: false });
            const score = result.weightedAigc ?? result.aigc;
            return {
              index,
              text: windowText,
              chars: windowText.replace(/\s/g, "").length,
              label: bandOf(score),
              band: bandOf(score),
              aigc: score,
              confidence: result.confidence,
              human: result.human,
              ai: result.ai,
              suspected: result.suspected,
              error: null,
            };
          } catch (error) {
            return { index, text: windowText, chars: windowText.length, label: "unknown", band: "human", aigc: 0, error: error.message };
          }
        })
      );
    }
  }

  const windowsDetail = windows ? await detectPackedWindows(source, key, maxWindows) : [];
  const segmentChars = paragraphs.reduce((sum, item) => sum + (item.chars || 0), 0);
  const docChars = source.replace(/\s/g, "").length;

  const ratios = {
    human: overall.human,
    ai: overall.ai,
    suspected: overall.suspected,
  };
  let weightedAigc = null;
  const fullCoverage = segmentChars > 0 && segmentChars >= docChars * 0.9;
  if (fullCoverage) {
    const sum = { human: 0, ai: 0, suspected: 0 };
    let confSum = 0;
    for (const item of paragraphs) {
      sum[item.band] += item.chars || 0;
      confSum += (item.aigc || 0) * (item.chars || 0);
    }
    weightedAigc = confSum / segmentChars;
    const degenerate = Math.max(ratios.human, ratios.ai, ratios.suspected) >= 0.999;
    if (degenerate) {
      ratios.human = sum.human / segmentChars;
      ratios.ai = sum.ai / segmentChars;
      ratios.suspected = sum.suspected / segmentChars;
    }
  }
  const riskShare = Math.min(1, Math.max(0, ratios.ai + ratios.suspected));
  const overallBand = ratios.ai >= 0.99 ? "ai" : riskShare >= 0.5 ? "suspected" : "human";

  return {
    ratios,
    aigc: overall.aigc,
    riskShare,
    weightedAigc,
    band: overallBand,
    label: overallBand,
    confidence: overall.confidence,
    ratioConfidence: overall.ratioConfidence,
    paragraphs: paragraphs.slice(0, maxSegments),
    paragraphCount: paragraphs.length,
    truncated: paragraphs.length > maxSegments,
    paragraphSkipped: !detail,
    segmentChars,
    docChars,
    coverage: docChars ? segmentChars / docChars : 0,
    windows: windowsDetail,
    source: windowsDetail.length ? "whole+segments+windows" : "whole+segments",
  };
}
