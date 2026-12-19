import { useEffect, useState } from 'react';
import type { ResizeMode } from '@/lib/image-resizer/resizer';

export function ImagePreview({
  blob, width, height, alt, mode = 'fit', cropX = 0.5, cropY = 0.5, background = '#ffffff',
  maxWidth = 480, maxHeight = 300,
}: {
  blob: Blob; width: number; height: number; alt: string; mode?: ResizeMode;
  cropX?: number; cropY?: number; background?: string;
  maxWidth?: number; maxHeight?: number | string;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return (
    <div className="flex justify-center overflow-hidden rounded-md border bg-muted/30 p-2">
      <div style={{
        width: '100%', maxWidth: typeof maxHeight === 'number'
          ? Math.min(maxWidth, maxHeight * width / height)
          : `min(${maxWidth}px, calc(${maxHeight} * ${width / height}))`,
        aspectRatio: `${width}/${height}`, background,
      }}>
        {url && <img src={url} alt={alt} loading="lazy" className="h-full w-full" style={{
          objectFit: mode === 'fill' ? 'cover' : mode === 'exact' ? 'fill' : 'contain',
          objectPosition: mode === 'fill' ? `${cropX * 100}% ${cropY * 100}%` : 'center',
        }} />}
      </div>
    </div>
  );
}
