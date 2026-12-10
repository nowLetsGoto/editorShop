import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { IconChevronRight } from './icons';
import { useT } from '../i18n/I18nProvider';

export interface ContextMenuItem {
  id: string;
  label?: string;
  // 有子菜单的父项没有自己的动作，因此可省略。
  onSelect?: () => void;
  disabled?: boolean;
  // 快捷键提示（如 ⌘X）：只用于右侧展示，不参与触发逻辑。
  shortcut?: string;
  // 有子菜单的项不直接触发动作，而是在右侧展开一层（「主题」就是这种）。
  submenu?: ContextMenuItem[];
  // 分隔线：用于把「已有终端」「新建动作」「终端类型」分组，避免混在一起。
  separator?: boolean;
}

// SSR 没有布局阶段，用 useEffect 顶替可避免 React 的 useLayoutEffect 警告。
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function ContextMenu({ x, y, items, onClose }: {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}): JSX.Element {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  // 记录展开的子菜单：它是根菜单的子节点，鼠标移进去不会触发根菜单的 mouseleave。
  const [openSubmenu, setOpenSubmenu] = useState<{ items: ContextMenuItem[]; top: number }>();

  // 先按点击位置渲染，再量出实际尺寸把菜单钳制回视口内，避免贴边时溢出。
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    setPosition({
      left: Math.max(0, Math.min(x, window.innerWidth - width)),
      top: Math.max(0, Math.min(y, window.innerHeight - height))
    });
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (event: globalThis.PointerEvent): void => {
      const element = ref.current;
      if (element && event.target instanceof Node && element.contains(event.target)) return;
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
  }, [onClose]);

  // 打开后焦点落到第一个可用项，键盘用户无需先 Tab。
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>(SELECTOR)?.focus();
  }, [items]);

  const moveFocus = (direction: 1 | -1): void => {
    const element = ref.current;
    if (!element) return;
    const focusable = [...element.querySelectorAll<HTMLButtonElement>(SELECTOR)];
    if (focusable.length === 0) return;
    const index = focusable.indexOf(document.activeElement as HTMLButtonElement);
    const next = index < 0 ? 0 : (index + direction + focusable.length) % focusable.length;
    focusable[next]?.focus();
  };

  const openSubmenuFor = (item: ContextMenuItem, top: number): void => {
    setOpenSubmenu(item.submenu ? { items: item.submenu, top } : undefined);
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('common.menu')}
      {...stylex.props(styles.contextMenu)}
      style={{ left: position.left, top: position.top }}
      onMouseLeave={() => setOpenSubmenu(undefined)}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          moveFocus(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          moveFocus(-1);
        } else if (event.key === 'ArrowLeft') {
          setOpenSubmenu(undefined);
        }
      }}
    >
      {items.map((item) => item.separator ? (
        <div key={item.id} role="separator" {...stylex.props(styles.contextMenuSeparator)} />
      ) : (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          aria-haspopup={item.submenu ? 'menu' : undefined}
          aria-disabled={item.disabled ? 'true' : undefined}
          tabIndex={item.disabled ? -1 : 0}
          disabled={item.disabled}
          {...stylex.props(styles.contextMenuItem, item.disabled && styles.contextMenuItemDisabled)}
          onMouseEnter={(event) => openSubmenuFor(item, event.currentTarget.offsetTop)}
          onFocus={(event) => openSubmenuFor(item, event.currentTarget.offsetTop)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' || !item.submenu) return;
            event.preventDefault();
            openSubmenuFor(item, event.currentTarget.offsetTop);
          }}
          onClick={() => {
            // 有子菜单的项只负责展开，不关闭菜单也不触发动作。
            if (item.submenu) return;
            onClose();
            item.onSelect?.();
          }}
        >
          <span {...stylex.props(styles.contextMenuLabel)}>{item.label}</span>
          {item.shortcut && <span {...stylex.props(styles.contextMenuShortcut)}>{item.shortcut}</span>}
          {item.submenu && <IconChevronRight />}
        </button>
      ))}

      {openSubmenu && (
        <div role="menu" aria-label={t('common.submenu')} {...stylex.props(styles.contextSubmenu)} style={{ top: openSubmenu.top }}>
          {openSubmenu.items.map((item) => item.separator ? (
            <div key={item.id} role="separator" {...stylex.props(styles.contextMenuSeparator)} />
          ) : (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              {...stylex.props(styles.contextMenuItem)}
              onClick={() => {
                onClose();
                item.onSelect?.();
              }}
            >
              <span {...stylex.props(styles.contextMenuLabel)}>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const SELECTOR = '[role="menuitem"]:not([aria-disabled="true"])';
