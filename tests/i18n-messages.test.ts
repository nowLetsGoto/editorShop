import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isLocaleId, type LocaleId } from '../shared/protocol';
import { LOCALE_LABELS, en, zhCN } from '../preFix/i18n/messages';
import { createTranslator, format, msg, raw, resolve, tCount, zhT } from '../preFix/i18n/translate';
import { I18nProvider, useT } from '../preFix/i18n/I18nProvider';

const zhDict = zhCN as unknown as Readonly<Record<string, string>>;
const enDict = en as unknown as Readonly<Record<string, string>>;
const zhKeys = Object.keys(zhDict).sort();
const enKeys = Object.keys(enDict).sort();

/** 抽出模板里所有 {name} 占位符，排序后用于集合比较。 */
function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe('字典契约', () => {
  it('中英两份字典键集合双向相等且无重复键', () => {
    expect(enKeys).toEqual(zhKeys);
    expect(new Set(zhKeys).size).toBe(zhKeys.length);
    expect(new Set(enKeys).size).toBe(enKeys.length);
    expect(zhKeys.length).toBeGreaterThan(300);
  });

  it('没有空值，且没有残留模板字面量 ${}', () => {
    for (const key of zhKeys) {
      expect(zhDict[key].length, `zh ${key}`).toBeGreaterThan(0);
      expect(enDict[key].length, `en ${key}`).toBeGreaterThan(0);
      expect(zhDict[key], `zh ${key}`).not.toContain('${');
      expect(enDict[key], `en ${key}`).not.toContain('${');
    }
  });

  it('逐键中英占位符集合完全一致', () => {
    for (const key of zhKeys) {
      expect(placeholders(enDict[key]), `key=${key}`).toEqual(placeholders(zhDict[key]));
    }
  });

  it('所有 .one 都有配对 .other，反之亦然', () => {
    for (const key of zhKeys) {
      if (key.endsWith('.one')) {
        expect(enKeys, `missing .other for ${key}`).toContain(`${key.slice(0, -4)}.other`);
      }
      if (key.endsWith('.other')) {
        expect(zhKeys, `missing .one for ${key}`).toContain(`${key.slice(0, -6)}.one`);
      }
    }
  });

  it('语言自名与 locale 契约保持产品决策', () => {
    expect(SUPPORTED_LOCALES).toEqual(['zh-CN', 'en']);
    expect(DEFAULT_LOCALE).toBe('zh-CN');
    expect(isLocaleId('zh-CN')).toBe(true);
    expect(isLocaleId('en')).toBe(true);
    expect(isLocaleId('ja')).toBe(false);
    expect(isLocaleId(undefined)).toBe(false);
    expect(LOCALE_LABELS).toEqual({ 'zh-CN': '简体中文', en: 'English' });
  });
});

describe('translator', () => {
  it('format 只替换单花括号 {name}，缺失参数原样保留', () => {
    expect(format('Hello {name}, {count} items', { name: 'Alex', count: 3 })).toBe('Hello Alex, 3 items');
    expect(format('{a}{b}', { a: 1, b: 'z' })).toBe('1z');
    expect(format('Missing {x} stays', {})).toBe('Missing {x} stays');
    // 双花括号不是占位符，应原样保留。
    expect(format('Keep {{literal}}')).toBe('Keep {{literal}}');
  });

  it('有占位符的键走插值，无占位符的键原样返回', () => {
    const enT = createTranslator('en');
    expect(enT('common.cancel')).toBe('Cancel');
    expect(enT('notice.committed', { hash: 'abc1234' })).toBe('Committed abc1234');
    expect(zhT('notice.committed', { hash: 'abc1234' })).toBe('已提交 abc1234');
  });

  it('未知键不崩溃，返回键名本身便于定位漏改', () => {
    const loose = zhT as unknown as (key: string) => string;
    expect(() => loose('not.a.real.key')).not.toThrow();
    expect(loose('not.a.real.key')).toBe('not.a.real.key');
  });

  it('非法 locale 回退到 zh-CN，不会拿到 en 或 undefined', () => {
    const fallback = createTranslator('ja' as LocaleId);
    expect(fallback('common.cancel')).toBe(zhCN['common.cancel']);
    expect(fallback('app.title')).toBe(zhCN['app.title']);
    expect(createTranslator('en')('common.cancel')).toBe('Cancel');
  });
});

describe('消息描述符与单复数', () => {
  it('msg / raw / resolve 在 locale 切换后能重译', () => {
    const enT = createTranslator('en');
    expect(resolve(msg('common.cancel'), enT)).toBe('Cancel');
    expect(resolve(msg('notice.committed', { hash: 'abc1234' }), enT)).toBe('Committed abc1234');
    expect(resolve(raw('主进程返回的动态文本'), enT)).toBe('主进程返回的动态文本');
    expect(resolve(msg('common.cancel'), zhT)).toBe('取消');
  });

  it('tCount 按 count === 1 选 .one，其余选 .other', () => {
    const enT = createTranslator('en');
    expect(tCount(enT, 'statusBar.changes', 1)).toBe('1 file changed');
    expect(tCount(enT, 'statusBar.changes', 2)).toBe('2 files changed');
    expect(tCount(enT, 'git.commitCount', 3)).toBe('Will commit 3 files');
    expect(tCount(enT, 'git.commitCount', 1)).toBe('Will commit 1 file');
    expect(tCount(zhT, 'statusBar.changes', 1)).toBe('1 个文件有改动');
    expect(tCount(enT, 'activityBar.badge', 1, { label: 'Explorer' })).toBe('Explorer (1 change)');
    expect(tCount(enT, 'activityBar.badge', 4, { label: 'Explorer' })).toBe('Explorer (4 changes)');
  });
});

describe('I18nProvider 默认 Context', () => {
  function Probe(): ReactElement {
    const t = useT();
    return createElement('span', null, t('common.cancel'));
  }

  it('不包 Provider 时默认回落 zhT，保证既有 SSR 测试不挂', () => {
    expect(renderToStaticMarkup(createElement(Probe))).toContain('取消');
  });

  it('包 en Provider 时立即切到英文，SSR 下不触碰 document', () => {
    const html = renderToStaticMarkup(
      createElement(I18nProvider, { locale: 'en', children: createElement(Probe) })
    );
    expect(html).toContain('Cancel');
    expect(html).not.toContain('取消');
  });
});
