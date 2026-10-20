import { AccessibleDialog } from '../ui/radix-boundary';
export function RecoveryDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }): JSX.Element { return <AccessibleDialog open={open} title="发现恢复快照" onOpenChange={onOpenChange}><p>恢复内容不会自动覆盖磁盘文件。</p></AccessibleDialog>; }
