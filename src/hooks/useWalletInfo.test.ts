import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/wallet';
import type { WalletBasicInfo } from '../types/portfolio';
import { useWalletInfo } from './useWalletInfo';

vi.mock('../api/wallet', () => ({
  getWalletBasicInfo: vi.fn(),
  refreshWalletBasicInfo: vi.fn(),
  getWalletAssets: vi.fn(),
}));

const wallet = { id: 7, name: 'Reserva' };
const summary: WalletBasicInfo = {
  patrimonioTotal: null,
  rendaMensalEst: null,
  ativosCarteira: 1,
  distribuicao: [],
};
const assets = [{
  tipo: 'OUTROS', ticker: 'TEST3', assetName: 'Teste',
  quantity: 1, averagePrice: 10, totalCost: 10,
  currentPrice: null, marketValue: null, lastPriceUpdate: null,
}];

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useWalletInfo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.mocked(api.getWalletBasicInfo).mockResolvedValue(summary);
    vi.mocked(api.getWalletAssets).mockResolvedValue(assets);
  });
  afterEach(() => vi.useRealTimers());

  it('aguarda seleção, conserva nulos e não reinicia o polling para o mesmo ID', async () => {
    const { result, unmount } = renderHook(useWalletInfo);
    await advance(300_000);
    expect(api.getWalletBasicInfo).not.toHaveBeenCalled();
    expect(api.getWalletAssets).not.toHaveBeenCalled();
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    expect(result.current).toMatchObject({
      walletInfo: summary, walletAssets: assets, isWalletRefreshing: false,
    });
    await advance(299_999);
    act(() => result.current.activateWallet({ ...wallet }));
    expect(result.current.walletAssets).toEqual(assets);
    expect(api.getWalletBasicInfo).toHaveBeenCalledOnce();
    await advance(1);
    expect(api.getWalletBasicInfo).toHaveBeenCalledTimes(2);
    expect(api.getWalletAssets).toHaveBeenCalledTimes(2);
    const signal = vi.mocked(api.getWalletAssets).mock.calls[1][1];
    unmount();
    expect(signal?.aborted).toBe(true);
    await advance(300_000);
    expect(api.getWalletAssets).toHaveBeenCalledTimes(2);
  });

  it('invalida callbacks na troca síncrona e ignora polling entregue após abort', async () => {
    const { result } = renderHook(useWalletInfo);
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    let resolveOld!: (info: WalletBasicInfo) => void;
    vi.mocked(api.getWalletBasicInfo).mockReturnValueOnce(
      new Promise(resolve => { resolveOld = resolve; }),
    );
    vi.mocked(api.getWalletAssets).mockRejectedValueOnce(new Error('antiga'));
    await advance(300_000);
    const old = result.current;
    expect(old.isWalletRefreshing).toBe(true);
    expect(old.isCurrentWallet()).toBe(true);
    act(() => {
      old.activateWallet({ id: 12, name: 'Viagem' });
      expect(old.isCurrentWallet()).toBe(false);
      void old.refreshWalletInfo();
    });
    expect(vi.mocked(api.getWalletBasicInfo).mock.calls[1][1]?.aborted).toBe(true);
    expect(result.current.walletAssets).toBeNull();
    expect(result.current.walletInfo).toBeNull();
    vi.mocked(api.getWalletAssets).mockResolvedValueOnce([]);
    await advance(0);
    await act(async () => resolveOld({ ...summary, patrimonioTotal: 999 }));
    expect(vi.mocked(api.getWalletBasicInfo).mock.calls.map(([id]) => id)).toEqual([7, 7, 12]);
    expect(result.current).toMatchObject({
      walletInfo: summary, walletAssets: [], walletAssetsError: null, isWalletRefreshing: false,
    });
  });

  it('atualiza cada recurso independentemente, preserva o último sucesso e limpa erros', async () => {
    const { result } = renderHook(useWalletInfo);
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    const updated = { ...summary, patrimonioTotal: 70 };
    vi.mocked(api.getWalletBasicInfo).mockResolvedValueOnce(updated);
    vi.mocked(api.getWalletAssets).mockRejectedValueOnce(new Error('ativos'));
    await act(() => result.current.refreshWalletInfo());
    expect(result.current.walletInfo).toEqual(updated);
    expect(result.current.walletAssets).toEqual(assets);
    expect(result.current.walletAssetsError).toContain('ativos');
    vi.mocked(api.getWalletBasicInfo).mockRejectedValueOnce(new Error('resumo'));
    vi.mocked(api.getWalletAssets).mockResolvedValueOnce([]);
    await act(() => result.current.refreshWalletInfo());
    expect(result.current.walletInfo).toEqual(updated);
    expect(result.current.walletInfoError).toContain('dados da carteira');
    expect(result.current.walletAssetsError).toBeNull();
    expect(result.current.walletAssets).toEqual([]);
    await act(() => result.current.refreshWalletInfo());
    expect(result.current.walletInfoError).toBeNull();
    expect(result.current.walletInfo).toEqual(summary);
  });

  it('POST manual guarda duplicata síncrona, invalida polling antigo e relê fontes canônicas após parcial', async () => {
    const { result } = renderHook(useWalletInfo);
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    let deliverOld!: (info: WalletBasicInfo) => void;
    vi.mocked(api.getWalletBasicInfo).mockReturnValueOnce(new Promise(resolve => { deliverOld = resolve; }));
    await advance(300_000);
    let finishPost!: (value: Awaited<ReturnType<typeof api.refreshWalletBasicInfo>>) => void;
    vi.mocked(api.refreshWalletBasicInfo).mockReturnValueOnce(new Promise(resolve => { finishPost = resolve; }));
    let first!: Promise<void>;
    act(() => { first = result.current.synchronizePrices(); void result.current.synchronizePrices(); });
    expect(api.refreshWalletBasicInfo).toHaveBeenCalledExactlyOnceWith(7);
    expect(result.current.isSynchronizing).toBe(true);
    vi.mocked(api.getWalletBasicInfo).mockResolvedValueOnce({ ...summary, patrimonioTotal: 321 });
    await act(async () => {
      finishPost({ status: 200, response: { summary: { ...summary, patrimonioTotal: 999 }, failedTickers: ['FAIL3'] } });
      await first;
    });
    expect(result.current.walletInfo?.patrimonioTotal).toBe(321);
    expect(result.current.synchronizationMessage).toContain('parcial');
    expect(result.current.synchronizationMessage).toContain('FAIL3');
    expect(result.current.isSynchronizing).toBe(false);
    await act(async () => deliverOld({ ...summary, patrimonioTotal: 100 }));
    expect(result.current.walletInfo?.patrimonioTotal).toBe(321);
    expect(result.current.walletAssets?.[0].lastPriceUpdate).toBeNull();
  });

  it('troca durante POST não aborta mutação, nem alerta ou recarrega a nova carteira com conclusão antiga', async () => {
    const { result } = renderHook(useWalletInfo);
    await act(() => result.current.synchronizePrices());
    expect(api.refreshWalletBasicInfo).not.toHaveBeenCalled();
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    let finish!: (value: Awaited<ReturnType<typeof api.refreshWalletBasicInfo>>) => void;
    vi.mocked(api.refreshWalletBasicInfo).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    let pending!: Promise<void>;
    act(() => { pending = result.current.synchronizePrices(); });
    act(() => result.current.activateWallet({ id: 12, name: 'Viagem' }));
    await advance(0);
    const reads = vi.mocked(api.getWalletBasicInfo).mock.calls.length;
    await act(async () => {
      finish({ status: 504, response: { summary, failedTickers: ['FAIL3'] } });
      await pending;
    });
    expect(api.getWalletBasicInfo).toHaveBeenCalledTimes(reads);
    expect(result.current.synchronizationMessage).toBeNull();
    expect(result.current.isSynchronizing).toBe(false);
  });

  it.each([502, 504] as const)('falha total %s preserva cotações anteriores sem sucesso fictício', async status => {
    const { result } = renderHook(useWalletInfo);
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    vi.mocked(api.refreshWalletBasicInfo).mockResolvedValueOnce({ status, response: { summary, failedTickers: ['FAIL3'] } });
    await act(() => result.current.synchronizePrices());
    expect(result.current.synchronizationMessage).toContain('Não foi possível atualizar');
    expect(result.current.walletAssets).toEqual(assets);
    expect(result.current.walletInfo).toEqual(summary);
  });

  it('conclusão após desmontagem não inicia GET nem cancela POST já enviado', async () => {
    const { result, unmount } = renderHook(useWalletInfo);
    act(() => result.current.activateWallet(wallet));
    await advance(0);
    let finish!: (value: Awaited<ReturnType<typeof api.refreshWalletBasicInfo>>) => void;
    vi.mocked(api.refreshWalletBasicInfo).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    let pending!: Promise<void>;
    act(() => { pending = result.current.synchronizePrices(); });
    unmount();
    await act(async () => {
      finish({ status: 200, response: { summary, failedTickers: [] } });
      await pending;
    });
    expect(api.refreshWalletBasicInfo).toHaveBeenCalledExactlyOnceWith(7);
    expect(api.getWalletBasicInfo).toHaveBeenCalledOnce();
  });
});
