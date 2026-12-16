import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { SearchMatch, SearchOutcome } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { createId } from '../core/id';
import { styles } from '../styles/workbench.stylex';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import { canHighlight, describeOutcome } from './search-panel-model';
import { useT } from '../i18n/I18nProvider';
import type { Translate } from '../i18n/translate';

const DEBOUNCE_MS = 300;

type Phase = 'idle' | 'searching' | 'done' | 'error';

export function SearchPanel({ rootUri, grantId, onOpen }: {
  rootUri: string;
  grantId: string;
  onOpen: (uri: string, line: number, column: number) => void;
}): JSX.Element {
  const t = useT();
  // 搜索是异步的：catch 里取 ref 中的最新 t，语言切换不会重启在途请求。
  const tRef = useRef(t);
  tRef.current = t;
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [outcome, setOutcome] = useState<SearchOutcome>();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string>();
  const latest = useRef<string | undefined>(undefined);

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
  }, [query, matchCase, matchWholeWord, useRegex, rootUri, grantId]);

  // 卸载时取消在途搜索，避免主进程继续遍历一个已经不存在的结果面板。
  useEffect(() => () => cancelPending(latest), []);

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
      </div>

      <p {...stylex.props(styles.searchStatus)} aria-live="polite">
        {statusText(phase, outcome, error, t)}
      </p>

      {outcome?.files.map((file) => (
        <section key={file.uri} {...stylex.props(styles.searchGroup)}>
          <h3 {...stylex.props(styles.searchGroupTitle)} title={file.uri}>{fileName(file.uri)}</h3>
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
