import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import {
  addClient, addPlacement, deleteClient, deletePlacement, updateClientName,
  type ClientPreset,
} from '@/lib/image-resizer/presets';

export function ClientPresets({ presets, onChange, onSelect }: {
  presets: ClientPreset[];
  onChange: (presets: ClientPreset[]) => void;
  onSelect: (clientId: string, placementId?: string) => void;
}) {
  const [clientName, setClientName] = useState('');
  const [editing, setEditing] = useState('');
  const [editName, setEditName] = useState('');
  const [adding, setAdding] = useState('');
  const [name, setName] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');

  function save(change: () => ClientPreset[], select?: (next: ClientPreset[]) => void) {
    try {
      const next = change();
      onChange(next);
      select?.(next);
    } catch (error) {
      toast({ title: 'Could not save', description: error instanceof Error ? error.message : 'Please check your preset.', variant: 'destructive' });
    }
  }

  return (
    <details className="min-w-0 rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Manage client presets</summary>
      <p className="mt-3 text-sm text-muted-foreground">Saved only in this browser. Each client can have several image sizes.</p>
      <div className="mt-4 space-y-4">
        {presets.map(client => (
          <div className="space-y-3 rounded-md border p-3" key={client.id}>
            <div className="flex flex-wrap items-center gap-2">
              {editing === client.id ? (
                <>
                  <Input aria-label="Client name" className="min-w-0 max-w-full" value={editName} onChange={e => setEditName(e.target.value)} />
                  <Button size="sm" disabled={!editName.trim()} onClick={() => save(
                    () => updateClientName(presets, client.id, editName.trim()),
                    () => setEditing(''),
                  )}>Save name</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing('')}>Cancel</Button>
                </>
              ) : (
                <>
                  <span className="w-full font-medium break-all">{client.name}</span>
                  <Button size="sm" variant="outline" aria-label={`Rename ${client.name}`} onClick={() => { setEditing(client.id); setEditName(client.name); }}>Rename</Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${client.name}`} onClick={() => save(() => deleteClient(presets, client.id))}>Delete</Button>
                </>
              )}
            </div>
            {client.placements.map(placement => (
              <div className="flex flex-wrap items-center gap-2 text-sm" key={placement.id}>
                <span className="min-w-0 mr-auto break-all">{placement.name} · {placement.width} × {placement.height}</span>
                <Button size="sm" variant="ghost" aria-label={`Delete placement ${placement.name}`} onClick={() => save(() => deletePlacement(presets, client.id, placement.id))}>Remove</Button>
              </div>
            ))}
            {adding === client.id ? (
              <form className="grid min-w-0 gap-3" onSubmit={event => {
                event.preventDefault();
                save(() => addPlacement(presets, client.id, { name: name.trim(), width: Number(width), height: Number(height) }), next => {
                  onSelect(client.id, next.find(item => item.id === client.id)?.placements.at(-1)?.id);
                  setAdding(''); setName(''); setWidth(''); setHeight('');
                });
              }}>
                <div><Label htmlFor="placement-name">Placement name</Label><Input id="placement-name" value={name} required onChange={e => setName(e.target.value)} /></div>
                <div><Label htmlFor="placement-width">Width (px)</Label><Input id="placement-width" type="number" min={1} max={10000} step={1} required value={width} onChange={e => setWidth(e.target.value)} /></div>
                <div><Label htmlFor="placement-height">Height (px)</Label><Input id="placement-height" type="number" min={1} max={10000} step={1} required value={height} onChange={e => setHeight(e.target.value)} /></div>
                <Button type="submit" size="sm" disabled={!name.trim()}>Save placement</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setAdding('')}>Cancel</Button>
              </form>
            ) : <Button size="sm" variant="outline" onClick={() => { setAdding(client.id); setName(''); setWidth(''); setHeight(''); }}>Add placement</Button>}
          </div>
        ))}
        <form className="grid min-w-0 gap-2" onSubmit={event => {
          event.preventDefault();
          save(() => addClient(presets, clientName.trim()), next => {
            onSelect(next[next.length - 1].id);
            setClientName('');
          });
        }}>
          <div><Label htmlFor="new-client-name">New client name</Label><Input id="new-client-name" value={clientName} required onChange={e => setClientName(e.target.value)} /></div>
          <Button type="submit" disabled={!clientName.trim()}>Add client</Button>
        </form>
      </div>
    </details>
  );
}
