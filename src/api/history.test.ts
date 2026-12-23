import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTransactionHistory } from './wallet';
import { historyPage, historyTransaction } from '../test/historyFixtures';
import type { HistoryQuery } from '../types/history';
import {
  formatHistoryDate,
  formatHistoryMoney,
  historyFilterDate,
  isHistoryDate,
} from '../utils/history';

afterEach(() => vi.unstubAllGlobals());
describe('H1 cliente', () => {
  it('query completa serializada sem substring, resposta aninhada integral e signal', async () => {
    const signal = new AbortController().signal;
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(historyPage())));
    vi.stubGlobal('fetch', fetch);
    expect(
      await getTransactionHistory(
        7,
        {
          ticker: ' petr4 ',
          type: 'BUY',
          from: '2026-10-01',
          to: '2026-10-30',
        },
        signal,
      ),
    ).toEqual(historyPage());
    expect(fetch).toHaveBeenCalledWith(
      '/api/wallet/7/transactions?page=0&size=20&ticker=PETR4&type=BUY&from=2026-10-01&to=2026-10-30',
      { signal },
    );
  });
  it.each([
    { page: -1 },
    { page: 1.1 },
    { size: 0 },
    { size: 101 },
    { size: 1.5 },
    { page: 2147483647 },
    { ticker: '  ' },
    { type: 'DIVIDEND' },
    { from: '2026-02-30' },
    { to: 'x' },
    { from: '2026-11-01', to: '2026-10-01' },
  ])('rejeita query inválida sem fetch %j', async query => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      getTransactionHistory(7, query as HistoryQuery),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.2, Number.NaN])(
    'rejeita carteira inválida %s',
    async id => {
      await expect(getTransactionHistory(id)).rejects.toThrow();
    },
  );
  it.each([1, 100])('aceita fronteira de tamanho %s', async size => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(historyPage([], 0, size))),
        ),
    );
    expect((await getTransactionHistory(7, { size })).page.size).toBe(size);
  });
  it.each([400, 404, 500])(
    'erro %s não se torna página vazia nem mensagem de POST',
    async status => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('{}', { status })),
      );
      await expect(getTransactionHistory(7)).rejects.toThrow(
        status === 404
          ? /Carteira não encontrada/
          : status === 400
            ? /Filtros/
            : /histórico/,
      );
    },
  );
  it.each([
    { content: [], totalElements: 0 },
    { ...historyPage(), page: { ...historyPage().page, number: 1 } },
    { ...historyPage(), page: { ...historyPage().page, size: 100 } },
    { ...historyPage(), page: { ...historyPage().page, totalPages: -1 } },
    { ...historyPage(), page: { ...historyPage().page, totalPages: 2 } },
    {
      ...historyPage(),
      page: { ...historyPage().page, totalElements: 0, totalPages: 0 },
    },
    historyPage([{ ...historyTransaction, type: 'DIVIDEND' } as never]),
    historyPage([{ ...historyTransaction, id: Number.MAX_SAFE_INTEGER + 1 }]),
    historyPage([{ ...historyTransaction, quantity: '10' } as never]),
    historyPage([historyTransaction, historyTransaction]),
    { content: {}, page: historyPage().page },
    null,
  ])('resposta malformada não é renderizada %j', async data => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(data))),
    );
    await expect(getTransactionHistory(7)).rejects.toThrow(
      'Resposta de histórico inválida',
    );
  });
  it('permite página além do fim sem alterar número nem repetir chamadas', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(historyPage([], 3, 20, 21))),
      );
    vi.stubGlobal('fetch', fetch);
    expect((await getTransactionHistory(7, { page: 3 })).content).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('falha de transporte/JSON inválido não vira lista vazia; nomes legados podem ser nulos', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(new Response('not json'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(
            historyPage([
              { ...historyTransaction, nameAsset: null, nameWallet: null },
            ]),
          ),
        ),
      );
    vi.stubGlobal('fetch', fetch);
    await expect(getTransactionHistory(7)).rejects.toThrow(
      'Não foi possível atualizar o histórico',
    );
    await expect(getTransactionHistory(7)).rejects.toThrow(
      'Resposta de histórico inválida',
    );
    expect((await getTransactionHistory(7)).content[0].nameAsset).toBeNull();
  });
  it('formata partes locais/limites de calendário, sem inventar moeda e sem arredondar taxa', () => {
    for (const date of ['2024-02-29', '2000-02-29', '2026-12-31'])
      expect(isHistoryDate(date)).toBe(true);
    for (const date of [
      '1900-02-29',
      '2026-00-01',
      '0000-01-01',
      '2026-13-01',
      '2026-01-00',
      '2026-04-31',
      'x',
    ])
      expect(isHistoryDate(date)).toBe(false);
    expect(formatHistoryDate('2026-10-30')).toBe('30/10/2026');
    expect(formatHistoryDate(null)).toBe('Indisponível');
    expect(formatHistoryDate('x')).toBe('Indisponível');
    expect(historyFilterDate('30/10/2026')).toBe('2026-10-30');
    expect(historyFilterDate('30/02/2026')).toBeNull();
    expect(historyFilterDate('2026-10-30')).toBeNull();
    expect(formatHistoryMoney(0, 'USD')).toContain('0,00');
    for (const code of [null, undefined, 'EUR'])
      expect(formatHistoryMoney(10, code)).toBe('Indisponível');
    expect(formatHistoryMoney(Number.NaN, 'BRL')).toBe('Indisponível');
    expect(formatHistoryMoney(null, 'BRL')).toBe('Indisponível');
  });
});
