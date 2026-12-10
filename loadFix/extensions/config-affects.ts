/**
 * 判断一次配置变更是否「影响到某个 section」。
 *
 * 语义与 VS Code 的 ConfigurationChangeEvent.affectsConfiguration 对齐：
 * - 不传 section 表示调用方想知道「有没有任何变化」，直接返回 true；
 * - 传了 section 就按命名空间前缀匹配，`demo` 命中 `demo.enabled` 与 `demo` 本身，
 *   但不会命中 `demox.y`（前缀必须是完整的段，不能是字符串前缀）；
 * - 本次没有任何键变化时返回 false。
 *
 * 抽成纯函数是因为它只有字符串规则，和宿主状态无关，单独测比在进程里造扩展便宜得多。
 */
export function affectsConfiguration(changedKeys: string[], section?: string): boolean {
  if (!section) return true;
  if (changedKeys.length === 0) return false;
  const prefix = `${section}.`;
  return changedKeys.some((key) => key === section || key.startsWith(prefix));
}
