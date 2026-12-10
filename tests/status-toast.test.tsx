import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StatusToast } from '../preFix/workbench/StatusToast';

const render = (text?: string): string => renderToStaticMarkup(
  <StatusToast
    toast={text ? { id: 1, text: { kind: 'raw', text } } : undefined}
    onDismiss={() => undefined}
  />
);

describe('StatusToast', () => {
  it('用非模态提示条告知，不抢焦点也不挡操作', () => {
    const html = render('磁盘文件已变化');

    expect(html).toContain('role="status"');
    expect(html).toContain('磁盘文件已变化');
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('aria-label="关闭提示"');
  });

  it('没有消息时不渲染任何节点', () => {
    expect(render()).toBe('');
  });
});
