import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
// editor.api.js 只自带 format 一个贡献模块，其余能力必须显式引入：
// 不引 find/clipboard，对应 action 会静默变成空操作；不引 hover，
// decoration 的 hoverMessage（行内 blame 详情）永远不渲染。
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js';
import 'monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution.js';
// 语言着色同样按需贡献：不引就只有纯文本，没有高亮。
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js';
// 查找/替换面板、折叠、悬停操作条的图标是 codicon 私有区字形，缺字体时会变成方框。
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css';
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon-modifiers.css';
import { getCurrentTheme, subscribeTheme } from '../theme/current-theme';
import { applyMonacoTheme } from './monaco-theme';

/**
 * Monaco 的唯一运行时入口：可编辑编辑器与差异只读快照都从这里加载，
 * 避免「本次会话先打开了哪个视图」决定某个特性（hover、着色）是否存在。
 */
export { monaco };

let jsonRegistered = false;

/** Monaco 不自带 JSON 着色，这里补一份最小 tokenizer；只需注册一次。 */
export function registerJsonTokenizer(): void {
  if (jsonRegistered) return;
  jsonRegistered = true;
  monaco.languages.register({ id: 'json' });
  monaco.languages.setMonarchTokensProvider('json', {
    tokenizer: {
      root: [
        [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'key'],
        [/"(?:[^"\\]|\\.)*"/, 'string'],
        [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
        [/\b(?:true|false|null)\b/, 'keyword'],
        [/[{}\[\],:]/, 'delimiter']
      ]
    }
  });
}

registerJsonTokenizer();

// Monaco 是懒加载的（首次打开文件才走到这里），所以主题在这里接入：
// 1. 加载时按 current-theme 里已生效的主题注册并应用，避免回落到默认浅色 `vs` 出现白底；
// 2. 订阅后续的主题切换，让已创建的编辑器随用户选择即时换肤（Monaco 主题是全局状态）。
applyMonacoTheme(monaco, getCurrentTheme());
subscribeTheme((theme) => applyMonacoTheme(monaco, theme));
