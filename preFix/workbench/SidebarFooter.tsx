import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';

/**
 * 侧栏底部工具条：固定在可视区底部，右侧始终提供「打开当前文件夹终端」的快捷入口。
 * 只负责底部栏布局与终端入口展示；左侧附加选项和终端 cwd 由调用方决定，
 * 因此源代码管理与资源管理器可以复用同一份样式与交互。
 */
export function SidebarFooter({ children, onOpenTerminal }: {
  /** 左侧附加内容（例如源代码管理的行内 blame 开关）。 */
  children?: ReactNode;
  onOpenTerminal: () => void;
}): JSX.Element {
  const t = useT();
  return (
    <footer {...stylex.props(styles.sidebarFooter)}>
      {children}
      <button
        type="button"
        {...stylex.props(styles.sidebarLinkButton, styles.sidebarTerminalLink)}
        onClick={onOpenTerminal}
      >
        {t('common.terminal')}
      </button>
    </footer>
  );
}
