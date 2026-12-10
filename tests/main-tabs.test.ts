import { describe, expect, it } from 'vitest';
import { DocumentController } from '../preFix/core/document-controller';
import type { ExtensionSummary } from '../preFix/extensions/market-catalog';
import type { GitFileDiff } from '../shared/protocol';
import { diffTabUri, type DiffSession } from '../preFix/workbench/diff-session';
import { extensionTabId, extensionTabUri, mainTabs } from '../preFix/workbench/main-tabs';
import { pickNextActiveUri } from '../preFix/workbench/Tabs';

// 文档用真实 DocumentController 构造：成本很低（一次字符串赋值 + 一条历史），
// 且 buildTabs 会读 uri / dirty 两个真实 getter，用桩反而可能掩盖 dirty 语义。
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

const extension = (id = 'eamodio.gitlens', displayName = 'GitLens'): ExtensionSummary => ({
  id,
  displayName,
  publisher: 'GitKraken',
  version: '15.0.0',
  description: '代码作者与提交历史。',
  downloads: 18_000_000,
  rating: 4.8,
  iconTone: 'blue',
  capabilities: []
});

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

const session = (path = 'src/app.ts', overrides: Partial<DiffSession> = {}): DiffSession => ({
  path,
  staged: false,
  title: 'app.ts',
  originalUri: diffTabUri('original', path),
  modifiedUri: diffTabUri('modified', path),
  diff,
  editable: false,
  documentOwnership: 'none',
  requestId: 1,
  ...overrides
});

describe('extensionTabUri / extensionTabId', () => {
  it('详情页签 uri 是 extension:// 加扩展 id', () => {
    expect(extensionTabUri('eamodio.gitlens')).toBe('extension://eamodio.gitlens');
    expect(extensionTabUri('')).toBe('extension://');
  });

  it('带点号 / 大写 / 中文的 id 往返一致', () => {
    for (const id of ['eamodio.gitlens', 'Prettier.Prettier', 'themes.default-dark', '插件.中文', 'a b/c']) {
      expect(extensionTabId(extensionTabUri(id))).toBe(id);
    }
  });

  it('不是扩展页签的 uri 一律返回 undefined', () => {
    expect(extensionTabId(undefined)).toBeUndefined();
    expect(extensionTabId('')).toBeUndefined();
    // scheme 后面没有 id：空 id 视同「不是扩展页签」，否则关页签会去关一个不存在的详情。
    expect(extensionTabId('extension://')).toBeUndefined();
    expect(extensionTabId('file:///repo/src/a.ts')).toBeUndefined();
    expect(extensionTabId('diff://original/src/app.ts')).toBeUndefined();
    expect(extensionTabId('diff://modified/src/app.ts')).toBeUndefined();
  });
});

describe('mainTabs', () => {
  it('没有文档、没有会话、没有扩展时是空标签栏', () => {
    expect(mainTabs([], undefined, undefined)).toEqual([]);
  });

  it('只有扩展时恰好一个页签，uri 与 title 来自扩展摘要', () => {
    const items = mainTabs([], undefined, extension());

    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({ uri: 'extension://eamodio.gitlens', title: 'GitLens' });
  });

  it('扩展页签追加在文档页签末尾，原有文档页签顺序与 title/dirty 不变', () => {
    const documents = [makeDocument('/repo/src/a.ts'), makeDocument('/repo/src/b.ts', true)];
    const items = mainTabs(documents, undefined, extension());

    expect(items.map((item) => item.uri)).toEqual([
      '/repo/src/a.ts',
      '/repo/src/b.ts',
      'extension://eamodio.gitlens'
    ]);
    expect(items[0]).toMatchObject({ title: 'a.ts', dirty: false });
    expect(items[1]).toMatchObject({ title: 'b.ts', dirty: true });
  });

  it('有差异会话时两个快照页签仍在，扩展页签排在其后（n + 3）', () => {
    const documents = [makeDocument('/repo/src/a.ts'), makeDocument('/repo/src/other.ts')];
    const current = session();
    const items = mainTabs(documents, current, extension());

    expect(items).toHaveLength(documents.length + 3);
    expect(items.map((item) => item.title)).toEqual([
      'a.ts',
      'other.ts',
      '改动前 · app.ts',
      '改动后 · app.ts',
      'GitLens'
    ]);
    expect(items[items.length - 1].uri).toBe('extension://eamodio.gitlens');
  });

  it('会话里的「改动后」如果是已打开文档，不会多出一个页签', () => {
    const current = session();
    const documents = [makeDocument('/repo/src/a.ts'), makeDocument(current.modifiedUri, true)];
    const items = mainTabs(documents, current, extension());

    expect(items.map((item) => item.uri)).toEqual([
      '/repo/src/a.ts',
      current.originalUri,
      current.modifiedUri,
      'extension://eamodio.gitlens'
    ]);
    // dirty 从被摘掉的那份真实文档带过来，扩展页签不影响这条传递。
    expect(items[2].dirty).toBe(true);
  });

  it('扩展页签 uri 不与任何文档 uri 或 diff uri 冲突', () => {
    const current = session();
    const documents = [makeDocument('/repo/src/a.ts'), makeDocument(current.modifiedUri)];
    const items = mainTabs(documents, current, extension());
    const extensionUri = extensionTabUri('eamodio.gitlens');
    const others = items.filter((item) => item.uri !== extensionUri).map((item) => item.uri);

    expect(others).not.toContain(extensionUri);
    expect(new Set(items.map((item) => item.uri)).size).toBe(items.length);
  });

  it('不修改入参数组，也不重建文档对象', () => {
    const documents = [makeDocument('/repo/src/a.ts')];
    const current = session();
    const snapshot = [...documents];

    mainTabs(documents, current, extension());

    expect(documents).toHaveLength(snapshot.length);
    expect(documents[0]).toBe(snapshot[0]);
  });

  it('幂等：同一扩展连续两次调用给出相同 uri 与标题', () => {
    const documents = [makeDocument('/repo/src/a.ts')];
    const current = session();
    const first = mainTabs(documents, current, extension());
    const second = mainTabs(documents, current, extension());

    expect(second.map((item) => item.uri)).toEqual(first.map((item) => item.uri));
    expect(second.map((item) => item.title)).toEqual(first.map((item) => item.title));
  });

  it('换一个扩展就换一个页签 uri（详情页签跟随选中项）', () => {
    const items = mainTabs([], undefined, extension('prettier.prettier', 'Prettier'));

    expect(items[0].uri).toBe('extension://prettier.prettier');
    expect(items[0].title).toBe('Prettier');
  });
});

// 这里不测新逻辑：App.closeExtensionTab 用的就是 Tabs.pickNextActiveUri。
// 断言的是「详情页签通常排在最后，关掉它之后活动页签落到哪」这条推演结论。
describe('关掉详情页签后的回退落点（复用 pickNextActiveUri）', () => {
  const closeExtensionTab = (activeUri: string, items: { uri: string }[]): string | undefined => {
    const index = items.findIndex((item) => item.uri === activeUri);
    const remaining = items.filter((item) => item.uri !== activeUri).map((item) => item.uri);
    return pickNextActiveUri(index, remaining);
  };

  it('详情页签是最后一个：回退到前一个（新的最后一个）页签', () => {
    const items = mainTabs([makeDocument('/repo/src/a.ts'), makeDocument('/repo/src/b.ts')], undefined, extension());

    expect(closeExtensionTab('extension://eamodio.gitlens', items)).toBe('/repo/src/b.ts');
  });

  it('详情页签是唯一页签：回退结果为 undefined', () => {
    const items = mainTabs([], undefined, extension());

    expect(closeExtensionTab('extension://eamodio.gitlens', items)).toBeUndefined();
  });

  it('详情页签排在差异页签之后：关掉它落回「改动后」页签', () => {
    const current = session();
    const items = mainTabs([makeDocument('/repo/src/a.ts')], current, extension());

    expect(closeExtensionTab('extension://eamodio.gitlens', items)).toBe(current.modifiedUri);
  });
});
