import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { GitBlameLine } from '../../shared/protocol';
import { inlineBlameAnchor, inlineBlameHover, inlineBlameText } from '../workbench/blame-inline';

/**
 * 行内 blame 的两个装饰：行尾摘要 + 只挂在行尾的悬停详情。
 * 详情必须窄到行尾那一点，否则会抢走正文上语言服务的悬停。
 */
export function blameDecorations(
  monaco: typeof monacoTypes,
  lineNumber: number,
  lineMaxColumn: number,
  info: GitBlameLine
): monacoTypes.editor.IModelDeltaDecoration[] {
  const anchor = inlineBlameAnchor(lineMaxColumn);
  const stickiness = monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges;
  return [
    {
      range: new monaco.Range(lineNumber, 1, lineNumber, anchor),
      options: {
        // 注入文本不进入模型：保存、复制都不会带上它。
        after: { content: inlineBlameText(info), inlineClassName: 'blame-inline' },
        showIfCollapsed: true,
        stickiness
      }
    },
    {
      range: new monaco.Range(lineNumber, anchor, lineNumber, anchor),
      options: { hoverMessage: { value: inlineBlameHover(info) }, stickiness }
    }
  ];
}
