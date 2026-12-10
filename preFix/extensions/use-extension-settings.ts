import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtensionSettingsSection } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';

export interface ExtensionSettings {
  sections: ExtensionSettingsSection[];
  loading: boolean;
  error?: string;
  reload: () => Promise<void>;
  update: (id: string, key: string, value: unknown) => Promise<void>;
}

/**
 * 扩展设置的数据层。
 * 读写在主进程完成（写盘 + 通知宿主），这里只维护一份本地镜像；
 * 组件因此可以保持「受控展示」，不需要知道 IPC 存在。
 */
export function useExtensionSettings(active: boolean): ExtensionSettings {
  const [sections, setSections] = useState<ExtensionSettingsSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  // 回滚要用「改动前」的那份，而 setState 是异步的，所以额外留一个最新值引用。
  const sectionsRef = useRef<ExtensionSettingsSection[]>(sections);
  sectionsRef.current = sections;

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setSections(await editorAPI.listExtensionSettings());
      setError(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '扩展设置加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  // 只在打开设置时拉取：没打开时既不需要这份数据，也不该在启动阶段多一次 IPC。
  useEffect(() => {
    if (!active) return;
    void reload();
  }, [active, reload]);

  const update = useCallback(async (id: string, key: string, value: unknown): Promise<void> => {
    const before = sectionsRef.current;
    // 先按用户操作改本地镜像，控件立刻响应；失败再整份回滚。
    setSections(withValue(before, id, key, value));
    try {
      const result = await editorAPI.updateExtensionSetting({ id, key, value });
      // 主进程返回合并后的全量值：以它为准，避免本地镜像和磁盘长期偏离。
      setSections(withValues(sectionsRef.current, id, result.values));
    } catch (reason) {
      setSections(before);
      throw reason instanceof Error ? reason : new Error('扩展设置保存失败');
    }
  }, []);

  return { sections, loading, error, reload, update };
}

/** 只改一个键，其余段落原样保留。 */
function withValue(
  sections: ExtensionSettingsSection[],
  id: string,
  key: string,
  value: unknown
): ExtensionSettingsSection[] {
  return sections.map((section) => (
    section.id === id ? { ...section, values: { ...section.values, [key]: value } } : section
  ));
}

/** 用主进程返回的全量值覆盖某一段。 */
function withValues(
  sections: ExtensionSettingsSection[],
  id: string,
  values: Record<string, unknown>
): ExtensionSettingsSection[] {
  return sections.map((section) => (section.id === id ? { ...section, values: { ...values } } : section));
}
