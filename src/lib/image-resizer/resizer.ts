export type ResizeMode = 'exact' | 'fit' | 'fill';
export type OutputFormat = 'jpeg' | 'png' | 'webp';

export const MAX_DIMENSION = 10000;
export const MAX_PIXELS = 40_000_000;

export function validateDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION ||
      width * height > MAX_PIXELS) {
    throw new Error('Use whole-number dimensions from 1 to 10,000 px, up to 40 megapixels.');
  }
}

export interface ResizeOptions {
  width: number;
  height: number;
  mode: ResizeMode;
  format: OutputFormat;
  quality: number; // 0–1
  fitBackground?: string; // CSS color for letterbox padding, default white
  cropX?: number; // 0–1 alignment within the available crop
  cropY?: number;
  maxBytes?: number;
}

export async function resizeImage(file: File, options: ResizeOptions): Promise<Blob> {
  const {
    width, height, mode, format, quality, fitBackground = '#ffffff',
    cropX = 0.5, cropY = 0.5, maxBytes,
  } = options;
  validateDimensions(width, height);
  if (!['exact', 'fit', 'fill'].includes(mode) || !['jpeg', 'png', 'webp'].includes(format) ||
      !Number.isFinite(quality) || quality < 0.1 || quality > 1 ||
      !Number.isFinite(cropX) || cropX < 0 || cropX > 1 ||
      !Number.isFinite(cropY) || cropY < 0 || cropY > 1 ||
      (maxBytes !== undefined && (!Number.isSafeInteger(maxBytes) || maxBytes < 1))) {
    throw new Error('Invalid resize settings.');
  }

  const img = await loadImage(file);
  if (!img.width || !img.height || img.width * img.height > MAX_PIXELS) {
    throw new Error('This image exceeds the 40 megapixel processing limit.');
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  canvas.width = width;
  canvas.height = height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, width, height);
  // JPEG cannot retain transparency. Paint white instead of browser-default black.
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  if (mode === 'exact') {
    ctx.drawImage(img, 0, 0, width, height);
  } else if (mode === 'fit') {
    const scale = Math.min(width / img.width, height / img.height);
    const scaledW = Math.round(img.width * scale);
    const scaledH = Math.round(img.height * scale);
    const offsetX = Math.round((width - scaledW) / 2);
    const offsetY = Math.round((height - scaledH) / 2);
    ctx.fillStyle = fitBackground;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, offsetX, offsetY, scaledW, scaledH);
  } else {
    // Alignment matches CSS object-position in the live preview.
    const scale = Math.max(width / img.width, height / img.height);
    const scaledW = Math.round(img.width * scale);
    const scaledH = Math.round(img.height * scale);
    const offsetX = Math.round((width - scaledW) * cropX);
    const offsetY = Math.round((height - scaledH) * cropY);
    ctx.drawImage(img, offsetX, offsetY, scaledW, scaledH);
  }

  const best = await canvasToBlob(canvas, format, quality);
  if (!maxBytes || best.size <= maxBytes) return best;
  if (format === 'png') {
    throw new Error('PNG cannot meet this file-size limit. Choose JPG/WebP or smaller dimensions.');
  }
  let low = 0.1;
  let high = quality;
  let result = await canvasToBlob(canvas, format, low);
  if (result.size > maxBytes) {
    throw new Error('Cannot meet this file-size limit at 10% quality and these dimensions. Use smaller dimensions or a larger KB limit.');
  }
  // Keep dimensions fixed; choose the best tested quality that actually fits.
  for (let i = 0; i < 7; i++) {
    const mid = (low + high) / 2;
    const candidate = await canvasToBlob(canvas, format, mid);
    if (candidate.size <= maxBytes) {
      low = mid;
      result = candidate;
    } else {
      high = mid;
    }
  }
  return result;
}

export function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.width, height: img.height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}

export function mimeToFormat(mime: string): OutputFormat {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpeg';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.type === `image/${format}`) resolve(blob);
        else if (blob) reject(new Error(`This browser cannot export ${format.toUpperCase()}. Choose another format.`));
        else reject(new Error('Failed to create blob'));
      },
      `image/${format}`,
      format === 'png' ? undefined : quality
    );
  });
}
