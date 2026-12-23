import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTransactionHistory } from '../../api/wallet';
import {
  historyPage,
  historyTransaction as item,
} from '../../test/historyFixtures';
import type { HistoryPage } from '../../types/history';
import { formatHistoryMoney } from '../../utils/history';
import { formatPositionValue } from '../../utils/positions';
import { Transactions } from './Transactions';

vi.mock('../../api/wallet', () => ({ getTransactionHistory: vi.fn() }));
const api = vi.mocked(getTransactionHistory);
const view = (walletId = 7, refreshVersion = 0) => (
  <Transactions
    walletId={walletId}
    refreshVersion={refreshVersion}
    onBack={vi.fn()}
    onAdd={vi.fn()}
  />
);
const filter = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
function openFilters() {
  if (!screen.queryByRole('form', { name: 'Filtros de operações' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abrir filtros' }));
}
async function openDetails() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Ações da operação PETR4 42' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Visualizar operação' }));
  return screen.findByRole('region', { name: 'Visualizar operação' });
}
beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue(historyPage());
});

describe('I3 histórico real', () => {
  it('children não modal não bloqueiam fundo; estado explícito de registro desmonta drawer sem reabrir depois', async () => {
    const props = { walletId: 7, onBack: vi.fn(), onAdd: vi.fn() };
    const { rerender } = render(
      <Transactions {...props}>
        <p>Conteúdo não modal</p>
      </Transactions>,
    );
    await screen.findByText('PETR4');
    const add = screen.getByRole('button', { name: 'Registrar operação' });
    expect(add.closest('[inert]')).toBeNull();
    openFilters();
    rerender(
      <Transactions {...props} registrationOpen>
        <p>Registro</p>
      </Transactions>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(add.closest('[inert]')).toBeTruthy();
    rerender(
      <Transactions {...props}>
        <p>Conteúdo não modal</p>
      </Transactions>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(add.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it('limpar durante filtro pendente ignora resposta obsoleta; limpar de novo é idempotente', async () => {
    render(view());
    await screen.findByText('PETR4');
    openFilters();
    let resolve!: (value: HistoryPage) => void;
    api.mockReturnValueOnce(
      new Promise(yes => {
        resolve = yes;
      }),
    );
    fireEvent.change(screen.getByLabelText('Ativo (ticker exato)'), {
      target: { value: 'OLD' },
    });
    filter();
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    const oldSignal = api.mock.calls.at(-1)![2]!;
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await screen.findByText('PETR4');
    expect(oldSignal.aborted).toBe(true);
    await act(async () => resolve(historyPage([{ ...item, ticker: 'OLD' }])));
    expect(screen.queryByText('OLD')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(api).toHaveBeenCalledTimes(3);
  });

  it('rascunho sobrevive fechar; paginação usa filtro aplicado; limpar reinicia query e carteira reseta painel', async () => {
    api.mockResolvedValue(historyPage([item], 0, 6, 7));
    const { rerender } = render(view());
    await screen.findByText('PETR4');
    openFilters();
    fireEvent.change(screen.getByLabelText('Ativo (ticker exato)'), {
      target: { value: ' sold3 ' },
    });
    filter();
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('Ativo (ticker exato)'), {
      target: { value: 'DRAFT' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Fechar filtros' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    api.mockResolvedValueOnce(historyPage([item], 1, 6, 7));
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await waitFor(() =>
      expect(api).toHaveBeenLastCalledWith(
        7,
        { page: 1, size: 6, ticker: 'SOLD3' },
        expect.any(AbortSignal),
      ),
    );
    openFilters();
    expect(
      (screen.getByLabelText('Ativo (ticker exato)') as HTMLInputElement).value,
    ).toBe('DRAFT');
    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: '30/02/2026' },
    });
    filter();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() =>
      expect(api).toHaveBeenLastCalledWith(
        7,
        { page: 0, size: 6 },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      (screen.getByLabelText('Ativo (ticker exato)') as HTMLInputElement).value,
    ).toBe('');
    expect(
      (screen.getByLabelText('Data inicial') as HTMLInputElement).value,
    ).toBe('');
    rerender(view(12));
    await waitFor(() =>
      expect(api).toHaveBeenLastCalledWith(
        12,
        { page: 0, size: 6 },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.queryByRole('complementary')).toBeNull();
    openFilters();
    expect(
      (screen.getByLabelText('Ativo (ticker exato)') as HTMLInputElement).value,
    ).toBe('');
  });

  it('abre filtros overlay fora da tabela, sem GET, com foco e fechamento antes de acessar o fundo', async () => {
    render(view());
    await screen.findByText('PETR4');
    const card = screen.getByRole('region', { name: 'Operações recentes' });
    const toggle = within(card).getByRole('button', { name: 'Abrir filtros' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('form')).toBeNull();
    openFilters();
    const panel = screen.getByRole('dialog', {
      name: 'Filtrar operações',
    });
    const form = within(panel).getByRole('form', {
      name: 'Filtros de operações',
    });
    expect(card.contains(form)).toBe(false);
    expect(document.activeElement).toBe(within(panel).getByRole('heading'));
    expect(toggle.getAttribute('aria-controls')).toBe(panel.id);
    async function expectClosed() {
      // DOM removal can precede the drawer's passive effect cleanup.
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(toggle);
      });
    }
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await expectClosed();
    openFilters();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar filtros' }));
    await expectClosed();
    const details = await openDetails();
    expect(details.contains(form)).toBe(false);
    expect(screen.queryByRole('form')).toBeNull();
    fireEvent.keyDown(details, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openFilters();
    expect(
      screen.queryByRole('region', { name: 'Visualizar operação' }),
    ).toBeNull();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('preserva textos longos, valores e taxa exata completos na tabela adaptável e detalhes, sem GET extra', async () => {
    const long = {
      ...item,
      ticker: 'TICKER'.repeat(24),
      nameAsset: 'NomeSemEspaços'.repeat(20),
      exchangeRate: `5.${'1234567890'.repeat(16)}`,
      quantity: 1234567890123456,
      price: 9876543210123456,
    };
    api.mockResolvedValue(historyPage([long], 0, 6, 987654));
    render(view());
    const row = (await screen.findByRole('rowheader', { name: long.ticker }))
      .parentElement!;
    expect(within(row).getByText(long.ticker).getAttribute('data-label')).toBe(
      'Ticker',
    );
    expect(
      within(row)
        .getByText(formatPositionValue(long.quantity))
        .getAttribute('data-label'),
    ).toBe('Quantidade');
    expect(
      within(row)
        .getByText(formatHistoryMoney(long.price, long.currency), {
          normalizer: value => value,
        })
        .getAttribute('data-label'),
    ).toBe('Preço unitário');
    expect(row.querySelectorAll('[data-label]')).toHaveLength(6);
    fireEvent.click(
      within(row).getByRole('button', {
        name: `Ações da operação ${long.ticker} 42`,
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    const details = await screen.findByRole('region', {
      name: 'Visualizar operação',
    });
    for (const value of [
      long.ticker,
      long.nameAsset,
      long.exchangeRate.replace('.', ','),
      formatPositionValue(long.quantity),
      formatHistoryMoney(long.price, long.currency),
      '30/10/2026',
      '01/12/2026',
    ]) {
      expect(
        within(details).getByText(value, { normalizer: text => text })
          .textContent,
      ).toBe(value);
    }
    expect(
      within(details).getByRole('button', { name: 'Fechar' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('navigation', { name: 'Paginação de operações' }),
    ).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('adapta contagem sem soma fictícia e abre detalhes em overlay fora do layout principal', async () => {
    api.mockResolvedValue(historyPage([item], 0, 6, 57));
    render(view());
    await screen.findByText('PETR4');
    const summary = screen.getByRole('group', { name: 'Resumo do histórico' });
    expect(within(summary).getByText('57')).toBeTruthy();
    expect(within(summary).getByText('Indisponíveis')).toBeTruthy();
    expect(summary.textContent).not.toMatch(/R\$|US\$|8.740|3.120/);
    const details = await openDetails();
    const main = screen.getByRole('region', { name: 'Operações recentes' });
    expect(main.contains(details)).toBe(false);
    expect(main.closest('.transactions__layout')?.contains(details)).toBe(
      false,
    );
    expect(details.closest('[role="dialog"]')).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(
      within(details).getByRole('button', { name: 'Fechar' }),
    ).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('não apresenta zero fictício no resumo antes da resposta ou na falha', async () => {
    api.mockRejectedValue(new Error('Histórico indisponível.'));
    render(view());
    const summary = screen.getByRole('group', { name: 'Resumo do histórico' });
    expect(within(summary).getByText('—')).toBeTruthy();
    await screen.findByText('Histórico indisponível.');
    expect(within(summary).queryByText('0')).toBeNull();
    expect(within(summary).getByText('Indisponíveis')).toBeTruthy();
  });
  it('lazy somente ao Visualizar; DTO da página, datas distintas, quantidade e FX exatos sem GET extra', async () => {
    render(view());
    await screen.findByText('PETR4');
    expect(screen.queryByText('Preço unitário original')).toBeNull();
    expect(
      screen.queryByText(/Demonstração|XP Investimentos|COMPRAS NO MÊS/),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
    expect(
      screen.queryByRole('region', { name: 'Visualizar operação' }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    const details = await screen.findByRole('region', {
      name: 'Visualizar operação',
    });
    expect(within(details).getByText('30/10/2026')).toBeTruthy();
    expect(within(details).getByText('01/12/2026')).toBeTruthy();
    expect(within(details).getByText('5,2300000000000000001')).toBeTruthy();
    expect(within(details).getByText(/38,12/)).toBeTruthy();
    expect(within(details).getByText(/199,3676/)).toBeTruthy();
    expect(within(details).getByText('1,123456789012')).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(
      screen.getByRole('heading', { name: 'Visualizar operação' }),
      { key: 'Escape' },
    );
    await waitFor(() =>
      expect(screen.queryByText('Preço unitário original')).toBeNull(),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
  });

  it('envia filtros combinados e reinicia página; não filtra substring nem ordena no cliente', async () => {
    api.mockResolvedValue(historyPage([item], 0, 6, 7));
    render(view());
    await screen.findByText('PETR4');
    api.mockResolvedValueOnce(
      historyPage([{ ...item, id: 43, ticker: 'VALE3' }], 1, 6, 7),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByText('VALE3');
    openFilters();
    fireEvent.change(screen.getByLabelText('Ativo (ticker exato)'), {
      target: { value: ' petr4 ' },
    });
    fireEvent.change(screen.getByLabelText('Tipo'), {
      target: { value: 'SELL' },
    });
    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: '01/10/2026' },
    });
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: '30/10/2026' },
    });
    filter();
    await waitFor(() =>
      expect(api).toHaveBeenLastCalledWith(
        7,
        {
          page: 0,
          size: 6,
          ticker: 'PETR4',
          type: 'SELL',
          from: '2026-10-01',
          to: '2026-10-30',
        },
        expect.any(AbortSignal),
      ),
    );
    expect(
      (screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it.each([
    ['30/02/2026', ''],
    ['2026-10-30', ''],
    ['01/11/2026', '01/10/2026'],
  ])('datas inválidas %s/%s não disparam consulta', async (from, to) => {
    render(view());
    await screen.findByText('PETR4');
    openFilters();
    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: from },
    });
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: to },
    });
    filter();
    expect(screen.getByRole('alert').textContent).toContain('intervalo válido');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('preserva dados da mesma consulta com aviso e retry independente; filtro novo nunca mostra dados antigos', async () => {
    const { rerender } = render(view());
    await screen.findByText('PETR4');
    api.mockRejectedValueOnce(new Error('Falha GET após confirmação'));
    rerender(view(7, 1));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Dados anteriores desta consulta',
    );
    expect(screen.getByText('PETR4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    api.mockRejectedValueOnce(new Error('Carteira não encontrada'));
    openFilters();
    fireEvent.change(screen.getByLabelText('Tipo'), {
      target: { value: 'SELL' },
    });
    filter();
    await screen.findByRole('alert');
    expect(screen.queryByText('PETR4')).toBeNull();
  });

  it('aborta e ignora respostas antigas de carteira mesmo se fetch ignorar abort; reseta filtro e painel', async () => {
    let resolve!: (value: HistoryPage) => void;
    api.mockReturnValueOnce(
      new Promise(yes => {
        resolve = yes;
      }),
    );
    const { rerender } = render(view());
    const signal = api.mock.calls[0][2]!;
    api.mockResolvedValueOnce(historyPage([{ ...item, ticker: 'TRIP3' }]));
    rerender(view(12));
    await screen.findByText('TRIP3');
    expect(signal.aborted).toBe(true);
    await act(async () => resolve(historyPage()));
    expect(screen.queryByText('PETR4')).toBeNull();
    expect(api).toHaveBeenLastCalledWith(
      12,
      { page: 0, size: 6 },
      expect.any(AbortSignal),
    );
  });

  it('descarta filtro tardio e fecha detalhes ao trocar filtro/página; registro removido não reabre', async () => {
    const { rerender } = render(view());
    await openDetails();
    openFilters();
    let resolve!: (value: HistoryPage) => void;
    api.mockReturnValueOnce(
      new Promise(yes => {
        resolve = yes;
      }),
    );
    fireEvent.change(screen.getByLabelText('Tipo'), {
      target: { value: 'SELL' },
    });
    filter();
    expect(screen.queryByText('Preço unitário original')).toBeNull();
    api.mockResolvedValueOnce(historyPage([{ ...item, ticker: 'LATEST' }]));
    fireEvent.change(screen.getByLabelText('Tipo'), {
      target: { value: 'BUY' },
    });
    filter();
    await screen.findByText('LATEST');
    await act(async () => resolve(historyPage([{ ...item, ticker: 'OLD' }])));
    expect(screen.queryByText('OLD')).toBeNull();
    api.mockResolvedValueOnce(historyPage());
    rerender(view(7, 1));
    await screen.findByText('PETR4');
    await openDetails();
    api.mockResolvedValueOnce(historyPage([]));
    rerender(view(7, 2));
    await screen.findByText('Nenhuma operação nesta página.');
    expect(screen.queryByText('Preço unitário original')).toBeNull();
    api.mockResolvedValueOnce(historyPage());
    rerender(view(7, 3));
    await screen.findByText('PETR4');
    expect(screen.queryByText('Preço unitário original')).toBeNull();
  });

  it('metadados após exclusão/refresh além do fim permitem retorno explícito sem loop', async () => {
    api.mockResolvedValueOnce(historyPage([item], 0, 6, 7));
    render(view());
    await screen.findByText('PETR4');
    api.mockResolvedValueOnce(historyPage([], 1, 6, 0));
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByText('Nenhuma operação nesta página.');
    expect(
      (screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(
      screen.getByRole('button', { name: 'Voltar à primeira página' }),
    );
    await screen.findByText('PETR4');
    expect(api).toHaveBeenCalledTimes(3);
  });

  it('página pendente e refresh anterior não substituem consulta pós-confirmação', async () => {
    api.mockResolvedValueOnce(historyPage([item], 0, 6, 7));
    const { rerender } = render(view());
    await screen.findByText('PETR4');
    let pageResolve!: (value: HistoryPage) => void;
    api.mockReturnValueOnce(
      new Promise(yes => {
        pageResolve = yes;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    const oldSignal = api.mock.calls.at(-1)![2]!;
    api.mockResolvedValueOnce(
      historyPage([{ ...item, ticker: 'CONFIRMED' }], 1, 6, 7),
    );
    rerender(view(7, 1));
    await screen.findByText('CONFIRMED');
    await act(async () =>
      pageResolve(historyPage([{ ...item, ticker: 'STALE' }], 1, 6, 7)),
    );
    expect(oldSignal.aborted).toBe(true);
    expect(screen.queryByText('STALE')).toBeNull();
  });

  it('legado não recebe BRL/data efetiva fabricados; fechar/menu externo/voltar/adicionar preservados', async () => {
    api.mockResolvedValue(
      historyPage([
        {
          ...item,
          currency: null,
          originalCurrency: null,
          exchangeRate: null,
          originalPrice: null,
          transactionDate: null,
        },
      ]),
    );
    const back = vi.fn(),
      add = vi.fn();
    render(<Transactions walletId={7} onBack={back} onAdd={add} />);
    const details = await openDetails();
    expect(within(details).getAllByText('Indisponível').length).toBeGreaterThan(
      3,
    );
    expect(within(details).queryByText(/R\$|US\$/)).toBeNull();
    fireEvent.click(within(details).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText('Visualizar operação')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
    expect(back).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledOnce();
  });
});
