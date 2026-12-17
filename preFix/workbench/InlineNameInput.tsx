import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { normalizeEntryName } from '../../shared/entry-name';
import { styles } from '../styles/workbench.stylex';
import {
  nameSelectionRange,
  nextNameSelectionSegment,
  type NameSelectionSegment
} from './entry-name-selection';
import type { NameValidation } from './entry-name-validation';

/**
 * 行内新建输入框：挂载即聚焦；回车或失焦提交合法名称，Esc 或空内容失焦取消。
 * 只负责收集名称并回调结果，不处理 IPC/树状态——那是 ExplorerPane 的职责。
 */
export function InlineNameInput({ label, initialName = '', validate, onSubmit, onCancel }: {
  label: string;
  /** 失败后重试时带入原名称；首次新建为空串。 */
  initialName?: string;
  /** 实时校验：错误会展示在输入框下方并阻止提交。 */
  validate?: (name: string) => NameValidation | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}): JSX.Element {
  const [name, setName] = useState(initialName);
  // 输入框刚出现时不展示校验错误；用户开始输入或尝试提交后才提示。
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // 回车提交后浏览器还会补发一次 blur，用 ref 保证只结算一次。
  const settled = useRef(false);
  // 记录 F2 当前停在选区哪一段，用来循环 prefix → all → suffix。
  const segmentRef = useRef<NameSelectionSegment>('prefix');

  // 规范化后校验与提交：去掉首尾制表符与尾部斜杠，与主进程校验口径一致。
  const normalizedName = normalizeEntryName(name);
  const validation = validate ? validate(normalizedName) : null;
  // 首次出现时（未输入、未尝试提交）不展示错误，避免一打开就红字。
  const visibleValidation = touched ? validation : null;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const range = nameSelectionRange(initialName, 'prefix', false);
    input.setSelectionRange(range.start, range.end);
  }, [initialName]);

  const settle = (submit: boolean): void => {
    if (settled.current) return;
    // 校验失败时留在输入态，不提交也不关闭（除非是空内容失焦的显式取消）。
    if (submit && validation?.severity === 'error') {
      setTouched(true);
      return;
    }
    settled.current = true;
    if (submit && normalizedName.length > 0) onSubmit(normalizedName);
    else onCancel();
  };

  return (
    <div {...stylex.props(styles.inlineNameField)}>
      <input
        ref={inputRef}
        value={name}
        aria-label={label}
        aria-invalid={visibleValidation?.severity === 'error' || undefined}
        placeholder={label}
        {...stylex.props(styles.renameInput)}
        onChange={(event) => {
          setName(event.target.value);
          setTouched(true);
        }}
        onBlur={() => {
          // 空内容失焦视为取消；非空但校验失败时保持输入态，让用户修正。
          if (normalizedName.length === 0) settle(false);
          else settle(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            settle(true);
            return;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            settle(false);
            return;
          }
          if (event.key === 'F2') {
            event.preventDefault();
            const input = inputRef.current;
            // F2 只在确实有扩展名时可切换。
            if (!input || name.lastIndexOf('.') <= 0) return;
            segmentRef.current = nextNameSelectionSegment(segmentRef.current);
            const range = nameSelectionRange(input.value, segmentRef.current, false);
            input.setSelectionRange(range.start, range.end);
          }
        }}
      />
      {visibleValidation && (
        <p
          role={visibleValidation.severity === 'error' ? 'alert' : 'status'}
          {...stylex.props(styles.inlineNameError)}
        >
          {visibleValidation.message}
        </p>
      )}
    </div>
  );
}
