import { cn } from '@/lib/cn';
import { Loader2 } from 'lucide-react';

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <Loader2 size={size} className={cn('animate-spin text-[var(--text-secondary)]', className)} />
  );
}
