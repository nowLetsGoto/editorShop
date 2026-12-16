import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandPalette } from '../preFix/workbench/CommandPalette';
import type { CommandEntry } from '../preFix/core/command-list';

const entries: CommandEntry[] = [
  {
    command: 'workbench.action.files.openFile',
    title: 'Open File',
    keybinding: 'cmd+shift+o'
  }
];

const render = (commands: CommandEntry[]): string => renderToStaticMarkup(
  <CommandPalette open commands={commands} onRun={() => undefined} onClose={() => undefined} />
);

describe('命令面板', () => {
  it('同时显示标题、命令 id 与快捷键', () => {
    const html = render(entries);

    expect(html).toContain('Open File');
    expect(html).toContain('workbench.action.files.openFile');
    expect(html).toContain('⇧⌘O');
  });

  it('没有命令时给出空状态，而不是空白列表', () => {
    expect(render([])).toContain('还没有可用的命令');
  });

  it('关闭时不渲染任何内容', () => {
    expect(renderToStaticMarkup(
      <CommandPalette open={false} commands={entries} onRun={() => undefined} onClose={() => undefined} />
    )).toBe('');
  });
});
