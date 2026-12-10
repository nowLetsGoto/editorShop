import { describe, expect, it } from 'vitest';
import { readDeclarativeBundle } from '../loadFix/extensions/manifest';
import type { ZipEntry } from '../loadFix/extensions/zip';

const entry = (name: string, value: unknown): ZipEntry => ({
  name,
  data: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8')
});

describe('扩展清单', () => {
  it('读出入口、激活事件与命令', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        main: './dist/extension.js',
        activationEvents: ['onStartupFinished', 'onCommand:demo.hello'],
        contributes: {
          commands: [
            { command: 'demo.hello', title: 'Hello' },
            { command: 'demo.noTitle' }
          ]
        }
      })
    ]);

    expect(bundle.mainEntry).toBe('dist/extension.js');
    expect(bundle.activationEvents).toEqual(['onStartupFinished', 'onCommand:demo.hello']);
    expect(bundle.commands).toEqual([
      { command: 'demo.hello', title: 'Hello' },
      // 没有 title 时退回命令 id，至少能在列表里认出来。
      { command: 'demo.noTitle', title: 'demo.noTitle' }
    ]);
    expect(bundle.executable).toBe(true);
  });

  it('入口必须是包内相对路径，越界的一律丢弃', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', { main: '../../evil.js' })
    ]);

    expect(bundle.mainEntry).toBeUndefined();
  });

  it('只保留合法长度的激活事件，缺失字段退化为空数组', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        activationEvents: ['ok', '', 42, 'x'.repeat(300)],
        contributes: {}
      })
    ]);

    expect(bundle.activationEvents).toEqual(['ok']);
    expect(bundle.commands).toEqual([]);
    expect(bundle.keybindings).toEqual([]);
    expect(bundle.menus).toEqual([]);
  });

  it('读出快捷键与命令面板隐藏规则', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          commands: [{ command: 'demo.hello', title: 'Hello' }],
          keybindings: [
            { command: 'demo.hello', key: 'ctrl+shift+h', mac: 'cmd+shift+h' },
            { command: 'demo.broken' }
          ],
          menus: {
            commandPalette: [
              { command: 'demo.internal', when: 'false' },
              { command: 'demo.visible' }
            ],
            'view/title': [
              { command: 'demo.refresh', when: 'view == demo.panel.tree' }
            ],
            'editor/context': [
              { command: 'demo.ignored' }
            ],
            'explorer/context': [
              { command: 'demo.notSupported' }
            ]
          }
        }
      })
    ]);

    expect(bundle.keybindings).toEqual([
      { command: 'demo.hello', key: 'ctrl+shift+h', mac: 'cmd+shift+h' }
    ]);
    expect(bundle.menus).toEqual([
      { menu: 'commandPalette', command: 'demo.internal', when: 'false' },
      { menu: 'commandPalette', command: 'demo.visible', when: undefined },
      { menu: 'view/title', command: 'demo.refresh', when: 'view == demo.panel.tree' },
      { menu: 'editor/context', command: 'demo.ignored', when: undefined },
      { menu: 'explorer/context', command: 'demo.notSupported', when: undefined }
    ]);
  });

  it('读出活动栏容器与视图，丢弃没有容器的视图', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          viewsContainers: {
            activitybar: [
              { id: 'demo.panel', title: 'Demo' },
              { id: 'demo.bad' }
            ]
          },
          views: {
            'demo.panel': [
              { id: 'demo.panel.tree', name: '仓库' },
              { name: '没有 id' }
            ],
            'demo.missing': [{ id: 'demo.orphan', name: '孤儿视图' }]
          }
        }
      })
    ]);

    expect(bundle.viewContainers).toEqual([
      { id: 'demo.panel', title: 'Demo' },
      // 缺 title 时退回 id，至少能在活动栏认出来。
      { id: 'demo.bad', title: 'demo.bad' }
    ]);
    expect(bundle.views).toEqual([{ id: 'demo.panel.tree', containerId: 'demo.panel', name: '仓库' }]);
  });

  it('读出依赖与扩展包：只留 publisher.name，统一小写', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        extensionDependencies: ['Acme.Helper', 'bad id', 'https://x.y/z'],
        extensionPack: ['acme.helper', 'acme.pack']
      })
    ]);

    expect(bundle.dependencies).toEqual(['acme.helper']);
    expect(bundle.extensionPack).toEqual(['acme.helper', 'acme.pack']);
  });

  it('读出配置项：支持对象与数组两种写法，非法键丢弃', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          configuration: [
            {
              properties: {
                'demo.enabled': { type: 'boolean', default: true, description: '开关' },
                'bad key': { type: 'string', default: 'x' }
              }
            },
            { properties: { 'demo.level': { type: 'string', default: 'info' } } }
          ]
        }
      })
    ]);

    expect(bundle.configuration).toEqual([
      { key: 'demo.enabled', type: 'boolean', default: true, description: '开关' },
      { key: 'demo.level', type: 'string', default: 'info', description: undefined }
    ]);
  });

  it('配置项的 enum 只保留字符串项，非字符串一律过滤', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          configuration: {
            properties: {
              'demo.level': { type: 'string', default: 'info', enum: ['info', 'warn', 42, null, 'debug'] }
            }
          }
        }
      })
    ]);

    // 界面把它渲染成下拉框，混进数字项会让「显示」和「校验」两套规则不一致。
    expect(bundle.configuration[0].enum).toEqual(['info', 'warn', 'debug']);
  });

  it('配置项的 enum 最多保留 50 项，空枚举视同没有', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          configuration: {
            properties: {
              'demo.many': { type: 'string', enum: Array.from({ length: 60 }, (_, index) => `v${index}`) },
              'demo.empty': { type: 'string', enum: [] },
              'demo.broken': { type: 'string', enum: 'not-an-array' }
            }
          }
        }
      })
    ]);

    expect(bundle.configuration[0].enum).toHaveLength(50);
    expect(bundle.configuration[1].enum).toBeUndefined();
    expect(bundle.configuration[2].enum).toBeUndefined();
  });

  it('命令标题里的 %key% 用 package.nls*.json 解析，缺 key 时去掉百分号', () => {
    const bundle = readDeclarativeBundle('demo.ext', [
      entry('extension/package.json', {
        contributes: {
          commands: [
            { command: 'demo.hello', title: '%demo.hello.title%' },
            { command: 'demo.missing', title: '%demo.missing.title%' }
          ]
        }
      }),
      entry('extension/package.nls.json', { 'demo.hello.title': 'Hello' }),
      entry('extension/package.nls.zh-CN.json', { 'demo.hello.title': '你好' })
    ]);

    expect(bundle.commands).toEqual([
      { command: 'demo.hello', title: '你好' },
      { command: 'demo.missing', title: 'demo.missing.title' }
    ]);
  });
});
