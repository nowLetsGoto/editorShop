import { beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultPreferences, type Preferences } from '../shared/protocol';
import type { SettingsPage as SettingsPageComponent } from '../preFix/workbench/SettingsPage';
import { I18nProvider } from '../preFix/i18n/I18nProvider';
import { BUILTIN_MODELS } from '../preFix/workbench/model-catalog';

// 工程无 jsdom：只验证静态结构与无障碍语义。
// SettingsPage → editor-api 在模块顶层读 window.editorAPI（图标主题列表要调 IPC），
// SSR 下没有 window，必须先补一个空壳再动态导入——与 git-panel.test.tsx 同一手法。
let SettingsPage!: typeof SettingsPageComponent;

beforeAll(async () => {
  (globalThis as { window?: unknown }).window = { editorAPI: { listIconThemes: async () => [] } };
  ({ SettingsPage } = await import('../preFix/workbench/SettingsPage'));
});

const render = (preferences: Preferences = defaultPreferences): string => renderToStaticMarkup(
  <SettingsPage preferences={preferences} onChange={() => undefined} />
);

describe('SettingsPage', () => {
  it('渲染左侧分类导航与「通用」下的两个设置分组', () => {
    const html = render();

    expect(html).toContain('设置分类');
    expect(html).toContain('基础设置');
    expect(html).toContain('偏好设置');
  });

  it('左侧导航按「偏好 / 能力」分组，且带模型入口', () => {
    const html = render();

    expect(html).toContain('>偏好<');
    expect(html).toContain('>能力<');
    // 模型入口与通用同级，说明它已经是一个独立分类而不是通用页里的一段。
    const navStart = html.indexOf('设置分类');
    const navEnd = html.indexOf('基础设置');
    expect(html.slice(navStart, navEnd)).toContain('模型');
  });

  it('左侧导航包含设置项搜索框', () => {
    const html = render();

    expect(html).toContain('placeholder="搜索设置"');
    expect(html).toContain('aria-label="搜索设置"');
  });

  it('主题下拉包含四个内置主题', () => {
    const html = render();

    expect(html).toContain('id="setting-theme"');
    for (const label of ['暗色', '深蓝', '亮色', '跟随系统']) {
      expect(html).toContain(`>${label}</option>`);
    }
  });

  it('布尔设置项渲染为胶囊开关（role=switch）', () => {
    const html = render();

    expect(html.match(/role="switch"/g)).toHaveLength(4);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
  });

  it('现有通用设置项全部保留', () => {
    const html = render();

    for (const id of [
      'setting-locale',
      'setting-font-size',
      'setting-word-wrap',
      'setting-line-numbers',
      'setting-tab-size',
      'setting-git-blame',
      'setting-auto-save'
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});

describe('SettingsPage · 模型分类', () => {
  it('切换到模型分类后渲染表格表头与全部内置模型', () => {
    const html = renderModels();

    for (const header of ['模型', '能力', '上下文', '服务商', '操作']) {
      expect(html, header).toContain(header);
    }
    // 内置模型逐个出现在表格里，一屏不需要滚动就能看到清单规模。
    for (const model of BUILTIN_MODELS) {
      expect(html, model.id).toContain(model.name);
    }
  });

  it('默认模型带「默认」标记与星标按下态', () => {
    const html = renderModels();

    expect(html).toContain('默认');
    expect(html).toContain('aria-pressed="true"');
  });

  it('没有自定义模型时给出可加的空态，而不是留一张空表', () => {
    const html = renderModels();

    expect(html).toContain('还没有自定义模型');
    expect(html).toContain('添加模型');
  });

  it('已接入的自定义模型出现在表格里，并带删除入口', () => {
    const html = renderModels({
      ...defaultPreferences,
      customModels: [{
        id: 'model-1',
        name: 'gpt-4o',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-1',
        capabilities: ['chat', 'code']
      }],
      defaultModelId: 'model-1'
    });

    expect(html).toContain('gpt-4o');
    expect(html).toContain('OpenAI');
    expect(html).toContain('aria-label="删除模型"');
    // 自定义模型成为默认后，内置模型不该同时被标成默认。
    expect(html.match(/>默认</g)).toHaveLength(1);
  });

  it('内置模型不可删除：不渲染删除按钮', () => {
    const html = renderModels();

    expect(html).not.toContain('aria-label="删除模型"');
  });

  it('上下文窗口按千进位显示', () => {
    const html = renderModels();

    expect(html).toContain('160K');
    expect(html).toContain('256K');
  });

  it('模型页概览条给出内置/自定义数量与当前默认', () => {
    const html = renderModels();

    expect(html).toContain('内置模型');
    expect(html).toContain('当前默认');
    expect(html).toContain('DeepSeek-V4.1-Flash-1214');
  });

  it('英文界面下模型页文案走字典，而不是回落中文', () => {
    const html = renderToStaticMarkup(
      <I18nProvider locale="en">
        <SettingsPage preferences={{ ...defaultPreferences, locale: 'en' }} onChange={() => undefined} />
      </I18nProvider>
    );

    expect(html).toContain('Settings');
    expect(html).toContain('Preferences');
    expect(html).toContain('Capabilities');
  });
});

/**
 * 模型分类不是打开设置时的默认页签，SSR 下无法点击切换。
 * 因此用 initialSection 直接渲染停在模型页的组件；生产代码从不传这个参数。
 */
function renderModels(preferences: Preferences = defaultPreferences): string {
  return renderToStaticMarkup(
    <I18nProvider locale="zh-CN">
      <SettingsPage preferences={preferences} onChange={() => undefined} initialSection="models" />
    </I18nProvider>
  );
}
