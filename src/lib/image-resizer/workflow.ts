import {
  canvasToBlob, getImageDimensions, MAX_PIXELS, mimeToFormat, resizeImage, validateDimensions,
  type OutputFormat, type ResizeMode,
} from './resizer';
import type { Placement } from './presets';

export const MAX_FILES = 20;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const MAX_OUTPUTS = 100;
export const SUPPORTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface ImageSource {
  id: string;
  file: File;
  width: number;
  height: number;
}

export interface ResizeSettings {
  width: number;
  height: number;
  percent: number;
  sizing: 'pixels' | 'percent';
  lockAspect: boolean;
  mode: ResizeMode;
  format: OutputFormat | 'original';
  quality: number;
  maxKB: number;
  cropX: number;
  cropY: number;
  background: string;
}

export const DEFAULT_SETTINGS: ResizeSettings = {
  width: 1200, height: 800, percent: 50, sizing: 'pixels', lockAspect: true,
  mode: 'fill', format: 'original', quality: 85, maxKB: 0,
  cropX: 0.5, cropY: 0.5, background: '#ffffff',
};

export function resolveDimensions(source: { width: number; height: number }, settings: ResizeSettings) {
  let { width, height } = settings;
  if (settings.sizing === 'percent') {
    if (!Number.isFinite(settings.percent) || settings.percent < 1 || settings.percent > 400) {
      throw new Error('Choose a percentage from 1 to 400.');
    }
    width = Math.max(1, Math.round(source.width * settings.percent / 100));
    height = Math.max(1, Math.round(source.height * settings.percent / 100));
  } else {
    validateDimensions(width, height);
    if (settings.lockAspect) {
      const scale = Math.min(width / source.width, height / source.height);
      width = Math.max(1, Math.round(source.width * scale));
      height = Math.max(1, Math.round(source.height * scale));
    }
  }
  validateDimensions(width, height);
  return { width, height };
}

export function getDownloadName(file: Pick<File, 'name' | 'type'>, outputType: string): string {
  if (file.type === outputType) return file.name;
  const extension = mimeToFormat(outputType) === 'jpeg' ? 'jpg' : mimeToFormat(outputType);
  const dot = file.name.lastIndexOf('.');
  return `${dot > 0 ? file.name.slice(0, dot) : file.name}.${extension}`;
}

function validSettings(settings: ResizeSettings): boolean {
  try {
    if (settings.sizing === 'pixels') validateDimensions(settings.width, settings.height);
    else if (!Number.isFinite(settings.width) || !Number.isFinite(settings.height)) return false;
    return ['pixels', 'percent'].includes(settings.sizing) &&
      typeof settings.lockAspect === 'boolean' &&
      ['fill', 'fit', 'exact'].includes(settings.mode) &&
      ['original', 'jpeg', 'png', 'webp'].includes(settings.format) &&
      Number.isFinite(settings.percent) && settings.percent >= 1 && settings.percent <= 400 &&
      Number.isFinite(settings.quality) && settings.quality >= 10 && settings.quality <= 100 &&
      Number.isInteger(settings.maxKB) && settings.maxKB >= 0 && settings.maxKB <= 20480 &&
      Number.isFinite(settings.cropX) && settings.cropX >= 0 && settings.cropX <= 1 &&
      Number.isFinite(settings.cropY) && settings.cropY >= 0 && settings.cropY <= 1 &&
      /^(#[0-9a-f]{6}|transparent)$/i.test(settings.background);
  } catch {
    return false;
  }
}

export function createSettingsLink(href: string, settings: ResizeSettings): string {
  if (!validSettings(settings)) throw new Error('Enter valid settings before sharing.');
  const url = new URL(href);
  url.search = '';
  // An explicit allow-list: never serialize client names, filenames, or images.
  url.hash = new URLSearchParams({
    resize: '1', width: String(settings.width), height: String(settings.height),
    sizing: settings.sizing, percent: String(settings.percent), lock: settings.lockAspect ? '1' : '0',
    mode: settings.mode, format: settings.format, quality: String(settings.quality),
    maxKB: String(settings.maxKB), x: String(settings.cropX), y: String(settings.cropY),
    background: settings.background,
  }).toString();
  return url.href;
}

export function readSettingsLink(hash: string): ResizeSettings | null {
  if (hash.length > 2000) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('resize') !== '1') return null;
  const settings: ResizeSettings = {
    width: Number(params.get('width') ?? DEFAULT_SETTINGS.width),
    height: Number(params.get('height') ?? DEFAULT_SETTINGS.height),
    sizing: (params.get('sizing') ?? DEFAULT_SETTINGS.sizing) as ResizeSettings['sizing'],
    percent: Number(params.get('percent') ?? DEFAULT_SETTINGS.percent),
    lockAspect: params.has('lock') ? params.get('lock') === '1' : DEFAULT_SETTINGS.lockAspect,
    mode: (params.get('mode') ?? DEFAULT_SETTINGS.mode) as ResizeMode,
    format: (params.get('format') ?? DEFAULT_SETTINGS.format) as ResizeSettings['format'],
    quality: Number(params.get('quality') ?? DEFAULT_SETTINGS.quality),
    maxKB: Number(params.get('maxKB') ?? DEFAULT_SETTINGS.maxKB),
    cropX: Number(params.get('x') ?? DEFAULT_SETTINGS.cropX),
    cropY: Number(params.get('y') ?? DEFAULT_SETTINGS.cropY),
    background: params.get('background') ?? DEFAULT_SETTINGS.background,
  };
  return validSettings(settings) ? settings : null;
}

export interface ResizeResult {
  id: string;
  source: ImageSource;
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  placement?: Placement;
}

export interface BatchResult {
  results: ResizeResult[];
  errors: string[];
}

export async function resizeBatch(
  sources: ImageSource[],
  settings: ResizeSettings,
  options: {
    placements?: Placement[];
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<BatchResult> {
  if (!validSettings(settings)) throw new Error('Please check your resize settings.');
  const placements = options.placements?.length ? options.placements : [undefined];
  const total = sources.length * placements.length;
  if (!sources.length || sources.length > MAX_FILES || total > MAX_OUTPUTS) {
    throw new Error(`Choose up to ${MAX_FILES} images and ${MAX_OUTPUTS} total outputs.`);
  }
  if (sources.reduce((sum, source) => sum + source.file.size, 0) > MAX_TOTAL_BYTES) {
    throw new Error('Please keep the total upload below 100 MB.');
  }
  const results: ResizeResult[] = [];
  const errors: string[] = [];
  let outputBytes = 0;
  let done = 0;
  // Sequential processing avoids decoding an entire batch at once.
  for (const source of sources) {
    for (const placement of placements) {
      options.signal?.throwIfAborted();
      try {
        const dimensions = placement
          ? { width: placement.width, height: placement.height }
          : resolveDimensions(source, settings);
        const blob = await resizeImage(source.file, {
          ...dimensions, mode: settings.mode,
          format: settings.format === 'original' ? mimeToFormat(source.file.type) : settings.format,
          quality: settings.quality / 100,
          cropX: settings.cropX, cropY: settings.cropY, fitBackground: settings.background,
          maxBytes: settings.maxKB ? Math.floor(settings.maxKB * 1024) : undefined,
        });
        options.signal?.throwIfAborted();
        outputBytes += blob.size;
        if (outputBytes > MAX_TOTAL_BYTES) {
          errors.push('Batch outputs exceed 100 MB. Remaining images were not processed; use smaller dimensions or fewer images.');
          return { results, errors };
        }
        results.push({
          id: `${source.id}-${done}`, source, blob, ...dimensions, placement,
          filename: getDownloadName(source.file, blob.type),
        });
      } catch (error) {
        options.signal?.throwIfAborted();
        errors.push(`${source.file.name}${placement ? ` (${placement.name})` : ''}: ${error instanceof Error ? error.message : 'Resize failed.'}`);
      }
      options.onProgress?.(++done, total);
    }
  }
  return { results, errors };
}

export async function createResultsZip(results: ResizeResult[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const [index, result] of results.entries()) {
    // Isolated folders preserve exact names, including duplicates and conversions.
    // A File.name is normally a basename; reject synthetic path names at this boundary.
    if (!result.filename || result.filename.includes('/') || result.filename.includes('\\') ||
        Array.from(result.filename).some(character => character.charCodeAt(0) < 32) ||
        result.filename === '.' || result.filename === '..') {
      throw new Error('A filename cannot be safely included in the ZIP. Download it individually instead.');
    }
    zip.file(`${index + 1}-${result.width}x${result.height}/${result.filename}`, result.blob);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function inspectFiles(files: File[], signal?: AbortSignal): Promise<{ sources: ImageSource[]; errors: string[] }> {
  const sources: ImageSource[] = [];
  const errors: string[] = [];
  if (files.length > MAX_FILES || files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
    throw new Error('Choose up to 20 images, totaling no more than 100 MB.');
  }
  for (const file of files) {
    signal?.throwIfAborted();
    try {
      if (!SUPPORTED_TYPES.includes(file.type)) throw new Error('Choose a PNG, JPG, or WebP image.');
      if (file.size > 20 * 1024 * 1024) throw new Error('Each image must be no larger than 20 MB.');
      const dimensions = await getImageDimensions(file);
      if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > MAX_PIXELS) {
        throw new Error('Image exceeds 40 megapixels or has invalid dimensions.');
      }
      signal?.throwIfAborted();
      sources.push({ id: crypto.randomUUID(), file, ...dimensions });
    } catch (error) {
      signal?.throwIfAborted();
      errors.push(`${file.name}: ${error instanceof Error ? error.message : 'Could not read image.'}`);
    }
  }
  return { sources, errors };
}

export async function createSampleImage(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser does not support image previews.');
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(600, 0, 600, 800);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('Your next great image', 100, 400);
  ctx.font = '32px sans-serif';
  ctx.fillText('Try a size, move the crop, then download.', 100, 470);
  return new File([await canvasToBlob(canvas, 'png', 1)], 'Sample image.png', { type: 'image/png' });
}
