import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import type { GitStatus } from '../shared/protocol';
import {
  absolutePath,
  canDiscardChange,
  changeCount,
  dirName,
  discardablePaths,
  fileName,
  formatRelativeTime,
  identityText,
  relativePath,
  splitChanges,
  statusLetter,
  statusLabel
} from '../preFix/workbench/git-panel-model';

function status(changes: GitStatus['changes']): GitStatus {
  return {
    isRepo: true,
    repoRoot: '/repo',
    branch: 'main',
    ahead: 0,
    behind: 0,
    changes,
    truncated: false,
    identity: { name: '张三', email: 'zhang@example.com' }
  };
}

describe('splitChanges', () => {
  it('splits into exactly two groups, folding untracked files into the unstaged one', () => {
    const { staged, unstaged } = splitChanges(status([
      { path: 'a.ts', kind: 'modified', staged: true },
      { path: 'b.ts', kind: 'modified', staged: false },
      { path: 'c.ts', kind: 'untracked', staged: false }
    ]));

    expect(staged.map((change) => change.path)).toEqual(['a.ts']);
    expect(unstaged.map((change) => change.path)).toEqual(['b.ts', 'c.ts']);
  });
});

describe('changeCount', () => {
  it('counts files, not records: staged + worktree edit of one file is 1', () => {
    expect(changeCount(status([
      { path: 'a.ts', kind: 'modified', staged: true },
      { path: 'a.ts', kind: 'modified', staged: false },
      { path: 'b.ts', kind: 'untracked', staged: false }
    ]))).toBe(2);
  });

  it('is zero when there is no repository or no status yet', () => {
    expect(changeCount(undefined)).toBe(0);
    expect(changeCount({ ...status([]), isRepo: false })).toBe(0);
  });
});

describe('path helpers', () => {
  it('splits the file name from its directory', () => {
    expect(fileName('src/app.ts')).toBe('app.ts');
    expect(dirName('src/app.ts')).toBe('src');
    expect(dirName('app.ts')).toBe('');
    expect(fileName('app.ts')).toBe('app.ts');
  });

  it('computes repository-relative paths and rejects anything outside', () => {
    expect(relativePath('/repo', '/repo/src/app.ts')).toBe('src/app.ts');
    expect(relativePath('/repo/', '/repo/src/app.ts')).toBe('src/app.ts');
    expect(relativePath('/repo', '/repo')).toBeUndefined();
    expect(relativePath('/repo', '/other/app.ts')).toBeUndefined();
    // 前缀相同但不是同一棵树，不能被误判为仓库内文件。
    expect(relativePath('/repo', '/repo-other/app.ts')).toBeUndefined();
  });

  it('turns a repository-relative path back into an absolute one', () => {
    expect(absolutePath('/repo', 'src/app.ts')).toBe('/repo/src/app.ts');
    expect(absolutePath('/repo/', 'src/app.ts')).toBe('/repo/src/app.ts');
    expect(absolutePath('/repo', '/src/app.ts')).toBe('/repo/src/app.ts');
    // 与 relativePath 互逆：还原结果必须还能被识别为仓库内文件。
    expect(relativePath('/repo', absolutePath('/repo', 'src/app.ts'))).toBe('src/app.ts');
  });
});

describe('discardablePaths', () => {
  it('只保留 HEAD 里有版本的改动：未跟踪/新入库的文件无从回退', () => {
    const paths = discardablePaths([
      { path: 'a.ts', kind: 'modified', staged: false },
      { path: 'new.ts', kind: 'untracked', staged: false },
      { path: 'gone.ts', kind: 'deleted', staged: false },
      { path: 'added.ts', kind: 'added', staged: false }
    ]);

    expect(paths).toEqual(['a.ts', 'gone.ts']);
  });

  it('行级判定与分组级口径一致', () => {
    const change = { path: 'new.ts', kind: 'untracked' as const, staged: false };

    expect(canDiscardChange(change)).toBe(false);
    expect(discardablePaths([change])).toEqual([]);
  });
});

describe('formatRelativeTime', () => {
  const now = 1_700_000_000_000;

  it('describes recent times in Chinese', () => {
    expect(formatRelativeTime(zhT, now / 1000, now)).toBe('刚刚');
    expect(formatRelativeTime(zhT, now / 1000 - 90, now)).toBe('1 分钟前');
    expect(formatRelativeTime(zhT, now / 1000 - 3 * 3600, now)).toBe('3 小时前');
    expect(formatRelativeTime(zhT, now / 1000 - 5 * 86_400, now)).toBe('5 天前');
  });

  it('falls back to an absolute date after a month', () => {
    expect(formatRelativeTime(zhT, 1_600_000_000, now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns an empty string for missing timestamps', () => {
    expect(formatRelativeTime(zhT, 0, now)).toBe('');
  });
});

describe('status letters', () => {
  it('maps every change kind to a single letter and a label', () => {
    expect(statusLetter('modified')).toBe('M');
    expect(statusLetter('added')).toBe('A');
    expect(statusLetter('deleted')).toBe('D');
    expect(statusLetter('renamed')).toBe('R');
    expect(statusLetter('untracked')).toBe('U');
    expect(statusLetter('conflicted')).toBe('!');
    expect(statusLabel(zhT, 'renamed')).toBe('重命名');
    expect(statusLabel(zhT, 'conflicted')).toBe('冲突');
  });
});

describe('identityText', () => {
  it('renders name <email> when both are set', () => {
    expect(identityText(zhT, { name: '张三', email: 'zhang@example.com' })).toBe('张三 <zhang@example.com>');
  });

  it('degrades gracefully when a field is missing', () => {
    expect(identityText(zhT, { name: '张三' })).toBe('张三');
    expect(identityText(zhT, { email: 'zhang@example.com' })).toBe('zhang@example.com');
    expect(identityText(zhT, {})).toBe('未配置');
  });
});
