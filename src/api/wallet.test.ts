import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWalletAssets,
  getWalletBasicInfo,
  getWallets,
  refreshWalletBasicInfo,
} from './wallet';

afterEach(() => vi.unstubAllGlobals());

describe('API — leituras canceláveis', () => {
  it('encaminha AbortSignal na lista, resumo, ativos e atualização', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValue({
        ok: true,
        json: async () => ({ assetPositions: [] }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const { signal } = new AbortController();
    await getWallets(signal);
    await getWalletBasicInfo(7, signal);
    await getWalletAssets(7, signal);
    await refreshWalletBasicInfo(7, signal);
    expect(fetchMock.mock.calls).toEqual([
      ['/api/wallet', { signal }],
      ['/api/wallet/infoBasica/7', { signal }],
      ['/api/wallet/7', { signal }],
      ['/api/wallet/infoBasica/7/atualizar', { signal }],
    ]);
  });

  it('carrega IDs reais em /wallet em vez da lista de nomes de /wallet/all', async () => {
    const wallets = [
      { id: 7, name: 'Wallet', assetPositions: [] },
      { id: 12, name: 'Wallet1', assetPositions: [] },
    ];
    const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url === '/api/wallet/all' ? ['Wallet', 'Wallet1'] : wallets,
    }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getWallets()).toEqual(wallets);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/wallet', {
      signal: undefined,
    });
  });

  it('normaliza tipo nulo para a classe OUTROS usada pelo resumo backend', async () => {
    const position = {
      ticker: 'ATIVO',
      assetName: 'Ativo',
      quantity: 0.125,
      averagePrice: 10,
      totalCost: 1.25,
      currentPrice: null,
      marketValue: null,
      lastPriceUpdate: null,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          assetPositions: [{ ...position, assetType: null }],
        }),
      }),
    );
    expect(await getWalletAssets(7)).toEqual([{ ...position, tipo: 'OUTROS' }]);
  });

  it('preserva todos os campos reais, inclusive zero e hora sem fuso', async () => {
    const position = {
      assetType: 'FII',
      ticker: 'REAL11',
      assetName: 'Fundo real',
      quantity: 0,
      averagePrice: 0,
      totalCost: 0,
      currentPrice: 12.34,
      marketValue: 0,
      lastPriceUpdate: '2026-11-18T09:10:11',
    };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({
          ok: true,
          json: async () => ({ assetPositions: [position] }),
        }),
    );
    const { assetType, ...fields } = position;
    expect(await getWalletAssets(12)).toEqual([{ ...fields, tipo: assetType }]);
  });

  it('404 rejeita leitura de posições sem inventar lista vazia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    );
    await expect(getWalletAssets(999)).rejects.toThrow(
      'Não foi possível carregar os ativos da carteira.',
    );
  });
});
