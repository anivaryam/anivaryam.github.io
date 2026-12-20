import { useEffect, useState } from 'react';
import { suppressOthers } from '@radix-ui/utils/aria-hidden';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface ResizeOption {
  value: string;
  label: string;
  detail?: string;
}

/** Keep narrow triggers compact while exposing full names and sizes in the menu. */
export function ResizeSelect({ id, label, value, options, onValueChange, disabled, placeholder }: {
  id: string;
  label: string;
  value: string;
  options: readonly ResizeOption[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!content) return;
    // This locked Select version uses legacy aria-hidden. Keep inert ownership
    // independent of its counters so closing a menu restores the background.
    return suppressOthers(new Set([content]), content.ownerDocument.body);
  }, [content]);
  const selected = options.find(option => option.value === value);

  return <div className="min-w-0 space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger id={id} className="resize-select" title={selected && [selected.label, selected.detail].filter(Boolean).join(' — ')}>
        <SelectValue placeholder={placeholder}>{selected?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent ref={setContent} className="resize-select-menu" collisionPadding={12}>
        {options.map(option => <SelectItem key={option.value} value={option.value} textValue={option.label}>
          <span className="resize-select-option">
            <span>{option.label}</span>
            {option.detail && <>{' '}<span className="resize-select-detail">{option.detail}</span></>}
          </span>
        </SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}
