import { describe, expect, it } from 'vitest';
import {
  parseBlame,
  parseCommitFiles,
  parseGraph,
  parseHunks,
  parseLog,
  parseStatus,
  safeRepoPath,
  safeRevision
} from '../loadFix/services/git-parse';

// 构造 -z 输出：git 用 NUL 分隔记录，用空格分隔记录内的字段。
function records(...lines: string[]): string {
  return lines.map((line) => `${line}\0`).join('');
}

describe('parseStatus', () => {
  it('reads branch headers and ahead/behind counters', () => {
    const parsed = parseStatus(records(
      '# branch.oid 1234567890abcdef',
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +2 -3'
    ));

    expect(parsed.branch).toBe('main');
    expect(parsed.upstream).toBe('origin/main');
    expect(parsed.ahead).toBe(2);
    expect(parsed.behind).toBe(3);
    expect(parsed.changes).toEqual([]);
  });

  it('treats a detached head as no branch', () => {
    expect(parseStatus(records('# branch.head (detached)')).branch).toBeUndefined();
  });

  it('splits a file that is both staged and modified in the worktree into two entries', () => {
    const parsed = parseStatus(records('1 MM N... 100644 100644 100644 aaaa bbbb src/app.ts'));

    expect(parsed.changes).toEqual([
      { path: 'src/app.ts', kind: 'modified', staged: true },
      { path: 'src/app.ts', kind: 'modified', staged: false }
    ]);
  });

  it('keeps spaces inside a path', () => {
    const parsed = parseStatus(records('1 .M N... 100644 100644 100644 aaaa bbbb 文档/我的 笔记.md'));

    expect(parsed.changes[0]).toEqual({ path: '文档/我的 笔记.md', kind: 'modified', staged: false });
  });

  it('takes the original path of a rename from the following NUL token', () => {
    const parsed = parseStatus(records('2 R. N... 100644 100644 100644 aaaa bbbb R100 new/name.ts', 'old/name.ts'));

    expect(parsed.changes).toEqual([
      { path: 'new/name.ts', origPath: 'old/name.ts', kind: 'renamed', staged: true }
    ]);
  });

  it('marks untracked files and reports conflicts separately', () => {
    const parsed = parseStatus(records(
      '? 新增文件.txt',
      'u UU N... 100644 100644 100644 100644 aaaa bbbb cccc 冲突.ts'
    ));

    expect(parsed.changes).toEqual([
      { path: '新增文件.txt', kind: 'untracked', staged: false },
      { path: '冲突.ts', kind: 'conflicted', staged: false }
    ]);
  });

  it('truncates beyond the limit instead of growing without bound', () => {
    const parsed = parseStatus(records('? a.txt', '? b.txt', '? c.txt'), 2);

    expect(parsed.changes).toHaveLength(2);
    expect(parsed.truncated).toBe(true);
  });

  it('ignores ignored entries', () => {
    expect(parseStatus(records('! node_modules/')).changes).toEqual([]);
  });
});

describe('parseLog', () => {
  it('splits fields on the unit separator and skips malformed lines', () => {
    const output = [
      ['a'.repeat(40), 'aaaaaaa', '张三', '1700000000', 'feat: 初始提交'].join('\x1f'),
      ['b'.repeat(40), 'bbbbbbb', '李四', '1700000100', 'fix: 修一个问题'].join('\x1f'),
      'not-a-commit',
      ''
    ].join('\n');

    expect(parseLog(output)).toEqual([
      { hash: 'a'.repeat(40), shortHash: 'aaaaaaa', author: '张三', time: 1700000000, subject: 'feat: 初始提交' },
      { hash: 'b'.repeat(40), shortHash: 'bbbbbbb', author: '李四', time: 1700000100, subject: 'fix: 修一个问题' }
    ]);
  });

  it('returns nothing for an empty repository', () => {
    expect(parseLog('')).toEqual([]);
  });
});

describe('parseBlame', () => {
  it('reads author, time and summary from a porcelain block', () => {
    const output = [
      `${'c'.repeat(40)} 1 1 1`,
      'author 王五',
      'author-mail <wang@example.com>',
      'author-time 1700000200',
      'author-tz +0800',
      'summary 重构解析器',
      'filename src/parser.ts',
      '\tconst value = 1;'
    ].join('\n');

    expect(parseBlame(output)).toEqual({
      hash: 'c'.repeat(40),
      shortHash: 'ccccccc',
      author: '王五',
      time: 1700000200,
      summary: '重构解析器'
    });
  });

  it('returns undefined when git prints nothing', () => {
    expect(parseBlame('')).toBeUndefined();
  });
});

describe('safeRepoPath', () => {
  it('accepts normal repository-relative paths', () => {
    expect(safeRepoPath('src/app.ts')).toBe('src/app.ts');
    expect(safeRepoPath('文档/说明.md')).toBe('文档/说明.md');
    expect(safeRepoPath('a\\b\\c.ts')).toBe('a/b/c.ts');
  });

  it.each(['', '/etc/passwd', '../outside', 'a/../../b', '--help', 'a//b', './a', 'a\0b'])(
    'rejects %s',
    (value) => {
      expect(safeRepoPath(value)).toBeUndefined();
    }
  );
});

describe('safeRevision', () => {
  it('accepts hex revisions of at least 7 characters', () => {
    expect(safeRevision('abc1234')).toBe('abc1234');
    expect(safeRevision('A'.repeat(40))).toBe('A'.repeat(40));
  });

  it.each(['', 'main', 'HEAD~1', 'abc123', '--all'])('rejects %s', (value) => {
    expect(safeRevision(value)).toBeUndefined();
  });
});

describe('parseHunks', () => {
  it('turns hunk headers into 1-based half-open ranges on both sides', () => {
    const ranges = parseHunks('@@ -1,3 +1,4 @@\n context');

    expect(ranges.originalRanges).toEqual([{ start: 1, end: 4 }]);
    expect(ranges.modifiedRanges).toEqual([{ start: 1, end: 5 }]);
    // 两侧成对保留：行数为 0 的那一侧要靠它算占位高度。
    expect(ranges.hunks).toEqual([{ original: { start: 1, end: 4 }, modified: { start: 1, end: 5 } }]);
  });

  it('keeps the empty side of a pure add/delete as a zero-width range', () => {
    // 纯新增：左侧 0 行，start 就是「插入点之前的行号」。
    expect(parseHunks('@@ -3,0 +4,2 @@')).toEqual({
      hunks: [{ original: { start: 3, end: 3 }, modified: { start: 4, end: 6 } }],
      originalRanges: [],
      modifiedRanges: [{ start: 4, end: 6 }]
    });
    // 纯删除：右侧 0 行。
    expect(parseHunks('@@ -5,2 +5,0 @@')).toEqual({
      hunks: [{ original: { start: 5, end: 7 }, modified: { start: 5, end: 5 } }],
      originalRanges: [{ start: 5, end: 7 }],
      modifiedRanges: []
    });
  });

  it('defaults an omitted count to one line', () => {
    expect(parseHunks('@@ -5 +5 @@')).toEqual({
      hunks: [{ original: { start: 5, end: 6 }, modified: { start: 5, end: 6 } }],
      originalRanges: [{ start: 5, end: 6 }],
      modifiedRanges: [{ start: 5, end: 6 }]
    });
  });

  it('ignores non-hunk lines and stops at the cap', () => {
    expect(parseHunks('diff --git a/x b/x\n--- a/x\n+++ b/x')).toEqual({ hunks: [], originalRanges: [], modifiedRanges: [] });
    expect(parseHunks('@@ -1,1 +1,1 @@\n@@ -2,1 +2,1 @@\n@@ -3,1 +3,1 @@', 2).hunks).toHaveLength(2);
  });
});

describe('parseGraph', () => {
  it('reads parents and refs so the graph can be drawn without extra queries', () => {
    const nodes = parseGraph([
      'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d\x1fc78d3a7\x1f李四\x1f1758000000\x1ffeat: 支持回退\x1f9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b 4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d\x1fHEAD -> main, origin/main',
      '9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b\x1f9a1b2c3\x1f李四\x1f1757000000\x1fchore: 整理\x1f4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d\x1f'
    ].join('\n'));

    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toMatchObject({
      hash: 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d',
      shortHash: 'c78d3a7',
      subject: 'feat: 支持回退',
      refs: ['HEAD -> main', 'origin/main']
    });
    // 第一个是主线父提交，第二个是合并进来的分支。
    expect(nodes[0].parents).toEqual([
      '9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b',
      '4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d'
    ]);
    // 没有 refs 时是空数组，不是 ['']。
    expect(nodes[1].refs).toEqual([]);
    expect(nodes[1].parents).toEqual(['4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d']);
  });

  it('keeps a parentless root commit and drops malformed lines', () => {
    const nodes = parseGraph([
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\x1faaaaaaa\x1f李四\x1f1758000000\x1f初始提交\x1f\x1f',
      '不是一行合法的记录'
    ].join('\n'));

    expect(nodes).toHaveLength(1);
    expect(nodes[0].parents).toEqual([]);
    expect(nodes[0].refs).toEqual([]);
  });
});

describe('parseCommitFiles', () => {
  it('maps name-status letters to change kinds', () => {
    const files = parseCommitFiles([
      'M\tsrc/app.ts',
      'A\tsrc/new.ts',
      'D\tsrc/gone.ts',
      'R100\tsrc/old-name.ts\tsrc/new-name.ts'
    ].join('\n'));

    expect(files).toEqual([
      { path: 'src/app.ts', kind: 'modified' },
      { path: 'src/new.ts', kind: 'added' },
      { path: 'src/gone.ts', kind: 'deleted' },
      // 重命名只关心最终路径。
      { path: 'src/new-name.ts', kind: 'renamed' }
    ]);
  });

  it('ignores blank lines', () => {
    expect(parseCommitFiles('\nM\ta.ts\n\n')).toEqual([{ path: 'a.ts', kind: 'modified' }]);
  });
});
