import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GitWatchService } from '../loadFix/services/git-watch';
import { readGitStatus, resolveGitDirectories } from '../loadFix/services/git-service';
import type { GitStatus } from '../shared/protocol';

// 真机验证：不注入假 watch，用真实 fs.watch 盯真实 .git。
// 这是本功能的回归底线——「终端里 git commit 后侧栏要更新」正是靠这条链路。
// 时间窗按真实文件事件的节奏给（git 一次操作会连写多个条目，合并窗口 180ms）。
const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const roots: string[] = [];
let service: GitWatchService | undefined;

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
}

async function makeRepository(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'editor-git-watch-real-'));
  roots.push(directory);
  git(directory, ['init', '-q', '-b', 'main']);
  git(directory, ['config', 'user.name', '测试用户']);
  git(directory, ['config', 'user.email', 'test@example.com']);
  git(directory, ['config', 'commit.gpgsign', 'false']);
  await writeFile(path.join(directory, 'a.txt'), 'hi\n');
  git(directory, ['add', '-A']);
  git(directory, ['commit', '-q', '-m', 'init']);
  return directory;
}

afterAll(async () => {
  service?.disposeAll();
  await Promise.all(roots.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('真实 .git 目录监视', () => {
  it('pushes a fresh status after a commit made outside the app (the terminal case)', async () => {
    const root = await makeRepository();
    const pushes: GitStatus[] = [];
    service = new GitWatchService({ resolveDirectories: resolveGitDirectories, readStatus: readGitStatus });
    service.subscribe(root, (status) => pushes.push(status));

    // 等监视器挂上（attach 里要跑一次 git rev-parse）。
    await wait(700);
    expect(await resolveGitDirectories(root)).toBeDefined();
    expect(pushes).toHaveLength(0);

    // 只在工作区写文件不会碰 .git，此时不该有任何推送。
    await writeFile(path.join(root, 'b.txt'), 'new\n');
    await wait(400);
    expect(pushes).toHaveLength(0);

    // 终端里的 add + commit：这次 .git/index 与 refs 都会变，必须收到推送。
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'feat: 终端提交']);
    await wait(800);

    expect(pushes.length).toBeGreaterThanOrEqual(1);
    const latest = pushes[pushes.length - 1];
    expect(latest.branch).toBe('main');
    // 提交后工作区是干净的：推送的状态必须已经反映这一点，而不是提交前的旧列表。
    expect(latest.changes).toEqual([]);
  }, 15_000);

  it('stays silent when only a read-only git status runs (no content change)', async () => {
    const root = await makeRepository();
    const pushes: GitStatus[] = [];
    service = new GitWatchService({ resolveDirectories: resolveGitDirectories, readStatus: readGitStatus });
    service.subscribe(root, (status) => pushes.push(status));
    await wait(700);

    // 应用自己读状态会刷新 .git/index 的 stat 信息：监视器会被唤醒，
    // 但重读到的内容与登记的一致，因此不该产生推送——否则每次刷新都会自激一次。
    service.remember(root, await readGitStatus(root));
    git(root, ['status', '--porcelain']);
    await wait(800);

    expect(pushes).toHaveLength(0);
  }, 15_000);
});
