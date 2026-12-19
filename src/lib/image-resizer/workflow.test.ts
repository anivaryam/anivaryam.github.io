import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import * as resizer from './resizer';
import { addPlacement, DEFAULT_PRESETS, getPresets } from './presets';
import {
  createResultsZip, createSettingsLink, DEFAULT_SETTINGS, getDownloadName, inspectFiles,
  readSettingsLink, resizeBatch, resolveDimensions, type ImageSource, type ResizeResult,
} from './workflow';

const file = new File(['original'], 'été Product_photo 01.PNG', { type: 'image/png' });
const source: ImageSource = { id: 'source', file, width: 400, height: 200 };
const settings = { ...DEFAULT_SETTINGS, width: 200, height: 200, lockAspect: false };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('download names', () => {
  it.each(['photo.JPG', 'photo.jpeg', 'Été — 商品_photo 01.png', 'two.dots.webp', 'no extension'])(
    'preserves the complete uploaded name %s when format is unchanged', name => {
      expect(getDownloadName({ name, type: 'image/png' }, 'image/png')).toBe(name);
    },
  );
  it.each([
    ['été_photo.PNG', 'image/jpeg', 'été_photo.jpg'],
    ['two.dots.jpg', 'image/webp', 'two.dots.webp'],
    ['no extension', 'image/png', 'no extension.png'],
    ['.hidden', 'image/png', '.hidden.png'],
  ])('changes only the extension when converting %s', (name, type, expected) => {
    expect(getDownloadName({ name, type: 'image/other' }, type)).toBe(expected);
  });
});

describe('dimensions and settings-only sharing', () => {
  it('keeps each original ratio inside a batch bounding box', () => {
    expect(resolveDimensions(source, { ...settings, lockAspect: true })).toEqual({ width: 200, height: 100 });
    expect(resolveDimensions({ width: 100, height: 400 }, { ...settings, lockAspect: true })).toEqual({ width: 50, height: 200 });
  });
  it('uses exact pixel dimensions without the ratio lock', () => {
    expect(resolveDimensions(source, settings)).toEqual({ width: 200, height: 200 });
  });
  it('calculates percentages from each original', () => {
    expect(resolveDimensions(source, { ...settings, sizing: 'percent', percent: 25 })).toEqual({ width: 100, height: 50 });
  });
  it.each([0, -1, 10001, 1.5, NaN, Infinity])('rejects invalid output width %s', width => {
    expect(() => resolveDimensions(source, { ...settings, width })).toThrow();
  });
  it('rejects excessive canvas area and excessive percentage output', () => {
    expect(() => resolveDimensions(source, { ...settings, width: 10000, height: 10000 })).toThrow(/40 megapixels/);
    expect(() => resolveDimensions({ width: 9000, height: 1000 }, { ...settings, sizing: 'percent', percent: 400 })).toThrow();
  });
  it('round-trips all public settings but strips query strings and private data', () => {
    const config = { ...settings, mode: 'fit' as const, background: 'transparent', maxKB: 200, cropX: 0, cropY: 1 };
    const link = createSettingsLink('https://example.com/tools/image-resizer?filename=private.jpg#client=private', config);
    expect(link).not.toMatch(/private|filename|client/);
    expect(readSettingsLink(new URL(link).hash)).toEqual(config);
  });
  it.each([
    '#resize=1&width=Infinity', '#resize=1&height=0', '#resize=1&maxKB=-1',
    '#resize=1&maxKB=0.5', '#resize=1&format=svg', '#resize=1&mode=wrong',
    '#resize=1&x=1.1', '#resize=1&background=url(evil)', '#resize=2',
  ])('ignores malformed or unsafe shared settings %s', hash => {
    expect(readSettingsLink(hash)).toBeNull();
  });
  it('keeps saved clients and rejects invalid placement dimensions at their owner', () => {
    localStorage.setItem('image-resizer-presets', JSON.stringify([{ id: 'mine', name: 'My client', placements: [{ id: 'hero', name: 'Hero', width: 600, height: 300 }] }]));
    expect(getPresets()[0].name).toBe('My client');
    expect(() => addPlacement(DEFAULT_PRESETS, 'default', { name: 'Bad', width: 1.5, height: 200 })).toThrow();
    localStorage.setItem('image-resizer-presets', '[null]');
    expect(getPresets()).toEqual(DEFAULT_PRESETS);
  });
});

describe('canvas geometry and bounded encoding', () => {
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const NativeFileReader = FileReader;
  beforeEach(() => {
    drawImage.mockClear();
    fillRect.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage, fillRect, clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, quality) => {
      const bytes = type === 'image/png' ? 1000 : Math.ceil(Number(quality) * 1000);
      callback(new Blob([new Uint8Array(bytes)], { type }));
    });
    vi.stubGlobal('Image', class {
      width = 400;
      height = 200;
      onload: (() => void) | null = null;
      set src(_url: string) { queueMicrotask(() => this.onload?.()); }
    });
    vi.stubGlobal('FileReader', class extends NativeFileReader {
      readAsDataURL() {
        queueMicrotask(() => this.onload?.call(this, { target: { result: 'data:image/png;base64,AAAA' } } as unknown as ProgressEvent<FileReader>));
      }
    });
  });

  it('positions the crop consistently with object-position at both extremes', async () => {
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'png', mode: 'fill', quality: 1, cropX: 0 });
    expect(drawImage.mock.calls.at(-1)?.slice(1)).toEqual([-0, 0, 400, 200]);
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'png', mode: 'fill', quality: 1, cropX: 1 });
    expect(drawImage.mock.calls.at(-1)?.slice(1)).toEqual([-200, 0, 400, 200]);
  });
  it('keeps fit centered and exact unstretched dimensions explicit', async () => {
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'png', mode: 'fit', quality: 1 });
    expect(drawImage.mock.calls.at(-1)?.slice(1)).toEqual([0, 50, 200, 100]);
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'png', mode: 'exact', quality: 1 });
    expect(drawImage.mock.calls.at(-1)?.slice(1)).toEqual([0, 0, 200, 200]);
  });
  it('paints a white base for transparent images exported as JPEG', async () => {
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'jpeg', mode: 'fill', quality: 0.85 });
    expect(fillRect).toHaveBeenCalledWith(0, 0, 200, 200);
  });
  it('finds a real output below the byte cap without changing dimensions', async () => {
    const out = await resizer.resizeImage(file, { width: 200, height: 200, format: 'jpeg', mode: 'fill', quality: 0.85, maxBytes: 500 });
    expect(out.size).toBeLessThanOrEqual(500);
    expect(out.size).toBeGreaterThan(490);
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledTimes(9);
    expect(drawImage).toHaveBeenCalledTimes(1);
  });
  it('does not re-encode unnecessarily when the first output meets the cap', async () => {
    await resizer.resizeImage(file, { width: 200, height: 200, format: 'jpeg', mode: 'fill', quality: 0.85, maxBytes: 1000 });
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledTimes(1);
  });
  it.each(['jpeg', 'png'] as const)('reports an impossible %s budget instead of returning an oversized file', async format => {
    await expect(resizer.resizeImage(file, { width: 200, height: 200, format, mode: 'fill', quality: 0.85, maxBytes: 50 })).rejects.toThrow(/limit/);
  });
  it('detects unsupported browser encoder fallbacks instead of misnaming the download', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation(callback => callback(new Blob(['png'], { type: 'image/png' })));
    await expect(resizer.resizeImage(file, { width: 200, height: 200, format: 'webp', mode: 'fill', quality: 1 })).rejects.toThrow(/cannot export WEBP/);
  });
  it('reports a file-reader failure without leaving the resize pending', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.call(this, new ProgressEvent('error') as ProgressEvent<FileReader>));
    });
    await expect(resizer.resizeImage(file, { width: 200, height: 200, format: 'png', mode: 'fill', quality: 1 })).rejects.toThrow(/Could not read/);
  });
});

describe('batch and ZIP boundaries', () => {
  beforeEach(() => {
    vi.spyOn(resizer, 'resizeImage').mockResolvedValue(new Blob(['resized'], { type: 'image/png' }));
  });
  it('preserves original names across every client placement and reports progress', async () => {
    const onProgress = vi.fn();
    const result = await resizeBatch([source], settings, { placements: DEFAULT_PRESETS[0].placements, onProgress });
    expect(result.errors).toEqual([]);
    expect(result.results).toHaveLength(4);
    expect(result.results.every(item => item.filename === file.name)).toBe(true);
    expect(onProgress).toHaveBeenLastCalledWith(4, 4);
    expect(result.results.map(item => [item.width, item.height])).toEqual([[1200, 630], [800, 500], [400, 300], [1200, 300]]);
  });
  it('continues after one file fails, without reporting that file as successful', async () => {
    vi.mocked(resizer.resizeImage).mockRejectedValueOnce(new Error('Broken image'));
    const result = await resizeBatch([source, { ...source, id: 'second' }], settings);
    expect(result.results).toHaveLength(1);
    expect(result.errors).toEqual([`${file.name}: Broken image`]);
  });
  it('checks cancellation between outputs', async () => {
    const controller = new AbortController();
    await expect(resizeBatch([source, source], settings, {
      signal: controller.signal, onProgress: () => controller.abort(),
    })).rejects.toThrow();
    expect(resizer.resizeImage).toHaveBeenCalledTimes(1);
  });
  it('rejects unbounded batches before decoding', async () => {
    await expect(resizeBatch(Array(21).fill(source), settings)).rejects.toThrow(/20 images/);
    await expect(resizeBatch(Array(20).fill(source), settings, { placements: Array(6).fill(DEFAULT_PRESETS[0].placements[0]) })).rejects.toThrow(/100 total/);
    expect(resizer.resizeImage).not.toHaveBeenCalled();
  });
  it('stops a batch before retaining more than 100 MB of output', async () => {
    const large = new Blob(['large'], { type: 'image/png' });
    Object.defineProperty(large, 'size', { value: 101 * 1024 * 1024 });
    vi.mocked(resizer.resizeImage).mockResolvedValueOnce(large);
    const result = await resizeBatch([source, source], settings);
    expect(result.results).toEqual([]);
    expect(result.errors[0]).toContain('Remaining images were not processed');
    expect(resizer.resizeImage).toHaveBeenCalledTimes(1);
  });
  it('keeps duplicate filenames in distinct ZIP folders', async () => {
    const batch = await resizeBatch([source, { ...source, id: 'second' }], settings);
    const zip = await JSZip.loadAsync(await createResultsZip(batch.results));
    const files = Object.values(zip.files).filter(item => !item.dir);
    expect(files.map(item => item.name)).toEqual([`1-200x200/${file.name}`, `2-200x200/${file.name}`]);
    expect(await files[0].async('string')).toBe('resized');
    expect(await files[1].async('string')).toBe('resized');
  });
  it('does not turn synthetic filename paths into archive entries', async () => {
    await expect(createResultsZip([{ filename: '../outside.png' } as ResizeResult])).rejects.toThrow(/safely/);
  });
  it('validates upload type and count before any image decoding', async () => {
    expect((await inspectFiles([new File(['bad'], 'bad.svg', { type: 'image/svg+xml' })])).errors[0]).toContain('PNG, JPG, or WebP');
    await expect(inspectFiles(Array(21).fill(file))).rejects.toThrow(/20 images/);
  });
});
