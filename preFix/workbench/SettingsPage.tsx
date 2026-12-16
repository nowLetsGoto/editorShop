import { useMemo, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  SUPPORTED_LOCALES,
  THEME_IDS,
  type CustomModel,
  type LocaleId,
  type ModelCapability,
  type Preferences,
  type TabSize,
  type ThemeId
} from '../../shared/protocol';
import type { IconThemeSummary } from '../../shared/icon-theme';
import { styles } from '../styles/workbench.stylex';
import { LOCALE_LABELS, type MessageKey } from '../i18n/messages';
import { useT } from '../i18n/I18nProvider';
import { type Translate } from '../i18n/translate';
import {
  IconModel,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSliders,
  IconStar,
  IconTrash,
  IconVendor
} from './icons';
import { Toggle } from './Toggle';
import { AddModelDialog } from './AddModelDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { BUILTIN_MODELS } from './model-catalog';
import {
  createCustomModelId,
  findProviderPreset,
  formatContextWindow,
  toCustomModel,
  type CustomModelDraft
} from './model-form';

const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20] as const;
const TAB_SIZES: TabSize[] = [2, 4, 8];

// 主题下拉的展示顺序与文案：取值与协议层的 THEME_IDS 一一对应。
// 用 as const 保留字面量键类型，t() 才能静态确认这些键都不需要插值参数。
const THEME_LABELS = {
  dark: 'settings.themeDark',
  midnight: 'settings.themeMidnight',
  light: 'settings.themeLight',
  system: 'settings.themeSystem'
} as const satisfies Record<ThemeId, MessageKey>;

// 能力标签的字典键：与 ModelCapability 一一对应，漏一个键编译期就报错。
const CAPABILITY_LABELS = {
  chat: 'settings.models.capabilityChat',
  reasoning: 'settings.models.capabilityReasoning',
  code: 'settings.models.capabilityCode',
  fast: 'settings.models.capabilityFast',
  agent: 'settings.models.capabilityAgent'
} as const satisfies Record<ModelCapability, string>;

/**
 * 左侧分类导航：分成「偏好」与「能力」两组。
 * 分组不是为了好看——模型、智能体这类配置与主题/字号这类界面偏好混在一列时，
 * 用户扫一眼分不清哪些会改变行为、哪些只改变外观。
 */
const SECTIONS = [
  {
    id: 'preferences',
    label: 'settings.group.preferences',
    items: [{ id: 'general', label: 'settings.general', icon: <IconSliders size={15} /> }]
  },
  {
    id: 'capability',
    label: 'settings.group.capability',
    items: [{ id: 'models', label: 'settings.models', icon: <IconModel size={15} /> }]
  }
] as const;

type SectionId = 'general' | 'models';

// 通用分类下的设置分组：顺序即右侧展示顺序。
const SETTING_GROUPS = [
  { id: 'basic', label: 'settings.basic' },
  { id: 'preferences', label: 'settings.preferences' }
] as const;
type GroupId = (typeof SETTING_GROUPS)[number]['id'];

interface SettingItem {
  id: string;
  group: GroupId;
  // title / hint 已按当前语言翻译：既用于渲染，也用于左侧搜索过滤。
  title: string;
  hint: string;
  control: ReactNode;
  /** 窄控件（开关）在控件列内居中，宽控件（下拉）铺满整列。 */
  align?: 'end' | 'center';
}

/** 模型页的一行：内置与自定义统一成这个形状，表格渲染不分叉。 */
interface ModelRow {
  id: string;
  name: string;
  vendorLabel: string;
  /** 图标 id：内置是 'trae'，自定义是服务商 id。 */
  vendorIcon: string;
  capabilities: ModelCapability[];
  contextWindow?: number;
  description: string;
  custom: boolean;
}

/**
 * 设置页签：左侧分类导航（标题 + 搜索框 + 分组菜单）+ 右侧设置内容。
 * 只收集用户输入并上报整份偏好；不自己发 IPC、不自己存状态。
 */
export function SettingsPage({ preferences, onChange, onNotice, initialSection = 'general', iconThemes = [] }: {
  preferences: Preferences;
  onChange: (next: Preferences) => void;
  /** 可选提示回调：不传时（例如 SSR 测试）操作静默成功，避免组件依赖 Toast 才能渲染。 */
  onNotice?: (message: string) => void;
  /**
   * 可用图标主题。由上层（App）通过 IPC 取好后注入，本组件不自己发请求——
   * 设置页的职责只有「收集输入并上报」，发 IPC 会让它无法在 SSR 与测试里渲染。
   */
  iconThemes?: IconThemeSummary[];
  /**
   * 初始页签。生产环境固定从「通用」进入（用户从齿轮打开设置时的心智默认），
   * 只有测试需要直接渲染某个分类时才会传别的值。
   */
  initialSection?: SectionId;
}): JSX.Element {
  const t = useT();
  const [section, setSection] = useState<SectionId>(initialSection);
  const [query, setQuery] = useState('');
  // 关闭态的对话框常驻挂载会占着 Radix 的 portal 节点，因此只在打开时渲染。
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string>();
  // 每行的「更多」菜单：同时只允许一个打开，点击别处关闭。
  const [menuFor, setMenuFor] = useState<string>();

  const rows = useMemo(
    () => buildModelRows(preferences, t),
    [preferences, t]
  );

  // 设置项每次渲染按当前语言构造（仅 8 项，开销可忽略），这样搜索过滤与界面文案同源。
  const items = buildSettingItems(t, preferences, onChange, iconThemes);
  const keyword = query.trim().toLowerCase();
  const visibleGroups = SETTING_GROUPS
    .map((group) => ({
      ...group,
      items: items.filter((item) => item.group === group.id
        && (keyword === '' || `${item.title} ${item.hint}`.toLowerCase().includes(keyword)))
    }))
    .filter((group) => group.items.length > 0);

  // 搜索在模型页也要生效：按名称、服务商与能力标签匹配，命中为空时给空态。
  const visibleRows = keyword === ''
    ? rows
    : rows.filter((row) => {
      const haystack = `${row.name} ${row.vendorLabel} ${row.capabilities.map((c) => t(CAPABILITY_LABELS[c])).join(' ')}`
        .toLowerCase();
      return haystack.includes(keyword);
    });

  // 搜索框在模型页参与过滤，因此标签也要跟着变，否则「搜索设置」会让人以为只搜设置项。
  const searchPlaceholder = section === 'models'
    ? t('settings.models.searchPlaceholder')
    : t('settings.searchPlaceholder');

  const submitModel = (draft: CustomModelDraft): void => {
    const model = toCustomModel(draft, createCustomModelId());
    onChange({ ...preferences, customModels: [...preferences.customModels, model] });
    setAddDialogOpen(false);
    onNotice?.(t('settings.models.addedNotice', { name: model.name }));
  };

  const setDefaultModel = (id: string): void => {
    if (preferences.defaultModelId === id) return;
    const row = rows.find((item) => item.id === id);
    onChange({ ...preferences, defaultModelId: id });
    setMenuFor(undefined);
    if (row) onNotice?.(t('settings.models.defaultChangedNotice', { name: row.name }));
  };

  const deleteModel = (id: string): void => {
    const row = rows.find((item) => item.id === id);
    const customModels = preferences.customModels.filter((model) => model.id !== id);
    // 删掉的正好是默认模型时一起切回内置默认，避免偏好指向不存在的模型。
    const defaultModelId = preferences.defaultModelId === id
      ? BUILTIN_MODELS[0].id
      : preferences.defaultModelId;
    onChange({ ...preferences, customModels, defaultModelId });
    setPendingDeleteId(undefined);
    setMenuFor(undefined);
    if (row) onNotice?.(t('settings.models.deletedNotice', { name: row.name }));
  };

  const pendingModel = pendingDeleteId
    ? preferences.customModels.find((model) => model.id === pendingDeleteId)
    : undefined;

  return (
    <div {...stylex.props(styles.settingsPage)} onClick={() => setMenuFor(undefined)}>
      <nav aria-label={t('settings.categories')} {...stylex.props(styles.settingsNav)}>
        <h2 {...stylex.props(styles.settingsNavTitle)}>
          <IconSettings size={15} />
          {t('settings.title')}
        </h2>
        <div {...stylex.props(styles.settingsSearch)}>
          <IconSearch size={13} />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            {...stylex.props(styles.settingsSearchInput)}
          />
        </div>
        {SECTIONS.map((group) => (
          <div key={group.id} {...stylex.props(styles.settingsNavGroup)}>
            <h3 {...stylex.props(styles.settingsNavGroupLabel)}>{t(group.label)}</h3>
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={section === item.id ? 'page' : undefined}
                {...stylex.props(styles.settingsNavItem, section === item.id && styles.settingsNavItemActive)}
                onClick={() => setSection(item.id)}
              >
                {item.icon}
                {t(item.label)}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div {...stylex.props(styles.settingsContent)}>
        <div {...stylex.props(
          styles.settingsContentInner,
          section === 'models' && styles.settingsContentInnerWide
        )}>
          {section === 'general' ? (
            <>
              <header {...stylex.props(styles.settingsHero)}>
                <div {...stylex.props(styles.settingsHeroText)}>
                  <h1 {...stylex.props(styles.settingsPageTitle)}>{t('settings.general')}</h1>
                  <p {...stylex.props(styles.settingsHeroDesc)}>{t('settings.generalDesc')}</p>
                </div>
              </header>
              {visibleGroups.length > 0 ? visibleGroups.map((group) => (
                <SettingsGroup key={group.id} title={t(group.label)}>
                  {group.items.map((item) => (
                    <SettingRow key={item.id} id={item.id} title={item.title} hint={item.hint} align={item.align}>
                      {item.control}
                    </SettingRow>
                  ))}
                </SettingsGroup>
              )) : (
                <p {...stylex.props(styles.settingsEmpty)}>{t('settings.noResults')}</p>
              )}
            </>
          ) : (
            <ModelsSection
              preferences={preferences}
              rows={visibleRows}
              searching={keyword !== ''}
              menuFor={menuFor}
              onAddRequest={() => setAddDialogOpen(true)}
              onToggleMenu={(id) => setMenuFor((current) => (current === id ? undefined : id))}
              onSetDefault={setDefaultModel}
              onRequestDelete={(id) => setPendingDeleteId(id)}
            />
          )}
        </div>
      </div>

      {addDialogOpen && (
        <AddModelDialog
          open
          existingNames={rows.map((row) => row.name)}
          onSubmit={submitModel}
          onCancel={() => setAddDialogOpen(false)}
        />
      )}
      <ConfirmDialog
        open={pendingDeleteId !== undefined}
        title={t('settings.models.deleteConfirmTitle')}
        message={t('settings.models.deleteConfirm', { name: pendingModel?.name ?? '' })}
        confirmLabel={t('common.delete')}
        onConfirm={() => { if (pendingDeleteId) deleteModel(pendingDeleteId); }}
        onCancel={() => setPendingDeleteId(undefined)}
      />
    </div>
  );
}

/** 把内置清单与用户自定义模型合并成同一张表的数据形状。 */
function buildModelRows(preferences: Preferences, t: Translate): ModelRow[] {
  const builtin: ModelRow[] = BUILTIN_MODELS.map((model) => ({
    id: model.id,
    name: model.name,
    vendorLabel: 'TRAE',
    vendorIcon: 'trae',
    capabilities: model.capabilities,
    contextWindow: model.contextWindow,
    description: model.description,
    custom: false
  }));
  const custom: ModelRow[] = preferences.customModels.map((model) => ({
    id: model.id,
    name: model.name,
    // 服务商名是品牌，不翻译；未知服务商回落到「自定义」文案，避免渲染空白。
    vendorLabel: findProviderPreset(model.provider).label,
    vendorIcon: model.provider,
    capabilities: model.capabilities,
    contextWindow: model.contextWindow,
    description: t(findProviderPreset(model.provider).keyHintKey),
    custom: true
  }));
  return [...builtin, ...custom];
}

/**
 * 模型设置区：概览条 + 一张按「内置 / 自定义」分组的表格。
 *
 * 为什么用表格而不是卡片列表：模型是典型的「多条目、字段对齐、需要横向比较」的内容
 * （能力、上下文、服务商逐列对照），卡片列表在这个场景下会把可比较的信息拆散。
 */
function ModelsSection({
  preferences,
  rows,
  searching,
  menuFor,
  onAddRequest,
  onToggleMenu,
  onSetDefault,
  onRequestDelete
}: {
  preferences: Preferences;
  rows: readonly ModelRow[];
  searching: boolean;
  menuFor: string | undefined;
  onAddRequest: () => void;
  onToggleMenu: (id: string) => void;
  onSetDefault: (id: string) => void;
  onRequestDelete: (id: string) => void;
}): JSX.Element {
  const t = useT();
  const builtinRows = rows.filter((row) => !row.custom);
  const customRows = rows.filter((row) => row.custom);
  const defaultRow = rows.find((row) => row.id === preferences.defaultModelId);

  return (
    <>
      <header {...stylex.props(styles.settingsHero)}>
        <div {...stylex.props(styles.settingsHeroText)}>
          <h1 {...stylex.props(styles.settingsPageTitle)}>{t('settings.models.title')}</h1>
          <p {...stylex.props(styles.settingsHeroDesc)}>{t('settings.models.desc')}</p>
        </div>
        <div {...stylex.props(styles.settingsHeaderActions)}>
          <button type="button" {...stylex.props(styles.settingsPrimaryButton)} onClick={onAddRequest}>
            <IconPlus size={13} inset={2.5} />
            {t('settings.models.add')}
          </button>
        </div>
      </header>

      {/* 概览条给出三个一眼可读的事实：有多少内置、接了几个自定义、当前用哪个。 */}
      <div {...stylex.props(styles.settingsStatStrip)}>
        <div {...stylex.props(styles.settingsStat)}>
          <span {...stylex.props(styles.settingsStatLabel)}>{t('settings.models.statBuiltin')}</span>
          <span {...stylex.props(styles.settingsStatValue)}>{BUILTIN_MODELS.length}</span>
        </div>
        <div {...stylex.props(styles.settingsStat)}>
          <span {...stylex.props(styles.settingsStatLabel)}>{t('settings.models.statCustom')}</span>
          <span {...stylex.props(styles.settingsStatValue)}>{preferences.customModels.length}</span>
        </div>
        <div {...stylex.props(styles.settingsStat)}>
          <span {...stylex.props(styles.settingsStatLabel)}>{t('settings.models.statDefault')}</span>
          <span {...stylex.props(styles.settingsStatInline)}>
            {defaultRow ? (
              <>
                <IconVendor id={defaultRow.vendorIcon} size={13} />
                <span {...stylex.props(styles.settingsStatName)} title={defaultRow.name}>{defaultRow.name}</span>
              </>
            ) : (
              // 理论上不会出现：默认模型在建偏好时已归一。兜底显示弱文案，避免空着。
              <span {...stylex.props(styles.settingsStatName)}>{t('settings.models.notSet')}</span>
            )}
          </span>
        </div>
      </div>

      <div {...stylex.props(styles.settingsGroupBody)}>
        <div {...stylex.props(styles.settingsTableHead, styles.settingsTableColumns)}>
          <span>{t('settings.models.colModel')}</span>
          <span>{t('settings.models.colCapability')}</span>
          <span>{t('settings.models.colContext')}</span>
          <span>{t('settings.models.colVendor')}</span>
          <span {...stylex.props(styles.settingsTableActionHead)}>{t('settings.models.colActions')}</span>
        </div>

        <ModelGroupHeader
          label={t('settings.models.builtinGroup')}
          count={builtinRows.length}
          meta={t('settings.models.builtinMeta')}
        />
        {builtinRows.map((row) => (
          <ModelTableRow
            key={row.id}
            row={row}
            isDefault={row.id === preferences.defaultModelId}
            menuOpen={menuFor === row.id}
            onToggleMenu={onToggleMenu}
            onSetDefault={onSetDefault}
            onRequestDelete={onRequestDelete}
          />
        ))}

        <ModelGroupHeader
          label={t('settings.models.customGroup')}
          count={customRows.length}
          meta={t('settings.models.customMeta')}
        />
        {customRows.length === 0 ? (
          searching ? (
            <p {...stylex.props(styles.settingsEmptyBlock)}>{t('settings.models.noMatch')}</p>
          ) : (
            <div {...stylex.props(styles.settingsEmptyBlock)}>
              <span {...stylex.props(styles.settingsEmptyTitle)}>{t('settings.models.emptyCustomTitle')}</span>
              <span>{t('settings.models.emptyCustom')}</span>
            </div>
          )
        ) : (
          customRows.map((row) => (
            <ModelTableRow
              key={row.id}
              row={row}
              isDefault={row.id === preferences.defaultModelId}
              menuOpen={menuFor === row.id}
              onToggleMenu={onToggleMenu}
              onSetDefault={onSetDefault}
              onRequestDelete={onRequestDelete}
            />
          ))
        )}
      </div>

      {/* 搜索命中为空时整表都是空的：上面的分组头还在，这里补一句整体空态。 */}
      {searching && rows.length === 0 && (
        <p {...stylex.props(styles.settingsEmpty)}>{t('settings.models.noMatch')}</p>
      )}
    </>
  );
}

/** 分组头：内置 / 自定义之间的分界。不可折叠——折叠会让「有多少个模型」这个信息需要操作才能看到。 */
function ModelGroupHeader({ label, count, meta }: {
  label: string;
  count: number;
  meta: string;
}): JSX.Element {
  // meta 只在有富余宽度时出现（窄窗口下会被省略号收掉），因此它承载的是补充信息，
  // 核心事实（分组名 + 数量）始终完整可见。
  return (
    <div {...stylex.props(styles.settingsGroupHead)} title={meta}>
      <span>{label}</span>
      <span {...stylex.props(styles.settingsGroupCount)}>{count}</span>
      <span {...stylex.props(styles.settingsGroupMeta)}>{meta}</span>
    </div>
  );
}

/** 表格中的一行：模型名 + 默认标记 / 能力标签 / 上下文 / 服务商 / 行内操作。 */
function ModelTableRow({ row, isDefault, menuOpen, onToggleMenu, onSetDefault, onRequestDelete }: {
  row: ModelRow;
  isDefault: boolean;
  menuOpen: boolean;
  onToggleMenu: (id: string) => void;
  onSetDefault: (id: string) => void;
  onRequestDelete: (id: string) => void;
}): JSX.Element {
  const t = useT();
  return (
    <div
      {...stylex.props(styles.settingsTableRow, styles.settingsTableColumns)}
      // 行的说明只在悬停提示里出现，不占表格版面：表格已经四列，再插一行说明会翻倍行高。
      title={row.description}
    >
      <span {...stylex.props(styles.settingsCellModel)}>
        <IconVendor id={row.vendorIcon} size={13} />
        <span {...stylex.props(styles.settingsModelName)}>{row.name}</span>
        {isDefault && (
          <span {...stylex.props(styles.settingsDefaultPill)}>{t('settings.models.defaultBadge')}</span>
        )}
      </span>
      <span {...stylex.props(styles.settingsChips)}>
        {row.capabilities.map((capability) => (
          <span key={capability} {...stylex.props(styles.settingsChip)}>
            {t(CAPABILITY_LABELS[capability])}
          </span>
        ))}
      </span>
      <span {...stylex.props(styles.settingsContextText)}>{formatContextWindow(row.contextWindow)}</span>
      {/* 服务商列只写名字：图标已经在模型名前出现过一次，这里再画一个只会占掉本就不多的列宽。 */}
      <span {...stylex.props(styles.settingsVendorText)}>{row.vendorLabel}</span>
      <span {...stylex.props(styles.settingsRowActions)}>
        <button
          type="button"
          aria-label={t(isDefault ? 'settings.models.alreadyDefault' : 'settings.models.setDefault')}
          aria-pressed={isDefault}
          title={t(isDefault ? 'settings.models.alreadyDefault' : 'settings.models.setDefault')}
          {...stylex.props(styles.settingsIconButton, isDefault && styles.settingsIconButtonStarred)}
          onClick={() => onSetDefault(row.id)}
        >
          <IconStar size={12} filled={isDefault} />
        </button>
        {/* 内置模型不可删除：少一个禁用按钮比留一个点了没反应的按钮更清楚。 */}
        {row.custom && (
          <button
            type="button"
            aria-label={t('settings.models.deleteModel')}
            aria-expanded={menuOpen}
            title={t('settings.models.deleteModel')}
            {...stylex.props(styles.settingsIconButton)}
            onClick={(event) => {
              // 阻止冒泡：页面级 onClick 会立刻把刚打开的菜单关掉。
              event.stopPropagation();
              onToggleMenu(row.id);
            }}
          >
            <IconTrash size={13} />
          </button>
        )}
        {menuOpen && (
          <span
            role="menu"
            {...stylex.props(styles.settingsRowMenu)}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              {...stylex.props(styles.settingsRowMenuItem)}
              onClick={() => onRequestDelete(row.id)}
            >
              {t('settings.models.deleteModel')}
            </button>
          </span>
        )}
      </span>
    </div>
  );
}

/**
 * 构造通用分类的全部设置项：每项自带已翻译的标题/说明与右侧控件。
 * 设置项集中成一张表，新增设置只需追加一项，不再重复写标题 + 说明 + 行的结构。
 */
function buildSettingItems(
  t: Translate,
  preferences: Preferences,
  onChange: (next: Preferences) => void,
  iconThemes: IconThemeSummary[] = []
): SettingItem[] {
  return [
    {
      id: 'setting-theme',
      group: 'basic',
      title: t('settings.theme'),
      hint: t('settings.themeHint'),
      control: (
        <select
          id="setting-theme"
          {...stylex.props(styles.settingsControl)}
          value={preferences.theme}
          onChange={(event) => onChange({ ...preferences, theme: event.target.value as ThemeId })}
        >
          {THEME_IDS.map((id) => <option key={id} value={id}>{t(THEME_LABELS[id])}</option>)}
        </select>
      )
    },
    {
      id: 'setting-icon-theme',
      group: 'basic',
      title: t('settings.iconTheme'),
      hint: t('settings.iconThemeHint'),
      control: (
        <select
          id="setting-icon-theme"
          {...stylex.props(styles.settingsControl)}
          value={preferences.iconTheme}
          onChange={(event) => onChange({ ...preferences, iconTheme: event.target.value })}
          // 列表还没拉回来时禁用：空下拉里点不出任何东西，只会让人以为坏了。
          disabled={iconThemes.length === 0}
        >
          {/* 当前值不在列表里时也要能显示出来，否则 select 会静默跳到第一项，
              用户会以为设置被改了。 */}
          {iconThemes.length === 0 && <option value={preferences.iconTheme}>{preferences.iconTheme}</option>}
          {iconThemes.map((theme) => (
            <option key={theme.id} value={theme.id}>{theme.name}</option>
          ))}
        </select>
      )
    },
    {
      id: 'setting-locale',
      group: 'basic',
      title: t('settings.displayLanguage'),
      hint: t('settings.displayLanguageHint'),
      control: (
        <select
          id="setting-locale"
          {...stylex.props(styles.settingsControl)}
          value={preferences.locale}
          onChange={(event) => onChange({ ...preferences, locale: event.target.value as LocaleId })}
        >
          {SUPPORTED_LOCALES.map((id) => <option key={id} value={id}>{LOCALE_LABELS[id]}</option>)}
        </select>
      )
    },
    {
      id: 'setting-font-size',
      group: 'preferences',
      title: t('settings.fontSize'),
      hint: t('settings.fontSizeHint'),
      control: (
        <select
          id="setting-font-size"
          {...stylex.props(styles.settingsControl)}
          value={preferences.fontSize}
          onChange={(event) => onChange({ ...preferences, fontSize: Number(event.target.value) })}
        >
          {FONT_SIZES.map((size) => <option key={size} value={size}>{size} px</option>)}
        </select>
      )
    },
    {
      id: 'setting-word-wrap',
      group: 'preferences',
      title: t('settings.wordWrap'),
      hint: t('settings.wordWrapHint'),
      align: 'center',
      control: (
        <Toggle
          id="setting-word-wrap"
          checked={preferences.wordWrap}
          onChange={(checked) => onChange({ ...preferences, wordWrap: checked })}
        />
      )
    },
    {
      id: 'setting-line-numbers',
      group: 'preferences',
      title: t('settings.lineNumbers'),
      hint: t('settings.lineNumbersHint'),
      align: 'center',
      control: (
        <Toggle
          id="setting-line-numbers"
          checked={preferences.lineNumbers}
          onChange={(checked) => onChange({ ...preferences, lineNumbers: checked })}
        />
      )
    },
    {
      id: 'setting-tab-size',
      group: 'preferences',
      title: t('settings.tabSize'),
      hint: t('settings.tabSizeHint'),
      control: (
        <select
          id="setting-tab-size"
          {...stylex.props(styles.settingsControl)}
          value={preferences.tabSize}
          onChange={(event) => onChange({ ...preferences, tabSize: Number(event.target.value) as TabSize })}
        >
          {TAB_SIZES.map((size) => <option key={size} value={size}>{t('settings.tabSizeOption', { size })}</option>)}
        </select>
      )
    },
    {
      id: 'setting-git-blame',
      group: 'preferences',
      title: t('settings.gitBlame'),
      hint: t('settings.gitBlameHint'),
      align: 'center',
      control: (
        <Toggle
          id="setting-git-blame"
          checked={preferences.gitBlameInline}
          onChange={(checked) => onChange({ ...preferences, gitBlameInline: checked })}
        />
      )
    },
    {
      id: 'setting-auto-save',
      group: 'preferences',
      title: t('settings.autoSave'),
      hint: t('settings.autoSaveHint'),
      align: 'center',
      control: (
        <Toggle
          id="setting-auto-save"
          checked={preferences.autoSave === 'onBlur'}
          onChange={(checked) => onChange({ ...preferences, autoSave: checked ? 'onBlur' : 'off' })}
        />
      )
    }
  ];
}

/** 设置分组：分组标题 + 卡片容器；组内各行用底部分隔线区分。 */
function SettingsGroup({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section {...stylex.props(styles.settingsGroup)}>
      <div {...stylex.props(styles.settingsGroupTitleRow)}>
        <h2 {...stylex.props(styles.settingsGroupTitle)}>{title}</h2>
        <span aria-hidden="true" {...stylex.props(styles.settingsGroupRule)} />
      </div>
      <div {...stylex.props(styles.settingsGroupBody)}>{children}</div>
    </section>
  );
}

/**
 * 单条设置行：左侧标题 + 说明，右侧控件；所有字段复用同一布局，避免重复结构。
 *
 * align 控制控件在列内的对齐方式：下拉开框铺满整列（默认 flex-end），
 * 开关这类窄控件用 centered，否则它贴右边缘、与下拉开框的下拉箭头不在同一视觉行上。
 */
function SettingRow({ id, title, hint, align = 'end', children }: {
  id: string;
  title: string;
  hint: string;
  align?: 'end' | 'center';
  children: ReactNode;
}): JSX.Element {
  return (
    <div {...stylex.props(styles.settingsField)}>
      <div {...stylex.props(styles.settingsFieldText)}>
        <label htmlFor={id} {...stylex.props(styles.settingsFieldTitle)}>{title}</label>
        <span {...stylex.props(styles.settingsFieldHint)}>{hint}</span>
      </div>
      {/* 控件统一放进固定宽度的容器：下拉开框会按选项撑宽自己，
          不包一层的话 select 与 toggle 的右边缘会各偏一点。 */}
      <div {...stylex.props(
        styles.settingsControlCell,
        align === 'center' && styles.settingsControlCellCentered
      )}>
        {children}
      </div>
    </div>
  );
}
