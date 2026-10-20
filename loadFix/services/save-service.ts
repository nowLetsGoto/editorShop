import type { SaveRequest, SaveOutcome } from '../../shared/document';
import { FileService } from './file-service';
export class SaveService { constructor(private readonly files: FileService) {} save(request: SaveRequest): Promise<SaveOutcome> { return this.files.save(request); } }
