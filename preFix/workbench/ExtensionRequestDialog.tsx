import { useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { ExtensionRequestPayload } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

export interface PendingExtensionRequest {
  requestId: string;
  payload: ExtensionRequestPayload;
}

// 扩展发起的交互请求：QuickPick / InputBox / 带按钮的消息框。
// 只负责收集用户选择，结果由上层回传给宿主；这里不碰 IPC。
export function ExtensionRequestDialog({ request, onRespond }: {
  request: PendingExtensionRequest;
  onRespond: (result: number | string | undefined) => void;
}): JSX.Element {
  const t = useT();
  const { payload } = request;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [value, setValue] = useState(payload.kind === 'inputBox' ? payload.value ?? '' : '');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const visible = useMemo(() => {
    if (payload.kind !== 'quickPick') return [];
    const needle = query.trim().toLocaleLowerCase();
    return payload.items
      .map((item, position) => ({ item, position }))
      .filter(({ item }) => !needle || `${item.label} ${item.description ?? ''}`.toLocaleLowerCase().includes(needle));
  }, [payload, query]);

  // applyEdit 由编辑桥直接处理，不会走到这个对话框；防御性返回避免类型收窄漏掉。
  if (payload.kind === 'applyEdit') return <></>;

  if (payload.kind === 'message') {
    return (
      <>
        <div {...stylex.props(styles.dialogOverlay)} />
        <section role="dialog" aria-label={t('extensions.requestMessage')} {...stylex.props(styles.commandPaletteContent)}>
          <p {...stylex.props(styles.extensionDetailsText)}>{payload.text}</p>
          <div {...stylex.props(styles.dialogActions)}>
            {payload.items.map((label, position) => (
              <button
                key={label}
                type="button"
                {...stylex.props(styles.extensionPrimaryAction)}
                onClick={() => onRespond(position)}
              >
                {label}
              </button>
            ))}
            <button type="button" {...stylex.props(styles.commandPaletteItem)} onClick={() => onRespond(undefined)}>
              {t('common.cancel')}
            </button>
          </div>
        </section>
      </>
    );
  }

  if (payload.kind === 'inputBox') {
    return (
      <>
        <div {...stylex.props(styles.dialogOverlay)} onClick={() => onRespond(undefined)} />
        <section role="dialog" aria-label={t('extensions.requestInput')} {...stylex.props(styles.commandPaletteContent)}>
          {payload.prompt && <p {...stylex.props(styles.extensionDetailsText)}>{payload.prompt}</p>}
          <input
            ref={inputRef}
            type={payload.password ? 'password' : 'text'}
            value={value}
            placeholder={payload.placeholder ?? ''}
            aria-label={payload.prompt ?? t('extensions.inputLabel')}
            {...stylex.props(styles.commandPaletteInput)}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                onRespond(undefined);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                onRespond(value);
              }
            }}
          />
          <div {...stylex.props(styles.dialogActions)}>
            <button type="button" {...stylex.props(styles.extensionPrimaryAction)} onClick={() => onRespond(value)}>
              {t('common.confirm')}
            </button>
            <button type="button" {...stylex.props(styles.commandPaletteItem)} onClick={() => onRespond(undefined)}>
              {t('common.cancel')}
            </button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <div {...stylex.props(styles.dialogOverlay)} onClick={() => onRespond(undefined)} />
      <section role="dialog" aria-label={t('extensions.requestPick')} {...stylex.props(styles.commandPaletteContent)}>
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder={payload.placeholder ?? t('extensions.pickPlaceholder')}
          aria-label={t('extensions.pickFilter')}
          {...stylex.props(styles.commandPaletteInput)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onRespond(undefined);
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIndex((current) => Math.min(current + 1, visible.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setIndex((current) => Math.max(current - 1, 0));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              onRespond(visible[index]?.position);
            }
          }}
        />
        <ul {...stylex.props(styles.commandPaletteList)}>
          {visible.map(({ item, position }, row) => (
            <li key={`${item.label}-${position}`}>
              <button
                type="button"
                {...stylex.props(styles.commandPaletteItem, row === index && styles.commandPaletteItemActive)}
                onMouseEnter={() => setIndex(row)}
                onClick={() => onRespond(position)}
              >
                <span>
                  {item.label}
                  {item.description && <span {...stylex.props(styles.commandPaletteHint)}>{` ${item.description}`}</span>}
                </span>
                {item.detail && <span {...stylex.props(styles.commandPaletteHint)}>{item.detail}</span>}
              </button>
            </li>
          ))}
          {visible.length === 0 && (
            <li><span {...stylex.props(styles.commandPaletteHint)}>{t('extensions.noMatchingOption')}</span></li>
          )}
        </ul>
      </section>
    </>
  );
}
