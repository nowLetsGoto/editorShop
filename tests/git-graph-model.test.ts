import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import type { GitGraphNode } from '../shared/protocol';
import { commitTooltip, copyFeedback, parseMergeSubject } from '../preFix/workbench/git-graph-model';

const NOW = Date.UTC(2026, 9, 23, 2, 0, 0);
const NOW_SECONDS = Math.floor(NOW / 1000);

const node = (overrides: Partial<GitGraphNode> = {}): GitGraphNode => ({
  hash: 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d',
  shortHash: 'c78d3a7',
  author: '李四',
  time: NOW_SECONDS - 3600,
  subject: 'feat: 支持回退',
  parents: ['9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b'],
  refs: ['HEAD -> main'],
  ...overrides
});

describe('parseMergeSubject', () => {
  it('从默认合并信息里取出源分支与目标分支', () => {
    expect(parseMergeSubject("Merge branch 'feature/x' into 'main'")).toEqual({ from: 'feature/x', to: 'main' });
    expect(parseMergeSubject("Merge remote-tracking branch 'origin/hotfix/a' into 'beta/0922'"))
      .toEqual({ from: 'origin/hotfix/a', to: 'beta/0922' });
    expect(parseMergeSubject('Merge pull request #12 from owner/topic into main'))
      .toEqual({ from: 'topic', to: 'main' });
  });

  it('没有 into 时只给出源分支', () => {
    expect(parseMergeSubject("Merge branch 'feature/x'")).toEqual({ from: 'feature/x', to: undefined });
  });

  it('普通提交信息不误判', () => {
    expect(parseMergeSubject('fix: 修正第二行')).toBeUndefined();
    expect(parseMergeSubject('Merge: 手写的合并信息')).toBeUndefined();
  });
});

describe('commitTooltip', () => {
  it('给出提交信息、作者、绝对与相对时间、完整 id', () => {
    const tip = commitTooltip(zhT, node(), NOW);

    expect(tip.message).toBe('feat: 支持回退');
    expect(tip.author).toBe('李四');
    expect(tip.date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(tip.relative).toBe('1 小时前');
    expect(tip.hash).toBe('c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d');
    expect(tip.refs).toEqual(['HEAD -> main']);
    expect(tip.parents).toEqual(['9a1b2c3']);
    // 普通提交没有合并信息。
    expect(tip.merge).toBeUndefined();
  });

  it('合并提交明确写出从哪个分支合到哪个分支', () => {
    const tip = commitTooltip(zhT, node({
      subject: "Merge branch 'feature/chen-approv-button-hidden-merge' into 'beta/0922-hotfix'",
      parents: ['a'.repeat(40), 'b'.repeat(40)]
    }), NOW);

    expect(tip.merge).toEqual({ from: 'feature/chen-approv-button-hidden-merge', to: 'beta/0922-hotfix' });
    expect(tip.parents).toEqual(['aaaaaaa', 'bbbbbbb']);
  });

  it('缺提交信息与时间时给出占位，不显示空白', () => {
    const tip = commitTooltip(zhT, node({ subject: '', author: '', time: 0 }), NOW);

    expect(tip.message).toBe('(无提交信息)');
    expect(tip.author).toBe('未知作者');
    expect(tip.date).toBe('未知时间');
    expect(tip.relative).toBe('');
  });
});

describe('copyFeedback', () => {
  it('明确告诉用户复制的是完整 id', () => {
    expect(copyFeedback(zhT, node())).toContain('c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d');
  });
});
