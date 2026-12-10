import { useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { filterCommands, formatKeybinding, type CommandEntry } from '../extensions/commands';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

// 命令面板只负责「列出、筛选、选中、触发」；执行与激活由上层决定，
// 这样面板不依赖扩展运行时，也不会在未激活时假装能跑。
export function CommandPalette({ open, commands, onRun, onClose }: {
  open: boolean;
  commands: CommandEntry[];
  onRun: (command: string) => void;
  onClose: () => void;
}): JSX.Element | null {
  const t = useT();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const list = useMemo(() => filterCommands(commands, query), [commands, query]);

  // 每次打开都从空查询开始：上一次的筛选不该影响下一次找命令。
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  if (!open) return null;

  const run = (entry: CommandEntry | undefined): void => {
    if (!entry) return;
    onRun(entry.command);
  };

  return (
    <>
      <div {...stylex.props(styles.dialogOverlay)} onClick={onClose} />
      <section role="dialog" aria-label={t('commandPalette.title')} {...stylex.props(styles.commandPaletteContent)}>
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label={t('commandPalette.search')}
          placeholder={t('commandPalette.placeholder')}
          {...stylex.props(styles.commandPaletteInput)}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIndex((current) => Math.min(current + 1, list.length - 1));
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setIndex((current) => Math.max(current - 1, 0));
              return;
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              run(list[index]);
            }
          }}
        />
        <ul {...stylex.props(styles.commandPaletteList)}>
          {list.map((entry, position) => (
            <li key={entry.command}>
              <button
                type="button"
                {...stylex.props(styles.commandPaletteItem, position === index && styles.commandPaletteItemActive)}
                onMouseEnter={() => setIndex(position)}
                onClick={() => run(entry)}
              >
                <span>
                  {entry.title}
                  <span {...stylex.props(styles.commandPaletteHint)}>{` ${entry.command}`}</span>
                  {!entry.active && <span {...stylex.props(styles.commandPaletteHint)}>{t('commandPalette.inactive')}</span>}
                </span>
                {entry.keybinding && <span {...stylex.props(styles.commandPaletteHint)}>{formatKeybinding(entry.keybinding)}</span>}
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li>
              <span {...stylex.props(styles.commandPaletteHint)}>
                {commands.length === 0 ? t('commandPalette.empty') : t('commandPalette.noMatch')}
              </span>
            </li>
          )}
        </ul>
      </section>
    </>
  );
}
