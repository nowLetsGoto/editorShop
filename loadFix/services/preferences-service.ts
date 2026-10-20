import fs from 'node:fs/promises';
import path from 'node:path';
import { defaultPreferences, type Preferences } from '../../shared/protocol';

export class PreferencesService {
  constructor(private readonly file: string) {}

  async read(): Promise<Preferences> {
    try {
      const value = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Preferences>;
      // 与默认值合并：旧版本配置文件缺字段时也能启动，不会因为少一个键就整份作废。
      return { ...defaultPreferences, ...value };
    } catch {
      // 配置缺失或损坏时回退安全默认值，避免阻塞启动。
      return defaultPreferences;
    }
  }

  async write(value: Preferences): Promise<void> {
    // 用 path.dirname 推导目录：file: URL 的 pathname 会做 percent-encode，
    // 路径含空格/中文/#/? 时会推出错误目录，因此不能借 URL 解析。
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(value), 'utf8');
  }
}
