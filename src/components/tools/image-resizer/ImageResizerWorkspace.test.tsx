import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageResizerWorkspace } from './ImageResizerWorkspace';
import { getImageDimensions, resizeImage } from '@/lib/image-resizer/resizer';
import { createSettingsLink, DEFAULT_SETTINGS } from '@/lib/image-resizer/workflow';

const { toast, copy } = vi.hoisted(() => ({ toast: vi.fn(), copy: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast }));
vi.mock('@/hooks/useCopyToClipboard', () => ({ useCopyToClipboard: () => ({ copy, copied: false }) }));
vi.mock('@/lib/image-resizer/resizer', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/image-resizer/resizer')>(),
  getImageDimensions: vi.fn(),
  resizeImage: vi.fn(),
}));

const uploaded = new File(['photo'], 'Été — 商品_photo 01.PNG', { type: 'image/png' });

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/tools/image-resizer');
  let nextUrl = 0;
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => `blob:preview-${++nextUrl}`),
    revokeObjectURL: vi.fn(),
  }));
  vi.mocked(getImageDimensions).mockResolvedValue({ width: 400, height: 200 });
  vi.mocked(resizeImage).mockImplementation(async (_file, options) => new Blob(['output'], { type: `image/${options.format}` }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function upload(files = [uploaded]) {
  fireEvent.change(screen.getByLabelText('Upload images'), { target: { files } });
  await waitFor(() => expect(screen.getByLabelText('Upload images').hasAttribute('disabled')).toBe(false));
  expect(screen.getByRole('list', { name: 'Selected images' }).textContent).toContain(files[0].name);
}

async function resize() {
  fireEvent.click(screen.getByRole('button', { name: /^Resize images?$/ }));
  await screen.findByRole('region', { name: 'Resized images' });
}

describe('ImageResizerWorkspace', () => {
  it('offers custom sizes immediately and downloads the exact original Unicode filename', async () => {
    render(<ImageResizerWorkspace />);
    expect(screen.getByLabelText('Width (px)')).toBeTruthy();
    expect(screen.queryByLabelText('Client')).toBeNull();
    await upload();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '100' } });
    expect((screen.getByLabelText('Height (px)') as HTMLInputElement).value).toBe('50');
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 100, height: 50 }));
    let name = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.isConnected).toBe(true);
      name = this.download;
    });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    expect(click).toHaveBeenCalledOnce();
    expect(name).toBe(uploaded.name);
    vi.runOnlyPendingTimers();
  });

  it('changes only the extension when JPG is explicitly selected', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Output format'), { target: { value: 'jpeg' } });
    await resize();
    expect(screen.getByRole('button', { name: 'Download Été — 商品_photo 01.jpg' })).toBeTruthy();
  });

  it('invalidates all downloads when settings change after processing', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    await resize();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '200' } });
    expect(screen.queryByRole('region', { name: 'Resized images' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download image' })).toBeNull();
  });

  it('does not publish an asynchronous result after cancellation', async () => {
    let finish!: (blob: Blob) => void;
    vi.mocked(resizeImage).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Resize image' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel resizing' }));
    await act(async () => finish(new Blob(['late'], { type: 'image/png' })));
    expect(screen.queryByRole('region', { name: 'Resized images' })).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Cancelled');
  });

  it('retains saved clients and generates every existing placement', async () => {
    localStorage.setItem('image-resizer-presets', JSON.stringify([{
      id: 'mine', name: 'My existing client', placements: [
        { id: 'small', name: 'Small', width: 200, height: 100 },
        { id: 'square', name: 'Square', width: 300, height: 300 },
      ],
    }]));
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Resize for'), { target: { value: 'client' } });
    expect((screen.getByLabelText('Client') as HTMLSelectElement).selectedOptions[0].textContent).toBe('My existing client');
    fireEvent.click(screen.getByLabelText('Generate every placement for this client'));
    await resize();
    expect(resizeImage).toHaveBeenNthCalledWith(1, uploaded, expect.objectContaining({ width: 200, height: 100 }));
    expect(resizeImage).toHaveBeenNthCalledWith(2, uploaded, expect.objectContaining({ width: 300, height: 300 }));
    expect(screen.getByRole('button', { name: 'Download ZIP (2)' })).toBeTruthy();
    expect(screen.getAllByText(uploaded.name).length).toBeGreaterThanOrEqual(3);
  });

  it('uses popular sizes without creating a client', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Resize for'), { target: { value: 'preset' } });
    fireEvent.change(screen.getByLabelText('Popular size'), { target: { value: 'profile' } });
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 400, height: 400 }));
    expect(localStorage.getItem('image-resizer-presets')).toBeNull();
  });
  it('can switch from empty pixel fields to percentage sizing without a hidden validation failure', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Resize for'), { target: { value: 'percent' } });
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 200, height: 100 }));
  });
  it('previews white JPEG padding even when keeping the original format', async () => {
    render(<ImageResizerWorkspace />);
    await upload([new File(['jpeg'], 'original.JPG', { type: 'image/jpeg' })]);
    fireEvent.change(screen.getByLabelText('How to fit the image'), { target: { value: 'fit' } });
    fireEvent.click(screen.getByLabelText('Transparent padding (PNG/WebP)'));
    expect(screen.getByAltText('Crop preview').parentElement.style.background).toBe('rgb(255, 255, 255)');
  });

  it('keeps successful batch results while reporting a failed image', async () => {
    render(<ImageResizerWorkspace />);
    await upload([uploaded, new File(['broken'], 'broken.png', { type: 'image/png' })]);
    vi.mocked(resizeImage).mockRejectedValueOnce(new Error('Cannot meet this file-size limit.'));
    await resize();
    expect(screen.getByRole('alert').textContent).toContain('Cannot meet this file-size limit');
    expect(screen.getByRole('status').textContent).toContain('1 image ready; 1 failed');
  });

  it('shares settings without the image, filename, or client name', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Share settings' }));
    const link = copy.mock.calls[0][0] as string;
    expect(link).toContain('#resize=1');
    expect(link).not.toContain(encodeURIComponent(uploaded.name));
    expect(link).not.toContain('client');
  });

  it('loads shared dimensions without replacing them with the uploaded dimensions', async () => {
    window.history.replaceState({}, '', createSettingsLink(window.location.href, { ...DEFAULT_SETTINGS, width: 240, height: 120 }));
    render(<ImageResizerWorkspace />);
    await upload();
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('240');
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 240, height: 120 }));
  });

  it('disables quality for original PNG and releases every preview URL on unmount', async () => {
    const view = render(<ImageResizerWorkspace />);
    await upload();
    expect((screen.getByLabelText('Quality ceiling (85%)') as HTMLInputElement).disabled).toBe(true);
    await resize();
    const created = vi.mocked(URL.createObjectURL).mock.results.map(result => result.value);
    view.unmount();
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(call => call[0]).sort()).toEqual(created.sort());
  });
});
