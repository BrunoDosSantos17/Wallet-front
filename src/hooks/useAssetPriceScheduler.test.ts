import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/wallet';
import { useAssetPriceScheduler } from './useAssetPriceScheduler';

vi.mock('../api/wallet', () => ({ getAssetPriceScheduler: vi.fn(), setAssetPriceScheduler: vi.fn() }));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getAssetPriceScheduler).mockResolvedValue({ enabled: false });
  vi.mocked(api.setAssetPriceScheduler).mockResolvedValue('ativada');
});
describe('agendador global', () => {
  it('não assume true, guarda duplicatas no mesmo tick e confirma por GET, não pelo texto', async () => {
    const initial = deferred<{ enabled: boolean }>();
    vi.mocked(api.getAssetPriceScheduler).mockReturnValueOnce(initial.promise);
    const { result } = renderHook(useAssetPriceScheduler);
    expect(result.current.enabled).toBeNull();
    expect(result.current.loading).toBe(true);
    await act(() => result.current.toggle());
    expect(api.setAssetPriceScheduler).not.toHaveBeenCalled();
    await act(async () => initial.resolve({ enabled: false }));
    const command = deferred<string>();
    vi.mocked(api.setAssetPriceScheduler).mockReturnValueOnce(command.promise);
    let first!: Promise<void>;
    act(() => {
      first = result.current.toggle();
      void result.current.toggle();
      result.current.retry();
    });
    expect(api.setAssetPriceScheduler).toHaveBeenCalledExactlyOnceWith('ATIVAR');
    expect(result.current.updating).toBe(true);
    await act(async () => { command.resolve('ativada'); await first; });
    expect(result.current.enabled).toBe(false); // Server canonical false despite acknowledgment.
    expect(api.getAssetPriceScheduler).toHaveBeenCalledTimes(2);
    expect(result.current.updating).toBe(false);
  });

  it('erro inicial permite retry; comando falho reconcilia uma vez sem reenviar', async () => {
    vi.mocked(api.getAssetPriceScheduler).mockRejectedValueOnce(new Error('network'));
    const { result } = renderHook(useAssetPriceScheduler);
    await waitFor(() => expect(result.current.error).toContain('consultar'));
    expect(result.current.enabled).toBeNull();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.enabled).toBe(false));
    vi.mocked(api.setAssetPriceScheduler).mockRejectedValueOnce(new Error('timeout'));
    vi.mocked(api.getAssetPriceScheduler).mockResolvedValueOnce({ enabled: true });
    await act(() => result.current.toggle());
    expect(result.current.enabled).toBe(true);
    expect(result.current.error).toContain('confirmar o comando');
    expect(api.setAssetPriceScheduler).toHaveBeenCalledOnce();
    await act(() => result.current.toggle());
    expect(api.setAssetPriceScheduler).toHaveBeenCalledOnce();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it('erro de reconciliação mantém último estado conhecido sem afirmar confirmação', async () => {
    const { result } = renderHook(useAssetPriceScheduler);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getAssetPriceScheduler).mockRejectedValueOnce(new Error('network'));
    await act(() => result.current.toggle());
    expect(result.current.enabled).toBe(false);
    expect(result.current.error).toContain('não confirmado');
  });

  it('não aplica leitura tardia após desmontagem', async () => {
    const initial = deferred<{ enabled: boolean }>();
    vi.mocked(api.getAssetPriceScheduler).mockReturnValueOnce(initial.promise);
    const { unmount } = renderHook(useAssetPriceScheduler);
    const signal = vi.mocked(api.getAssetPriceScheduler).mock.calls[0][0];
    unmount();
    await act(async () => initial.resolve({ enabled: true }));
    expect(signal?.aborted).toBe(true);
  });
});
