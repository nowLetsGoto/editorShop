import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import {
  SUPPORTED_LOCALES,
  type ExtensionSettingsSection,
  type LocaleId,
  type Preferences,
  type TabSize
} from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';
import { ExtensionSettingsPane } from './ExtensionSettingsPane';
import { LOCALE_LABELS } from '../i18n/messages';
import { useT } from '../i18n/I18nProvider';

const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20] as const;
const TAB_SIZES: TabSize[] = [2, 4, 8];

/** 左侧分类：目前只有两块，选中态互斥。 */
type SettingsCategory = 'general' | 'extensions';

// 只收集用户输入并上报整份偏好；不自己发 IPC、不自己存状态。
// 扩展设置同理：数据与写入都从 props 进来，本组件只负责分类切换。
export function SettingsDialog({
  open,
  preferences,
  onChange,
  extensionSections,
  extensionSettingsLoading,
  extensionSettingsError,
  onUpdateExtensionSetting,
  onClose
}: {
  open: boolean;
  preferences: Preferences;
  onChange: (next: Preferences) => void;
  extensionSections: ExtensionSettingsSection[];
  extensionSettingsLoading: boolean;
  extensionSettingsError?: string;
  onUpdateExtensionSetting: (id: string, key: string, value: unknown) => void;
  onClose: () => void;
}): JSX.Element {
  const t = useT();
  const [category, setCategory] = useState<SettingsCategory>('general');

  return (
    <AccessibleDialog
      open={open}
      title={t('settings.title')}
      wide
      onOpenChange={(next) => { if (!next) onClose(); }}
    >
      <div {...stylex.props(styles.settingsBody)}>
        <nav {...stylex.props(styles.settingsNav)} aria-label={t('settings.categories')}>
          <button
            type="button"
            aria-current={category === 'general' ? 'page' : undefined}
            {...stylex.props(
              styles.settingsNavItem,
              category === 'general' && styles.settingsNavItemActive
            )}
            onClick={() => setCategory('general')}
          >
            {t('settings.general')}
          </button>
          <button
            type="button"
            aria-current={category === 'extensions' ? 'page' : undefined}
            {...stylex.props(
              styles.settingsNavItem,
              category === 'extensions' && styles.settingsNavItemActive
            )}
            onClick={() => setCategory('extensions')}
          >
            {t('settings.extensions')}
          </button>
        </nav>

        <div {...stylex.props(styles.settingsContent)}>
          {category === 'general' ? (
            <>
              <div {...stylex.props(styles.settingsField)}>
                <div {...stylex.props(styles.settingsFieldText)}>
                  <label htmlFor="setting-locale" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.displayLanguage')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.displayLanguageHint')}</span>
                </div>
                <select
                  id="setting-locale"
                  {...stylex.props(styles.settingsControl)}
                  value={preferences.locale}
                  onChange={(event) => onChange({ ...preferences, locale: event.target.value as LocaleId })}
                >
                  {SUPPORTED_LOCALES.map((id) => <option key={id} value={id}>{LOCALE_LABELS[id]}</option>)}
                </select>
              </div>

              <div {...stylex.props(styles.settingsField)}>
                <div {...stylex.props(styles.settingsFieldText)}>
                  <label htmlFor="setting-font-size" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.fontSize')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.fontSizeHint')}</span>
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
                  <label htmlFor="setting-word-wrap" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.wordWrap')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.wordWrapHint')}</span>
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
                  <label htmlFor="setting-line-numbers" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.lineNumbers')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.lineNumbersHint')}</span>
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
                  <label htmlFor="setting-tab-size" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.tabSize')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.tabSizeHint')}</span>
                </div>
                <select
                  id="setting-tab-size"
                  {...stylex.props(styles.settingsControl)}
                  value={preferences.tabSize}
                  onChange={(event) => onChange({ ...preferences, tabSize: Number(event.target.value) as TabSize })}
                >
                  {TAB_SIZES.map((size) => <option key={size} value={size}>{t('settings.tabSizeOption', { size })}</option>)}
                </select>
              </div>

              <div {...stylex.props(styles.settingsField)}>
                <div {...stylex.props(styles.settingsFieldText)}>
                  <label htmlFor="setting-git-blame" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.gitBlame')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.gitBlameHint')}</span>
                </div>
                <input
                  id="setting-git-blame"
                  type="checkbox"
                  {...stylex.props(styles.settingsCheckbox)}
                  checked={preferences.gitBlameInline}
                  onChange={(event) => onChange({ ...preferences, gitBlameInline: event.target.checked })}
                />
              </div>

              <div {...stylex.props(styles.settingsField)}>
                <div {...stylex.props(styles.settingsFieldText)}>
                  <label htmlFor="setting-auto-save" {...stylex.props(styles.settingsFieldTitle)}>{t('settings.autoSave')}</label>
                  <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.autoSaveHint')}</span>
                </div>
                <input
                  id="setting-auto-save"
                  type="checkbox"
                  {...stylex.props(styles.settingsCheckbox)}
                  checked={preferences.autoSave === 'onBlur'}
                  onChange={(event) => onChange({ ...preferences, autoSave: event.target.checked ? 'onBlur' : 'off' })}
                />
              </div>
            </>
          ) : (
            <ExtensionSettingsPane
              sections={extensionSections}
              loading={extensionSettingsLoading}
              error={extensionSettingsError}
              onUpdate={onUpdateExtensionSetting}
            />
          )}
        </div>
      </div>
    </AccessibleDialog>
  );
}
