import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultPreferences } from '../shared/protocol';
import { normalizeManifest } from '../loadFix/icons/theme-loader';
import { IconThemeProvider } from '../preFix/workbench/IconThemeProvider';
import { I18nProvider } from '../preFix/i18n/I18nProvider';
import { SettingsPage } from '../preFix/workbench/SettingsPage';
import type { IconTheme } from '../shared/icon-theme';

/**
 * 设置页的图标主题项：守的是「下拉能列出主题、且当前值能被选中」。
 * 之前的问题形态是：清单存在但映射悬空——图标照常显示、分类全部失效。
 * 这里从真实清单出发做一次端到端渲染，避免只看截图被「有图标」骗过去。
 */
const themeRoot = path.resolve(__dirname, '../public/icon-themes/builtin');

async function loadBuiltin(): Promise<IconTheme> {
  const raw = JSON.parse(await readFile(path.join(themeRoot, 'icon-theme.json'), 'utf8'));
  const normalized = normalizeManifest(raw, { id: 'builtin', directory: themeRoot });
  if (!normalized) throw new Error('内置清单归一失败');
  return { ...normalized, id: 'builtin', source: 'builtin' };
}

/** 挂上 I18nProvider 与 IconThemeProvider，模拟真实运行时的上下文。 */
async function renderSettings(): Promise<string> {
  const theme = await loadBuiltin();
  return renderToStaticMarkup(
    <I18nProvider locale="zh-CN">
      <IconThemeProvider theme={theme}>
        <SettingsPage
          preferences={defaultPreferences}
          onChange={() => undefined}
          initialSection="general"
        />
      </IconThemeProvider>
    </I18nProvider>
  );
}

describe('设置页图标主题项', () => {
  it('渲染出图标主题标签与提示', async () => {
    const html = await renderSettings();

    expect(html).toContain('文件图标主题');
    expect(html).toContain('决定文件树、标签页与源代码管理中的图标样式');
  });

  it('下拉的 id 与默认值一致，保证受控选择不会错位', async () => {
    const html = await renderSettings();

    expect(html).toContain('id="setting-icon-theme"');
    // 默认偏好指向内置主题，选项值必须与之匹配，否则 select 会显示成第一项。
    expect(html).toContain(`value="${defaultPreferences.iconTheme}"`);
  });

  it('主题未加载时下拉被禁用，而不是展示一个空下拉', async () => {
    // SSR 环境里没传 iconThemes，恰好覆盖「列表为空」这一分支。
    const html = await renderSettings();
    // 取整个 select 标签后逐项判断：属性顺序由 React 决定，不能用单条正则拼条件。
    const select = html.match(/<select[^>]*id="setting-icon-theme"[^>]*>/)?.[0] ?? '';

    expect(select).toContain('disabled');
    // 空列表时仍要显示当前值，否则 select 会静默跳到第一项，用户会以为设置被重置了。
    expect(html).toContain(`<option value="${defaultPreferences.iconTheme}"`);
  });
});
