import type { DocumentController } from './document-controller';
export class HistoryCoordinator { constructor(private readonly document: DocumentController) {} undo(): void { this.document.undo(); } redo(): void { this.document.redo(); } }
