import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export function SettingsPanel({ label, title, open, onOpenChange, className, children }: {
  label: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className: string;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open && content.current?.contains(document.activeElement)) toggle.current?.focus();
  }, [open]);

  return (
    <Collapsible asChild open={open} onOpenChange={onOpenChange}>
      <aside aria-label={`${label} settings`} className={`flex min-h-0 min-w-0 flex-col rounded-xl border bg-card ${className}`}>
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
          <h2 className="min-w-0 text-sm font-semibold">{title}</h2>
          <CollapsibleTrigger asChild>
            <Button ref={toggle} variant="ghost" size="icon" className="h-8 w-8 shrink-0 lg:hidden" aria-label={`Toggle ${label.toLowerCase()} settings`}>
              <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent ref={content} forceMount style={{ display: open ? undefined : 'none' }} className="min-h-0 flex-1">
          <div data-lenisignore role="region" aria-label={`${label} controls`} tabIndex={0} className="h-full max-h-[45dvh] overflow-y-auto overscroll-contain p-3 lg:max-h-none">
            {children}
          </div>
        </CollapsibleContent>
      </aside>
    </Collapsible>
  );
}
