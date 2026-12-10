import type { LocaleId } from '../../shared/protocol';
import { DICTIONARIES, zhCN, type MessageKey } from './messages';

/** 从模板字面量里递归抽出所有 {name} 占位符名。 */
type Names<S extends string> = S extends `${string}{${infer P}}${infer R}` ? P | Names<R> : never;

/** 某个键需要的插值参数：无占位符时是空对象类型。 */
type Params<K extends MessageKey> = { [P in Names<typeof zhCN[K]>]: string | number };

/**
 * 无占位符的键不接收第二参数；有占位符的键必须传入完整 params。
 * 这样 t('notice.committed') 少传参数会在编译期报错，而不是静默显示中文。
 */
type Args<K extends MessageKey> = keyof Params<K> extends never ? [] : [params: Params<K>];

/** 纯模块的 t 不设默认参数：漏传 t 一律编译失败，避免静默回落到中文。 */
export type Translate = <K extends MessageKey>(key: K, ...args: Args<K>) => string;

/**
 * 消息描述符：notice / Toast 里存描述符而不是已翻译的字符串，
 * locale 切换后重渲染即可立即重译，不需要记录旧文案。
 */
export type Message =
  | { kind: 'key'; key: MessageKey; params?: Record<string, string | number> }
  | { kind: 'raw'; text: string };

/** 仅替换单花括号 {name}；未提供的占位符原样保留，避免渲染出 "undefined"。 */
export function format(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match: string, name: string): string =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

/** 宽松实现：强类型的 Translate 只暴露给调用方，内部统一走这里。 */
function translateWith(
  dict: Readonly<Record<MessageKey, string>>,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  // 未知键不抛错：返回键名本身，便于定位漏改，也不会让整个界面崩掉。
  const template: string = dict[key] ?? zhCN[key] ?? key;
  return format(template, params);
}

/**
 * 按 locale 创建 translator。未知 locale（例如未来新版写入的 ja）回退到 zhCN，
 * 保证字典查找永远不会拿到 undefined。
 */
export function createTranslator(locale: LocaleId): Translate {
  const dict: Readonly<Record<MessageKey, string>> =
    locale === 'en' ? DICTIONARIES.en : DICTIONARIES['zh-CN'];
  const fn = (key: MessageKey, params?: Record<string, string | number>): string =>
    translateWith(dict, key, params);
  return fn as unknown as Translate;
}

/** 默认 translator：Context 缺省值与无 Provider 的 SSR 测试都用它。 */
export const zhT: Translate = createTranslator('zh-CN');

/** 构造一条「按键翻译」的消息描述符。 */
export function msg<K extends MessageKey>(key: K, ...args: Args<K>): Message {
  const params = (args as unknown[])[0] as Record<string, string | number> | undefined;
  return params === undefined ? { kind: 'key', key } : { kind: 'key', key, params };
}

/** 构造一条已经是最终文本（例如主进程返回的动态错误）的消息描述符。 */
export function raw(text: string): Message {
  return { kind: 'raw', text };
}

/** 用当前 t 解析消息描述符。 */
export function resolve(message: Message, t: Translate): string {
  if (message.kind === 'raw') return message.text;
  const loose = t as unknown as (key: MessageKey, params?: Record<string, string | number>) => string;
  return loose(message.key, message.params);
}

/**
 * 显式单复数：count === 1 取 `${base}.one`，否则取 `${base}.other`。
 * count 自动作为 {count} 传入，其余占位符由 extra 提供。
 * 不引入 ICU / Intl.PluralRules —— 只有约 14 处确有单复数差异。
 */
export function tCount(
  t: Translate,
  base: string,
  count: number,
  extra: Record<string, string | number> = {}
): string {
  const key = `${base}.${count === 1 ? 'one' : 'other'}` as MessageKey;
  const loose = t as unknown as (key: MessageKey, params: Record<string, string | number>) => string;
  return loose(key, { count, ...extra });
}
