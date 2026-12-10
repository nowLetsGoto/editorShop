import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExtensionRequestDialog, type PendingExtensionRequest } from '../preFix/workbench/ExtensionRequestDialog';

const render = (request: PendingExtensionRequest): string => renderToStaticMarkup(
  <ExtensionRequestDialog request={request} onRespond={() => undefined} />
);

describe('扩展交互请求', () => {
  it('QuickPick 列出选项并带筛选框', () => {
    const markup = render({
      requestId: 'demo.demo:req:1',
      payload: {
        kind: 'quickPick',
        placeholder: '选一个',
        items: [{ label: 'A', description: '第一项' }, { label: 'B' }]
      }
    });

    expect(markup).toContain('aria-label="扩展选择"');
    expect(markup).toContain('选一个');
    expect(markup).toContain('A');
    expect(markup).toContain('第一项');
    expect(markup).toContain('B');
  });

  it('InputBox 带提示与初始值', () => {
    const markup = render({
      requestId: 'demo.demo:req:2',
      payload: { kind: 'inputBox', prompt: '名字', value: '默认值' }
    });

    expect(markup).toContain('aria-label="扩展输入"');
    expect(markup).toContain('名字');
    expect(markup).toContain('默认值');
    expect(markup).toContain('确定');
  });

  it('带按钮的消息框把每个按钮都渲染出来', () => {
    const markup = render({
      requestId: 'demo.demo:req:3',
      payload: { kind: 'message', level: 'warning', text: '继续吗', items: ['继续', '取消'] }
    });

    expect(markup).toContain('aria-label="扩展消息"');
    expect(markup).toContain('继续吗');
    expect(markup).toContain('继续');
    expect(markup).toContain('取消');
  });
});
