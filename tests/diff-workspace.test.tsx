import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../preFix/workbench/DiffSidePane', async () => {
  const React = await import('react');
  return {
    DiffSidePane: ({ uri, text, side, blame }: { uri: string; text: string; side: string; blame?: unknown }) => React.createElement(
      'div',
      { 'aria-label': `差异：${uri}`, 'data-side': side, 'data-blame': blame ? 'yes' : 'no' },
      text
    )
  };
});

vi.mock('../preFix/workbench/EditorPane', async () => {
  const React = await import('react');
  return {
    EditorPane: ({ document, diffRanges, fillAvailableSpace }: {
      document?: { uri: string };
      diffRanges?: unknown[];
      fillAvailableSpace?: boolean;
    }) => React.createElement(
      'div',
      {
        'aria-label': '代码编辑器',
        'data-document-uri': document?.uri,
        'data-range-count': diffRanges?.length,
        'data-fill-available-space': fillAvailableSpace
      }
    )
  };
});
import { DocumentController } from '../preFix/core/document-controller';
import { DiffWorkspace } from '../preFix/workbench/DiffWorkspace';
import { diffTabUri, type DiffSession } from '../preFix/workbench/diff-session';
import type { BlameProvider } from '../preFix/workbench/EditorPane';
import { defaultPreferences, type GitFileDiff } from '../shared/protocol';

const diff: GitFileDiff = {
  original: 'before contents',
  modified: 'after contents',
  originalRanges: [{ start: 1, end: 2 }],
  modifiedRanges: [{ start: 1, end: 2 }],
  hunks: [{ original: { start: 1, end: 2 }, modified: { start: 1, end: 2 } }],
  editable: true,
  binary: false,
  truncated: false
};

const makeSession = (overrides: Partial<DiffSession> = {}): DiffSession => ({
  path: 'src/file.ts',
  staged: true,
  title: 'file.ts',
  originalUri: diffTabUri('original', 'src/file.ts'),
  modifiedUri: diffTabUri('modified', 'src/file.ts'),
  diff: { ...diff, editable: false },
  editable: false,
  documentOwnership: 'none',
  requestId: 1,
  ...overrides
});

const render = (session: DiffSession, document?: DocumentController, blame?: BlameProvider): string => renderToStaticMarkup(
  <DiffWorkspace
    session={session}
    status="ready"
    path={session.path}
    title={session.title}
    document={document}
    preferences={defaultPreferences}
    blame={blame}
    onClose={() => undefined}
  />
);

const blame: BlameProvider = async () => null;

/**
 * 取出某个编辑器组的 HTML 片段：两个组是并列的 <section>。
 * 组标题会带上侧别与来源（如「改动后 · 暂存编辑器组」），所以按「侧别前缀 + 编辑器组」比对。
 */
const groupHtml = (html: string, side: '改动前' | '改动后'): string => html
  .split('<section ')
  .find((chunk) => {
    const label = /^aria-label="([^"]*)"/.exec(chunk);
    return label !== null && label[1].startsWith(side) && label[1].endsWith('编辑器组');
  }) ?? '';

describe('DiffWorkspace', () => {
  it('同时渲染左右独立标签栏和只读暂存快照', () => {
    const html = render(makeSession());

    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain('role="tablist" aria-label="改动前 · HEAD标签栏"');
    expect(html).toContain('role="tablist" aria-label="改动后 · 暂存标签栏"');
    expect(html).toContain('改动前 · HEAD · file.ts');
    expect(html).toContain('改动后 · 暂存 · file.ts');
    expect(html).toContain('aria-label="差异：src/file.ts"');
    expect(html).toContain('before contents');
    expect(html).toContain('after contents');
    expect(html).toContain('aria-valuemin=');
    expect(html).toContain('aria-valuemax=');
    expect(html).toContain('aria-valuenow=');
    expect(html.match(/只读/g)).toHaveLength(2);
    expect(html.match(/aria-label="关闭[^"]*差异组"/g)).toHaveLength(2);
  });

  it('工作区差异左侧只读、右侧复用真实 DocumentController 编辑器', () => {
    const document = new DocumentController(
      'document-id',
      '/repo/src/file.ts',
      'working tree',
      { encoding: 'utf8', bom: false, eol: 'LF' },
      { exists: true, mtimeMs: 1, size: 12 }
    );
    const session = makeSession({
      staged: false,
      modifiedUri: document.uri,
      editable: true,
      documentOwnership: 'reused'
    });
    const html = render(session, document);

    expect(html).toContain('改动前 · 索引');
    expect(html).toContain('改动后 · 工作区');
    expect(html).toContain('aria-label="差异：src/file.ts"');
    expect(html).toContain('aria-label="代码编辑器"');
    expect(html).toContain('data-document-uri="/repo/src/file.ts"');
    expect(html).toContain('data-range-count="1"');
    expect(html).toContain('data-fill-available-space="true"');
    expect(html).toContain('可编辑');
    expect(html).toContain('只读');
  });

  it('新增/删除状态说明缺失侧，而不把空字符串当成旧快照', () => {
    const added = render(makeSession({ changeKind: 'added' }));
    const deleted = render(makeSession({ staged: true, changeKind: 'deleted' }));

    expect(added).toContain('新增文件：此版本没有改动前快照。');
    expect(deleted).toContain('已暂存删除：工作区版本不存在。');
  });

  it('暂存差异的右侧快照也带行内 blame，左侧不改', () => {
    const staged = render(makeSession(), undefined, blame);

    expect(staged).toContain('data-side="modified" data-blame="yes"');
    expect(staged).toContain('data-side="original" data-blame="no"');
  });

  it('没有 blame 时不向任何快照注入', () => {
    const staged = render(makeSession());

    expect(staged).not.toContain('data-blame="yes"');
  });

  it('loading/error 状态覆盖空 pane，不将上一文件内容冒充成当前快照', () => {
    const html = renderToStaticMarkup(
      <DiffWorkspace
        status="error"
        path="src/new.ts"
        title="new.ts"
        error="读取失败"
        preferences={defaultPreferences}
        onClose={() => undefined}
      />
    );

    expect(html).toContain('无法读取「new.ts」的差异：读取失败');
    expect(html).toContain('改动前编辑器组');
    expect(html).toContain('改动后编辑器组');
    expect(html).not.toContain('before contents');
    expect(html).not.toContain('after contents');
  });

  it('概览标尺只出现在「改动后」一侧，且全工作区只有一条', () => {
    const html = render(makeSession());

    expect(html.match(/aria-label="改动概览"/g)).toHaveLength(1);
    expect(groupHtml(html, '改动后')).toContain('aria-label="改动概览"');
    expect(groupHtml(html, '改动前')).not.toContain('改动概览');
    // 标尺自身有块可点，否则「渲染了空壳」和「没渲染」看起来一样。
    expect(groupHtml(html, '改动后')).toContain('aria-label="跳转到第 1 行的新增改动"');
  });

  it('二进制、没有 hunk、未 ready 时都不渲染概览标尺', () => {
    const binary = render(makeSession({ diff: { ...diff, editable: false, binary: true } }));
    const noHunks = render(makeSession({ diff: { ...diff, editable: false, hunks: [] } }));
    const notReady = renderToStaticMarkup(
      <DiffWorkspace
        session={makeSession()}
        status="loading"
        path="src/file.ts"
        title="file.ts"
        preferences={defaultPreferences}
        onClose={() => undefined}
      />
    );

    expect(binary).not.toContain('改动概览');
    expect(noHunks).not.toContain('改动概览');
    expect(notReady).not.toContain('改动概览');
  });

  it('工作区差异（右侧可编辑）走另一条渲染分支时，标尺同样只挂在右侧', () => {
    const document = new DocumentController(
      'document-id',
      '/repo/src/file.ts',
      'working tree',
      { encoding: 'utf8', bom: false, eol: 'LF' },
      { exists: true, mtimeMs: 1, size: 12 }
    );
    const session = makeSession({
      staged: false,
      modifiedUri: document.uri,
      editable: true,
      documentOwnership: 'reused'
    });
    const html = render(session, document);

    expect(html.match(/aria-label="改动概览"/g)).toHaveLength(1);
    expect(groupHtml(html, '改动后')).toContain('aria-label="改动概览"');
    expect(groupHtml(html, '改动前')).not.toContain('改动概览');
  });
});
