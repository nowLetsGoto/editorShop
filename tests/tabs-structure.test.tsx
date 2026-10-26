import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentController } from '../preFix/core/document-controller';
import { Tabs, pickNextActiveUri, type TabItem } from '../preFix/workbench/Tabs';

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

// 页签只认 uri + 标题，这里把文档映射成页签项，与 App 里的做法保持一致。
const toItems = (documents: DocumentController[]): TabItem[] => documents.map((document) => ({
  uri: document.uri,
  title: document.uri.split('/').pop() ?? document.uri,
  dirty: document.dirty
}));

const render = (documents: DocumentController[], activeUri?: string): string => renderToStaticMarkup(
  <Tabs items={toItems(documents)} activeUri={activeUri} onSelect={() => undefined} onClose={() => undefined} />
);

describe('Tabs 结构', () => {
  it('每个文档渲染一个 role="tab"，并带上 styles.tabs 的 tablist', () => {
    const html = render([makeDocument('/a/one.ts'), makeDocument('/a/two.ts')], '/a/one.ts');

    expect(html).toContain('role="tablist"');
    // styles.tabs 此前从未被挂上，这里守住它确实生效。
    expect(html).toMatch(/<div role="tablist" class="[^"]+"/);
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain('aria-selected="true"');
  });

  it('关闭按钮是 button 且带可访问名', () => {
    const html = render([makeDocument('/a/one.ts')], '/a/one.ts');

    expect(html).toContain('<button type="button"');
    expect(html).toContain('aria-label="关闭 one.ts"');
    expect(html).toContain('title="关闭"');
  });

  it('不存在 button 嵌套 button', () => {
    const html = render([makeDocument('/a/one.ts'), makeDocument('/a/two.ts')], '/a/one.ts');

    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/);
  });

  it('有未保存修改的标签文字里带圆点', () => {
    const html = render([makeDocument('/a/dirty.ts', true), makeDocument('/a/clean.ts')], '/a/dirty.ts');

    expect(html).toContain('dirty.ts •');
    expect(html).not.toContain('clean.ts •');
  });
});

describe('pickNextActiveUri', () => {
  it('关闭中间标签时落到原位置的下一个', () => {
    expect(pickNextActiveUri(1, ['a', 'c', 'd'])).toBe('c');
  });

  it('关闭最后一个标签时落到新的最后一个', () => {
    expect(pickNextActiveUri(2, ['a', 'b'])).toBe('b');
  });

  it('全部关闭时返回 undefined', () => {
    expect(pickNextActiveUri(0, [])).toBeUndefined();
  });
});
