import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import { IconCheck, IconMore } from './icons';

/** 视图菜单里的一个分区开关：后续新增折叠框只需往 options 里补一项，不用改菜单组件。 */
export interface ExplorerViewOption {
  id: string;
  label: string;
  visible: boolean;
  onToggle: () => void;
}

/** 菜单与按钮、视口边缘之间的留白。 */
const MENU_GAP = 4;
const MENU_MARGIN = 8;
/** 量出真实宽度前的估算宽度：先按右缘对齐算出 left，避免菜单先闪到左边再跳回。 */
const MENU_ESTIMATED_WIDTH = 176;

// SSR 没有布局阶段，用 useEffect 顶替可避免 React 的 useLayoutEffect 警告。
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * 侧栏顶部的「资源管理器」标题栏。
 * 右侧「…」按钮展开视图菜单，用复选项控制各分区（当前只有「文件」）是否展示。
 */
export function ExplorerTitle({ options }: { options: ExplorerViewOption[] }): JSX.Element {
  const t = useT();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // 记录打开菜单时按钮的位置；undefined 表示菜单关闭。
  const [anchor, setAnchor] = useState<{ right: number; bottom: number }>();

  return (
    <header {...stylex.props(styles.explorerTitle)}>
      <span {...stylex.props(styles.explorerTitleLabel)}>{t('explorer.title')}</span>
      <button
        ref={buttonRef}
        type="button"
        title={t('explorer.viewsMenu')}
        aria-label={t('explorer.viewsMenu')}
        aria-haspopup="menu"
        aria-expanded={anchor !== undefined}
        {...stylex.props(styles.explorerAction)}
        onClick={() => {
          if (anchor) {
            setAnchor(undefined);
            return;
          }
          const rect = buttonRef.current?.getBoundingClientRect();
          if (rect) setAnchor({ right: rect.right, bottom: rect.bottom });
        }}
      >
        <IconMore size={15} />
      </button>
      {anchor && (
        <ExplorerViewsMenu
          anchor={anchor}
          anchorElement={buttonRef.current}
          options={options}
          onClose={() => setAnchor(undefined)}
        />
      )}
    </header>
  );
}

/**
 * 「…」下拉菜单：每项是一个可勾选的分区开关。
 * 点击菜单外任意处、Esc、窗口失焦/缩放/滚动都会收起；上下方向键在菜单项之间移动焦点。
 */
export function ExplorerViewsMenu({ anchor, anchorElement, options, onClose }: {
  anchor: { right: number; bottom: number };
  /** 「…」按钮：点在按钮上时交给按钮切换，否则 pointerdown 关菜单后 click 又立刻打开。 */
  anchorElement?: HTMLElement | null;
  options: ExplorerViewOption[];
  onClose: () => void;
}): JSX.Element {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(() => ({
    left: Math.max(MENU_MARGIN, anchor.right - MENU_ESTIMATED_WIDTH),
    top: anchor.bottom + MENU_GAP
  }));

  // 先按估算位置渲染，再量出实际尺寸把菜单右缘贴回按钮，并钳制在视口内。
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    setPosition({
      left: Math.max(MENU_MARGIN, Math.min(anchor.right - width, window.innerWidth - width - MENU_MARGIN)),
      top: Math.max(MENU_MARGIN, Math.min(anchor.bottom + MENU_GAP, window.innerHeight - height - MENU_MARGIN))
    });
  }, [anchor.right, anchor.bottom]);

  useEffect(() => {
    const handlePointerDown = (event: globalThis.PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (ref.current?.contains(target) || anchorElement?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [anchorElement, onClose]);

  // 打开后焦点落到第一项，键盘用户无需先 Tab。
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>(SELECTOR)?.focus();
  }, []);

  const moveFocus = (direction: 1 | -1): void => {
    const element = ref.current;
    if (!element) return;
    const focusable = [...element.querySelectorAll<HTMLButtonElement>(SELECTOR)];
    if (focusable.length === 0) return;
    const index = focusable.indexOf(document.activeElement as HTMLButtonElement);
    const next = index < 0 ? 0 : (index + direction + focusable.length) % focusable.length;
    focusable[next]?.focus();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('explorer.viewsMenu')}
      {...stylex.props(styles.explorerViewsMenu)}
      style={{ left: position.left, top: position.top }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          moveFocus(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          moveFocus(-1);
        }
      }}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="menuitemcheckbox"
          aria-checked={option.visible}
          {...stylex.props(styles.explorerViewsMenuItem)}
          onClick={() => {
            onClose();
            option.onToggle();
          }}
        >
          <span aria-hidden="true" {...stylex.props(styles.explorerViewsMenuCheck)}>
            {option.visible && <IconCheck size={12} />}
          </span>
          <span {...stylex.props(styles.explorerViewsMenuLabel)}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

const SELECTOR = '[role="menuitemcheckbox"]';
