import { callLLM, parseJsonLoose, mergeUsage } from "./llm.mjs";
import {
  splitBlocks,
  splitLines,
  joinBlocks,
  stripSpace,
  validateLine,
  overallReport,
  fallbackGlossary,
  mergeGlossary,
  quoteBalance,
  similarity,
  autoIssues,
} from "./guards.mjs";
import {
  glossaryPrompt,
  lineSystem,
  lineUser,
  polishPrompt,
  reviewPrompt,
  repairPrompt,
} from "./prompts.mjs";
import { detectDocument } from "./zhuque.mjs";

const CONCURRENCY = 6;
const REVIEW_WINDOW_LINES = 110;

function cleanup(text) {
  return String(text || "")
    .replace(/^\s*```[a-zA-Z]*\s*/g, "")
    .replace(/```\s*$/g, "")
    .replace(/^(改写如下|以下是改写后的(正文|内容)|修改后如下|润色后如下)[:：]\s*/, "")
    .trim();
}

function chunkByLines(text, maxChars = 2200) {
  const lines = text.split("\n");
  const chunks = [];
  let buffer = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length > maxChars && buffer.length) {
      chunks.push(buffer.join("\n"));
      buffer = [];
      size = 0;
    }
    buffer.push(line);
    size += line.length + 1;
  }
  if (buffer.length) chunks.push(buffer.join("\n"));
  return chunks.filter((chunk) => chunk.trim());
}

async function runBatch(items, limit, worker) {
  const results = [];
  for (let index = 0; index < items.length; index += limit) {
    const batch = items.slice(index, index + limit);
    const settled = await Promise.all(batch.map(worker));
    results.push(...settled);
  }
  return results;
}

export async function* runPipeline(options) {
  const {
    text,
    type = "novel",
    style = "deai",
    version = "review",
    level = 2,
    maxReviewRounds = 2,
    autoDetect = false,
    autoFixRisky = false,
    config,
    zhuqueKey = "",
  } = options;
  const doPolish = options.polish === undefined ? style === "natural" : Boolean(options.polish);

  const startedAt = Date.now();
  const source = String(text || "").trim();
  if (!source) throw new Error("待改写文本为空");
  if (!config?.apiKey) throw Object.assign(new Error("未配置改写模型"), { code: "LLM_KEY_NOT_CONFIGURED" });

  let usage = null;
  const warnings = [];

  yield { type: "stage", stage: "prepare", status: "start" };
  const blocks = splitBlocks(source);
  const lineIndexes = blocks.map((line, index) => ({ line, index })).filter((item) => item.line);
  const total = lineIndexes.length;
  yield { type: "progress", stage: "prepare", message: `共 ${total} 段 / ${stripSpace(source).length} 字` };

  let glossary = fallbackGlossary(source);
  if (options.useLlmGlossary !== false) {
    try {
      const result = await callLLM(glossaryPrompt(source), config, {
        timeoutMs: 45000,
        maxTokens: 900,
        temperature: 0.1,
        json: true,
        retries: 1,
      });
      usage = mergeUsage(usage, result.usage);
      const parsed = parseJsonLoose(result.content);
      if (parsed && typeof parsed === "object") {
        glossary = mergeGlossary(glossary, parsed);
      }
    } catch (error) {
      warnings.push(`实体提取失败，已用本地规则：${error.message}`);
    }
  }
  yield { type: "glossary", glossary };
  yield { type: "stage", stage: "prepare", status: "done" };

  yield { type: "stage", stage: "rewrite", status: "start", total };
  const rewritten = new Map();
  let done = 0;
  await runBatch(lineIndexes, CONCURRENCY, async ({ line, index }) => {
    const system = lineSystem({ type, level, glossary, style });
    let output = "";
    let guard = null;
    let retried = false;
    try {
      const result = await callLLM(
        [
          { role: "system", content: system },
          { role: "user", content: lineUser(line, index, total) },
        ],
        config,
        {
          timeoutMs: 120000,
          temperature: style === "deai" ? 0.9 : level >= 3 ? 0.95 : 0.85,
          maxTokens: style === "deai" ? 1500 : 2048,
        }
      );
      usage = mergeUsage(usage, result.usage);
      output = cleanup(result.content);
      guard = validateLine(line, output, glossary);
      if (
        !guard.ok &&
        (guard.missingNames.length ||
          guard.missingNumbers.length ||
          guard.problems.includes("叙述人称变成第一人称"))
      ) {
        const strict = await callLLM(
          [
            {
              role: "system",
              content:
                system +
                `\n\n【上次输出违规】${guard.problems.join("；")}。必须原样保留这些内容，重新改这一段。`,
            },
            { role: "user", content: lineUser(line, index, total) },
          ],
          config,
          { timeoutMs: 120000, maxTokens: 2048, temperature: 0.7 }
        );
        usage = mergeUsage(usage, strict.usage);
        const retryOutput = cleanup(strict.content);
        const retryGuard = validateLine(line, retryOutput, glossary);
        if (retryGuard.ok || retryGuard.problems.length < guard.problems.length) {
          output = retryOutput;
          guard = retryGuard;
          retried = true;
        }
      }
    } catch (error) {
      output = line;
      guard = { ok: false, problems: [`改写失败：${error.message}`] };
      warnings.push(`第 ${index + 1} 行改写失败，保留原文`);
    }
    rewritten.set(index, { line, original: line, output, guard, retried });
    done += 1;
    return true;
  });

  for (const { index } of lineIndexes) {
    const record = rewritten.get(index);
    yield {
      type: "line",
      stage: "rewrite",
      index: index + 1,
      total,
      done: index + 1,
      original: record?.original || "",
      text: record?.output || "",
      problems: record?.guard?.problems || [],
      retried: Boolean(record?.retried),
    };
  }
  yield { type: "stage", stage: "rewrite", status: "done", total };

  let outputBlocks = blocks.map((line, index) => (line ? rewritten.get(index)?.output || line : line));
  let currentText = joinBlocks(outputBlocks);

  yield { type: "stage", stage: "polish", status: "start", skipped: !doPolish };
  const polishChunks = chunkByLines(currentText, 2200);
  const polishedChunks = [];
  for (let index = 0; index < polishChunks.length; index += 1) {
    const chunk = polishChunks[index];
    if (!doPolish) {
      polishedChunks.push(chunk);
      continue;
    }
    try {
      const messages = polishPrompt({ type, level, glossary, style });
      messages[messages.length - 1].content =
        `只润色下面这一段（第 ${index + 1}/${polishChunks.length} 块），不要合并或拆分段落：\n\n` + chunk;
      const result = await callLLM(messages, config, {
        timeoutMs: 120000,
        maxTokens: 3000,
        temperature: 0.7,
      });
      usage = mergeUsage(usage, result.usage);
      const candidate = cleanup(result.content);
      const before = overallReport(chunk, candidate, glossary);
      const lostName = before.missingNames.length > 0;
      const lostNumber = before.missingNumbers.length > 0;
      const badRatio = before.ratio < 0.75 || before.ratio > 1.3;
      const beforeBlocks = splitBlocks(chunk.replace(/\n+$/, "")).length;
      const afterBlocks = splitBlocks(candidate.replace(/\n+$/, "")).length;
      const lineDrift =
        splitLines(candidate).length !== splitLines(chunk).length || beforeBlocks !== afterBlocks;
      if (lostName || lostNumber || badRatio || lineDrift || !quoteBalance(candidate).ok) {
        polishedChunks.push(chunk);
        warnings.push(
          `第 ${index + 1} 块润色未通过校验${lineDrift ? "（行数变化）" : ""}，保留润色前文本`
        );
      } else {
        polishedChunks.push(candidate);
      }
    } catch (error) {
      polishedChunks.push(chunk);
      warnings.push(`第 ${index + 1} 块润色失败：${error.message}`);
    }
    yield { type: "progress", stage: "polish", message: `润色 ${index + 1}/${polishChunks.length}` };
  }
  currentText = polishedChunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  yield { type: "stage", stage: "polish", status: "done" };

  const reviewLog = [];
  let rounds = 0;
  if (version !== "fast") {
    yield { type: "stage", stage: "review", status: "start" };
    const limit = Math.max(1, Math.min(4, Number(maxReviewRounds) || 2));
    for (let round = 1; round <= limit; round += 1) {
      const originalLines = splitLines(source);
      const beforeText = currentText;
      const blocks = splitBlocks(currentText);
      const positions = blocks.map((line, index) => (line ? index : -1)).filter((index) => index >= 0);
      const lineCount = Math.min(originalLines.length, positions.length);
      const queue = [];
      for (let index = 0; index < lineCount; index += 1) {
        const issues = autoIssues(originalLines[index], blocks[positions[index]], glossary);
        if (issues.length) queue.push({ index, issues });
      }
      if (!queue.length) {
        const instruction = "自动检查通过，无需修改";
        reviewLog.push({ round, window: "auto", instruction, changes: [] });
        yield { type: "review", round, window: "auto", instruction, changes: [] };
        rounds = round - 1;
        break;
      }
      const changes = [];
      await runBatch(queue.slice(0, 40), 3, async ({ index, issues }) => {
        const original = originalLines[index];
        const current = blocks[positions[index]];
        try {
          const result = await callLLM(
            repairPrompt({ original, current, issues, glossary }),
            config,
            { timeoutMs: 90000, maxTokens: 1200, temperature: 0.2, retries: 1 }
          );
          usage = mergeUsage(usage, result.usage);
          const candidate = cleanup(result.content).replace(/\s*\n+\s*/g, " ").trim();
          if (!candidate) throw new Error("修复结果为空");
          const guard = validateLine(original, candidate, glossary);
          const remaining = autoIssues(original, candidate, glossary);
          if (
            remaining.length >= issues.length ||
            guard.missingNames.length ||
            guard.missingNumbers.length
          ) {
            changes.push({ line: index + 1, issues, after: candidate, applied: false, reason: "修复未改善，已跳过" });
            return true;
          }
          blocks[positions[index]] = candidate;
          changes.push({ line: index + 1, issues, after: candidate, applied: true, reason: issues.join("；") });
        } catch (error) {
          changes.push({ line: index + 1, issues, applied: false, reason: error.message });
        }
        return true;
      });
      currentText = joinBlocks(blocks);
      const applied = changes.filter((item) => item.applied).length;
      rounds = round;
      const instruction = `自动检修 ${queue.length} 处，修复 ${applied} 处`;
      reviewLog.push({ round, window: "auto", instruction, changes });
      yield { type: "review", round, window: "auto", instruction, changes };
      if (applied === 0 || similarity(beforeText, currentText) > 0.995) break;
    }
    yield { type: "stage", stage: "review", status: "done", rounds, log: reviewLog };
  }

  const report = overallReport(source, currentText, glossary);
  yield { type: "guard", report };

  let detection = null;
  if (autoDetect && zhuqueKey) {
    yield { type: "stage", stage: "detect", status: "start" };
    try {
      detection = await detectDocument(currentText, zhuqueKey, { windows: autoFixRisky, maxWindows: 12 });
      yield { type: "detect", phase: "after", result: detection };
      const windows = (detection.windows || []).filter((item) => !item.error);
      const risky = autoFixRisky
        ? (detection.ratios?.human ?? 0) < 0.95
          ? windows
              .slice()
              .sort((left, right) => right.aigc - left.aigc)
              .filter((item) => item.aigc > 0)
              .slice(0, 2)
          : windows.filter((item) => item.aigc >= 0.5).slice(0, 4)
        : [];
      if (risky.length) {
        warnings.push(`朱雀仍标记 ${risky.length} 个窗口高风险，已尝试二次改写`);
        const blocksNow = splitBlocks(currentText);
        const targets = new Set();
        for (const item of risky) {
          blocksNow.forEach((line, index) => {
            if (line && item.text.includes(line)) targets.add(index);
          });
        }
        const targetList = [...targets].slice(0, 40);
        await runBatch(targetList, 3, async (blockIndex) => {
          const target = blocksNow[blockIndex];
          try {
            const result = await callLLM(
              [
                {
                  role: "system",
                  content:
                    lineSystem({ type, level: Math.min(3, Number(level) + 1), glossary, style }) +
                    "\n\n【检测反馈】这一段仍被朱雀判为 AI 风险高。请进一步拆句、删空泛表达、把概括换成具体动作或细节，但不得新增事实，不得改人名和数字。",
                },
                { role: "user", content: lineUser(target, blockIndex, blocksNow.length) },
              ],
              config,
              { timeoutMs: 120000, maxTokens: 2048, temperature: 0.9 }
            );
            usage = mergeUsage(usage, result.usage);
            const candidate = cleanup(result.content);
            const guard = validateLine(target, candidate, glossary);
            if (guard.ok) blocksNow[blockIndex] = candidate;
          } catch (error) {
            warnings.push(`二次改写失败：${error.message}`);
          }
          return true;
        });
        currentText = joinBlocks(blocksNow);
        detection = await detectDocument(currentText, zhuqueKey, { windows: false });
        yield { type: "detect", phase: "after-retry", result: detection };
      }
    } catch (error) {
      warnings.push(`朱雀复检失败：${error.message}`);
    }
    yield { type: "stage", stage: "detect", status: "done" };
  }

  yield {
    type: "done",
    output: currentText,
    stats: {
      inputChars: stripSpace(source).length,
      outputChars: stripSpace(currentText).length,
      lines: total,
      rounds,
      elapsedMs: Date.now() - startedAt,
      usage,
      warnings,
      report,
      detection,
      glossary,
      reviewLog,
      levels: { type, version, level, style },
    },
  };
}
