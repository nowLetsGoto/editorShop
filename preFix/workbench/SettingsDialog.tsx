import * as stylex from '@stylexjs/stylex';
import type { Preferences, TabSize } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';

const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20] as const;
const TAB_SIZES: TabSize[] = [2, 4, 8];

// 只收集用户输入并上报整份偏好；不自己发 IPC、不自己存状态。
export function SettingsDialog({ open, preferences, onChange, onClose }: {
  open: boolean;
  preferences: Preferences;
  onChange: (next: Preferences) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <AccessibleDialog
      open={open}
      title="设置"
      wide
      onOpenChange={(next) => { if (!next) onClose(); }}
    >
      <div {...stylex.props(styles.settingsBody)}>
        <nav {...stylex.props(styles.settingsNav)} aria-label="设置分类">
          <button
            type="button"
            aria-current="page"
            {...stylex.props(styles.settingsNavItem, styles.settingsNavItemActive)}
          >
            通用设置
          </button>
        </nav>

        <div {...stylex.props(styles.settingsContent)}>
          <div {...stylex.props(styles.settingsField)}>
            <div {...stylex.props(styles.settingsFieldText)}>
              <label htmlFor="setting-font-size" {...stylex.props(styles.settingsFieldTitle)}>字体大小</label>
              <span {...stylex.props(styles.settingsFieldHint)}>编辑器文字的字号</span>
            </div>
            <select
              id="setting-font-size"
              {...stylex.props(styles.settingsControl)}
              value={preferences.fontSize}
              onChange={(event) => onChange({ ...preferences, fontSize: Number(event.target.value) })}
            >
              {FONT_SIZES.map((size) => <option key={size} value={size}>{size} px</option>)}
            </select>
          </div>

          <div {...stylex.props(styles.settingsField)}>
            <div {...stylex.props(styles.settingsFieldText)}>
              <label htmlFor="setting-word-wrap" {...stylex.props(styles.settingsFieldTitle)}>自动换行</label>
              <span {...stylex.props(styles.settingsFieldHint)}>长行在编辑器宽度内折行显示，而不是横向滚动</span>
            </div>
            <input
              id="setting-word-wrap"
              type="checkbox"
              {...stylex.props(styles.settingsCheckbox)}
              checked={preferences.wordWrap}
              onChange={(event) => onChange({ ...preferences, wordWrap: event.target.checked })}
            />
          </div>

          <div {...stylex.props(styles.settingsField)}>
            <div {...stylex.props(styles.settingsFieldText)}>
              <label htmlFor="setting-line-numbers" {...stylex.props(styles.settingsFieldTitle)}>显示行号</label>
              <span {...stylex.props(styles.settingsFieldHint)}>在编辑器左侧显示行号栏</span>
            </div>
            <input
              id="setting-line-numbers"
              type="checkbox"
              {...stylex.props(styles.settingsCheckbox)}
              checked={preferences.lineNumbers}
              onChange={(event) => onChange({ ...preferences, lineNumbers: event.target.checked })}
            />
          </div>

          <div {...stylex.props(styles.settingsField)}>
            <div {...stylex.props(styles.settingsFieldText)}>
              <label htmlFor="setting-tab-size" {...stylex.props(styles.settingsFieldTitle)}>制表符宽度</label>
              <span {...stylex.props(styles.settingsFieldHint)}>一个 Tab 占用的空格数</span>
            </div>
            <select
              id="setting-tab-size"
              {...stylex.props(styles.settingsControl)}
              value={preferences.tabSize}
              onChange={(event) => onChange({ ...preferences, tabSize: Number(event.target.value) as TabSize })}
            >
              {TAB_SIZES.map((size) => <option key={size} value={size}>{size} 空格</option>)}
            </select>
          </div>
        </div>
      </div>
    </AccessibleDialog>
  );
}
