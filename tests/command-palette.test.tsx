import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandPalette } from '../preFix/workbench/CommandPalette';
import type { CommandEntry } from '../preFix/extensions/commands';

const entries: CommandEntry[] = [
  {
    command: 'demo.hello',
    title: 'Say hello',
    extensionId: 'demo.demo',
    keybinding: 'cmd+shift+h',
    active: false
  }
];

const render = (commands: CommandEntry[]): string => renderToStaticMarkup(
  <CommandPalette open commands={commands} onRun={() => undefined} onClose={() => undefined} />
);

describe('命令面板', () => {
  it('同时显示标题、命令 id、快捷键与未激活标记', () => {
    const html = render(entries);

    expect(html).toContain('Say hello');
    expect(html).toContain('demo.hello');
    expect(html).toContain('⇧⌘H');
    expect(html).toContain('未激活');
  });

  it('没有命令时给出空状态，而不是空白列表', () => {
    expect(render([])).toContain('还没有可运行的扩展命令');
  });

  it('关闭时不渲染任何内容', () => {
    expect(renderToStaticMarkup(
      <CommandPalette open={false} commands={entries} onRun={() => undefined} onClose={() => undefined} />
    )).toBe('');
  });
});
