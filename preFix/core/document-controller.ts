import type { DiskStamp, DocumentId, DocumentMode, DocumentSummary, TextEdit, WriteMeta } from '../../shared/document';
import { zhT, type Translate } from '../i18n/translate';

export class DocumentController {
  private text: string;
  private revision = 0;
  private savedText: string;
  private savedMeta: WriteMeta;
  private readonly listeners = new Set<(summary: DocumentSummary) => void>();
  private readonly history: string[] = [];
  private historyIndex = -1;
  private savingState = false;
  private externalCount = 0;

  constructor(
    readonly id: DocumentId,
    public uri: string,
    text: string,
    public meta: WriteMeta,
    private disk: DiskStamp,
    private readonly mode: DocumentMode = 'editable',
    // 适配层与既有测试不在本次改造范围，故保留 zhT 默认；App 构造时显式传入当前语言。
    private readonly t: Translate = zhT
  ) {
    this.text = text;
    this.savedText = text;
    this.savedMeta = { ...meta };
    this.pushHistory(text);
  }

  get value(): string {
    return this.text;
  }

  /** 文档已知的磁盘基线：用于判断磁盘是否真的变了，不会被用户未保存的编辑干扰。 */
  get savedValue(): string {
    return this.savedText;
  }

  get currentRevision(): number {
    return this.revision;
  }

  /** 外部重载的次数：编辑器据此判断「正文不是用户敲出来的」，只在此时回灌模型。 */
  get externalRevision(): number {
    return this.externalCount;
  }

  get diskStamp(): DiskStamp {
    return { ...this.disk };
  }

  get dirty(): boolean {
    return this.text !== this.savedText || !sameMeta(this.meta, this.savedMeta);
  }

  get readOnly(): boolean {
    // binary 与 protected-readonly 都不允许编辑：前者没有可编辑的文本，
    // 后者要保护原始字节。只认其中一种会让二进制空文档被当成可写。
    return this.mode !== 'editable';
  }

  get isBinary(): boolean {
    return this.mode === 'binary';
  }

  /** 是否正在写盘：自动保存要据此跳过，避免同一份文档并发保存。 */
  get saving(): boolean {
    return this.savingState;
  }

  summary(): DocumentSummary {
    return {
      id: this.id,
      uri: this.uri,
      revision: this.revision,
      dirty: this.dirty,
      saving: this.saving,
      meta: { ...this.meta }
    };
  }

  subscribe(listener: (summary: DocumentSummary) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setSaving(value: boolean): void {
    if (this.savingState === value) return;
    this.savingState = value;
    this.emit();
  }

  applyEdits(edits: TextEdit[], baseRevision = this.revision): number {
    if (this.isBinary) throw new Error(this.t('document.binaryReadOnly'));
    if (this.readOnly) throw new Error(this.t('document.mixedEol'));
    if (baseRevision !== this.revision) throw new Error(this.t('document.versionChanged'));
    validateEdits(edits, this.text, this.t);

    for (const edit of [...edits].sort((left, right) => right.startUtf16 - left.startUtf16)) {
      this.text = this.text.slice(0, edit.startUtf16) + edit.text + this.text.slice(edit.endUtf16);
    }

    this.revision += 1;
    this.pushHistory(this.text);
    this.emit();
    return this.revision;
  }

  undo(): void {
    if (this.historyIndex <= 0) return;
    this.historyIndex -= 1;
    this.text = this.history[this.historyIndex] ?? this.text;
    this.revision += 1;
    this.emit();
  }

  redo(): void {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex += 1;
    this.text = this.history[this.historyIndex] ?? this.text;
    this.revision += 1;
    this.emit();
  }

  acknowledgeSave(
    capturedRevision: number,
    capturedText: string,
    disk: DiskStamp,
    capturedMeta = this.meta,
    savedUri = this.uri
  ): void {
    if (capturedRevision > this.revision) throw new Error(this.t('document.saveRevision'));
    this.savedText = capturedText;
    this.savedMeta = { ...capturedMeta };
    this.disk = { ...disk };
    this.uri = savedUri;
    this.emit();
  }

  /**
   * 磁盘内容在外部被改写后的静默重载：只用于没有未保存修改的文档。
   * 内容没变时仅刷新磁盘印记，保留撤销历史，避免一次伪事件清空用户的编辑记录。
   */
  reloadFromDisk(text: string, disk: DiskStamp, meta: WriteMeta): void {
    this.disk = { ...disk };
    this.meta = { ...meta };
    this.savedMeta = { ...meta };
    this.savedText = text;
    if (text !== this.text) {
      this.text = text;
      this.revision += 1;
      this.externalCount += 1;
      this.history.splice(0, this.history.length, text);
      this.historyIndex = 0;
    }
    this.emit();
  }

  private pushHistory(value: string): void {
    this.history.splice(this.historyIndex + 1);
    this.history.push(value);
    this.historyIndex = this.history.length - 1;
  }

  private emit(): void {
    const summary = this.summary();
    this.listeners.forEach((listener) => listener(summary));
  }
}

function validateEdits(edits: TextEdit[], text: string, t: Translate): void {
  const ascending = [...edits].sort((left, right) => left.startUtf16 - right.startUtf16);
  let previousEnd = -1;
  for (const edit of ascending) {
    if (!Number.isInteger(edit.startUtf16) || !Number.isInteger(edit.endUtf16) ||
        edit.startUtf16 < 0 || edit.endUtf16 < edit.startUtf16 || edit.endUtf16 > text.length ||
        edit.startUtf16 < previousEnd || splitsSurrogatePair(text, edit.startUtf16) ||
        splitsSurrogatePair(text, edit.endUtf16)) {
      throw new Error(t('document.invalidRange'));
    }
    previousEnd = edit.endUtf16;
  }
}

function splitsSurrogatePair(text: string, offset: number): boolean {
  return offset > 0 && offset < text.length &&
    isHighSurrogate(text.charCodeAt(offset - 1)) && isLowSurrogate(text.charCodeAt(offset));
}

function isHighSurrogate(value: number): boolean {
  return value >= 0xd800 && value <= 0xdbff;
}

function isLowSurrogate(value: number): boolean {
  return value >= 0xdc00 && value <= 0xdfff;
}

function sameMeta(left: WriteMeta, right: WriteMeta): boolean {
  return left.encoding === right.encoding && left.bom === right.bom && left.eol === right.eol;
}
