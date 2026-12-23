import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAssetPriceScheduler, refreshWalletBasicInfo, setAssetPriceScheduler } from './wallet';
import { AssetPriceSchedulerAction } from '../types/scheduler';

const summary = { patrimonioTotal: 7, rendaMensalEst: 0, ativosCarteira: 1, distribuicao: [], avisos: [] };
afterEach(() => vi.unstubAllGlobals());

describe('S1 — API de sincronização', () => {
  it('consulta false sem cache e comando sem body lê confirmação textual', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ enabled: false })))
      .mockResolvedValueOnce(new Response('Atualização automática de preços ativada'));
    vi.stubGlobal('fetch', fetch);
    expect(await getAssetPriceScheduler()).toEqual({ enabled: false });
    expect(await setAssetPriceScheduler(AssetPriceSchedulerAction.Activate)).toContain('ativada');
    expect(fetch.mock.calls).toEqual([
      ['/api/wallet/scheduler/asset-price', { signal: undefined, cache: 'no-store' }],
      ['/api/wallet/scheduler/asset-price/ATIVAR', { method: 'POST' }],
    ]);
  });

  it.each([null, {}, { enabled: 'true' }, { enabled: 0 }])('rejeita estado inválido %j', async body => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
    await expect(getAssetPriceScheduler()).rejects.toThrow('inválido');
  });

  it.each([200, 502, 504] as const)('lê envelope HTTP %s sem descartar falhas', async status => {
    const body = { summary, failedTickers: ['FAIL3'] };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetch);
    expect(await refreshWalletBasicInfo(7)).toEqual({ status, response: body });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/wallet/7/price-refresh', { method: 'POST' });
  });

  it.each([
    {}, { summary, failedTickers: ['X', 'X'] }, { summary, failedTickers: [1] },
    { summary: { ...summary, patrimonioTotal: '7' }, failedTickers: [] },
    { summary: { ...summary, distribuicao: [null] }, failedTickers: [] },
    { summary: { ...summary, avisos: null }, failedTickers: [] },
    { summary: { ...summary, ativosCarteira: -1 }, failedTickers: [] },
  ])('não declara sucesso para envelope inválido %j', async body => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
    await expect(refreshWalletBasicInfo(7)).rejects.toThrow('inválida');
  });

  it('aceita sem elegíveis mas não falha total com lista vazia', async () => {
    const body = { summary, failedTickers: [] };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(body)))
      .mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 502 })));
    expect((await refreshWalletBasicInfo(7)).response.failedTickers).toEqual([]);
    await expect(refreshWalletBasicInfo(7)).rejects.toThrow('inválida');
  });

  it('preserva avisos e indisponibilidade monetária do resumo sem recalcular', async () => {
    const body = { summary: { ...summary, patrimonioTotal: null, avisos: ['PatrimonioParcial'] }, failedTickers: [] };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
    expect((await refreshWalletBasicInfo(7)).response.summary).toEqual(body.summary);
  });

  it.each([404, 409, 500])('não inventa envelope para HTTP %s', async status => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('{}', { status })));
    await expect(refreshWalletBasicInfo(7)).rejects.toThrow(status === 404 ? 'Carteira não encontrada' : 'confirmar');
    await expect(setAssetPriceScheduler(AssetPriceSchedulerAction.Deactivate)).rejects.toThrow('alterar');
    await expect(getAssetPriceScheduler()).rejects.toThrow('consultar');
  });

  it('JSON inválido e falha de rede não são sucesso', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('invalid'))
      .mockRejectedValueOnce(new TypeError('network')));
    await expect(refreshWalletBasicInfo(7)).rejects.toThrow('inválida');
    await expect(refreshWalletBasicInfo(7)).rejects.toThrow('network');
  });
});
