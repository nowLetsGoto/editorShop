export class EditorError extends Error { constructor(public readonly code: string, message: string, public readonly retryable = false) { super(message); this.name = 'EditorError'; } }
