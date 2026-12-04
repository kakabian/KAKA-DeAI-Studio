const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const state = {
  type: "novel",
  version: "review",
  level: 2,
  style: "deai",
  input: "",
  lines: [],
  glossary: null,
  detection: null,
  stats: null,
  running: false,
  providers: [],
  activeProvider: "deepseek",
  mode: "single",
  batch: [],
  batchRunning: false,
  batchStop: false,
  batchPreviewId: null,
  beforeDetection: null,
};

const typeLabels = { novel: "小说", script: "剧本", media: "公众号", paper: "报告" };
const versionLabels = { fast: "快速", review: "审校", paper: "学术" };

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function api(pathname, options = {}) {
  const response = await fetch(pathname, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`);
  return data;
}

/* ---------- segments ---------- */

function bindSeg(id, key, cast = String) {
  const root = $(id);
  root.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    [...root.children].forEach((child) => child.classList.toggle("active", child === button));
    state[key] = cast(button.dataset.value);
  });
}

bindSeg("#typeSeg", "type");
bindSeg("#versionSeg", "version");
bindSeg("#levelSeg", "level", Number);
bindSeg("#styleSeg", "style");

/* ---------- config ---------- */

async function loadState() {
  const data = await api("/api/state");
  state.providers = data.providers || [];
  state.activeProvider = data.activeProvider;
  const llmChip = $("#llmChip");
  llmChip.textContent = data.llmConfigured ? `${data.activeProvider} / ${data.model}` : "模型未配置";
  llmChip.className = `chip ${data.llmConfigured ? "ok" : "warn"}`;
  const zqChip = $("#zqChip");
  zqChip.textContent = data.zhuqueConfigured ? "朱雀已配置" : "朱雀未配置";
  zqChip.className = `chip ${data.zhuqueConfigured ? "ok" : "warn"}`;
  return data;
}

function fillProviderForm(providerId) {
  const provider = state.providers.find((item) => item.id === providerId) || state.providers[0];
  if (!provider) return;
  $("#baseUrl").value = provider.savedBaseUrl || provider.baseUrl || "";
  $("#model").value = provider.savedModel || provider.models?.[0] || "";
  $("#apiKey").value = "";
  $("#apiKey").placeholder = provider.configured ? `已保存：${provider.apiKeyMasked}` : "填写 API Key";
  $("#providerNote").textContent = provider.note || "";
  const list = $("#modelList");
  list.innerHTML = "";
  for (const model of provider.models || []) {
    const option = document.createElement("option");
    option.value = model;
    list.appendChild(option);
  }
}

function openSettings() {
  const select = $("#providerSelect");
  select.innerHTML = "";
  for (const provider of state.providers) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.label + (provider.configured ? " ✓" : "");
    select.appendChild(option);
  }
  select.value = state.activeProvider;
  fillProviderForm(state.activeProvider);
  $("#testResult").textContent = "";
  $("#settingsModal").hidden = false;
}

$("#settingsBtn").addEventListener("click", openSettings);
$("#closeSettings").addEventListener("click", () => ($("#settingsModal").hidden = true));
$("#settingsModal").addEventListener("click", (event) => {
  if (event.target.id === "settingsModal") $("#settingsModal").hidden = true;
});

$("#providerSelect").addEventListener("change", (event) => {
  fillProviderForm(event.target.value);
});

$("#testBtn").addEventListener("click", async () => {
  const button = $("#testBtn");
  button.disabled = true;
  $("#testResult").textContent = "测试中…";
  try {
    const result = await api("/api/test-llm", {
      method: "POST",
      body: JSON.stringify({
        provider: $("#providerSelect").value,
        baseUrl: $("#baseUrl").value.trim(),
        model: $("#model").value.trim(),
        apiKey: $("#apiKey").value.trim(),
      }),
    });
    $("#testResult").textContent = `可用 · ${result.latencyMs}ms · ${result.model}`;
  } catch (error) {
    $("#testResult").textContent = `失败：${error.message}`;
  } finally {
    button.disabled = false;
  }
});

$("#saveSettings").addEventListener("click", async () => {
  const button = $("#saveSettings");
  button.disabled = true;
  try {
    await api("/api/config", {
      method: "POST",
      body: JSON.stringify({
        provider: $("#providerSelect").value,
        baseUrl: $("#baseUrl").value.trim(),
        model: $("#model").value.trim(),
        apiKey: $("#apiKey").value.trim(),
        zhuqueKey: $("#zhuqueKey").value.trim(),
      }),
    });
    await loadState();
    $("#settingsModal").hidden = true;
  } catch (error) {
    $("#testResult").textContent = `保存失败：${error.message}`;
  } finally {
    button.disabled = false;
  }
});

/* ---------- input ---------- */

const inputEl = $("#input");
inputEl.addEventListener("input", () => {
  state.input = inputEl.value;
  state.beforeDetection = null;
  $("#inChars").textContent = `${inputEl.value.replace(/\s/g, "").length} 字`;
});

$("#clearBtn").addEventListener("click", () => {
  inputEl.value = "";
  state.input = "";
  $("#inChars").textContent = "0 字";
});

$("#importBtn").addEventListener("click", () => $("#fileInput").click());
$("#fileInput").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  inputEl.value = text;
  state.input = text;
  $("#inChars").textContent = `${text.replace(/\s/g, "").length} 字`;
  event.target.value = "";
});

/* ---------- timeline ---------- */

const timelineEl = $("#timeline");
let timeline = [];

function resetTimeline() {
  timeline = [];
  timelineEl.innerHTML = "";
}

function timelineItem(id) {
  return timeline.find((item) => item.id === id);
}

function addTimelineItem(id, title, detail = "", status = "active") {
  let item = timelineItem(id);
  if (!item) {
    item = { id, title, detail, status, changes: [] };
    timeline.push(item);
  } else {
    item.title = title;
    if (detail) item.detail = detail;
    item.status = status;
  }
  renderTimeline();
  return item;
}

function updateTimelineItem(id, patch) {
  const item = timelineItem(id);
  if (!item) return;
  Object.assign(item, patch);
  renderTimeline();
}

function renderTimeline() {
  if (!timeline.length) {
    timelineEl.innerHTML = '<li class="timeline-empty">等待开始</li>';
    return;
  }
  timelineEl.innerHTML = "";
  for (const item of timeline) {
    const li = document.createElement("li");
    li.className = `tl-item ${item.status}`;
    const dot = document.createElement("span");
    dot.className = "tl-dot";
    const main = document.createElement("div");
    main.className = "tl-main";
    const title = document.createElement("div");
    title.className = "tl-title";
    title.textContent = item.title;
    main.appendChild(title);
    if (item.detail) {
      const detail = document.createElement("div");
      detail.className = "tl-detail";
      detail.textContent = item.detail;
      main.appendChild(detail);
    }
    if (item.changes?.length) {
      const list = document.createElement("ul");
      list.className = "tl-changes";
      for (const change of item.changes) {
        const entry = document.createElement("li");
        if (change.applied === false) {
          entry.className = "skip";
          entry.textContent = `第 ${change.line} 行跳过：${change.reason || "未应用"}`;
        } else {
          const before = document.createElement("span");
          before.className = "before";
          before.textContent = change.before || "";
          const after = document.createElement("span");
          after.className = "after";
          after.textContent = change.after || "";
          entry.append(`第 ${change.line} 行 `, before, " → ", after);
          if (change.reason) entry.append(`（${change.reason}）`);
        }
        list.appendChild(entry);
      }
      main.appendChild(list);
    }
    li.append(dot, main);
    timelineEl.appendChild(li);
  }
  timelineEl.scrollTop = timelineEl.scrollHeight;
}

/* ---------- output ---------- */

function lineStats() {
  const text = state.lines.map((line) => line.text || line.original).join("\n");
  return { text, chars: text.replace(/\s/g, "").length };
}

function renderOutput() {
  const root = $("#output");
  if (!state.lines.length) {
    root.innerHTML = '<div class="placeholder">改写结果会逐段显示在这里</div>';
    $("#outChars").textContent = "0 字";
    return;
  }
  const showOrigin = $("#showDiff").checked;
  root.innerHTML = "";
  for (const line of state.lines) {
    const row = document.createElement("div");
    row.className = "out-line";
    const changed = line.original && line.text && line.original.trim() !== line.text.trim();
    if (changed) row.classList.add("changed");
    if (line.problems?.length) row.classList.add("risky");
    if (showOrigin && changed) row.classList.add("show-origin");

    if (changed) {
      const origin = document.createElement("div");
      origin.className = "origin";
      origin.textContent = line.original;
      row.appendChild(origin);
    }
    const text = document.createElement("div");
    text.className = "text";
    text.textContent = line.text || line.original;
    row.appendChild(text);

    const actions = document.createElement("div");
    actions.className = "line-actions";
    const redo = document.createElement("button");
    redo.textContent = "重写";
    redo.addEventListener("click", () => rewriteLine(line));
    const restore = document.createElement("button");
    restore.textContent = "还原";
    restore.addEventListener("click", () => {
      line.text = line.original;
      line.problems = [];
      renderOutput();
    });
    actions.append(redo, restore);
    row.appendChild(actions);
    root.appendChild(row);
  }
  $("#outChars").textContent = `${lineStats().chars} 字`;
}

async function rewriteLine(line) {
  if (state.running) return;
  line.text = "改写中…";
  renderOutput();
  try {
    const result = await api("/api/rewrite-line", {
      method: "POST",
      body: JSON.stringify({
        text: line.original,
        type: state.type,
        level: state.level,
        style: state.style,
        glossary: state.glossary,
      }),
    });
    line.text = result.output;
    line.problems = result.guard?.problems || [];
  } catch (error) {
    line.text = line.original;
    line.problems = [error.message];
  }
  renderOutput();
}

$("#showDiff").addEventListener("change", renderOutput);

$("#copyBtn").addEventListener("click", async () => {
  const text = lineStats().text;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    $("#copyBtn").textContent = "已复制";
    setTimeout(() => ($("#copyBtn").textContent = "复制"), 1200);
  } catch {
    $("#copyBtn").textContent = "复制失败";
  }
});

$("#downloadBtn").addEventListener("click", () => {
  const text = lineStats().text;
  if (!text) return;
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `消痕结果-${new Date().toISOString().slice(0, 10)}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
});

/* ---------- detection ---------- */

function detectAdvice(aigc) {
  if (aigc < 0.05) return "建议：风险很低，可以不消痕";
  if (aigc < 0.3) return "建议：风险较低，可以先不改";
  if (aigc < 0.5) return "建议：有一点风险，建议消痕";
  if (aigc < 0.8) return "建议：风险偏高，优先消痕";
  return "建议：高度疑似 AI，必须消痕";
}

function renderDetection(result, source = "") {
  const root = $("#detectBody");
  if (!result) {
    root.innerHTML = '<div class="muted">未检测</div>';
    return;
  }
  const human = Math.round((result.ratios?.human || 0) * 1000) / 10;
  const ai = Math.round((result.ratios?.ai || 0) * 1000) / 10;
  const suspected = Math.round((result.ratios?.suspected || 0) * 1000) / 10;
  const aigc =
    typeof result.riskShare === "number"
      ? result.riskShare
      : typeof result.aigc === "number"
        ? result.aigc
        : result.confidence || 0;
  const aiRatio = result.ratios?.ai || 0;
  const band =
    result.band || (aiRatio >= 0.99 ? "ai" : aigc >= 0.5 ? "suspected" : "human");
  const hasAvg = typeof result.weightedAigc === "number";
  const valueBand = hasAvg
    ? result.weightedAigc >= 0.99
      ? "ai"
      : result.weightedAigc >= 0.5
        ? "suspected"
        : "human"
    : band;
  const bandText = { human: "人工特征", suspected: "疑似 AI", ai: "AI 特征" }[valueBand] || "未知";
  const humanDeg = human * 3.6;
  const suspectedDeg = humanDeg + suspected * 3.6;

  root.innerHTML = "";
  if (source) {
    const caption = document.createElement("div");
    caption.className = "detect-source";
    caption.textContent = `检测对象：${source}`;
    root.appendChild(caption);
  }

  const head = document.createElement("div");
  head.className = "detect-head";
  const big = document.createElement("strong");
  big.className = `aigc ${valueBand}`;
  big.textContent = hasAvg ? result.weightedAigc.toFixed(4) : `${(aigc * 100).toFixed(1)}%`;
  const headText = document.createElement("div");
  headText.className = "detect-head-text";
  const shareLine = hasAvg ? `<b>风险内容占比 ${(aigc * 100).toFixed(1)}%</b> · ` : "";
  headText.innerHTML = `${hasAvg ? "整体 AIGC 值" : "AIGC 风险占比"}<br><span class="muted">${bandText}（0–0.5 人工 / 0.5–0.99 疑似 / 0.99–1 AI）<br>${shareLine}${detectAdvice(aigc)}</span>`;
  head.append(big, headText);
  root.appendChild(head);

  const row = document.createElement("div");
  row.className = "ring-row";
  const ring = document.createElement("div");
  ring.className = "ring";
    ring.style.background = `conic-gradient(#2f7d5f 0deg ${humanDeg}deg, #a9762f ${humanDeg}deg ${suspectedDeg}deg, #a8453a ${suspectedDeg}deg 360deg)`;
  const legend = document.createElement("div");
  legend.className = "ring-legend";
  legend.innerHTML =
    `<div><i class="dot human"></i>人工特征 <b>${human.toFixed(1)}%</b></div>` +
    `<div><i class="dot suspected"></i>疑似 AI <b>${suspected.toFixed(1)}%</b></div>` +
    `<div><i class="dot ai"></i>AI 特征 <b>${ai.toFixed(1)}%</b></div>`;
  row.append(ring, legend);

  root.appendChild(row);

  const paragraphs = result.paragraphs || [];
  if (paragraphs.length) {
    const segChars = paragraphs.reduce((sum, item) => sum + (item.chars || 0), 0);
    const totalChars = result.chars || segChars || 1;
    const table = document.createElement("div");
    table.className = "segment-table";
    const headRow = document.createElement("div");
    headRow.className = "seg-head";
    headRow.innerHTML = "<span>片段</span><span>字数</span><span>占比</span><span>AIGC值</span>";
    table.appendChild(headRow);
    const scroll = document.createElement("div");
    scroll.className = "segment-scroll";
    for (const paragraph of paragraphs.slice(0, 60)) {
      const line = document.createElement("div");
      line.className = "seg-row";
      const value = typeof paragraph.aigc === "number" ? paragraph.aigc : paragraph.confidence || 0;
      const kind = paragraph.band || paragraph.label || (value >= 0.99 ? "ai" : value >= 0.5 ? "suspected" : "human");
      const cells = [
        `${paragraph.index + 1}`,
        `${paragraph.chars || 0}`,
        `${(((paragraph.chars || 0) / totalChars) * 100).toFixed(2)}%`,
      ];
      cells.forEach((text) => {
        const cell = document.createElement("span");
        cell.textContent = text;
        line.appendChild(cell);
      });
      const score = document.createElement("span");
      score.className = `seg-score ${kind}`;
      score.textContent = value.toFixed(4);
      line.appendChild(score);
      line.title = paragraph.text || "";
      scroll.appendChild(line);
    }
    table.appendChild(scroll);
    root.appendChild(table);
    const metaParts = [`共 ${paragraphs.length} 段`, `覆盖 ${segChars}/${totalChars} 字`];
    if (paragraphs.length > 60) metaParts.push("仅显示前 60 段");
    if (typeof result.elapsedMs === "number") metaParts.push(`${(result.elapsedMs / 1000).toFixed(1)}s`);
    const meta = document.createElement("div");
    meta.className = "seg-meta muted";
    meta.textContent = metaParts.join(" · ");
    root.appendChild(meta);
    if (segChars < totalChars * 0.9) {
      const warn = document.createElement("div");
      warn.className = "seg-meta muted";
      warn.textContent = "注意：朱雀只返回了部分片段，占比已按全文计算";
      root.appendChild(warn);
    }
  } else if (result.paragraphSkipped) {
    const note = document.createElement("div");
    note.className = "muted";
    note.textContent = "仅检测整篇，未做分段解析";
    root.appendChild(note);
  }

  if (source === "改写稿" && state.beforeDetection) {
    const before = Math.round((state.beforeDetection.ratios?.human || 0) * 1000) / 10;
    const after = human;
    const compare = document.createElement("div");
    compare.className = `detect-compare ${after >= before ? "up" : "down"}`;
    compare.textContent = `改写前 人工 ${before.toFixed(1)}% → 改写后 人工 ${after.toFixed(1)}%`;
    root.appendChild(compare);
  }
}

$("#detectBtn").addEventListener("click", async () => {
  const text = state.lines.length ? lineStats().text : state.input.trim();
  if (!text) return;
  const button = $("#detectBtn");
  button.disabled = true;
  button.textContent = "检测中…";
  try {
    const merge = !$("#detectSplit").checked;
    const result = await api("/api/detect", { method: "POST", body: JSON.stringify({ text, merge }) });
    state.detection = result;
    renderDetection(result, state.lines.length ? "改写稿" : "原稿");
  } catch (error) {
    $("#detectBody").innerHTML = `<div class="muted">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = "复检";
  }
});

$("#detectInputBtn").addEventListener("click", async () => {
  const text = inputEl.value.trim();
  if (!text) {
    $("#statusText").textContent = "请先粘贴正文";
    return;
  }
  const button = $("#detectInputBtn");
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "检测中…";
  $("#statusText").textContent = "朱雀检测中…";
  try {
    const merge = !$("#detectSplit").checked;
    const result = await api("/api/detect", { method: "POST", body: JSON.stringify({ text, merge }) });
    state.beforeDetection = result;
    state.detection = result;
    renderDetection(result, "原稿");
    const human = (result.ratios?.human || 0) * 100;
    const suspected = (result.ratios?.suspected || 0) * 100;
    const chars = text.replace(/\s/g, "").length;
    $("#statusText").textContent = `原稿 ${chars} 字 · 人工 ${human.toFixed(1)}% · 疑似 ${suspected.toFixed(1)}%`;
    addTimelineItem(
      "pre-detect",
      "原稿检测",
      human >= 95 ? "人工比例很高，这篇可以不改" : `人工 ${human.toFixed(1)}%，建议消痕`,
      human >= 95 ? "done" : "active"
    );
  } catch (error) {
    $("#detectBody").innerHTML = `<div class="muted">${escapeHtml(error.message)}</div>`;
    $("#statusText").textContent = `检测失败：${error.message}`;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
});

/* ---------- pipeline ---------- */

async function streamPipeline(body, onEvent) {
  const response = await fetch("/api/pipeline", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `启动失败（${response.status}）`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const dataLines = chunk
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());
      if (!dataLines.length) continue;
      let event;
      try {
        event = JSON.parse(dataLines.join("\n"));
      } catch {
        continue;
      }
      onEvent(event);
      if (event.type === "error") throw new Error(event.message);
    }
  }
}

function pipelineBody(text) {
  return {
    text,
    type: state.type,
    version: state.version,
    level: state.level,
    style: state.style,
    autoDetect: $("#autoDetect").checked,
    autoFixRisky: $("#autoFixRisky").checked,
    maxReviewRounds: state.version === "fast" ? 1 : 2,
  };
}

function createEventHandler(text, preview, onDone) {
  return (event) => {
        if (event.type === "stage") {
          const names = {
            prepare: "准备与实体提取",
            rewrite: "逐段改写",
            polish: "整体润色",
            review: "审校代理",
            detect: "朱雀复检",
          };
          const title = names[event.stage] || event.stage;
          if (event.status === "start") {
            addTimelineItem(event.stage, title, "", "active");
            $("#statusText").textContent = title;
          } else {
            updateTimelineItem(event.stage, {
              status: "done",
              detail:
                event.stage === "review"
                  ? `共 ${event.rounds} 轮`
                  : event.stage === "rewrite"
                    ? `${event.total} 段`
                    : "",
            });
          }
        }
        if (event.type === "glossary") {
          state.glossary = event.glossary;
          const names = event.glossary?.names || [];
          updateTimelineItem("prepare", {
            detail: names.length ? `锁定人名：${names.join("、")}` : "未发现需锁定的人名",
          });
        }
        if (event.type === "progress") {
          updateTimelineItem(event.stage, { detail: event.message });
        }
        if (event.type === "line") {
          preview.set(event.index, {
            original: event.original,
            text: event.text,
            problems: event.problems,
          });
          updateTimelineItem("rewrite", { detail: `已改写 ${event.done}/${event.total} 段` });
        }
        if (event.type === "review") {
          const item = timelineItem(`review-${event.round}-${event.window}`) || null;
          const title = `第 ${event.round} 轮审校 · ${event.window} 行`;
          if (!item) {
            const created = addTimelineItem(`review-${event.round}-${event.window}`, title, event.instruction, "done");
            created.changes = event.changes || [];
          } else {
            item.changes = event.changes || [];
          }
          renderTimeline();
        }
        if (event.type === "guard") {
          state.guard = event.report;
        }
        if (event.type === "detect") {
          state.detection = event.result;
          renderDetection(event.result, "改写稿");
        }
        if (event.type === "done") {
          state.lines = event.output.split("\n").map((line, index) => ({
            original: text.split("\n")[index] ?? "",
            text: line,
            problems: [],
          }));
          state.stats = event.stats;
          state.glossary = event.stats.glossary || state.glossary;
          renderOutput();
          const sim = event.stats.report?.similarity;
          $("#statusText").textContent = `${(event.stats.elapsedMs / 1000).toFixed(0)}s · ${event.stats.outputChars} 字 · ${event.stats.rounds || 0} 轮审校${sim ? ` · 相似 ${(sim * 100).toFixed(0)}%` : ""}`;
          if (event.stats.detection) renderDetection(event.stats.detection, "改写稿");
          if (event.stats.warnings?.length) {
            addTimelineItem(
              "warnings",
              `提示 ${event.stats.warnings.length} 条`,
              event.stats.warnings.slice(0, 6).join("\n"),
              "error"
            );
          }
        }
        if (event.type === "error") {
          addTimelineItem("error", "处理失败", event.message, "error");
        }
    if (event.type === "done" && typeof onDone === "function") onDone(event);
  };
}

async function run() {
  if (state.running) return;
  const text = inputEl.value.trim();
  if (!text) {
    $("#statusText").textContent = "请先粘贴正文";
    return;
  }
  state.input = text;
  state.running = true;
  state.detection = null;
  state.glossary = null;
  state.lines = [];
  renderDetection(null);
  $("#output").innerHTML = '<div class="placeholder">处理中…</div>';
  $("#runBtn").disabled = true;
  $("#runBtn").textContent = "处理中…";
  $("#statusText").textContent = "准备中";
  resetTimeline();

  const preview = new Map();
  try {
    await streamPipeline(pipelineBody(text), createEventHandler(text, preview));
  } catch (error) {
    $("#statusText").textContent = `失败：${error.message}`;
    addTimelineItem("error", "处理失败", error.message, "error");
    if (!state.lines.length && preview.size) {
      state.lines = [...preview.values()];
      renderOutput();
    }
  } finally {
    state.running = false;
    $("#runBtn").disabled = false;
    $("#runBtn").textContent = "开始消痕";
  }
}

$("#runBtn").addEventListener("click", run);

/* ---------- batch ---------- */

let batchSeq = 0;

function setMode(mode) {
  state.mode = mode;
  $$("#modeTabs button").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === mode);
  });
  $("#singleWorkspace").hidden = mode !== "single";
  $("#batchWorkspace").hidden = mode !== "batch";
  $("#detectInputBtn").disabled = mode === "batch";
}

$$("#modeTabs button").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

function batchChars() {
  return state.batch.reduce((sum, item) => sum + item.chars, 0);
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function setBatchProgress(percent, label) {
  const value = Math.max(0, Math.min(100, percent));
  $("#batchBarFill").style.width = `${value}%`;
  $("#batchPercent").textContent = `${Math.round(value)}%`;
  if (label) $("#batchProgressText").textContent = label;
}

function batchStatusText(item) {
  if (item.status === "running") return "处理中";
  if (item.status === "done") return "完成";
  if (item.status === "skipped") return "已通过";
  if (item.status === "error") return "失败";
  return "等待中";
}

function renderBatch() {
  const list = $("#batchList");
  const total = state.batch.length;
  const done = state.batch.filter((item) => item.status === "done" || item.status === "skipped").length;
  $("#batchCount").textContent = `${done}/${total}`;
  $("#batchSub").textContent = `顺序处理 ${total} 个文件，共 ${batchChars()} 字`;
  $("#batchRunBtn").disabled = !total || state.batchRunning || state.running;
  $("#batchDetectBtn").disabled = !total || state.batchRunning || state.running;
  $("#batchDownloadAll").disabled = !state.batch.some((item) => item.status === "done");
  $("#batchClearBtn").disabled = state.batchRunning || !total;
  $("#batchAddBtn").disabled = state.batchRunning || state.running;

  if (!total) {
    list.innerHTML =
      '<div class="batch-empty" id="batchEmpty">把 .txt / .md 文件拖到这里，或点「添加文件」<br /><span class="muted">可以一次选多个，按顺序处理</span></div>';
    return;
  }

  list.innerHTML = "";
  for (const item of state.batch) {
    const row = document.createElement("div");
    row.className = `batch-row ${item.status}`;

    const main = document.createElement("div");
    const nameRow = document.createElement("div");
    nameRow.className = "batch-row-name";
    const name = document.createElement("span");
    name.textContent = item.name;
    const badge = document.createElement("span");
    badge.className = `badge ${item.status === "queued" ? "" : item.status === "skipped" ? "done" : item.status}`;
    badge.textContent = batchStatusText(item);
    nameRow.append(name, badge);

    const meta = document.createElement("div");
    meta.className = "batch-row-meta";
    const parts = [`${item.chars} 字`];
    if (item.status === "done" || item.status === "skipped") {
      const human = item.detection?.ratios?.human ?? item.before?.ratios?.human;
      if (typeof human === "number") parts.push(`朱雀人工 ${(human * 100).toFixed(1)}%`);
      if (item.status === "skipped") parts.push("原稿已通过，跳过改写");
      if (item.elapsedMs) parts.push(`${Math.round(item.elapsedMs / 1000)}s`);
    }
    if (item.status === "error" && item.error) parts.push(item.error);
    meta.textContent = parts.join(" · ");
    main.append(nameRow, meta);

    const actions = document.createElement("div");
    actions.className = "batch-row-actions";

    const view = document.createElement("button");
    view.className = "ghost small";
    view.textContent = "查看";
    view.addEventListener("click", () => openBatchPreview(item));

    const download = document.createElement("button");
    download.className = "ghost small";
    download.textContent = "下载";
    download.disabled = item.status !== "done" || !item.output;
    download.addEventListener("click", () => {
      if (!item.output) return;
      downloadText(item.name.replace(/\.(txt|md|markdown)$/i, "") + "-消痕.txt", item.output);
    });

    if (item.status === "skipped") {
      const force = document.createElement("button");
      force.className = "ghost small";
      force.textContent = "仍要改";
      force.addEventListener("click", () => {
        item.status = "queued";
        renderBatch();
      });
      actions.append(view, force);
    } else {
      actions.append(view, download);
    }

    const remove = document.createElement("button");
    remove.className = "icon";
    remove.textContent = "×";
    remove.title = "移出队列";
    remove.disabled = item.status === "running";
    remove.addEventListener("click", () => {
      state.batch = state.batch.filter((entry) => entry.id !== item.id);
      renderBatch();
    });

    actions.append(remove);
    row.append(main, actions);
    list.appendChild(row);
  }
}

async function addBatchFiles(fileList) {
  const files = [...fileList].filter(
    (file) => /\.(txt|md|markdown)$/i.test(file.name) || (file.type || "").startsWith("text/")
  );
  if (!files.length) {
    $("#batchProgressText").textContent = "只支持 .txt / .md 文件";
    return;
  }
  for (const file of files) {
    if (file.size > 4 * 1024 * 1024) {
      $("#batchProgressText").textContent = `${file.name} 超过 4MB，已跳过`;
      continue;
    }
    const text = (await file.text()).trim();
    if (!text) continue;
    state.batch.push({
      id: `f${(batchSeq += 1)}`,
      name: file.name,
      text,
      chars: text.replace(/\s/g, "").length,
      status: "queued",
      output: "",
      detection: null,
      stats: null,
      error: "",
      elapsedMs: 0,
    });
  }
  if (state.batch.length) setMode("batch");
  renderBatch();
}

$("#batchAddBtn").addEventListener("click", () => $("#batchInput").click());
$("#batchInput").addEventListener("change", async (event) => {
  await addBatchFiles(event.target.files || []);
  event.target.value = "";
});

$("#batchClearBtn").addEventListener("click", () => {
  if (state.batchRunning) return;
  state.batch = [];
  setBatchProgress(0, "等待开始");
  renderBatch();
});

const batchWorkspace = $("#batchWorkspace");
batchWorkspace.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (!state.batchRunning) batchWorkspace.classList.add("dragover");
});
batchWorkspace.addEventListener("dragleave", () => batchWorkspace.classList.remove("dragover"));
batchWorkspace.addEventListener("drop", async (event) => {
  event.preventDefault();
  batchWorkspace.classList.remove("dragover");
  if (state.batchRunning) return;
  if (event.dataTransfer?.files?.length) await addBatchFiles(event.dataTransfer.files);
});

$("#batchRunBtn").addEventListener("click", runBatch);

$("#batchDetectBtn").addEventListener("click", detectBatch);

async function detectBatch() {
  if (state.batchRunning || state.running) return;
  const targets = state.batch.filter((item) => item.status === "queued" || item.status === "error");
  if (!targets.length) {
    $("#batchProgressText").textContent = "没有可检测的文件";
    return;
  }
  state.batchRunning = true;
  $("#batchDetectBtn").textContent = "检测中…";
  renderBatch();
  let index = 0;
  for (const item of targets) {
    index += 1;
    setBatchProgress(((index - 1) / targets.length) * 100, `检测中：${item.name}`);
    try {
      const result = await api("/api/detect", {
        method: "POST",
        body: JSON.stringify({ text: item.text, detail: false }),
      });
      item.before = result;
      item.detection = result;
      const human = result.ratios?.human || 0;
      item.status = human >= 0.95 ? "skipped" : "queued";
    } catch (error) {
      item.status = "error";
      item.error = `检测失败：${error.message}`;
    }
    setBatchProgress((index / targets.length) * 100, `已检测 ${index}/${targets.length}`);
    renderBatch();
  }
  state.batchRunning = false;
  $("#batchDetectBtn").textContent = "检测原稿";
  renderBatch();
  const passed = state.batch.filter((item) => item.status === "skipped").length;
  $("#batchProgressText").textContent = `检测完成：${passed} 个原稿已通过`;
}

$("#batchDownloadAll").addEventListener("click", () => {
  const done = state.batch.filter((item) => item.status === "done" && item.output);
  if (!done.length) return;
  const body = done.map((item) => `===== ${item.name} =====\n\n${item.output}`).join("\n\n\n");
  downloadText(`消痕批量-${new Date().toISOString().slice(0, 10)}.txt`, body);
});

async function runBatch() {
  if (state.batchRunning || state.running) return;
  const pending = state.batch.filter((item) => item.status === "queued" || item.status === "error");
  if (!pending.length) {
    $("#batchProgressText").textContent = "没有待处理的文件";
    return;
  }
  state.batchRunning = true;
  state.batchStop = false;
  state.running = true;
  setMode("batch");
  $("#batchRunBtn").textContent = "处理中…";
  renderBatch();

  const total = state.batch.length;
  const finishedBefore = total - pending.length;
  let index = 0;
  for (const item of pending) {
    if (state.batchStop) break;
    index += 1;
    item.status = "running";
    item.error = "";
    setBatchProgress(((finishedBefore + index - 1) / total) * 100, `正在处理：${item.name}`);
    $("#statusText").textContent = `批量 ${finishedBefore + index}/${total} · ${item.name}`;
    renderBatch();
    resetTimeline();
    $("#output").innerHTML = '<div class="placeholder">处理中…</div>';
    state.lines = [];
    renderDetection(null);

    const preview = new Map();
    const startedAt = Date.now();
    try {
      await streamPipeline(
        pipelineBody(item.text),
        createEventHandler(item.text, preview, (event) => {
          item.output = event.output;
          item.stats = event.stats;
          item.detection = event.stats.detection || null;
          item.elapsedMs = event.stats.elapsedMs || Date.now() - startedAt;
          item.status = "done";
          renderBatch();
        })
      );
      if (item.status !== "done") {
        item.output = lineStats().text;
        item.elapsedMs = Date.now() - startedAt;
        item.status = item.output ? "done" : "error";
        if (!item.output) item.error = "没有返回结果";
      }
    } catch (error) {
      item.status = "error";
      item.error = error.message;
      addTimelineItem("error", "处理失败", `${item.name}：${error.message}`, "error");
    }
    setBatchProgress(((finishedBefore + index) / total) * 100, `已完成 ${finishedBefore + index}/${total}`);
    renderBatch();
  }

  state.running = false;
  state.batchRunning = false;
  $("#batchRunBtn").textContent = "▶ 开始批量处理";
  renderBatch();
  $("#batchProgressText").textContent = state.batchStop ? "已停止" : "全部完成";
}

function openBatchPreview(item) {
  state.batchPreviewId = item.id;
  $("#fileModalTitle").textContent = item.name;
  $("#fileModalMeta").textContent = `${item.chars} 字${item.status === "done" ? " · 已处理" : ""}`;
  $("#fileModalOrigin").value = item.text;
  $("#fileModalResult").value = item.output || "（还没有结果）";
  $("#fileModalDownload").disabled = item.status !== "done" || !item.output;
  $("#fileModal").hidden = false;
}

$("#closeFileModal").addEventListener("click", () => ($("#fileModal").hidden = true));
$("#fileModal").addEventListener("click", (event) => {
  if (event.target.id === "fileModal") $("#fileModal").hidden = true;
});
$("#fileModalDownload").addEventListener("click", () => {
  const item = state.batch.find((entry) => entry.id === state.batchPreviewId);
  if (!item?.output) return;
  downloadText(item.name.replace(/\.(txt|md|markdown)$/i, "") + "-消痕.txt", item.output);
});
$("#fileModalUse").addEventListener("click", () => {
  const item = state.batch.find((entry) => entry.id === state.batchPreviewId);
  if (!item) return;
  inputEl.value = item.output || item.text;
  state.input = inputEl.value;
  state.beforeDetection = null;
  $("#inChars").textContent = `${inputEl.value.replace(/\s/g, "").length} 字`;
  state.lines = [];
  $("#output").innerHTML = '<div class="placeholder">改写结果会逐段显示在这里</div>';
  $("#fileModal").hidden = true;
  setMode("single");
});

renderBatch();

/* ---------- history ---------- */

async function openHistory() {
  $("#historyDrawer").hidden = false;
  const list = $("#historyList");
  list.innerHTML = '<div class="muted">加载中…</div>';
  try {
    const data = await api("/api/history");
    if (!data.items?.length) {
      list.innerHTML = '<div class="muted">还没有记录</div>';
      return;
    }
    list.innerHTML = "";
    for (const item of data.items) {
      const row = document.createElement("div");
      row.className = "hist-item";
      const left = document.createElement("div");
      const preview = document.createElement("div");
      preview.className = "hist-preview";
      preview.textContent = item.input.slice(0, 60).replace(/\n/g, " ");
      const meta = document.createElement("div");
      meta.className = "hist-meta";
      const date = new Date(item.at);
      meta.textContent = `${date.toLocaleString()} · ${typeLabels[item.type] || item.type} · ${
        versionLabels[item.version] || item.version
      } · ${item.stats?.outputChars || 0} 字`;
      left.append(preview, meta);
      const del = document.createElement("button");
      del.className = "ghost small";
      del.textContent = "删除";
      del.addEventListener("click", async (event) => {
        event.stopPropagation();
        await api(`/api/history/${item.id}`, { method: "DELETE" });
        row.remove();
      });
      row.append(left, del);
      row.addEventListener("click", () => {
        inputEl.value = item.input;
        state.input = item.input;
        $("#inChars").textContent = `${item.input.replace(/\s/g, "").length} 字`;
        state.lines = item.output.split("\n").map((line, index) => ({
          original: item.input.split("\n")[index] ?? "",
          text: line,
          problems: [],
        }));
        state.glossary = item.stats?.glossary || null;
        renderOutput();
        if (item.stats?.detection) renderDetection(item.stats.detection, "改写稿");
        $("#statusText").textContent = "已载入历史记录";
        $("#historyDrawer").hidden = true;
      });
      list.appendChild(row);
    }
  } catch (error) {
    list.innerHTML = `<div class="muted">${escapeHtml(error.message)}</div>`;
  }
}

$("#historyBtn").addEventListener("click", openHistory);
$("#closeHistory").addEventListener("click", () => ($("#historyDrawer").hidden = true));
$("#historyDrawer").addEventListener("click", (event) => {
  if (event.target.id === "historyDrawer") $("#historyDrawer").hidden = true;
});

/* ---------- init ---------- */

loadState().catch((error) => {
  $("#statusText").textContent = `配置读取失败：${error.message}`;
});
