import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import { editorAPI } from '../api/editor-api';
import { modelForUri } from './model-registry';

// 诊断桥：宿主发来「某文件的诊断列表」，这里只负责落到对应模型的 marker 上。
// 找不到模型就丢弃——扩展可能为还没打开的文件报诊断，不该为它建空模型。
const severityMap = {
  error: monaco.MarkerSeverity.Error,
  warning: monaco.MarkerSeverity.Warning,
  info: monaco.MarkerSeverity.Info,
  hint: monaco.MarkerSeverity.Hint
} as const;

export function installDiagnosticsBridge(): () => void {
  return editorAPI.onExtensionEvent((event) => {
    if (event.type !== 'diagnostics') return;
    const model = modelForUri(event.uri);
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      `extension:${event.extensionId}`,
      event.items.map((item) => ({
        startLineNumber: item.line,
        startColumn: item.column,
        endLineNumber: item.endLine,
        endColumn: item.endColumn,
        message: item.message,
        severity: severityMap[item.severity]
      }))
    );
  });
}
