import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FileTypeIcon } from '../preFix/workbench/FileTypeIcon';
import { IconThemeProvider } from '../preFix/workbench/IconThemeProvider';
import type { IconTheme } from '../shared/icon-theme';

const theme: IconTheme = {
  id: 'test',
  name: '测试主题',
  source: 'builtin',
  definitions: {
    ts: { url: 'icon://asset/test/ts.svg' },
    folder: { url: 'icon://asset/test/folder.svg' },
    folderOpen: { url: 'icon://asset/test/folder-open.svg' }
  },
  fileNames: {},
  fileExtensions: { ts: 'ts' },
  languageIds: {},
  folderNames: {},
  folderNamesExpanded: {},
  defaults: { file: 'ts', folder: 'folder', folderExpanded: 'folderOpen' }
};

/** 带主题渲染：这是正常路径，图标应来自主题资源。 */
const renderWithTheme = (markup: React.ReactElement): string =>
  renderToStaticMarkup(<IconThemeProvider theme={theme}>{markup}</IconThemeProvider>);

/** 不带主题渲染：对应 SSR 测试与「主题尚未加载」两种场景。 */
const renderWithoutTheme = (markup: React.ReactElement): string => renderToStaticMarkup(markup);

describe('FileTypeIcon', () => {
  it('有主题时渲染 img，src 指向主题资源', () => {
    const html = renderWithTheme(<FileTypeIcon query={{ path: '/a/main.ts', kind: 'file' }} />);

    expect(html).toContain('<img');
    expect(html).toContain('icon://asset/test/ts.svg');
    // 图标是装饰，必须没有可读文本，否则读屏会把文件名念两遍。
    expect(html).toContain('alt=""');
  });

  it('目录展开态取展开图标', () => {
    const html = renderWithTheme(<FileTypeIcon query={{ path: '/a/src', kind: 'folder', expanded: true }} />);

    expect(html).toContain('icon://asset/test/folder-open.svg');
  });

  it('没有主题时回退为内置 svg，不留空白', () => {
    // 这是最关键的一条：主题缺失绝不能导致图标位置空掉。
    const html = renderWithoutTheme(<FileTypeIcon query={{ path: '/a/main.ts', kind: 'file' }} />);

    expect(html).toContain('<svg');
    expect(html).not.toContain('<img');
  });

  it('解析不出图标时同样回退为 svg', () => {
    const empty: IconTheme = {
      ...theme,
      definitions: {},
      fileExtensions: {},
      defaults: {}
    };
    const html = renderToStaticMarkup(
      <IconThemeProvider theme={empty}>
        <FileTypeIcon query={{ path: '/a/unknown.zzz', kind: 'file' }} />
      </IconThemeProvider>
    );

    expect(html).toContain('<svg');
  });
});
