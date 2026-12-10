/**
 * 中文 UI 字面量守护测试（长期防漏改机制）。
 *
 * ⚠️ T01 阶段：三条替换线（49 个 UI 文件）尚未开始，字典外的中文文案必定大量命中。
 *    因此本测试初始为「只报告、不失败」形态。
 *    T05 三条替换线完成后，由 QA 设置 I18N_COVERAGE_STRICT=1 打开严格模式并验收为 0。
 *
 * 扫描范围：preFix/**\/*.{ts,tsx}，排除 preFix/i18n/**（字典本身就存着全部中文）。
 * 检查方式：先剥离注释（含正则字面量，避免把含引号的正则误判成字符串），
 *           再找出仍含 CJK 的行——这些只可能是中文字符串字面量或 JSX 文本。
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const STRICT = process.env.I18N_COVERAGE_STRICT === '1';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PREFIX_DIR = path.resolve(HERE, '../preFix');
const CJK = /[一-鿿豈-﫿＀-￯　-〿]/;

interface Hit {
  file: string;
  line: number;
  text: string;
}

/** 收集 preFix 下的 .ts / .tsx 文件，排除 i18n 目录本身。 */
function collectSourceFiles(directory: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'i18n') continue;
      result.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      result.push(full);
    }
  }
  return result;
}

/**
 * 剥离注释，把注释内容替换成空格（保留换行以维持行号）。
 * 同时识别正则字面量：正则里出现引号时，朴素状态机会误判成字符串起点，
 * 导致后面的中文注释被当成代码保留下来（例如 `token.replace(/^['"]|['"]$/g, '')`）。
 */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  const length = source.length;
  // code | line | block | sq | dq | tpl | regex | regexClass
  let state = 'code';
  let tplBraces = 0;

  /** 判断位于 code 状态的 '/' 是否应视作正则字面量起始。 */
  const isRegexStart = (): boolean => {
    // 取 out 里最后一个非空白字符。
    let j = out.length - 1;
    while (j >= 0 && /\s/.test(out[j])) j--;
    if (j < 0) return true;
    const prev = out[j];
    // 只有「表达式起始」位置才可能是正则；不能把 > < + - * % 放进来，
    // 否则 JSX 自闭合标签 `/>` 会被误判成正则起点，吞掉中间的中文注释。
    if ('=([{,:;!&|?'.includes(prev)) return true;
    // return / case / throw / typeof / => 等关键字后也允许正则。
    const tail = out.slice(Math.max(0, j - 14), j + 1);
    return /\b(return|case|throw|typeof|delete|void|yield|await|instanceof|in|of|new|else|do)\s*$/.test(tail)
      || /=>\s*$/.test(tail);
  };

  const blank = (ch: string): string => (ch === '\n' ? '\n' : ' ');

  while (i < length) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === 'code') {
      if (ch === '/' && next === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (ch === '/' && next === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (ch === '/') {
        if (isRegexStart()) {
          state = 'regex';
          tplBraces = 0;
          out += ' ';
          i++;
          continue;
        }
        out += ch; i++; continue;
      }
      if (ch === "'") { state = 'sq'; out += ch; i++; continue; }
      if (ch === '"') { state = 'dq'; out += ch; i++; continue; }
      if (ch === '`') { state = 'tpl'; tplBraces = 0; out += ch; i++; continue; }
      out += ch; i++; continue;
    }

    if (state === 'line') {
      if (ch === '\n') { state = 'code'; out += '\n'; i++; continue; }
      out += blank(ch); i++; continue;
    }

    if (state === 'block') {
      if (ch === '*' && next === '/') { out += '  '; i += 2; state = 'code'; continue; }
      out += blank(ch); i++; continue;
    }

    if (state === 'regex') {
      if (ch === '\\') { out += '  '; i += 2; continue; }
      if (ch === '[') { tplBraces = 1; out += ch; i++; continue; }
      if (ch === ']' && tplBraces === 1) { tplBraces = 0; out += ch; i++; continue; }
      if (ch === '/' && tplBraces === 0) {
        // 吃掉 flags。
        out += '/';
        i++;
        while (i < length && /[a-z]/i.test(source[i])) { out += source[i]; i++; }
        state = 'code';
        continue;
      }
      out += ch === '\n' ? '\n' : ch;
      i++;
      continue;
    }

    // sq / dq / tpl
    const quote = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
    if (ch === '\\') { out += ch; if (i + 1 < length) out += source[i + 1]; i += 2; continue; }
    if (ch === quote) { out += ch; state = 'code'; i++; continue; }
    if (state === 'tpl' && ch === '$' && next === '{') {
      out += '${';
      i += 2;
      let braces = 1;
      while (i < length && braces > 0) {
        const d = source[i];
        const d2 = source[i + 1];
        if (d === '/' && d2 === '/') {
          while (i < length && source[i] !== '\n') { out += ' '; i++; }
          continue;
        }
        if (d === '/' && d2 === '*') {
          out += '  '; i += 2;
          while (i < length && !(source[i] === '*' && source[i + 1] === '/')) { out += blank(source[i]); i++; }
          if (i < length) { out += '  '; i += 2; }
          continue;
        }
        if (d === "'" || d === '"' || d === '`') {
          const innerQuote = d;
          out += d; i++;
          while (i < length) {
            const e = source[i];
            if (e === '\\') { out += e; if (i + 1 < length) out += source[i + 1]; i += 2; continue; }
            out += e; i++;
            if (e === innerQuote) break;
          }
          continue;
        }
        if (d === '{') braces++;
        if (d === '}') braces--;
        out += d; i++;
      }
      continue;
    }
    out += ch; i++;
  }
  return out;
}

function collectHits(): Hit[] {
  const hits: Hit[] = [];
  for (const file of collectSourceFiles(PREFIX_DIR)) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const lines = source.split('\n');
    for (let index = 0; index < lines.length; index++) {
      if (CJK.test(lines[index])) {
        hits.push({
          file: path.relative(path.resolve(HERE, '..'), file),
          line: index + 1,
          text: lines[index].trim()
        });
      }
    }
  }
  return hits;
}

describe('中文 UI 字面量覆盖守护', () => {
  it('注释剥离有效：命中行都不是注释行', () => {
    const hits = collectHits();
    for (const hit of hits) {
      expect(hit.text, `${hit.file}:${hit.line}`).not.toMatch(/^\s*(\/\/|\/\*|\*|<!--)/);
    }
  });

  it('报告字典外的中文 UI 字面量（严格模式下断言为 0）', () => {
    const hits = collectHits();
    const byFile = new Map<string, number>();
    for (const hit of hits) byFile.set(hit.file, (byFile.get(hit.file) ?? 0) + 1);
    const fileCount = byFile.size;

    if (STRICT) {
      const detail = hits.slice(0, 30).map((h) => `${h.file}:${h.line} ${h.text}`).join('\n');
      expect(hits, `仍有 ${hits.length} 处中文 UI 字面量未走字典：\n${detail}`).toEqual([]);
    } else {
      // T01 阶段：49 个 UI 文件尚未替换，只报告数量，不让全量测试挂掉。
      console.info(
        `[i18n-coverage] 非严格模式：${hits.length} 行中文 UI 字面量，分布在 ${fileCount} 个文件。` +
        ' T05 完成后请设置 I18N_COVERAGE_STRICT=1 并验收为 0。'
      );
      expect(hits.length).toBeGreaterThanOrEqual(0);
    }
  });
});
