import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import { DocumentController } from '../preFix/core/document-controller';
import type { GitFileDiff } from '../shared/protocol';
import { SETTINGS_URI } from '../preFix/workbench/tab-uris';
import {
  buildCommitDiffSession,
  buildTabs,
  diffTabUri,
  isCurrentDiffRequest,
  requiresDirtyDiffSwitchConfirmation,
  sessionSide,
  shouldCloseSessionDocument,
  sideLabel,
  snapshotForSide,
  type DiffSession
} from '../preFix/workbench/diff-session';

const makeDocument = (uri: string, dirty = false): DocumentController => {
  const controller = new DocumentController(
    uri,
    uri,
    'hello',
    { encoding: 'utf8', bom: false, eol: 'LF' },
    { exists: false }
  );
  if (dirty) controller.applyEdits([{ startUtf16: 0, endUtf16: 0, text: 'x' }]);
  return controller;
};

const diff: GitFileDiff = {
  original: 'a\n',
  modified: 'b\n',
  originalRanges: [{ start: 1, end: 2 }],
  modifiedRanges: [{ start: 1, end: 2 }],
  hunks: [{ original: { start: 1, end: 2 }, modified: { start: 1, end: 2 } }],
  editable: false,
  binary: false,
  truncated: false
};

const session = (overrides: Partial<DiffSession> = {}): DiffSession => ({
  path: 'src/app.ts',
  staged: false,
  title: 'app.ts',
  originalUri: diffTabUri('original', 'src/app.ts'),
  modifiedUri: diffTabUri('modified', 'src/app.ts'),
  diff,
  editable: false,
  documentOwnership: 'none',
  requestId: 1,
  ...overrides
});

describe('差异会话', () => {
  it('两侧用不同 uri，避免页签互相顶掉', () => {
    expect(diffTabUri('original', 'src/app.ts')).not.toBe(diffTabUri('modified', 'src/app.ts'));
  });

  it('认出活动页签属于哪一侧，其他文件返回 undefined', () => {
    const current = session();

    expect(sessionSide(current.originalUri, current)).toBe('original');
    expect(sessionSide(current.modifiedUri, current)).toBe('modified');
    expect(sessionSide('/repo/src/other.ts', current)).toBeUndefined();
    expect(sessionSide(current.originalUri, undefined)).toBeUndefined();
  });

  it('固定将 original / modified 快照与 ranges 映射到各自 side', () => {
    expect(snapshotForSide(diff, 'original')).toEqual({ text: 'a\n', ranges: [{ start: 1, end: 2 }] });
    expect(snapshotForSide(diff, 'modified')).toEqual({ text: 'b\n', ranges: [{ start: 1, end: 2 }] });
  });

  it('标签明确区分暂存差异与工作区差异的快照来源', () => {
    expect(sideLabel(session({ staged: true }), 'original', zhT)).toBe('改动前 · HEAD');
    expect(sideLabel(session({ staged: true }), 'modified', zhT)).toBe('改动后 · 暂存');
    expect(sideLabel(session({ staged: false }), 'original', zhT)).toBe('改动前 · 索引');
    expect(sideLabel(session({ staged: false }), 'modified', zhT)).toBe('改动后 · 工作区');
    // 历史提交两侧都是快照，标签写明是哪个提交。
    expect(sideLabel(session({ staged: true, commitHash: 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d' }), 'original', zhT)).toBe('改动前 · c78d3a7');
    expect(sideLabel(session({ staged: true, commitHash: 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d' }), 'modified', zhT)).toBe('改动后 · c78d3a7');
  });

  it('dirty 右侧切换到其他 pair 需要确认，同一 pair 不打断编辑', () => {
    const current = session({ editable: true, modifiedUri: '/repo/src/app.ts' });
    expect(requiresDirtyDiffSwitchConfirmation(current, true, 'src/next.ts', false)).toBe(true);
    expect(requiresDirtyDiffSwitchConfirmation(current, true, 'src/app.ts', true)).toBe(true);
    expect(requiresDirtyDiffSwitchConfirmation(current, true, 'src/app.ts', false)).toBe(false);
    expect(requiresDirtyDiffSwitchConfirmation(current, false, 'src/next.ts', false)).toBe(false);
  });

  it('只接受当前 generation，并且仅关闭 session 新开的 clean 文档', () => {
    const current = session({ requestId: 9 });
    expect(isCurrentDiffRequest(current, 9)).toBe(true);
    expect(isCurrentDiffRequest(current, 8)).toBe(false);
    expect(shouldCloseSessionDocument('session', false)).toBe(true);
    expect(shouldCloseSessionDocument('session', true)).toBe(false);
    expect(shouldCloseSessionDocument('reused', false)).toBe(false);
    expect(shouldCloseSessionDocument('none', false)).toBe(false);
  });
});

describe('buildTabs', () => {
  it('没有会话时逐文档一页，标题取文件名', () => {
    const items = buildTabs([makeDocument('/repo/a.ts'), makeDocument('/repo/b.ts', true)], undefined, zhT);

    expect(items).toEqual([
      { uri: '/repo/a.ts', title: 'a.ts', dirty: false },
      { uri: '/repo/b.ts', title: 'b.ts', dirty: true }
    ]);
  });

  it('暂存差异：两个虚拟页签追加在末尾，顺序是改动前 → 改动后', () => {
    const items = buildTabs([makeDocument('/repo/a.ts')], session({ staged: true }), zhT);

    expect(items.map((item) => item.title)).toEqual(['a.ts', '改动前 · app.ts', '改动后 · app.ts']);
    expect(items[2].uri).toBe(diffTabUri('modified', 'src/app.ts'));
  });

  it('工作区差异：改动后就是真实文档，不能出现两个同名页签', () => {
    const fileUri = '/repo/src/app.ts';
    const current = session({ modifiedUri: fileUri, editable: true });
    const items = buildTabs([makeDocument('/repo/a.ts'), makeDocument(fileUri)], current, zhT);

    // 真实文档被摘出常规列表，只以「改动后」的身份出现一次。
    expect(items.map((item) => item.uri)).toEqual([
      '/repo/a.ts',
      diffTabUri('original', 'src/app.ts'),
      fileUri
    ]);
    expect(items.filter((item) => item.uri === fileUri)).toHaveLength(1);

    const dirtyItems = buildTabs([makeDocument(fileUri, true)], current, zhT);
    expect(dirtyItems[dirtyItems.length - 1].dirty).toBe(true);
  });

  it('设置页签打开时追加在末尾，关闭时不出现在标签栏', () => {
    const documents = [makeDocument('/repo/a.ts')];

    const withSettings = buildTabs(documents, undefined, zhT, true);
    expect(withSettings.map((item) => item.uri)).toEqual(['/repo/a.ts', SETTINGS_URI]);
    expect(withSettings[1].title).toBe('设置');

    const withoutSettings = buildTabs(documents, undefined, zhT, false);
    expect(withoutSettings.map((item) => item.uri)).toEqual(['/repo/a.ts']);
  });
});

describe('提交历史里的文件差异', () => {
  it('两侧都是只读快照，页签按提交区分，避免与工作区差异串台', () => {
    const commit = buildCommitDiffSession({ hash: 'c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d', path: 'src/app.ts', diff, requestId: 7 });

    expect(commit.editable).toBe(false);
    expect(commit.documentOwnership).toBe('none');
    expect(commit.staged).toBe(true);
    expect(commit.title).toBe('app.ts');
    expect(commit.commitHash).toBe('c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d');
    // 同一个文件在不同提交里不能共用页签。
    expect(commit.originalUri).toContain('c78d3a7f1e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d');
    expect(commit.originalUri).not.toBe(diffTabUri('original', 'src/app.ts'));
  });

  it('按两侧内容推断新增/删除，供空侧提示复用', () => {
    const added = buildCommitDiffSession({
      hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      path: 'new.ts',
      diff: { ...diff, original: '' },
      requestId: 1
    });
    const deleted = buildCommitDiffSession({
      hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      path: 'gone.ts',
      diff: { ...diff, modified: '' },
      requestId: 2
    });

    expect(added.changeKind).toBe('added');
    expect(deleted.changeKind).toBe('deleted');
  });
});
