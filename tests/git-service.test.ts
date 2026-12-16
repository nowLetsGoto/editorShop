import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GitNotRepositoryError,
  commitGitChanges,
  discardGitPaths,
  readGitBlame,
  readGitCommitDiff,
  readGitCommitFileSides,
  readGitCommitFiles,
  readGitDiff,
  readGitFileDiff,
  readGitGraph,
  readGitLog,
  readGitStatus,
  resolveGitDirectories,
  stageGitPaths,
  unstageGitPaths
} from '../loadFix/services/git-service';

// 这些用例跑真实的 git 子进程：只碰临时目录，不依赖用户自己的仓库或全局配置。
const temporaryRoots: string[] = [];

async function makeDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'editor-git-'));
  temporaryRoots.push(directory);
  return directory;
}

async function makeRepository(): Promise<string> {
  const directory = await makeDirectory();
  git(directory, ['init', '-q', '-b', 'main']);
  git(directory, ['config', 'user.name', '测试用户']);
  git(directory, ['config', 'user.email', 'test@example.com']);
  // 机器上若开了全局签名，提交会卡在 GPG；测试里显式关掉。
  git(directory, ['config', 'commit.gpgsign', 'false']);
  return directory;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  });
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('readGitStatus', () => {
  it('reports a plain folder as "not a repository" instead of throwing', async () => {
    const directory = await makeDirectory();

    const status = await readGitStatus(directory);

    expect(status.isRepo).toBe(false);
    expect(status.changes).toEqual([]);
    expect(status.repoRoot).toBe(directory);
  });

  it('reads branch, identity and untracked files from a fresh repository', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, '说明.md'), '# 标题\n', 'utf8');

    const status = await readGitStatus(repository);

    expect(status.isRepo).toBe(true);
    expect(status.branch).toBe('main');
    expect(status.identity).toEqual({ name: '测试用户', email: 'test@example.com' });
    expect(status.changes).toEqual([{ path: '说明.md', kind: 'untracked', staged: false }]);
    expect(status.repoRoot).toBe(repository);
  });
});

describe('stage / commit / log', () => {
  it('walks a file from untracked to committed', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'const value = 1;\n', 'utf8');

    await stageGitPaths(repository, ['app.ts']);
    let status = await readGitStatus(repository);
    expect(status.changes).toEqual([{ path: 'app.ts', kind: 'added', staged: true }]);

    const result = await commitGitChanges(repository, 'feat: 首个提交');
    expect(result.hash).toMatch(/^[0-9a-f]{40}$/);

    status = await readGitStatus(repository);
    expect(status.changes).toEqual([]);

    const log = await readGitLog(repository, 'app.ts');
    expect(log.commits).toHaveLength(1);
    expect(log.commits[0]).toMatchObject({ hash: result.hash, author: '测试用户', subject: 'feat: 首个提交' });
  });

  it('unstages a file back to the worktree', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'const value = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);

    await unstageGitPaths(repository, ['app.ts']);

    const status = await readGitStatus(repository);
    expect(status.changes).toEqual([{ path: 'app.ts', kind: 'untracked', staged: false }]);
  });

  it('rejects empty commit messages and path traversal', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'x\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);

    await expect(commitGitChanges(repository, '   ')).rejects.toThrow('提交信息不能为空');
    await expect(stageGitPaths(repository, ['../outside.ts'])).rejects.toThrow('文件路径无效');
    await expect(stageGitPaths(repository, [])).rejects.toThrow('没有需要操作的文件');
  });

  it('surfaces "not a repository" as a typed error for write operations', async () => {
    const directory = await makeDirectory();

    await expect(stageGitPaths(directory, ['app.ts'])).rejects.toBeInstanceOf(GitNotRepositoryError);
  });
});

describe('变更 → 暂存 → 提交 的完整流程', () => {
  it('commits every worktree change in one call when stageAll is set', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'const a = 1;\n', 'utf8');
    await writeFile(path.join(repository, 'b.ts'), 'const b = 2;\n', 'utf8');

    // 面板上的「提交」按钮：勾选暂存全部时只发一次请求，不该由渲染层分两步拼。
    const result = await commitGitChanges(repository, 'feat: 一次提交', true);

    const status = await readGitStatus(repository);
    expect(status.changes).toEqual([]);
    const files = git(repository, ['show', '--name-only', '--format=', result.hash])
      .split('\n')
      .filter(Boolean)
      .sort();
    expect(files).toEqual(['app.ts', 'b.ts']);
  });

  it('refuses to commit when nothing is staged', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'const a = 1;\n', 'utf8');

    // 未勾选「暂存所有更改」且索引为空：给出可执行的提示，而不是透出 git 的英文原文。
    await expect(commitGitChanges(repository, 'feat: 空提交')).rejects.toThrow('没有已暂存的更改');
  });

  it('stages a deletion and commits it', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    await rm(file);

    const removed = await readGitStatus(repository);
    expect(removed.changes).toEqual([{ path: 'app.ts', kind: 'deleted', staged: false }]);

    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'chore: 删除');

    const status = await readGitStatus(repository);
    expect(status.changes).toEqual([]);
  });

  it('keeps the file on disk when unstaging before the first commit', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);

    // 空仓库没有 HEAD，走的是 rm --cached 分支：只能摘索引，绝不能动工作区文件。
    await unstageGitPaths(repository, ['app.ts']);

    await expect(stat(file)).resolves.toBeTruthy();
    const status = await readGitStatus(repository);
    expect(status.changes).toEqual([{ path: 'app.ts', kind: 'untracked', staged: false }]);
  });
});

describe('撤回改动', () => {
  it('把工作区的修改退回上一次提交', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const value = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    await writeFile(file, 'const value = 2;\n', 'utf8');
    await discardGitPaths(repository, ['app.ts']);

    // 连索引一起回到 HEAD：状态里不应再有任何改动。
    expect(await readFile(file, 'utf8')).toBe('const value = 1;\n');
    expect((await readGitStatus(repository)).changes).toEqual([]);
  });

  it('把已删除的文件恢复回来', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const value = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    await rm(file);
    await discardGitPaths(repository, ['app.ts']);

    expect(await readFile(file, 'utf8')).toBe('const value = 1;\n');
  });

  it('没有提交的仓库给出可读错误，而不是 git 原文', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'app.ts'), 'x\n', 'utf8');

    await expect(discardGitPaths(repository, ['app.ts'])).rejects.toThrow('仓库还没有任何提交');
  });
});

describe('文件双侧差异', () => {
  it('compares the index with the worktree for an unstaged change', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\nconst b = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    await writeFile(file, 'const a = 1;\nconst b = 99;\nconst c = 3;\n', 'utf8');

    const diff = await readGitFileDiff(repository, 'app.ts', false);

    expect(diff.original).toBe('const a = 1;\nconst b = 2;\n');
    expect(diff.modified).toBe('const a = 1;\nconst b = 99;\nconst c = 3;\n');
    // 第 2 行改写、第 3 行新增：两侧各自标出自己那一行。
    expect(diff.originalRanges).toEqual([{ start: 2, end: 3 }]);
    expect(diff.modifiedRanges).toEqual([{ start: 2, end: 4 }]);
    expect(diff.editable).toBe(true);
  });

  it('keeps a pure insertion as a zero-width side, so the other pane can show a placeholder', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'a\nb\nc\nd\ne\nf\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    // 在第 3 行之后插入两行：改动前这一侧没有对应内容。
    await writeFile(file, 'a\nb\nc\nx\ny\nd\ne\nf\n', 'utf8');

    const diff = await readGitFileDiff(repository, 'app.ts', false);

    expect(diff.hunks).toEqual([{ original: { start: 3, end: 3 }, modified: { start: 4, end: 6 } }]);
    expect(diff.originalRanges).toEqual([]);
    expect(diff.modifiedRanges).toEqual([{ start: 4, end: 6 }]);
  });

  it('compares HEAD with the index for a staged change, and marks it read-only', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    await writeFile(file, 'const a = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);

    const diff = await readGitFileDiff(repository, 'app.ts', true);

    expect(diff.original).toBe('const a = 1;\n');
    expect(diff.modified).toBe('const a = 2;\n');
    expect(diff.originalRanges).toEqual([{ start: 1, end: 2 }]);
    expect(diff.modifiedRanges).toEqual([{ start: 1, end: 2 }]);
    // 索引里的内容是提交快照，不能在这里改。
    expect(diff.editable).toBe(false);
  });

  it('treats an untracked file as all-new on the right side', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'new.ts'), 'export const a = 1;\nexport const b = 2;\n', 'utf8');

    const diff = await readGitFileDiff(repository, 'new.ts', false);

    expect(diff.original).toBe('');
    expect(diff.modified).toBe('export const a = 1;\nexport const b = 2;\n');
    expect(diff.originalRanges).toEqual([]);
    expect(diff.modifiedRanges).toEqual([{ start: 1, end: 3 }]);
    expect(diff.editable).toBe(true);
  });

  it('leaves the modified side empty for a deleted file', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');
    await rm(file);

    const diff = await readGitFileDiff(repository, 'app.ts', false);

    expect(diff.original).toBe('const a = 1;\n');
    expect(diff.modified).toBe('');
    expect(diff.originalRanges).toEqual([{ start: 1, end: 2 }]);
    // 文件已不在磁盘上，右侧没有可编辑的实体。
    expect(diff.editable).toBe(false);
  });
});

describe('diff 与 blame', () => {
  it('shows worktree changes, staged changes and a single commit', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const value = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    const { hash } = await commitGitChanges(repository, 'feat: 初始');

    await writeFile(file, 'const value = 2;\n', 'utf8');

    const worktree = await readGitDiff(repository, 'app.ts', false);
    expect(worktree.text).toContain('-const value = 1;');
    expect(worktree.text).toContain('+const value = 2;');

    await stageGitPaths(repository, ['app.ts']);
    const staged = await readGitDiff(repository, 'app.ts', true);
    expect(staged.text).toContain('+const value = 2;');

    const commit = await readGitCommitDiff(repository, 'app.ts', hash);
    expect(commit.text).toContain('feat: 初始');
    expect(commit.text).toContain('+const value = 1;');
  });

  it('renders an untracked file as an all-added diff', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'new.ts'), 'export const a = 1;\n', 'utf8');

    const diff = await readGitDiff(repository, 'new.ts', false);

    expect(diff.text).toContain('+export const a = 1;');
  });

  it('blames the committed line and returns nothing for an uncommitted file', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const value = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    const blame = await readGitBlame(repository, file, 1);
    expect(blame).toMatchObject({ author: '测试用户', summary: 'feat: 初始' });

    await writeFile(path.join(repository, 'draft.ts'), 'x\n', 'utf8');
    await expect(readGitBlame(repository, path.join(repository, 'draft.ts'), 1)).resolves.toBeUndefined();
  });

  it('rejects a file outside the repository', async () => {
    const repository = await makeRepository();
    const outside = await makeDirectory();
    const file = path.join(outside, 'app.ts');
    await writeFile(file, 'x\n', 'utf8');

    await expect(readGitBlame(repository, file, 1)).rejects.toThrow('文件不在当前仓库内');
  });

  it('blames the staged snapshot by its own line numbers', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\nconst b = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');

    // 索引在顶部插入一行；工作区又把它撤掉，于是同一行号在两侧指向不同内容。
    await writeFile(file, '// staged header\nconst a = 1;\nconst b = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await writeFile(file, 'const a = 1;\nconst b = 2;\n', 'utf8');

    const indexFirst = await readGitBlame(repository, file, 1, 'index');
    const worktreeFirst = await readGitBlame(repository, file, 1);

    // 索引第 1 行是刚暂存、还没提交的内容：没有可回退的提交。
    expect(indexFirst?.hash).toMatch(/^0+$/);
    // 工作区第 1 行仍是已提交的内容：证明两侧各按自己的内容算行号。
    expect(worktreeFirst).toMatchObject({ author: '测试用户', summary: 'feat: 初始' });
    expect(await readGitBlame(repository, file, 2, 'index')).toMatchObject({ summary: 'feat: 初始' });
  });

  it('blames a historical commit instead of the worktree', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\nconst b = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    const first = await commitGitChanges(repository, 'feat: 初始');
    await writeFile(file, 'const a = 1;\nconst b = 99;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    const second = await commitGitChanges(repository, 'fix: 改第二行');

    // 同一行在两次提交里指向不同的提交：证明查的是 revision 指定的那份内容。
    expect(await readGitBlame(repository, file, 2, 'commit', first.hash)).toMatchObject({ summary: 'feat: 初始' });
    expect(await readGitBlame(repository, file, 2, 'commit', second.hash)).toMatchObject({ summary: 'fix: 改第二行' });
    // 没给 revision 就是调用方写错了，不能悄悄退回工作区。
    await expect(readGitBlame(repository, file, 1, 'commit')).rejects.toThrow('提交哈希无效');
  });
});

describe('提交图', () => {
  it('returns nodes newest first with parents and refs', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');
    await writeFile(file, 'const a = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 改动');

    const { nodes } = await readGitGraph(repository);

    expect(nodes.map((node) => node.subject)).toEqual(['feat: 改动', 'feat: 初始']);
    // 第二个提交没有父提交：根提交。
    expect(nodes[1].parents).toEqual([]);
    expect(nodes[0].parents).toHaveLength(1);
    expect(nodes[0].refs.some((ref) => ref.includes('main'))).toBe(true);
  });

  it('returns an empty graph for a repository without commits', async () => {
    const repository = await makeRepository();

    expect(await readGitGraph(repository)).toEqual({ nodes: [] });
  });

  it('lists the files a commit touched and reads both sides of one of them', async () => {
    const repository = await makeRepository();
    const file = path.join(repository, 'app.ts');
    await writeFile(file, 'const a = 1;\nconst b = 2;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    await commitGitChanges(repository, 'feat: 初始');
    await writeFile(file, 'const a = 1;\nconst b = 99;\n', 'utf8');
    await stageGitPaths(repository, ['app.ts']);
    const { hash } = await commitGitChanges(repository, 'fix: 改第二行');

    const { files } = await readGitCommitFiles(repository, hash);
    expect(files).toEqual([{ path: 'app.ts', kind: 'modified' }]);

    const sides = await readGitCommitFileSides(repository, hash, 'app.ts');
    // 改动前是父提交的内容，改动后是这次提交的内容。
    expect(sides.original).toBe('const a = 1;\nconst b = 2;\n');
    expect(sides.modified).toBe('const a = 1;\nconst b = 99;\n');
    // 历史提交是既成事实：两侧都只读，且各自标出自己那一行。
    expect(sides.editable).toBe(false);
    expect(sides.originalRanges).toEqual([{ start: 2, end: 3 }]);
    expect(sides.modifiedRanges).toEqual([{ start: 2, end: 3 }]);
  });

  it('shows the root commit as an empty before side', async () => {
    const repository = await makeRepository();
    await writeFile(path.join(repository, 'new.ts'), 'export const a = 1;\n', 'utf8');
    await stageGitPaths(repository, ['new.ts']);
    const { hash } = await commitGitChanges(repository, 'feat: 首个提交');

    const sides = await readGitCommitFileSides(repository, hash, 'new.ts');

    expect(sides.original).toBe('');
    expect(sides.modified).toBe('export const a = 1;\n');
    expect(sides.originalRanges).toEqual([]);
    expect(sides.modifiedRanges).toEqual([{ start: 1, end: 2 }]);
  });

  it('rejects an invalid commit hash', async () => {
    const repository = await makeRepository();

    await expect(readGitCommitFiles(repository, 'not-a-hash')).rejects.toThrow('提交哈希无效');
  });
});

describe('打开仓库子目录', () => {
  it('keeps paths relative to the repository root and still stages them', async () => {
    const repository = await makeRepository();
    const subdirectory = path.join(repository, 'packages', 'app');
    await mkdir(subdirectory, { recursive: true });
    await writeFile(path.join(subdirectory, 'main.ts'), 'export const a = 1;\n', 'utf8');

    const status = await readGitStatus(subdirectory);
    expect(status.isRepo).toBe(true);
    expect(status.repoRoot).toBe(repository);
    expect(status.changes.map((change) => change.path)).toEqual(['packages/app/main.ts']);

    // 子目录作为根时，path 依然是仓库相对路径，暂存必须命中。
    await stageGitPaths(subdirectory, ['packages/app/main.ts']);
    const staged = await readGitStatus(subdirectory);
    expect(staged.changes).toEqual([{ path: 'packages/app/main.ts', kind: 'added', staged: true }]);
  });
});

describe('resolveGitDirectories', () => {
  it('returns the absolute .git directory for a plain repository', async () => {
    const repository = await makeRepository();

    // 普通仓库里 common dir 与 git dir 是同一个，两个字段都指向它。
    // git 给的永远是真实路径：临时目录在 macOS 上经 /var → /private/var 符号链接，比较前先归一。
    const directories = await resolveGitDirectories(repository);

    const expected = path.join(realpathSync(repository), '.git');
    expect(directories?.gitDir).toBe(expected);
    expect(directories?.commonDir).toBe(expected);
  });

  it('resolves to a subdirectory root back to the containing repository', async () => {
    const repository = await makeRepository();
    const subdirectory = path.join(repository, 'packages', 'app');
    await mkdir(subdirectory, { recursive: true });

    // 打开子目录时，监视目标仍应是仓库的 .git，而不是子目录里的假想 .git。
    const directories = await resolveGitDirectories(subdirectory);

    expect(directories?.gitDir).toBe(path.join(realpathSync(repository), '.git'));
  });

  it('returns undefined instead of throwing for a non-repository folder', async () => {
    const directory = await makeDirectory();

    await expect(resolveGitDirectories(directory)).resolves.toBeUndefined();
  });
});
