import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { SearchMatch, SearchOutcome } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { createId } from '../core/id';
import { styles } from '../styles/workbench.stylex';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import { canHighlight, describeOutcome, describeReplaceOutcome } from './search-panel-model';
import { useT } from '../i18n/I18nProvider';
import type { Translate } from '../i18n/translate';

const DEBOUNCE_MS = 300;

type Phase = 'idle' | 'searching' | 'done' | 'error';

export function SearchPanel({ rootUri, grantId, onOpen, dirtyUris }: {
  rootUri: string;
  grantId: string;
  onOpen: (uri: string, line: number, column: number) => void;
  /** 有未保存修改的打开文档：替换会写盘，必须把它们排除，否则会被之后的保存反向覆盖。 */
  dirtyUris: string[];
}): JSX.Element {
  const t = useT();
  // 搜索是异步的：catch 里取 ref 中的最新 t，语言切换不会重启在途请求。
  const tRef = useRef(t);
  tRef.current = t;
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [outcome, setOutcome] = useState<SearchOutcome>();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string>();
  const [replaceMessage, setReplaceMessage] = useState<string>();
  const [replacing, setReplacing] = useState(false);
  const latest = useRef<string | undefined>(undefined);
  // 替换后磁盘已变，必须重查一遍，否则列表还展示着已被改掉的行。
  const [searchNonce, setSearchNonce] = useState(0);
  const dirtyRef = useRef(dirtyUris);
  dirtyRef.current = dirtyUris;

  useEffect(() => {
    if (query.length === 0) {
      cancelPending(latest);
      setOutcome(undefined);
      setError(undefined);
      setPhase('idle');
      return undefined;
    }

    const timer = setTimeout(() => {
      const searchId = createId();
      cancelPending(latest);
      latest.current = searchId;
      setPhase('searching');
      setError(undefined);

      editorAPI
        .search({ searchId, rootUri, grantId, options: { query, matchCase, matchWholeWord, useRegex } })
        .then((result) => {
          // 迟到的响应可能属于已被取代的搜索，必须丢弃，否则结果会与输入不一致。
          if (latest.current !== searchId) return;
          setOutcome(result);
          setPhase('done');
        })
        .catch((failure: unknown) => {
          if (latest.current !== searchId) return;
          setOutcome(undefined);
          setError(failure instanceof Error ? failure.message : tRef.current('search.failed'));
          setPhase('error');
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, matchCase, matchWholeWord, useRegex, rootUri, grantId, searchNonce]);

  // 卸载时取消在途搜索，避免主进程继续遍历一个已经不存在的结果面板。
  useEffect(() => () => cancelPending(latest), []);

  // 「全部替换」与「替换此文件」共用一条链路，区别只在 fileUris 有没有收窄。
  const runReplace = (fileUris: string[] | undefined): void => {
    if (query.length === 0 || replacing) return;
    setReplacing(true);
    setReplaceMessage(undefined);
    editorAPI
      .replace({
        replaceId: createId(),
        rootUri,
        grantId,
        options: { query, matchCase, matchWholeWord, useRegex, replacement },
        fileUris,
        excludeUris: dirtyRef.current
      })
      .then((result) => {
        setReplaceMessage(describeReplaceOutcome(result, tRef.current));
        setSearchNonce((value) => value + 1);
      })
      .catch((failure: unknown) => {
        setReplaceMessage(failure instanceof Error ? failure.message : tRef.current('search.replaceFailed'));
      })
      .finally(() => setReplacing(false));
  };

  return (
    <div {...stylex.props(styles.searchPanel)}>
      <div {...stylex.props(styles.searchRow)}>
        <AutoGrowTextarea
          value={query}
          placeholder={t('common.search')}
          ariaLabel={t('search.ariaLabel')}
          onChange={setQuery}
        />

        <div {...stylex.props(styles.searchOptions)}>
          <OptionToggle label="Aa" title={t('search.matchCase')} pressed={matchCase} onToggle={() => setMatchCase((value) => !value)} />
          <OptionToggle label="ab|" title={t('search.wholeWord')} pressed={matchWholeWord} onToggle={() => setMatchWholeWord((value) => !value)} />
          <OptionToggle label=".*" title={t('search.useRegex')} pressed={useRegex} onToggle={() => setUseRegex((value) => !value)} />
        </div>

        <button
          type="button"
          aria-expanded={replaceOpen}
          aria-label={replaceOpen ? t('search.hideReplace') : t('search.showReplace')}
          title={replaceOpen ? t('search.hideReplace') : t('search.showReplace')}
          {...stylex.props(styles.searchToggle, replaceOpen && styles.searchToggleActive)}
          onClick={() => setReplaceOpen((value) => !value)}
        >
          <ChevronIcon open={replaceOpen} />
        </button>
      </div>

      {replaceOpen && (
        <div {...stylex.props(styles.searchRow)}>
          <AutoGrowTextarea
            value={replacement}
            placeholder={t('search.replacement')}
            ariaLabel={t('search.replacementAriaLabel')}
            onChange={setReplacement}
          />
          <div {...stylex.props(styles.searchOptions)}>
            <button
              type="button"
              title={t('search.replaceAll')}
              aria-label={t('search.replaceAll')}
              disabled={replacing || query.length === 0}
              {...stylex.props(
                styles.searchToggle,
                styles.searchReplaceAction,
                (replacing || query.length === 0) && styles.searchToggleDisabled
              )}
              onClick={() => runReplace(undefined)}
            >
              {replacing ? t('search.replacing') : t('search.replaceAll')}
            </button>
          </div>
        </div>
      )}

      <p {...stylex.props(styles.searchStatus)} aria-live="polite">
        {statusText(phase, outcome, error, t)}
      </p>

      {replaceMessage && (
        <p {...stylex.props(styles.searchStatus)} aria-live="polite">{replaceMessage}</p>
      )}

      {outcome?.files.map((file) => (
        <section key={file.uri} {...stylex.props(styles.searchGroup)}>
          <div {...stylex.props(styles.searchGroupHeader)}>
            <h3 {...stylex.props(styles.searchGroupTitle)} title={file.uri}>{fileName(file.uri)}</h3>
            {replaceOpen && (
              <button
                type="button"
                title={t('search.replaceInFile')}
                aria-label={t('search.replaceInFile')}
                disabled={replacing}
                {...stylex.props(styles.searchReplaceFileButton, replacing && styles.searchToggleDisabled)}
                onClick={() => runReplace([file.uri])}
              >
                {t('search.replaceInFile')}
              </button>
            )}
          </div>
          <ul {...stylex.props(styles.searchResults)}>
            {file.matches.map((match, index) => (
              <li key={`${match.line}:${match.column}:${index}`}>
                <button
                  type="button"
                  {...stylex.props(styles.searchResultButton)}
                  onClick={() => onOpen(file.uri, match.line, match.column)}
                >
                  <span {...stylex.props(styles.searchResultLine)}>{match.line}</span>
                  <span {...stylex.props(styles.searchResultText)}>{renderPreview(match)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function OptionToggle({ label, title, pressed, onToggle }: {
  label: string;
  title: string;
  pressed: boolean;
  onToggle: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={title}
      title={title}
      {...stylex.props(styles.searchToggle, pressed && styles.searchToggleActive)}
      onClick={onToggle}
    >
      {label}
    </button>
  );
}

/** 展开/收起替换行：朝下表示「还能展开」，展开后翻成朝上。 */
function ChevronIcon({ open }: { open: boolean }): JSX.Element {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ transform: open ? 'rotate(180deg)' : 'none' }}
    >
      <path d="M4 6.5 8 10.5 12 6.5" />
    </svg>
  );
}

/** 单一状态行：把阶段、摘要与动态错误收成一句话；t 用于翻译固定文案。 */
function statusText(phase: Phase, outcome: SearchOutcome | undefined, error: string | undefined, t: Translate): string {
  if (phase === 'error') return error ?? t('search.failed');
  if (phase === 'searching') return t('search.searching');
  if (phase === 'done' && outcome) return describeOutcome(outcome, t);
  return '';
}

function renderPreview(match: SearchMatch): ReactNode {
  if (!canHighlight(match, match.preview.length)) return match.preview;
  return (
    <>
      {match.preview.slice(0, match.column)}
      <mark {...stylex.props(styles.searchMark)}>
        {match.preview.slice(match.column, match.column + match.length)}
      </mark>
      {match.preview.slice(match.column + match.length)}
    </>
  );
}

function fileName(uri: string): string {
  return uri.split(/[\\/]/).pop() ?? uri;
}

function cancelPending(ref: { current: string | undefined }): void {
  if (!ref.current) return;
  void editorAPI.cancelSearch(ref.current);
  ref.current = undefined;
}
