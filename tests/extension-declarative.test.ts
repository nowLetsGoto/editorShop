import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseJsonc } from '../preFix/extensions/jsonc';
import { readDeclarativeBundle } from '../loadFix/extensions/manifest';
import { readZipEntries, safeRelativePath } from '../loadFix/extensions/zip';

// 构造一个只含 store 方式条目的最小 ZIP，用于验证读取与边界检查。
function buildZip(files: Array<{ name: string; content: string }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.from(file.content, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc32(data) >>> 0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc32(data) >>> 0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + data.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralBuffer, eocd]);
}

const manifest = JSON.stringify({
  name: 'demo',
  publisher: 'acme',
  version: '1.0.0',
  contributes: {
    themes: [{ label: 'Demo Dark', uiTheme: 'vs-dark', path: './themes/dark.json' }],
    snippets: [{ language: 'javascript', path: './snippets/js.json' }],
    languages: [{ id: 'demo', extensions: ['.demo'], configuration: './language-configuration.json' }]
  }
});

describe('ZIP 读取', () => {
  it('能读出 store 方式的条目', () => {
    const entries = readZipEntries(buildZip([{ name: 'extension/package.json', content: manifest }]));
    expect(entries.map((entry) => entry.name)).toEqual(['extension/package.json']);
  });

  it('拒绝路径穿越与绝对路径', () => {
    expect(safeRelativePath('extension/../../etc/passwd')).toBeUndefined();
    expect(safeRelativePath('/etc/passwd')).toBeUndefined();
    expect(safeRelativePath('C:/windows/system32')).toBeUndefined();
    expect(safeRelativePath('extension/themes/dark.json')).toBe('extension/themes/dark.json');
  });
});

describe('声明式资源提取', () => {
  it('提取主题、片段、语言与可执行标记', () => {
    const entries = readZipEntries(buildZip([
      { name: 'extension/package.json', content: manifest },
      { name: 'extension/themes/dark.json', content: '{"colors":{}}' },
      { name: 'extension/snippets/js.json', content: '{"log":{"prefix":"log","body":"console.log()"}}' },
      { name: 'extension/language-configuration.json', content: '{"comments":{"lineComment":"//"}}' }
    ]));
    const bundle = readDeclarativeBundle('acme.demo', entries);

    expect(bundle.themes[0]).toMatchObject({ label: 'Demo Dark', uiTheme: 'vs-dark' });
    expect(bundle.snippets[0].language).toBe('javascript');
    expect(bundle.languages[0]).toMatchObject({ id: 'demo', extensions: ['.demo'] });
    expect(bundle.executable).toBe(false);
  });

  it('含 main 入口的插件标记为需要执行宿主', () => {
    const withMain = JSON.stringify({ name: 'x', publisher: 'a', version: '1.0.0', main: './out.js' });
    const entries = readZipEntries(buildZip([{ name: 'extension/package.json', content: withMain }]));
    expect(readDeclarativeBundle('a.x', entries).executable).toBe(true);
  });

  it('缺少 package.json 时明确报错', () => {
    const entries = readZipEntries(buildZip([{ name: 'extension/readme.md', content: '# x' }]));
    expect(() => readDeclarativeBundle('a.x', entries)).toThrow(/package\.json/);
  });
});

describe('JSONC 解析', () => {
  it('去掉注释与尾逗号，但保留字符串内的斜杠', () => {
    const parsed = parseJsonc<{ url: string; list: number[] }>(`{
      // 行注释
      "url": "https://example.com/a//b",
      /* 块注释 */
      "list": [1, 2,],
    }`);
    expect(parsed.url).toBe('https://example.com/a//b');
    expect(parsed.list).toEqual([1, 2]);
  });
});
