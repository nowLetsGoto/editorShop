import { beforeEach, describe, expect, it, vi } from 'vitest';

// 用可变状态驱动 app.isPackaged，使同一测试文件覆盖开发态与打包态两条来源校验分支。
const electronState = vi.hoisted(() => ({ isPackaged: false }));

vi.mock('electron', () => ({
  app: {
    get isPackaged(): boolean {
      return electronState.isPackaged;
    }
  }
}));

import { securityAdapter } from '../loadFix/platform/security';

const mainFrame = (url: string): { url: string; parent: null } => ({ url, parent: null });
const childFrame = (url: string): { url: string; parent: object } => ({ url, parent: {} });

describe('verifySender — 开发态（isPackaged=false）', () => {
  beforeEach(() => {
    electronState.isPackaged = false;
  });

  it('接受开发服务器主框架', () => {
    expect(securityAdapter.verifySender(mainFrame('http://127.0.0.1:5173/'))).toBe(true);
  });

  it('拒绝开发态下的非开发来源', () => {
    expect(securityAdapter.verifySender(mainFrame('http://evil.test/'))).toBe(false);
  });

  it('拒绝开发态子框架', () => {
    expect(securityAdapter.verifySender(childFrame('http://127.0.0.1:5173/'))).toBe(false);
  });
});

describe('verifySender — 打包态（isPackaged=true）', () => {
  beforeEach(() => {
    electronState.isPackaged = true;
  });

  it('接受 app://editor 主框架（根路径与具体页面）', () => {
    expect(securityAdapter.verifySender(mainFrame('app://editor/'))).toBe(true);
    expect(securityAdapter.verifySender(mainFrame('app://editor/index.html'))).toBe(true);
  });

  it('拒绝其他 app 主机', () => {
    expect(securityAdapter.verifySender(mainFrame('app://other/'))).toBe(false);
  });

  it('收紧端口、大小写与主机边界（纵深防御）', () => {
    expect(securityAdapter.verifySender(mainFrame('app://editor:1234/'))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('app://EDITOR/'))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('app://editor@evil.test/'))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('app://editor.evil.test/'))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('app://editor/'))).toBe(true);
  });

  it('拒绝 file: 与远程来源', () => {
    expect(securityAdapter.verifySender(mainFrame('file:///Users/x/index.html'))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('https://evil.test/'))).toBe(false);
  });

  it('拒绝打包态子框架', () => {
    expect(securityAdapter.verifySender(childFrame('app://editor/'))).toBe(false);
  });
});

describe('verifySender — 输入健壮性', () => {
  beforeEach(() => {
    electronState.isPackaged = true;
  });

  it('拒绝非法或不可解析的 url', () => {
    expect(securityAdapter.verifySender(mainFrame(''))).toBe(false);
    expect(securityAdapter.verifySender(mainFrame('not a url'))).toBe(false);
  });

  it('拒绝非对象或缺少 url 字段的 sender', () => {
    expect(securityAdapter.verifySender(null)).toBe(false);
    expect(securityAdapter.verifySender(undefined)).toBe(false);
    expect(securityAdapter.verifySender({})).toBe(false);
    expect(securityAdapter.verifySender({ parent: null })).toBe(false);
    expect(securityAdapter.verifySender({ url: 123, parent: null })).toBe(false);
  });
});
