import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import type { GitBlameLine } from '../shared/protocol';
import {
  inlineBlameAnchor,
  inlineBlameHover,
  inlineBlameText,
  isUncommittedBlame
} from '../preFix/workbench/blame-inline';

const NOW = Date.UTC(2026, 9, 22, 6, 0, 0);
const NOW_SECONDS = Math.floor(NOW / 1000);
const FULL_HASH = 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d';

const blame = (overrides: Partial<GitBlameLine> = {}): GitBlameLine => ({
  hash: FULL_HASH,
  shortHash: 'c78d3a7',
  author: 'liyuan',
  time: NOW_SECONDS - 3 * 24 * 60 * 60,
  summary: 'feat: 支持回退到历史版本',
  ...overrides
});

describe('inlineBlameAnchor', () => {
  it('锚在行尾，避免把正文挤到标注右边', () => {
    expect(inlineBlameAnchor(24)).toBe(24);
    expect(inlineBlameAnchor(2)).toBe(2);
  });

  it('空行仍然给出可渲染的列', () => {
    expect(inlineBlameAnchor(1)).toBe(1);
    expect(inlineBlameAnchor(0)).toBe(1);
  });
});

describe('inlineBlameText', () => {
  it('摘要与正文之间留出间隔，字段用中点分隔', () => {
    expect(inlineBlameText(blame(), zhT, NOW)).toBe('\u2003liyuan · 3 天前 · c78d3a7');
  });

  it('未提交的行不显示全 0 的假哈希', () => {
    const uncommitted = blame({ hash: '0'.repeat(40), shortHash: '0000000', author: 'Not Committed Yet' });

    expect(isUncommittedBlame(uncommitted)).toBe(true);
    expect(inlineBlameText(uncommitted, zhT, NOW)).toBe('\u2003未提交的更改');
  });
});

describe('inlineBlameHover', () => {
  it('详情包含提交信息、作者时间和完整提交 id', () => {
    const hover = inlineBlameHover(blame(), zhT, NOW);

    expect(hover).toContain('feat: 支持回退到历史版本');
    expect(hover).toContain('liyuan · 3 天前');
    expect(hover).toContain(`\`${FULL_HASH}\``);
  });

  it('没有提交信息时给出占位而不是空标题', () => {
    expect(inlineBlameHover(blame({ summary: '' }), zhT, NOW)).toContain('(无提交信息)');
  });

  it('未提交的行说明没有可回退的 id', () => {
    const hover = inlineBlameHover(blame({ hash: '0'.repeat(40), shortHash: '0000000' }), zhT, NOW);

    expect(hover).toContain('未提交的更改');
    expect(hover).not.toContain('0000000');
  });
});
