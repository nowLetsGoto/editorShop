import type { OpenResult } from '../../shared/document';
import { DocumentController } from './document-controller';
export class DocumentRegistry {
  private readonly docs = new Map<string, DocumentController>();

  open(result: OpenResult): DocumentController {
    const existing = this.docs.get(result.uri);
    if (existing) return existing;
    const document = new DocumentController(
      result.id,
      result.uri,
      result.text,
      result.meta,
      result.disk,
      result.mode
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

  migrateIdentity(document: DocumentController, nextUri: string): void {
    const existing = this.docs.get(nextUri);
    if (existing && existing !== document) throw new Error('目标文件已在另一个标签中打开');
    this.docs.delete(document.uri);
    this.docs.set(nextUri, document);
  }

  close(uri: string): void {
    this.docs.delete(uri);
  }
}

