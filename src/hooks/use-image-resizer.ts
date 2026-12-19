import { useEffect, useRef, useState } from 'react';
import {
  inspectFiles, resizeBatch, type BatchResult, type ImageSource, type ResizeSettings,
} from '@/lib/image-resizer/workflow';
import type { Placement } from '@/lib/image-resizer/presets';

export function useImageResizer(
  settings: ResizeSettings,
  placements?: Placement[],
  onImagesLoaded?: (images: ImageSource[]) => void,
) {
  const [images, setImages] = useState<ImageSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [completed, setCompleted] = useState<{ key: string; batch: BatchResult } | null>(null);
  const upload = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const key = JSON.stringify([images.map(image => image.id), settings, placements]);
  const currentKey = useRef(key);
  currentKey.current = key;

  useEffect(() => {
    operation.current?.abort();
    setProcessing(false);
    setCompleted(null);
    setNotice('');
  }, [key]);

  useEffect(() => () => {
    upload.current?.abort();
    operation.current?.abort();
  }, []);

  async function loadFiles(files: File[]) {
    upload.current?.abort();
    operation.current?.abort();
    const controller = new AbortController();
    upload.current = controller;
    setImages([]);
    setCompleted(null);
    setErrors([]);
    setNotice('');
    setLoading(true);
    try {
      const inspected = await inspectFiles(files, controller.signal);
      if (!controller.signal.aborted) {
        // Initialize the parent's size in the same React batch as the new files.
        // A later effect could otherwise invalidate an immediately started resize.
        onImagesLoaded?.(inspected.sources);
        setImages(inspected.sources);
        setErrors(inspected.errors);
      }
    } catch (error) {
      if (!controller.signal.aborted) setErrors([error instanceof Error ? error.message : 'Could not load images.']);
    } finally {
      if (upload.current === controller && !controller.signal.aborted) setLoading(false);
    }
  }

  function clear() {
    upload.current?.abort();
    operation.current?.abort();
    setImages([]);
    setCompleted(null);
    setErrors([]);
    setNotice('');
    setLoading(false);
    setProcessing(false);
  }

  function cancel() {
    operation.current?.abort();
    setProcessing(false);
    setCompleted(null);
    setNotice('Cancelled. Your original files are unchanged.');
  }

  async function process() {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    const startedKey = key;
    setProcessing(true);
    setCompleted(null);
    setErrors([]);
    setNotice('');
    setProgress({ done: 0, total: images.length * (placements?.length || 1) });
    try {
      const batch = await resizeBatch(images, settings, {
        placements, signal: controller.signal,
        onProgress: (done, total) => {
          if (!controller.signal.aborted && currentKey.current === startedKey) setProgress({ done, total });
        },
      });
      if (!controller.signal.aborted && currentKey.current === startedKey) {
        setCompleted({ key: startedKey, batch });
        setErrors(batch.errors);
        setNotice(`${batch.results.length} image${batch.results.length === 1 ? '' : 's'} ready${batch.errors.length ? `; ${batch.errors.length} failed` : ''}.`);
      }
    } catch (error) {
      if (!controller.signal.aborted && currentKey.current === startedKey) {
        setErrors([error instanceof Error ? error.message : 'Could not resize images.']);
      }
    } finally {
      if (operation.current === controller && !controller.signal.aborted) setProcessing(false);
    }
  }

  return {
    images, loading, processing, errors, notice, progress, loadFiles, clear, cancel, process,
    results: completed?.key === key ? completed.batch.results : [],
    removeImage: (id: string) => setImages(current => current.filter(image => image.id !== id)),
  };
}
