import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { normalizeEntryName } from '../../shared/entry-name';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';
import { useT } from '../i18n/I18nProvider';
import {
  nameSelectionRange,
  nextNameSelectionSegment,
  type NameSelectionSegment
} from './entry-name-selection';
import type { NameValidation } from './entry-name-validation';

// 只负责收集单个名称并上报：除自身名称规则外不做业务判断、不发请求。
// Escape 取消由 AccessibleDialog（Radix）承担。
export function NameDialog({ open, title, label, initialName, isDirectory = false, validate, onSubmit, onCancel }: {
  open: boolean;
  title: string;
  label: string;
  initialName: string;
  /** 目录输入时整名选中；文件则默认选中主文件名、不选扩展名。 */
  isDirectory?: boolean;
  /** 实时校验：返回错误时阻止提交并把提示显示在输入框下方。 */
  validate?: (name: string) => NameValidation | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}): JSX.Element {
  const t = useT();
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);
  // 记录 F2 当前停在选区哪一段，用来循环 prefix → all → suffix。
  const segmentRef = useRef<NameSelectionSegment>('prefix');

  // 规范化后再校验与提交：去掉首尾制表符与尾部斜杠，与主进程校验口径一致。
  const normalizedName = normalizeEntryName(name);
  const validation = validate ? validate(normalizedName) : null;

  // 打开时重置名称与选区；等 React 把受控值写回 DOM 后再设置选区文本范围。
  useEffect(() => {
    if (!open) return undefined;
    setName(initialName);
    segmentRef.current = 'prefix';
    const frame = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      const range = nameSelectionRange(initialName, 'prefix', isDirectory);
      input.setSelectionRange(range.start, range.end);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, initialName, isDirectory]);

  const submit = (): void => {
    // 校验未通过时留在对话框里，让用户改完再提交。
    if (validation?.severity === 'error') return;
    // 名字没变就没有必要往返一次 IPC（重命名场景）。
    if (normalizedName === initialName) onCancel();
    else onSubmit(normalizedName);
  };

  return (
    <AccessibleDialog open={open} title={title} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <input
        ref={inputRef}
        value={name}
        aria-label={label}
        aria-invalid={validation?.severity === 'error' || undefined}
        {...stylex.props(styles.renameInput)}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
            return;
          }
          if (event.key === 'F2') {
            event.preventDefault();
            const input = inputRef.current;
            // F2 只在文件且确实有扩展名时可切换；目录始终全选。
            if (!input || isDirectory || name.lastIndexOf('.') <= 0) return;
            segmentRef.current = nextNameSelectionSegment(segmentRef.current);
            const range = nameSelectionRange(input.value, segmentRef.current, false);
            input.setSelectionRange(range.start, range.end);
          }
        }}
      />
      {validation && (
        <p
          role={validation.severity === 'error' ? 'alert' : 'status'}
          {...stylex.props(styles.nameValidation)}
        >
          {validation.message}
        </p>
      )}
      <div {...stylex.props(styles.dialogActions)}>
        <button type="button" {...stylex.props(styles.button)} onClick={onCancel}>{t('common.cancel')}</button>
        <button type="button" {...stylex.props(styles.button)} onClick={submit}>{t('common.confirm')}</button>
      </div>
    </AccessibleDialog>
  );
}
