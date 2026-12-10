import type * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';

// 扩展给的 URI 是 file:///...，编辑器模型是用文档路径建的（URI 由 Monaco 自动生成）。
// 这里用「规范化路径 → 模型」的注册表把两者对上，避免为了诊断去改模型 URI。
const models = new Map<string, monaco.editor.ITextModel>();

export function modelKey(uri: string): string {
  let value = uri;
  if (value.startsWith('file://')) value = value.slice('file://'.length);
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function registerModel(uri: string, model: monaco.editor.ITextModel): void {
  models.set(modelKey(uri), model);
}

export function unregisterModel(uri: string): void {
  models.delete(modelKey(uri));
}

export function modelForUri(uri: string): monaco.editor.ITextModel | undefined {
  return models.get(modelKey(uri));
}
