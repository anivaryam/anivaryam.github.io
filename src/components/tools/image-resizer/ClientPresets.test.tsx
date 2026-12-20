import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPresets } from '@/lib/image-resizer/presets';
import { ClientPresets } from './ClientPresets';
import { Dialog } from '@/components/ui/dialog';

const { toast, select } = vi.hoisted(() => ({ toast: vi.fn(), select: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast }));

function Editor() {
  const [presets, setPresets] = useState(getPresets);
  return <Dialog defaultOpen><ClientPresets presets={presets} onChange={setPresets} onSelect={select} /></Dialog>;
}

beforeEach(() => { localStorage.clear(); render(<Editor />); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('existing client editor compatibility', () => {
  it('adds a client without rewriting its name or removing the defaults', () => {
    fireEvent.change(screen.getByLabelText('New client name'), { target: { value: 'Café 商品' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
    expect(getPresets().map(client => client.name)).toEqual(['Default', 'Café 商品']);
    expect(select).toHaveBeenCalledWith(getPresets()[1].id);
  });
  it('adds a placement and preserves all existing placements', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add placement' }));
    fireEvent.change(screen.getByLabelText('Placement name'), { target: { value: 'Product' } });
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '640' } });
    fireEvent.change(screen.getByLabelText('Height (px)'), { target: { value: '320' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save placement' }));
    expect(getPresets()[0].placements).toHaveLength(5);
    expect(getPresets()[0].placements.at(-1)).toMatchObject({ name: 'Product', width: 640, height: 320 });
    expect(select).toHaveBeenCalledWith('default', getPresets()[0].placements.at(-1).id);
  });
  it('keeps existing presets intact when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    fireEvent.change(screen.getByLabelText('New client name'), { target: { value: 'Not saved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
    expect(screen.queryByText('Not saved', { selector: 'span' })).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save', variant: 'destructive' }));
  });
  it('renames and removes only the requested entries', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Rename Default' }));
    fireEvent.change(screen.getByLabelText('Client name'), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(getPresets()[0].name).toBe('Renamed');
    fireEvent.click(screen.getByRole('button', { name: 'Remove placement Thumbnail' }));
    expect(getPresets()[0].placements.map(placement => placement.name)).toEqual(['Blog Hero / Featured', 'Inline Image', 'vCTA']);
  });
});
