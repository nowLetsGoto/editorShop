import type { DiskStamp } from '../../shared/document';
export interface PathAdapter { normalize(uri: string): string; same(a: string, b: string): boolean; inside(root: string, target: string): boolean; }
export interface DialogAdapter {
  /** 允许一次选择多个文件；取消时返回空数组。 */
  chooseFiles(): Promise<string[]>;
  chooseFolder(): Promise<string | null>;
  chooseSaveTarget(initial?: string): Promise<string | null>;
}
export interface AtomicWriteResult { disk: DiskStamp; durability: 'file-and-directory-synced' | 'limited'; }
export interface FileAdapter { stat(uri: string): Promise<DiskStamp>; read(uri: string): Promise<Buffer>; writeAtomic(uri: string, bytes: Buffer, expected: DiskStamp): Promise<AtomicWriteResult>; }
export interface WatchAdapter { watch(uri: string, callback: (kind: 'changed' | 'deleted') => void): () => void; }
export interface ShortcutAdapter { modifier(): 'Meta' | 'Control'; }
export interface AppDataAdapter { root(): string; }
export interface WindowAdapter { persist(): Promise<void>; }
export interface SecurityAdapter { verifySender(sender: unknown): boolean; }
export interface WindowBounds { width: number; height: number; minWidth: number; minHeight: number; }
export interface PlatformProfile { id: 'macos' | 'windows' | 'linux'; path: PathAdapter; shortcut: ShortcutAdapter; window: WindowBounds; appDataDirectory(userData: string): string; }
