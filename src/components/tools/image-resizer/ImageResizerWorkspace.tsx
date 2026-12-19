import { useEffect, useRef, useState } from 'react';
import { Download, Upload, ShieldCheck, SlidersHorizontal, Link as LinkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { toast } from '@/hooks/use-toast';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { useImageResizer } from '@/hooks/use-image-resizer';
import { useIsMobile } from '@/hooks/use-mobile';
import { downloadImage } from '@/lib/image-extractor/extractor';
import { COMMON_PRESETS, getPresets } from '@/lib/image-resizer/presets';
import { formatFileSize, MAX_DIMENSION, mimeToFormat } from '@/lib/image-resizer/resizer';
import {
  createResultsZip, createSampleImage, createSettingsLink, DEFAULT_SETTINGS,
  MAX_FILES, MAX_OUTPUTS, readSettingsLink, resolveDimensions, type ResizeSettings,
} from '@/lib/image-resizer/workflow';
import { ClientPresets } from './ClientPresets';
import { ImagePreview } from './ImagePreview';

const selectClass = 'flex h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

export function ImageResizerWorkspace() {
  const [shared] = useState(() => readSettingsLink(window.location.hash));
  const [settings, setSettings] = useState<ResizeSettings>(() => shared ?? { ...DEFAULT_SETTINGS });
  const [autoSize, setAutoSize] = useState(!shared);
  const [targetMode, setTargetMode] = useState<'pixels' | 'percent' | 'preset' | 'client'>(shared?.sizing ?? 'pixels');
  const [presets, setPresets] = useState(getPresets);
  const [clientId, setClientId] = useState('');
  const [placementId, setPlacementId] = useState('');
  const [commonId, setCommonId] = useState(COMMON_PRESETS[0].id);
  const [allPlacements, setAllPlacements] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [savingZip, setSavingZip] = useState(false);
  const [makingDemo, setMakingDemo] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<'original' | 'preview' | 'result'>('preview');
  const isMobile = useIsMobile();
  const panelOpen = !isMobile || settingsOpen;
  const input = useRef<HTMLInputElement>(null);
  const workspaceScroll = useRef<HTMLDivElement>(null);
  const configurationContent = useRef<HTMLDivElement>(null);
  const settingsToggle = useRef<HTMLButtonElement>(null);
  const { copy, copied } = useCopyToClipboard({ successMessage: 'Settings link copied. No images or filenames are included.' });

  const client = presets.find(item => item.id === clientId) ?? presets[0];
  const placement = client?.placements.find(item => item.id === placementId) ?? client?.placements[0];
  const effectiveSettings = targetMode === 'client' && placement
    ? { ...settings, sizing: 'pixels' as const, lockAspect: false, width: placement.width, height: placement.height }
    : settings;
  const placements = targetMode === 'client'
    ? (allPlacements ? client?.placements : placement ? [placement] : undefined)
    : undefined;
  const tool = useImageResizer(effectiveSettings, placements, images => {
    showPreview();
    const first = images[0];
    if (autoSize && first) {
      const scale = Math.min(1, MAX_DIMENSION / first.width, MAX_DIMENSION / first.height);
      setSettings(current => ({ ...current, width: Math.max(1, Math.round(first.width * scale)), height: Math.max(1, Math.round(first.height * scale)) }));
    }
  });
  const { loadFiles } = tool;
  const primary = tool.images[0];
  const firstResult = tool.results[0];
  const firstResultBlob = firstResult?.blob;
  const activeView = view === 'result' && !firstResult ? 'preview' : view;
  const previewFormat = effectiveSettings.format === 'original'
    ? mimeToFormat(primary?.file.type ?? 'image/png') : effectiveSettings.format;
  const previewBackground = settings.mode === 'fit' && settings.background !== 'transparent'
    ? settings.background : previewFormat === 'jpeg' ? '#ffffff' : 'transparent';
  const busy = tool.processing || tool.loading || savingZip || makingDemo;
  const exportKey = JSON.stringify([effectiveSettings, tool.images.map(image => image.id), placements]);
  const latestExportKey = useRef(exportKey);
  latestExportKey.current = exportKey;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; latestExportKey.current = ''; };
  }, []);

  useEffect(() => {
    if (firstResultBlob) {
      setView('result');
      if (workspaceScroll.current) workspaceScroll.current.scrollTop = 0;
    }
  }, [firstResultBlob]);

  useEffect(() => {
    if (!panelOpen && configurationContent.current?.contains(document.activeElement)) {
      settingsToggle.current?.focus();
    }
  }, [panelOpen]);

  useEffect(() => {
    function applySharedSettings() {
      const next = readSettingsLink(window.location.hash);
      if (next) {
        setSettings(next);
        setTargetMode(next.sizing);
        setAutoSize(false);
      }
    }
    window.addEventListener('hashchange', applySharedSettings);
    return () => window.removeEventListener('hashchange', applySharedSettings);
  }, []);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (busy) return;
      const files = Array.from(event.clipboardData?.items ?? [])
        .filter(item => item.type.startsWith('image/'))
        .map(item => item.getAsFile()).filter((file): file is File => !!file);
      if (files.length) {
        event.preventDefault();
        void loadFiles(files);
      }
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [busy, loadFiles]);

  function showPreview() {
    setView('preview');
    if (workspaceScroll.current) workspaceScroll.current.scrollTop = 0;
  }

  function update(patch: Partial<ResizeSettings>) {
    showPreview();
    setAutoSize(false);
    setSettings(current => ({ ...current, ...patch }));
  }

  function changeDimension(side: 'width' | 'height', value: number) {
    const patch: Partial<ResizeSettings> = { [side]: value };
    if (settings.lockAspect && primary && value > 0) {
      if (side === 'width') patch.height = Math.max(1, Math.round(value * primary.height / primary.width));
      else patch.width = Math.max(1, Math.round(value * primary.width / primary.height));
    }
    update(patch);
  }

  let dimensions: { width: number; height: number } | undefined;
  let validationError = '';
  try {
    dimensions = resolveDimensions(primary ?? { width: settings.width, height: settings.height }, effectiveSettings);
    if (targetMode === 'client' && !placement) throw new Error('Add a client placement or choose Quick Resize.');
    if (!Number.isInteger(settings.maxKB) || settings.maxKB < 0 || settings.maxKB > 20480) throw new Error('Maximum file size must be a whole number from 1 to 20,480 KB, or empty.');
    if (tool.images.length * (placements?.length || 1) > MAX_OUTPUTS) throw new Error(`Choose fewer placements or images (up to ${MAX_OUTPUTS} outputs per batch).`);
  } catch (error) {
    validationError = error instanceof Error ? error.message : 'Check your dimensions.';
    dimensions = undefined;
  }
  // Cover can move only along overflowing axes. Batch controls stay available
  // because another image/placement can have the opposite aspect ratio.
  const multipleOutputs = tool.images.length > 1 || (placements?.length ?? 0) > 1;
  const cropRatioDifference = primary && dimensions
    ? primary.width * dimensions.height - primary.height * dimensions.width : 0;
  const canCropX = !!primary && !!dimensions && (multipleOutputs || cropRatioDifference > 0);
  const canCropY = !!primary && !!dimensions && (multipleOutputs || cropRatioDifference < 0);
  const shownDimensions = activeView === 'result' && firstResult ? firstResult
    : activeView === 'original' || !dimensions ? primary : dimensions;

  async function downloadZip() {
    const key = exportKey;
    setSavingZip(true);
    try {
      const blob = await createResultsZip(tool.results);
      if (mounted.current && key === latestExportKey.current) downloadImage(blob, 'resized-images.zip');
    } catch (error) {
      toast({ title: 'Could not create ZIP', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
    } finally {
      if (mounted.current) setSavingZip(false);
    }
  }

  async function tryDemo() {
    setMakingDemo(true);
    try {
      const sample = await createSampleImage();
      if (mounted.current) await loadFiles([sample]);
    } catch (error) {
      toast({ title: 'Could not load sample', description: error instanceof Error ? error.message : 'Please choose your own image.', variant: 'destructive' });
    } finally {
      if (mounted.current) setMakingDemo(false);
    }
  }

  const configuration = (
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <legend className="sr-only">Resize options</legend>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Size</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="resize-for">Resize for</Label>
              <select id="resize-for" className={selectClass} value={targetMode} onChange={event => {
                const mode = event.target.value as typeof targetMode;
                setTargetMode(mode);
                const common = COMMON_PRESETS.find(item => item.id === commonId)!;
                update(mode === 'preset'
                  ? { sizing: 'pixels', width: common.width, height: common.height, lockAspect: false }
                  : { sizing: mode === 'percent' ? 'percent' : 'pixels' });
              }}>
                <option value="pixels">Quick Resize — custom pixels</option>
                <option value="percent">Percentage of original</option>
                <option value="preset">Popular image sizes</option>
                <option value="client">Saved client presets</option>
              </select>
            </div>
            {targetMode === 'pixels' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label htmlFor="resize-width">Width (px)</Label><Input id="resize-width" type="number" min={1} max={10000} step={1} value={settings.width || ''} onChange={event => changeDimension('width', Number(event.target.value))} /></div>
                  <div className="space-y-1.5"><Label htmlFor="resize-height">Height (px)</Label><Input id="resize-height" type="number" min={1} max={10000} step={1} value={settings.height || ''} onChange={event => changeDimension('height', Number(event.target.value))} /></div>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={settings.lockAspect} onChange={event => update({ lockAspect: event.target.checked })} /> Lock aspect ratio</label>
                <p className="text-xs text-muted-foreground">With the lock on, each image keeps its proportions within this size. No cropping or distortion.</p>
              </>
            )}
            {targetMode === 'percent' && (
              <div className="space-y-1.5"><Label htmlFor="resize-percent">Scale (%)</Label><Input id="resize-percent" type="number" min={1} max={400} value={settings.percent || ''} onChange={event => update({ percent: Number(event.target.value) })} /><p className="text-xs text-muted-foreground">50% halves both dimensions of each original image.</p></div>
            )}
            {targetMode === 'preset' && (
              <div className="space-y-1.5">
                <Label htmlFor="common-size">Popular size</Label>
                <select id="common-size" className={selectClass} value={commonId} onChange={event => {
                  const common = COMMON_PRESETS.find(item => item.id === event.target.value)!;
                  setCommonId(common.id);
                  update({ width: common.width, height: common.height });
                }}>{COMMON_PRESETS.map(common => <option value={common.id} key={common.id}>{common.name} — {common.width} × {common.height}</option>)}</select>
                <p className="text-xs text-muted-foreground">Common starting sizes, not a guarantee of any platform’s current requirements.</p>
              </div>
            )}
            {targetMode === 'client' && (
              <div className="space-y-4">
                <div className="grid gap-3">
                  <div className="space-y-1.5"><Label htmlFor="resize-client">Client</Label><select id="resize-client" className={selectClass} disabled={!presets.length} value={client?.id ?? ''} onChange={event => { showPreview(); setClientId(event.target.value); setPlacementId(''); }}>
                    {!presets.length && <option value="">No clients yet</option>}
                    {presets.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
                  </select></div>
                  <div className="space-y-1.5"><Label htmlFor="resize-placement">Placement</Label><select id="resize-placement" className={selectClass} disabled={!client?.placements.length} value={placement?.id ?? ''} onChange={event => { showPreview(); setPlacementId(event.target.value); }}>
                    {!client?.placements.length && <option value="">Add a placement below</option>}
                    {client?.placements.map(item => <option value={item.id} key={item.id}>{item.name} — {item.width} × {item.height}</option>)}
                  </select></div>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={allPlacements} onChange={event => { showPreview(); setAllPlacements(event.target.checked); }} /> Generate every placement for this client</label>
                <ClientPresets presets={presets} onChange={setPresets} onSelect={(id, nextPlacement) => { setClientId(id); setPlacementId(nextPlacement ?? ''); }} />
              </div>
            )}
            {dimensions && primary && (
              <p className="text-sm text-muted-foreground">
                {primary.width === dimensions.width && primary.height === dimensions.height ? 'Already matches' : 'First image output'}: <strong className="text-foreground">{dimensions.width} × {dimensions.height} px</strong>
                {allPlacements && targetMode === 'client' ? ' · preview shows the selected placement' : ''}
              </p>
            )}
            {dimensions && primary && (dimensions.width > primary.width || dimensions.height > primary.height) && <p className="text-sm text-amber-700 dark:text-amber-400">This enlarges the image. It cannot recover detail and may look softer.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Crop &amp; export</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4">
              <div className="space-y-1.5"><Label htmlFor="resize-mode">How to fit the image</Label><select id="resize-mode" className={selectClass} value={settings.mode} onChange={event => update({ mode: event.target.value as ResizeSettings['mode'] })}>
                <option value="fill">Fill — crop to size</option><option value="fit">Fit — keep everything, add padding</option><option value="exact">Stretch — may distort</option>
              </select></div>
              <div className="space-y-1.5"><Label htmlFor="resize-format">Output format</Label><select id="resize-format" className={selectClass} value={settings.format} onChange={event => update({ format: event.target.value as ResizeSettings['format'] })}>
                <option value="original">Keep original format</option><option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option>
              </select></div>
            </div>
            {settings.mode === 'fill' && (
              <div className="grid gap-4">
                <div className="space-y-2"><Label htmlFor="crop-x">Horizontal crop position ({Math.round(settings.cropX * 100)}%)</Label><input id="crop-x" type="range" min={0} max={100} disabled={!canCropX} aria-describedby="crop-feedback" value={Math.round(settings.cropX * 100)} onChange={event => update({ cropX: Number(event.target.value) / 100 })} className="w-full accent-primary disabled:opacity-40" /></div>
                <div className="space-y-2"><Label htmlFor="crop-y">Vertical crop position ({Math.round(settings.cropY * 100)}%)</Label><input id="crop-y" type="range" min={0} max={100} disabled={!canCropY} aria-describedby="crop-feedback" value={Math.round(settings.cropY * 100)} onChange={event => update({ cropY: Number(event.target.value) / 100 })} className="w-full accent-primary disabled:opacity-40" /></div>
                <p id="crop-feedback" className="text-xs text-muted-foreground">
                  {!primary ? 'Choose an image to position its crop.'
                    : multipleOutputs ? 'Alignment applies to the whole batch. An axis may not move in the first image if only other images or sizes crop in that direction.'
                    : !canCropX && !canCropY ? 'No crop is needed at this aspect ratio. Unlock the ratio and change the dimensions, or choose a different-shaped preset.'
                    : canCropX ? 'Move left or right and watch Live preview. This image has no vertical crop.'
                    : 'Move up or down and watch Live preview. This image has no horizontal crop.'}
                </p>
              </div>
            )}
            {settings.mode === 'fit' && (
              <div className="flex flex-wrap items-center gap-3">
                <Label htmlFor="fit-background">Padding color</Label><Input id="fit-background" type="color" className="w-16" value={settings.background === 'transparent' ? '#ffffff' : settings.background} onChange={event => update({ background: event.target.value })} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={settings.background === 'transparent'} onChange={event => update({ background: event.target.checked ? 'transparent' : '#ffffff' })} /> Transparent padding (PNG/WebP)</label>
              </div>
            )}
            <div className="grid gap-4">
              <div className="space-y-2">
                <Label htmlFor="resize-quality">Quality ceiling ({settings.quality}%)</Label>
                <input id="resize-quality" type="range" min={10} max={100} step={5} value={settings.quality} disabled={settings.format === 'png' || (settings.format === 'original' && !!primary && tool.images.every(image => image.file.type === 'image/png'))} onChange={event => update({ quality: Number(event.target.value) })} className="w-full accent-primary" />
                <p className="text-xs text-muted-foreground">For JPG/WebP only. PNG is lossless; its quality cannot be lowered.</p>
              </div>
              <div className="space-y-1.5"><Label htmlFor="resize-max-kb">Maximum file size (KB, optional)</Label><Input id="resize-max-kb" type="number" min={1} max={20480} step={1} placeholder="e.g. 200" value={settings.maxKB || ''} onChange={event => update({ maxKB: Number(event.target.value) })} /><p className="text-xs text-muted-foreground">1 KB = 1,024 bytes. We lower JPG/WebP quality down to 10% if needed, never dimensions. An unattainable limit reports an error.</p></div>
            </div>
            <p className="text-xs text-muted-foreground">Downloads keep your uploaded filename, including spaces and Unicode. Converting format changes only its extension. JPG uses white for transparent pixels.</p>
          </CardContent>
        </Card>
      </fieldset>
  );

  return (
    <div className="grid items-stretch gap-4 [--image-preview-height:clamp(8rem,22dvh,20rem)] md:h-[calc(100dvh-16rem)] md:min-h-[24rem] md:grid-cols-[19rem_minmax(0,1fr)] md:[--image-preview-height:clamp(10rem,calc(100dvh_-_36rem),30rem)] xl:grid-cols-[21rem_minmax(0,1fr)]">
      <Collapsible asChild open={panelOpen} onOpenChange={setSettingsOpen}>
        <aside aria-label="Resize settings" className="flex min-h-0 min-w-0 flex-col rounded-xl border bg-card">
          <div className="flex items-center justify-between gap-2 border-b p-4">
            <h2 className="flex items-center gap-2 font-semibold"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Settings</h2>
            <CollapsibleTrigger asChild>
              <Button ref={settingsToggle} variant="outline" size="sm" className="md:hidden" aria-label="Toggle resize settings">{settingsOpen ? 'Hide settings' : 'Show settings'}</Button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent ref={configurationContent} forceMount style={{ display: panelOpen ? undefined : 'none' }} className="min-h-0 flex-1">
            <div data-lenisignore role="region" className="h-full space-y-4 overflow-y-auto overscroll-contain p-3" tabIndex={0} aria-label="Configuration controls">
              {configuration}
              <p className="text-xs text-muted-foreground">Share settings includes the size and export options only—not images, filenames, or saved client names.</p>
            </div>
          </CollapsibleContent>
        </aside>
      </Collapsible>

      <section aria-label="Image workspace" className={`flex min-h-0 min-w-0 flex-col rounded-xl border bg-card ${dragging ? 'ring-2 ring-primary' : ''}`}
        onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault(); setDragging(false);
          if (!busy) void loadFiles(Array.from(event.dataTransfer.files));
        }}>
        <div className="space-y-3 border-b p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Image workspace</h2>
            <div className="flex flex-wrap gap-2">
              <input ref={input} aria-label="Upload images" type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy}
                onChange={event => { void loadFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
              <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>Choose images</Button>
              {!primary && <Button size="sm" variant="outline" disabled={busy} onClick={() => void tryDemo()}>Try a sample image</Button>}
              {!!tool.images.length && <Button size="sm" variant="ghost" disabled={busy} onClick={tool.clear}>Clear images</Button>}
            </div>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />Images stay on your device. No uploads, signup, watermarks, or usage tracking.</p>
          {primary && <div role="group" aria-label="Preview view" className="flex flex-wrap gap-1">
            <Button size="sm" variant={activeView === 'original' ? 'secondary' : 'ghost'} aria-pressed={activeView === 'original'} onClick={() => setView('original')}>Original</Button>
            <Button size="sm" variant={activeView === 'preview' ? 'secondary' : 'ghost'} aria-pressed={activeView === 'preview'} onClick={() => setView('preview')}>Live preview</Button>
            <Button size="sm" variant={activeView === 'result' ? 'secondary' : 'ghost'} aria-pressed={activeView === 'result'} disabled={!firstResult} onClick={() => setView('result')}>Result</Button>
          </div>}
        </div>

        <div ref={workspaceScroll} data-lenisignore role="region" aria-label="Image preview and results" tabIndex={0} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          {primary && shownDimensions ? (
            <section aria-label="Resize preview" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-medium">{activeView === 'original' ? 'Original image' : activeView === 'result' ? 'Encoded result · first output' : 'Live crop preview'}</h3>
                <p className="text-xs text-muted-foreground">{shownDimensions.width} × {shownDimensions.height} px</p>
              </div>
              <ImagePreview
                blob={activeView === 'result' && firstResult ? firstResult.blob : primary.file}
                width={shownDimensions.width} height={shownDimensions.height}
                alt={activeView === 'original' || !dimensions ? 'Original image' : activeView === 'result' ? 'Encoded result preview' : 'Crop preview'}
                mode={activeView === 'preview' && dimensions ? settings.mode : 'fit'}
                cropX={settings.cropX} cropY={settings.cropY}
                background={activeView === 'preview' ? previewBackground : 'transparent'}
                maxWidth={1200} maxHeight="var(--image-preview-height)"
              />
              <p className="text-xs text-muted-foreground">{activeView === 'result' && firstResult
                ? `${firstResult.filename} · ${formatFileSize(firstResult.blob.size)} · ${firstResult.blob.type.replace('image/', '').toUpperCase()}`
                : activeView === 'original' ? primary.file.name : 'Framing updates live as you change settings. Resize to check encoded quality and file size.'}</p>
            </section>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed bg-muted/20 p-6 text-center">
              <Upload className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
              <h3 className="text-lg font-semibold">Drop images here to get started</h3>
              <p className="max-w-md text-sm text-muted-foreground">Choose images or paste from your clipboard, then watch your changes in the workspace.</p>
              <p className="text-xs text-muted-foreground">PNG, JPG, WebP · up to {MAX_FILES} files · 20 MB each · 100 MB total</p>
            </div>
          )}

          {validationError && <p className="text-sm text-destructive" role="alert">{validationError}</p>}
          {!!tool.errors.length && <ul role="alert" className="space-y-1 rounded-md border border-destructive/40 p-3 text-sm text-destructive">{tool.errors.map((error, index) => <li className="break-words" key={index}>{error}</li>)}</ul>}
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{tool.loading ? 'Reading images…' : tool.notice}</p>
          {tool.processing && <div className="space-y-1"><progress className="w-full" aria-label="Resize progress" value={tool.progress.done} max={tool.progress.total || 1} /><p className="text-sm text-muted-foreground">{tool.progress.done} of {tool.progress.total} images processed</p></div>}

          {!!tool.images.length && (
            <ul aria-label="Selected images" className="max-h-28 space-y-2 overflow-y-auto">
              {tool.images.map(image => (
                <li className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm" key={image.id}>
                  <div className="min-w-0 flex-1"><p className="break-all font-medium">{image.file.name}</p><p className="text-xs text-muted-foreground">{image.width} × {image.height} px · {formatFileSize(image.file.size)}</p></div>
                  <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${image.file.name}`} onClick={() => tool.removeImage(image.id)}>Remove</Button>
                </li>
              ))}
            </ul>
          )}

          {!!tool.results.length && (
            <section aria-label="Resized images" className="space-y-4">
              <h2 className="text-lg font-semibold">Your resized images</h2>
              {tool.results.length > 1 && <p className="text-sm text-muted-foreground">ZIP files use separate numbered size folders so duplicate names and client placements never overwrite each other. Filenames inside stay unchanged.</p>}
              <div className="grid gap-4 lg:grid-cols-2">
                {tool.results.map(result => {
                  const saved = Math.round((1 - result.blob.size / Math.max(1, result.source.file.size)) * 100);
                  return <Card key={result.id} className="min-w-0">
                    <CardHeader className="pb-3"><CardTitle className="break-all text-base">{result.filename}</CardTitle>{result.placement && <p className="text-sm text-muted-foreground">{result.placement.name}</p>}</CardHeader>
                    <CardContent className="space-y-3">
                      <ImagePreview blob={result.blob} width={result.width} height={result.height} alt={`Resized ${result.filename}`} />
                      <p className="text-sm">{result.source.width} × {result.source.height} → <strong>{result.width} × {result.height} px</strong></p>
                      <p className="text-sm text-muted-foreground">{formatFileSize(result.source.file.size)} → {formatFileSize(result.blob.size)} · {saved >= 0 ? `${saved}% smaller` : `${-saved}% larger`} · {result.blob.type.replace('image/', '').toUpperCase()}</p>
                      <Button variant="outline" className="w-full" disabled={busy} aria-label={`Download ${result.filename}${result.placement ? ` (${result.placement.name})` : ''}`} onClick={() => downloadImage(result.blob, result.filename)}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Download</Button>
                    </CardContent>
                  </Card>;
                })}
              </div>
            </section>
          )}
        </div>

      <div aria-label="Resize and download actions" role="group" className="sticky bottom-0 z-20 flex flex-wrap gap-2 border-t bg-card/95 p-3 backdrop-blur md:static">
        <Button className="flex-1 sm:flex-none" disabled={busy || !primary || !!validationError} onClick={() => { setSettingsOpen(false); void tool.process(); }}>{tool.processing ? 'Resizing…' : multipleOutputs ? 'Resize images' : 'Resize image'}</Button>
        {tool.processing && <Button variant="outline" onClick={tool.cancel}>Cancel resizing</Button>}
        {tool.results.length === 1 && <Button className="flex-1 sm:flex-none" disabled={busy} onClick={() => downloadImage(tool.results[0].blob, tool.results[0].filename)}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Download image</Button>}
        {tool.results.length > 1 && <Button className="flex-1 sm:flex-none" disabled={busy} onClick={() => void downloadZip()}><Download className="mr-2 h-4 w-4" aria-hidden="true" />{savingZip ? 'Creating ZIP…' : `Download ZIP (${tool.results.length})`}</Button>}
        <Button variant="outline" disabled={busy || !!validationError} onClick={() => {
          try { void copy(createSettingsLink(window.location.href, effectiveSettings)); }
          catch (error) { toast({ title: 'Could not share settings', description: error instanceof Error ? error.message : 'Check your settings.', variant: 'destructive' }); }
        }}><LinkIcon className="mr-2 h-4 w-4" aria-hidden="true" />{copied ? 'Link copied' : 'Share settings'}</Button>
      </div>
      </section>
    </div>
  );
}
