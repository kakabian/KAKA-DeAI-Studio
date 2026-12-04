const SPEAKER_RE = /([\u4e00-\u9fa5]{2,3})(?:说|道|问|喊|答|笑道|低声|开口)/g;
const QUOTE_RE = /[“"「『]([^”"」』]{1,80})[”"」』]/g;
const NAME_STOP = /[的了是在他她我你这那个味道知认不没和跟把被让给对从到想看望走站坐吃睡说笑哭喊叫看听拿放起去来很好些么件条只种样]/;
const NAME_BAD_START = /^(咱|我|你|他|她|它|谁|哪|这|那|其|此|每|各|另)/;
const NAME_STOP_WORDS = new Set([
  "随后", "之后", "然后", "接着", "于是", "所以", "但是", "可是", "不过", "这时", "那时",
  "当时", "后来", "果然", "忽然", "突然", "立刻", "马上", "终于", "竟然", "居然", "当然",
  "自然", "显然", "依然", "仍然", "仍旧", "一直", "始终", "本来", "原来", "其实", "反正",
  "干脆", "直接", "连忙", "赶紧", "急忙", "轻声", "低声", "大声", "小声", "冷声", "笑着",
  "哭着", "点头", "摇头", "回头", "抬头", "低头", "转身", "开口", "继续", "随即", "同时",
  "并且", "因此", "结果", "最后", "起初", "原本", "本来", "何况", "况且", "就可以",
]);

export function looksLikeName(candidate, source = "") {
  if (!candidate || candidate.length < 2 || candidate.length > 4) return false;
  if (NAME_BAD_START.test(candidate)) return false;
  if (NAME_STOP_WORDS.has(candidate)) return false;
  if (NAME_STOP.test(candidate)) return false;
  if (/^(我们|他们|她们|你们|自己|大家|有人|那人|这人|一个|这个|那个|什么|怎么|时候|现在|然后|于是|所以|但是|可是|如果|因为|虽然|母亲|父亲|女儿|儿子|姑娘|小伙|声音|眼睛|脸上|手里)$/.test(candidate)) {
    return false;
  }
  if (source) {
    const count = source.split(candidate).length - 1;
    if (count < 2) return false;
  }
  return true;
}

export function stripSpace(text) {
  return String(text || "").replace(/\s+/g, "");
}

export function similarity(left, right) {
  const a = stripSpace(left);
  const b = stripSpace(right);
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const grams = (text) => {
    const map = new Map();
    for (let index = 0; index < text.length - 1; index += 1) {
      const gram = text.slice(index, index + 2);
      map.set(gram, (map.get(gram) || 0) + 1);
    }
    return map;
  };
  const ga = grams(a);
  const gb = grams(b);
  let overlap = 0;
  for (const [gram, count] of ga) overlap += Math.min(count, gb.get(gram) || 0);
  const total = Math.max(1, a.length - 1) + Math.max(1, b.length - 1);
  return (2 * overlap) / total;
}

export function splitLines(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function splitBlocks(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim());
}

export function joinBlocks(blocks) {
  return blocks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function extractNumbers(text) {
  return [...new Set(String(text || "").match(/\d+(?:\.\d+)?%?/g) || [])];
}

export function extractQuotes(text) {
  return [...String(text || "").matchAll(QUOTE_RE)].map((m) => m[1].trim()).filter(Boolean);
}

export function quoteBalance(text) {
  const source = String(text || "");
  const open = (source.match(/“/g) || []).length;
  const close = (source.match(/”/g) || []).length;
  const straight = (source.match(/"/g) || []).length;
  return { open, close, straight, ok: open === close && straight % 2 === 0 };
}

export function narrationPart(text) {
  return String(text || "")
    .replace(/“[^”]*”/g, "")
    .replace(/「[^」]*」/g, "")
    .replace(/"[^"]*"/g, "");
}

export function fallbackGlossary(text) {
  const source = String(text || "");
  const names = new Set();
  for (const match of source.matchAll(SPEAKER_RE)) {
    const candidate = match[1];
    if (looksLikeName(candidate, source)) names.add(candidate);
  }
  const cleanStarts = splitBlocks(source)
    .map((block) => block.replace(/^[^\u4e00-\u9fa5]+/, ""))
    .filter(Boolean);
  const triples = new Map();
  const doubles = new Map();
  for (const block of cleanStarts) {
    const three = block.slice(0, 3);
    if (/^[\u4e00-\u9fa5]{3}$/.test(three) && looksLikeName(three, source)) {
      triples.set(three, (triples.get(three) || 0) + 1);
    }
    const two = block.slice(0, 2);
    if (/^[\u4e00-\u9fa5]{2}$/.test(two) && looksLikeName(two, source)) {
      doubles.set(two, (doubles.get(two) || 0) + 1);
    }
  }
  for (const [candidate, count] of triples) {
    if (count >= 2) names.add(candidate);
  }
  for (const [candidate, count] of doubles) {
    if (count < 3) continue;
    let prefixOfTriple = false;
    for (const triple of triples.keys()) {
      if (triple.startsWith(candidate)) {
        prefixOfTriple = true;
        break;
      }
    }
    if (!prefixOfTriple) names.add(candidate);
  }
  const terms = new Set();
  for (const match of source.matchAll(/《([^》]{1,40})》/g)) terms.add(match[1]);
  for (const match of source.matchAll(/[A-Za-z][A-Za-z0-9_.\-/]{2,}/g)) terms.add(match[0]);
  return {
    names: [...names],
    places: [],
    terms: [...terms],
    numbers: extractNumbers(source),
    signatureLines: extractQuotes(source).filter((item) => item.length <= 24).slice(0, 12),
  };
}

export function mergeGlossary(base, extra) {
  const unique = (items) => [...new Set((items || []).map((item) => String(item || "").trim()).filter(Boolean))];
  return {
    names: unique([...(base?.names || []), ...(extra?.names || [])]),
    places: unique([...(base?.places || []), ...(extra?.places || [])]),
    terms: unique([...(base?.terms || []), ...(extra?.terms || [])]),
    numbers: unique([...(base?.numbers || []), ...(extra?.numbers || [])]),
    signatureLines: unique([...(base?.signatureLines || []), ...(extra?.signatureLines || [])]),
  };
}

export function protectedTerms(glossary) {
  return [
    ...(glossary?.names || []),
    ...(glossary?.places || []),
    ...(glossary?.terms || []),
  ].filter((item) => item && item.length >= 2);
}

export function validateLine(originalLine, outputLine, glossary) {
  const missingNames = (glossary?.names || []).filter(
    (name) => originalLine.includes(name) && !outputLine.includes(name)
  );
  const missingTerms = (glossary?.terms || []).filter(
    (term) => originalLine.includes(term) && !outputLine.includes(term)
  );
  const originalNumbers = extractNumbers(originalLine);
  const missingNumbers = originalNumbers.filter((num) => !outputLine.includes(num));
  const balance = quoteBalance(outputLine);
  const inputChars = stripSpace(originalLine).length;
  const outputChars = stripSpace(outputLine).length;
  const ratio = inputChars ? outputChars / inputChars : 1;
  const problems = [];
  if (missingNames.length) problems.push(`人名丢失：${missingNames.join("、")}`);
  if (missingTerms.length) problems.push(`术语丢失：${missingTerms.join("、")}`);
  if (missingNumbers.length) problems.push(`数字丢失：${missingNumbers.join("、")}`);
  if (!balance.ok) problems.push("引号不成对");
  const originalNarration = narrationPart(originalLine);
  const outputNarration = narrationPart(outputLine);
  if (
    /[他她]/.test(originalNarration) &&
    /我/.test(outputNarration) &&
    !/[他她]/.test(outputNarration)
  ) {
    problems.push("叙述人称变成第一人称");
  }
  if (inputChars > 30 && (ratio < 0.7 || ratio > 1.35)) problems.push(`篇幅异常：${(ratio * 100).toFixed(0)}%`);
  return {
    ok: problems.length === 0,
    problems,
    missingNames,
    missingTerms,
    missingNumbers,
    balance,
    ratio,
  };
}

export function findNewNames(originalText, outputText, glossary) {
  const known = new Set([...(glossary?.names || []), ...(glossary?.places || [])]);
  const origin = stripSpace(originalText);
  const found = new Set();
  for (const match of String(outputText).matchAll(SPEAKER_RE)) {
    const candidate = match[1];
    if (known.has(candidate)) continue;
    if (!looksLikeName(candidate, outputText)) continue;
    if (!origin.includes(candidate)) found.add(candidate);
  }
  return [...found];
}

export function autoIssues(originalLine, outputLine, glossary) {
  const issues = [];
  const original = String(originalLine || "");
  const output = String(outputLine || "");
  if (!original.trim()) return issues;
  const names = (glossary?.names || []).filter(
    (name) => original.includes(name) && !output.includes(name)
  );
  if (names.length) issues.push(`丢失人名：${names.join("、")}`);
  const terms = (glossary?.terms || []).filter(
    (term) => original.includes(term) && !output.includes(term)
  );
  if (terms.length) issues.push(`丢失术语：${terms.join("、")}`);
  const numbers = extractNumbers(original).filter((num) => !output.includes(num));
  if (numbers.length) issues.push(`丢失数字：${numbers.join("、")}`);
  if (!quoteBalance(output).ok) issues.push("引号不成对");
  const originalQuotes = (original.match(/[“”"]/g) || []).length;
  const outputQuotes = (output.match(/[“”"]/g) || []).length;
  if (originalQuotes >= 2 && outputQuotes === 0) issues.push("对白引号丢失");
  const negation = (text) => (text.match(/[不没别未无非]/g) || []).length;
  if (negation(original) > 0 && negation(output) === 0) issues.push("否定词全部丢失");
  if (
    /[他她]/.test(narrationPart(original)) &&
    /我/.test(narrationPart(output)) &&
    !/[他她]/.test(narrationPart(output))
  ) {
    issues.push("叙述人称变成第一人称");
  }
  const inputChars = stripSpace(original).length;
  const ratio = inputChars ? stripSpace(output).length / inputChars : 1;
  if (inputChars > 12 && (ratio < 0.62 || ratio > 1.5)) issues.push(`篇幅异常：${(ratio * 100).toFixed(0)}%`);
  return issues;
}

export function overallReport(originalText, outputText, glossary) {
  const originalLines = splitLines(originalText);
  const outputLines = splitLines(outputText);
  const missingNames = (glossary?.names || []).filter((name) => originalText.includes(name) && !outputText.includes(name));
  const missingTerms = (glossary?.terms || []).filter((term) => originalText.includes(term) && !outputText.includes(term));
  const originalNumbers = extractNumbers(originalText);
  const missingNumbers = originalNumbers.filter((num) => !outputText.includes(num));
  const quote = quoteBalance(outputText);
  const inputChars = stripSpace(originalText).length;
  const outputChars = stripSpace(outputText).length;
  const newNames = findNewNames(originalText, outputText, glossary);
  return {
    lineCount: { input: originalLines.length, output: outputLines.length },
    missingNames,
    missingTerms,
    missingNumbers,
    newNames,
    quote,
    inputChars,
    outputChars,
    ratio: inputChars ? outputChars / inputChars : 0,
    similarity: similarity(originalText, outputText),
  };
}

export function alignLines(originalText, outputText) {
  const original = splitLines(originalText);
  const output = splitLines(outputText);
  const count = Math.max(original.length, output.length);
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    rows.push({ line: index + 1, original: original[index] || "", output: output[index] || "" });
  }
  return rows;
}
