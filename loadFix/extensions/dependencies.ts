import type { DeclarativeBundle } from '../../shared/protocol';

// 依赖相关的纯逻辑：合并、缺失判断、激活顺序。不碰网络与磁盘。

const MAX_DEPENDENCIES = 20;

/** `extensionDependencies` 与 `extensionPack` 合并去重，自己永远不算自己的依赖。 */
export function dependencyIds(bundle: DeclarativeBundle | undefined, selfId: string): string[] {
  if (!bundle) return [];
  const ids = new Set<string>();
  for (const id of [...bundle.dependencies, ...bundle.extensionPack]) {
    if (id !== selfId) ids.add(id);
  }
  return [...ids].slice(0, MAX_DEPENDENCIES);
}

/** 还没装的依赖：安装阶段据此决定要不要再去市场拉包。 */
export function missingDependencies(
  bundle: DeclarativeBundle | undefined,
  selfId: string,
  installed: ReadonlySet<string>
): string[] {
  return dependencyIds(bundle, selfId).filter((id) => !installed.has(id));
}

/**
 * 激活顺序：依赖在前、自己最后。
 * - 已安装但不在 bundles 里的依赖记进 missing，由调用方决定是否阻止激活；
 * - 环（A→B→A）直接跳过，不会死循环。
 */
export function activationOrder(
  id: string,
  bundles: Readonly<Record<string, DeclarativeBundle>>
): { order: string[]; missing: string[] } {
  const order: string[] = [];
  const missing: string[] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();

  const visit = (current: string): void => {
    if (done.has(current)) return;
    const bundle = bundles[current];
    if (!bundle) {
      missing.push(current);
      done.add(current);
      return;
    }
    // 环：不再深入，避免 A→B→A 无限递归。
    if (visiting.has(current)) return;
    visiting.add(current);
    for (const dep of dependencyIds(bundle, current)) visit(dep);
    visiting.delete(current);
    done.add(current);
    order.push(current);
  };

  visit(id);
  return { order, missing: missing.filter((item) => item !== id) };
}
