import type { OpenResult } from '../../shared/document';
import { DocumentController } from './document-controller';
import type { Translate } from '../i18n/translate';
export class DocumentRegistry {
  private readonly docs = new Map<string, DocumentController>();

  /** 接收调用方的 t：控制器持有的错误文案要能随界面语言切换。 */
  open(result: OpenResult, t: Translate): DocumentController {
    const existing = this.docs.get(result.uri);
    if (existing) return existing;
    const document = new DocumentController(
      result.id,
      result.uri,
      result.text,
      result.meta,
      result.disk,
      result.mode,
      t
    );
    this.docs.set(result.uri, document);
    return document;
  }

  get(uri: string): DocumentController | undefined {
    return this.docs.get(uri);
  }

  all(): DocumentController[] {
    return [...this.docs.values()];
  }

  migrateIdentity(document: DocumentController, nextUri: string, t: Translate): void {
    const existing = this.docs.get(nextUri);
    if (existing && existing !== document) throw new Error(t('document.duplicateTab'));
    this.docs.delete(document.uri);
    this.docs.set(nextUri, document);
  }

  close(uri: string): void {
    this.docs.delete(uri);
  }
}

