import { describe, expect, it } from 'vitest';
import { normalizeTerminalOptions } from '../loadFix/extensions/terminal-options';

describe('扩展终端选项', () => {
  it('字符串参数当作名字，cwd 回退到工作区', () => {
    expect(normalizeTerminalOptions('Demo', '/repo')).toEqual({ name: 'Demo', cwd: '/repo' });
    expect(normalizeTerminalOptions('  ', '/repo')).toEqual({ name: '扩展终端', cwd: '/repo' });
  });

  it('选项对象支持 Uri 形式的 cwd', () => {
    const uri = { scheme: 'file', fsPath: '/tmp/ws', path: '/tmp/ws', toString: () => 'file:///tmp/ws' };

    expect(normalizeTerminalOptions({ name: '构建', cwd: uri }, '/repo')).toEqual({ name: '构建', cwd: '/tmp/ws' });
  });

  it('没有 cwd 时用工作区根，名字截断', () => {
    const options = normalizeTerminalOptions({ name: 'x'.repeat(200) }, '/repo');

    expect(options.cwd).toBe('/repo');
    expect(options.name).toHaveLength(100);
  });
});
