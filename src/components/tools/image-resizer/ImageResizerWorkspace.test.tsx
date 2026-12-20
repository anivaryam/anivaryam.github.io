import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageResizerWorkspace } from './ImageResizerWorkspace';
import { getImageDimensions, resizeImage } from '@/lib/image-resizer/resizer';
import { createSettingsLink, DEFAULT_SETTINGS } from '@/lib/image-resizer/workflow';
import { useIsMobile } from '@/hooks/use-mobile';

const { toast, copy, viewport } = vi.hoisted(() => ({ toast: vi.fn(), copy: vi.fn(), viewport: { mobile: false } }));
vi.mock('@/hooks/use-toast', () => ({ toast }));
vi.mock('@/hooks/useCopyToClipboard', () => ({ useCopyToClipboard: () => ({ copy, copied: false }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: vi.fn(() => viewport.mobile) }));
vi.mock('@/lib/image-resizer/resizer', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/image-resizer/resizer')>(),
  getImageDimensions: vi.fn(),
  resizeImage: vi.fn(),
}));

const uploaded = new File(['photo'], 'Été — 商品_photo 01.PNG', { type: 'image/png' });

beforeEach(() => {
  viewport.mobile = false;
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

function choose(label: string, name: string | RegExp) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' });
  fireEvent.click(screen.getByRole('option', { name }));
}

describe('ImageResizerWorkspace', () => {
  it('groups size and presets separately from framing and export, outside the image workspace', () => {
    render(<ImageResizerWorkspace />);
    const size = screen.getByRole('complementary', { name: 'Size settings' });
    const cropAndExport = screen.getByRole('complementary', { name: 'Crop and export settings' });
    const workspace = screen.getByRole('region', { name: 'Image workspace' });
    expect(size.contains(screen.getByLabelText('Width (px)'))).toBe(true);
    expect(size.contains(screen.getByLabelText('Resize for'))).toBe(true);
    expect(cropAndExport.contains(screen.getByLabelText('Output format'))).toBe(true);
    expect(within(cropAndExport).getByRole('region', { name: 'Framing' }).contains(screen.getByLabelText('How to fit the image'))).toBe(true);
    expect(within(cropAndExport).getByRole('region', { name: 'Export' }).contains(screen.getByLabelText('Maximum file size (KB)'))).toBe(true);
    expect(workspace.contains(screen.getByRole('button', { name: 'Choose images' }))).toBe(true);
    expect(workspace.contains(screen.getByRole('group', { name: 'Resize and download actions' }))).toBe(true);
    expect(workspace.contains(size)).toBe(false);
    expect(workspace.contains(cropAndExport)).toBe(false);
    expect(screen.getAllByLabelText('Width (px)')).toHaveLength(1);
    expect(useIsMobile).toHaveBeenCalledWith(1024);
  });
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
    choose('Output format', 'JPG');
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

  it('keeps the original visible beside live framing and the completed result', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    const original = screen.getByAltText('Original image');
    const source = original.getAttribute('src');
    expect(screen.getByRole('region', { name: 'Original comparison' }).contains(original)).toBe(true);
    expect(screen.getByRole('button', { name: 'Live preview', pressed: true })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Output comparison' }).contains(screen.getByAltText('Crop preview'))).toBe(true);
    await resize();
    expect(screen.getByRole('button', { name: 'Result', pressed: true })).toBeTruthy();
    expect(screen.getByAltText('Encoded result preview')).toBeTruthy();
    expect(screen.getByAltText('Original image')).toBe(original);
    fireEvent.click(screen.getByRole('button', { name: 'Live preview', pressed: false }));
    expect(screen.getByAltText('Crop preview')).toBeTruthy();
    expect(screen.getByAltText('Original image').getAttribute('src')).toBe(source);
    fireEvent.click(screen.getByRole('button', { name: 'Result', pressed: false }));
    expect(screen.getByAltText('Encoded result preview')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '200' } });
    expect(screen.getByRole('button', { name: 'Live preview', pressed: true })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Result' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByAltText('Crop preview')).toBeTruthy();
    expect(screen.getByAltText('Original image').getAttribute('src')).toBe(source);
  });

  it('keeps the original visible when invalid settings cannot produce a live preview', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '' } });
    expect(screen.getByAltText('Original image')).toBeTruthy();
    expect(screen.queryByAltText('Crop preview')).toBeNull();
    expect(screen.getByText('Enter valid settings to see the preview.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Resize image' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('disables ineffective crop sliders rather than suggesting a missing preview', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    expect((screen.getByLabelText('Horizontal crop position (50%)') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Vertical crop position (50%)') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Same ratio: no crop to move.')).toBeTruthy();
    choose('Resize for', 'Popular image sizes');
    choose('Popular size', /^Profile picture /);
    expect((screen.getByLabelText('Horizontal crop position (50%)') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Vertical crop position (50%)') as HTMLInputElement).disabled).toBe(true);
  });

  it('keeps both crop axes available when other batch images can need them', async () => {
    render(<ImageResizerWorkspace />);
    await upload([uploaded, new File(['second'], 'second.png', { type: 'image/png' })]);
    expect((screen.getByLabelText('Horizontal crop position (50%)') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Vertical crop position (50%)') as HTMLInputElement).disabled).toBe(false);
  });

  it('collapses mobile settings without discarding configuration or preset drafts', async () => {
    viewport.mobile = true;
    render(<ImageResizerWorkspace />);
    const toggle = screen.getByRole('button', { name: 'Toggle size settings' });
    const exportToggle = screen.getByRole('button', { name: 'Toggle crop and export settings' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(exportToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.click(exportToggle);
    choose('Output format', 'JPG');
    fireEvent.change(screen.getByLabelText('Maximum file size (KB)'), { target: { value: '200' } });
    fireEvent.click(exportToggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('region', { name: 'Crop and export controls' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '640' } });
    choose('Resize for', 'Saved client presets');
    fireEvent.click(screen.getByRole('button', { name: 'Manage client presets' }));
    fireEvent.change(screen.getByLabelText('New client name'), { target: { value: 'Unsaved draft' } });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Client presets' })).getByRole('button', { name: 'Close' }));
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Manage client presets' }));
    expect((screen.getByLabelText('New client name') as HTMLInputElement).value).toBe('Unsaved draft');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Client presets' })).getByRole('button', { name: 'Close' }));
    choose('Resize for', /^Quick Resize /);
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('640');
    fireEvent.click(exportToggle);
    expect(screen.getByLabelText('Output format').textContent).toBe('JPG');
    expect((screen.getByLabelText('Maximum file size (KB)') as HTMLInputElement).value).toBe('200');
  });

  it.each([
    ['Width (px)', '640', 'Toggle size settings'],
    ['Maximum file size (KB)', '200', 'Toggle crop and export settings'],
  ])('preserves %s and restores focus to its own collapsed panel at narrow widths', (label, value, toggle) => {
    const editor = render(<ImageResizerWorkspace />);
    const field = screen.getByLabelText(label) as HTMLInputElement;
    fireEvent.change(field, { target: { value } });
    field.focus();
    viewport.mobile = true;
    editor.rerender(<ImageResizerWorkspace />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: toggle }));
    fireEvent.click(screen.getByRole('button', { name: toggle }));
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
    expect(screen.getAllByLabelText(label)).toHaveLength(1);
    viewport.mobile = false;
    editor.rerender(<ImageResizerWorkspace />);
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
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
    choose('Resize for', 'Saved client presets');
    expect(screen.getByLabelText('Client').textContent).toBe('My existing client');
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
    choose('Resize for', 'Popular image sizes');
    choose('Popular size', /^Profile picture /);
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 400, height: 400 }));
    expect(localStorage.getItem('image-resizer-presets')).toBeNull();
  });
  it('can switch from empty pixel fields to percentage sizing without a hidden validation failure', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '' } });
    choose('Resize for', /^Percentage /);
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 200, height: 100 }));
  });
  it('previews white JPEG padding even when keeping the original format', async () => {
    render(<ImageResizerWorkspace />);
    await upload([new File(['jpeg'], 'original.JPG', { type: 'image/jpeg' })]);
    choose('How to fit the image', /^Fit /);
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

  it('keeps selected labels compact and exposes full sizes in accessible option names', () => {
    render(<ImageResizerWorkspace />);
    choose('Resize for', 'Popular image sizes');
    const popular = screen.getByRole('combobox', { name: 'Popular size' });
    expect(popular.parentElement.parentElement.classList.contains('min-w-0')).toBe(true);
    expect(popular.textContent).toBe('Square post / product image');
    expect(popular.getAttribute('title')).toBe('Square post / product image — 1080 × 1080 px');
    fireEvent.keyDown(popular, { key: 'Enter' });
    expect(screen.getByRole('option', { name: 'Square post / product image 1080 × 1080 px' })).toBeTruthy();
  });

  it('keeps preset forms outside the settings panels and retains drafts across close and mode changes', async () => {
    render(<ImageResizerWorkspace />);
    choose('Resize for', 'Saved client presets');
    const manager = screen.getByRole('button', { name: 'Manage client presets' });
    manager.focus();
    fireEvent.click(manager);
    const dialog = screen.getByRole('dialog', { name: 'Client presets' });
    expect(dialog.contains(screen.getByLabelText('New client name'))).toBe(true);
    expect(document.querySelector('aside form')).toBeNull();
    fireEvent.change(screen.getByLabelText('New client name'), { target: { value: 'Unsaved client draft' } });
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { items: [{ type: 'image/png', getAsFile: () => uploaded }] } });
    fireEvent(document, paste);
    expect(paste.defaultPrevented).toBe(false);
    expect(getImageDimensions).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(manager));
    choose('Resize for', /^Quick Resize /);
    choose('Resize for', 'Saved client presets');
    fireEvent.click(screen.getByRole('button', { name: 'Manage client presets' }));
    expect((screen.getByLabelText('New client name') as HTMLInputElement).value).toBe('Unsaved client draft');
  });

  it('uses a newly created dialog placement for the real processing options', async () => {
    render(<ImageResizerWorkspace />);
    await upload();
    choose('Resize for', 'Saved client presets');
    fireEvent.click(screen.getByRole('button', { name: 'Manage client presets' }));
    fireEvent.change(screen.getByLabelText('New client name'), { target: { value: 'Café 商品' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
    const dialog = screen.getByRole('dialog', { name: 'Client presets' });
    const client = within(dialog).getByText('Café 商品').closest('.resize-preset-client') as HTMLElement;
    fireEvent.click(within(client).getByRole('button', { name: 'Add placement' }));
    fireEvent.change(screen.getByLabelText('Placement name'), { target: { value: 'Product' } });
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '320' } });
    fireEvent.change(screen.getByLabelText('Height (px)'), { target: { value: '160' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save placement' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.getByLabelText('Client').textContent).toBe('Café 商品');
    expect(screen.getByLabelText('Placement').textContent).toBe('Product');
    expect(screen.getByLabelText('Placement').getAttribute('title')).toBe('Product — 320 × 160 px');
    await resize();
    expect(resizeImage).toHaveBeenCalledWith(uploaded, expect.objectContaining({ width: 320, height: 160 }));
  });

  it('keeps the manager available when saved client and placement lists are empty', () => {
    localStorage.setItem('image-resizer-presets', '[]');
    render(<ImageResizerWorkspace />);
    choose('Resize for', 'Saved client presets');
    expect((screen.getByRole('combobox', { name: 'Client' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('combobox', { name: 'Placement' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Manage client presets' }));
    expect(screen.getByRole('dialog', { name: 'Client presets' })).toBeTruthy();
  });
});

describe('responsive settings breakpoint', () => {
  it.each([undefined, 1024])('keeps the default mobile contract and supports the editor breakpoint %s', async breakpoint => {
    const { useIsMobile: useActualIsMobile } = await vi.importActual<typeof import('@/hooks/use-mobile')>('@/hooks/use-mobile');
    const change = new Map<string, () => void>();
    const remove = vi.fn();
    const matchMedia = vi.fn((query: string) => ({
      addEventListener: (_type: string, listener: () => void) => change.set(query, listener),
      removeEventListener: remove,
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    vi.stubGlobal('innerWidth', 820);
    const hook = renderHook(() => useActualIsMobile(breakpoint));
    expect(hook.result.current).toBe(breakpoint === 1024);
    const query = `(max-width: ${(breakpoint ?? 768) - 1}px)`;
    expect(matchMedia).toHaveBeenCalledWith(query);
    vi.stubGlobal('innerWidth', breakpoint ?? 768);
    act(() => change.get(query)!());
    expect(hook.result.current).toBe(false);
    vi.stubGlobal('innerWidth', (breakpoint ?? 768) - 1);
    act(() => change.get(query)!());
    expect(hook.result.current).toBe(true);
    hook.unmount();
    expect(remove).toHaveBeenCalledWith('change', change.get(query));
  });
});
