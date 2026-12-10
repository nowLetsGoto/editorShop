import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { ExtensionDecorationOptions } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { modelForUri } from './model-registry';

// 装饰桥：宿主发来「某文件、某装饰类型、一组范围」，这里换算成 Monaco decoration。
// Monaco 的 decoration 只认 className，所以颜色/边框要落成一条动态 CSS 规则。
const applied = new Map<string, string[]>();
const styleRules = new Map<string, string>();
let styleElement: HTMLStyleElement | undefined;

export function installDecorationsBridge(): () => void {
  return editorAPI.onExtensionEvent((event) => {
    if (event.type !== 'decorations') return;
    const model = modelForUri(event.uri);
    if (!model) return;

    const key = `${event.uri}|${event.typeId}`;
    const previous = applied.get(key) ?? [];
    const className = ensureClassName(event.typeId, event.options);
    const decorations = event.ranges.map((range) => ({
      range: new monaco.Range(range.line, range.column, range.endLine, range.endColumn),
      options: toMonacoOptions(event.options, className)
    }));
    const ids = model.deltaDecorations(previous, decorations);
    if (ids.length === 0) applied.delete(key);
    else applied.set(key, ids);
  });
}

function toMonacoOptions(
  options: ExtensionDecorationOptions,
  className: string | undefined
): monaco.editor.IModelDecorationOptions {
  return {
    isWholeLine: options.isWholeLine === true,
    className,
    overviewRuler: options.overviewRulerColor
      ? { color: options.overviewRulerColor, position: monaco.editor.OverviewRulerLane.Right }
      : undefined,
    // Monaco 的注入文本只支持 content + inlineClassName，颜色交给外层 className。
    before: options.before ? { content: options.before.contentText } : undefined,
    after: options.after ? { content: options.after.contentText } : undefined
  };
}

// 每个装饰类型对应一条 CSS 规则；同类型重复设置时只更新一次。
function ensureClassName(typeId: string, options: ExtensionDecorationOptions): string | undefined {
  const rules: string[] = [];
  if (options.backgroundColor) rules.push(`background-color:${options.backgroundColor}`);
  if (options.color) rules.push(`color:${options.color}`);
  if (options.border) rules.push(`border:${options.border}`);
  if (options.borderColor) rules.push(`border-color:${options.borderColor}`);
  if (rules.length === 0) return undefined;

  const signature = rules.join(';');
  const className = classNameOf(typeId);
  if (styleRules.get(typeId) === signature) return className;

  // 同名规则后写覆盖前写：重复设置同一类型时直接追加最新值。
  ensureStyleElement().textContent += `.${className}{${signature}}\n`;
  styleRules.set(typeId, signature);
  return className;
}

function classNameOf(typeId: string): string {
  return `ext-deco-${typeId.replace(/[^\w-]/g, '_')}`;
}

function ensureStyleElement(): HTMLStyleElement {
  if (styleElement) return styleElement;
  styleElement = document.createElement('style');
  styleElement.dataset.extensionDecorations = '';
  document.head.appendChild(styleElement);
  return styleElement;
}
