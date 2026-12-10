// 扩展设置：把「已安装记录 + 清单里的 configuration + 用户写过的值」拼成界面需要的一段。
// 只有主进程碰文件与宿主，渲染层拿到的是纯数据。
import type { ExtensionConfigurationProperty, ExtensionSettingsSection } from '../../shared/protocol';
import { validateExtensionSettingUpdate } from '../ipc/validators';
import { listBundles, listInstalled, readExtensionConfig, writeExtensionConfig } from './extension-store';
import { configurationChanged } from './runtime';

/**
 * 列出所有声明了配置项的已安装扩展。
 * 没有配置项的扩展不返回：界面里空段落只会让人以为加载失败。
 */
export async function listExtensionSettings(): Promise<ExtensionSettingsSection[]> {
  const [records, bundles] = await Promise.all([listInstalled(), listBundles()]);
  const byId = new Map(records.map((record) => [record.id, record]));

  const sections: ExtensionSettingsSection[] = [];
  for (const bundle of bundles) {
    if (bundle.configuration.length === 0) continue;
    const record = byId.get(bundle.id);
    // 索引里查不到说明包目录是残留，界面上不该出现改不了的东西。
    if (!record) continue;
    sections.push({
      id: bundle.id,
      displayName: record.displayName,
      properties: bundle.configuration,
      values: await readExtensionConfig(bundle.id)
    });
  }

  // 按显示名排序：安装顺序会随下载完成时间变化，界面顺序不该跟着抖。
  return sections.sort((left, right) => left.displayName.localeCompare(right.displayName, 'zh-Hans-CN'));
}

/** 某个扩展声明的配置项；未安装直接抛错，避免任意 id 成为可写目标。 */
export async function configurationProperties(id: string): Promise<ExtensionConfigurationProperty[]> {
  const bundle = (await listBundles()).find((item) => item.id === id);
  if (!bundle) throw new Error('扩展未安装');
  return bundle.configuration;
}

/**
 * 每个扩展一条写入队列：前一次结束再跑下一次。
 * 「读 → 合并 → 写」不是原子操作，并发请求会各自基于同一份旧值合并，后写的把先写的键整份覆盖掉。
 * 队列只按扩展 id 串行，不同扩展之间互不阻塞。
 */
const writeChains = new Map<string, Promise<unknown>>();

async function withWriteLock<T>(id: string, run: () => Promise<T>): Promise<T> {
  const previous = writeChains.get(id) ?? Promise.resolve();
  // 前一次失败也要继续排队：否则一次写失败会让这个扩展的设置永久卡死。
  const next = previous.catch(() => undefined).then(run);
  writeChains.set(id, next);
  try {
    return await next;
  } finally {
    // 只有自己还是队尾时才清理，别把后来者挂上的链删掉。
    if (writeChains.get(id) === next) writeChains.delete(id);
  }
}

/**
 * 写入一项配置并通知宿主。
 * 只合并、不整份覆盖：渲染层只传变动的那个键，其余键必须原样保留。
 * 键是否存在、值是否匹配声明类型都在这里判定——这里是唯一真正落盘的地方，
 * 规则实现在 validators 里，路由层只做 id 形状检查，避免同一条规则写两遍。
 */
export async function updateExtensionSetting(
  id: string,
  key: string,
  value: unknown
): Promise<{ values: Record<string, unknown> }> {
  const properties = await configurationProperties(id);
  validateExtensionSettingUpdate({ id, key, value }, properties);

  return withWriteLock(id, async () => {
    const values = { ...(await readExtensionConfig(id)), [key]: value };
    await writeExtensionConfig(id, values);

    // 通知放在锁内：保证「推给宿主的值」与「最后落盘的值」顺序一致，不会用旧值盖掉新值。
    // 通知失败不影响已落盘的结果：扩展没激活时宿主会回 ok:false，下次激活读文件即可。
    await configurationChanged(id, values).catch(() => undefined);
    return { values };
  });
}
