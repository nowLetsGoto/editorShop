import type {
  DeclarativeBundle,
  ExtensionRuntimeState,
  ExtensionView,
  ExtensionViewContainer
} from '../../shared/protocol';

// 扩展策略：都由「清单 + 运行态」推导，不依赖 React，便于单测。

/** 运行状态：装上了不等于跑起来了。 */
export type ExtensionStatus = 'active' | 'failed' | 'host-required' | 'installed';

export function extensionStatus(bundle: DeclarativeBundle, runtime?: ExtensionRuntimeState): ExtensionStatus {
  if (runtime?.status === 'active') return 'active';
  if (runtime?.status === 'failed') return 'failed';
  // 声明式资源已经落地，但代码部分没跑起来：既不是完整可用，也不能算失败。
  if (bundle.themes.length + bundle.snippets.length + bundle.languages.length > 0) return 'active';
  return bundle.executable ? 'host-required' : 'installed';
}

/**
 * 启动时自动激活哪些扩展。
 * 只有声明了「开机激活」的才自动跑；其余等具体事件触发，避免一启动就执行一堆代码。
 * VS Code 1.74+ 里 activationEvents 可省略，此时按 onStartupFinished 处理。
 */
export function startupExtensions(bundles: DeclarativeBundle[]): DeclarativeBundle[] {
  return bundles.filter((bundle) => bundle.mainEntry !== undefined && wantsStartup(bundle.activationEvents));
}

export function wantsStartup(activationEvents: string[]): boolean {
  return activationEvents.length === 0
    || activationEvents.includes('*')
    || activationEvents.includes('onStartupFinished');
}

export interface ExtensionContainerViews {
  container: ExtensionViewContainer;
  views: ExtensionView[];
}

/**
 * 活动栏容器与它下面的视图。
 * 同一容器可能被多个扩展追加视图，这里按容器 id 合并，顺序按扩展加载顺序。
 */
export function extensionContainers(bundles: Record<string, DeclarativeBundle>): ExtensionContainerViews[] {
  const containers = new Map<string, ExtensionContainerViews>();
  for (const bundle of Object.values(bundles)) {
    for (const container of bundle.viewContainers) {
      if (!containers.has(container.id)) containers.set(container.id, { container, views: [] });
    }
    for (const view of bundle.views) {
      containers.get(view.containerId)?.views.push(view);
    }
  }
  return [...containers.values()];
}
