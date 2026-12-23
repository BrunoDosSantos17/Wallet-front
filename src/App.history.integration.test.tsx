/// <reference types="node" />
import { createServer, type Server, type ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import App from './App';
import type { HistoryTransaction } from './types/history';
import { formatHistoryMoney } from './utils/history';
import { formatPositionValue } from './utils/positions';
import {
  historyPage,
  historyTransaction as item,
} from './test/historyFixtures';

// App/API/native fetch and HTTP loopback, controlled H1/POST fixtures.
// No Spring, database, browser, live quote or real financial write.
const nativeFetch = globalThis.fetch;
let server: Server, origin: string;
let queries: URL[] = [];
let delivered: string[] = [];
let posts = 0;
let committed = false;
let recentStatus = 200,
  listStatus = 200;
let holdTicker = '';
const held: Array<{ response: ServerResponse; url: URL }> = [];
let holdPolling = false;
let heldPoll: ServerResponse[] = [];
let fullHistory: HistoryTransaction[] | null = null;

function historyResponse(response: ServerResponse, url: URL) {
  const size = Number(url.searchParams.get('size'));
  const page = Number(url.searchParams.get('page'));
  const ticker = url.searchParams.get('ticker');
  const status = size === 5 ? recentStatus : listStatus;
  if (status !== 200) {
    response.writeHead(status).end('{}');
    return;
  }
  const travel = url.pathname.includes('/12/');
  const record = {
    ...item,
    ticker: travel ? 'TRIP3' : committed ? 'COMMITTED' : (ticker ?? 'PETR4'),
  };
  const fullPage = size === 6 && fullHistory !== null;
  const content = fullPage
    ? fullHistory!.slice(page * size, (page + 1) * size)
    : ticker === 'EMPTY'
      ? []
      : [{ ...record, id: 42 + page }];
  response.end(
    JSON.stringify(
      historyPage(
        content,
        page,
        size,
        fullPage
          ? fullHistory!.length
          : ticker === 'EMPTY'
            ? 0
            : size === 6
              ? 7
              : 1,
      ),
    ),
  );
}
beforeAll(async () => {
  server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const url = new URL(req.url!, 'http://fixture');
    if (url.pathname === '/api/wallet') {
      res.end(
        JSON.stringify([
          { id: 7, name: 'Reserva' },
          { id: 12, name: 'Viagem' },
        ]),
      );
    } else if (/\/wallet\/\d+\/transactions$/.test(url.pathname)) {
      queries.push(url);
      if (url.searchParams.get('ticker') === holdTicker && holdTicker)
        held.push({ response: res, url });
      else historyResponse(res, url);
    } else if (url.pathname === '/api/wallet/scheduler/asset-price' && req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ enabled: false }));
    } else if (url.pathname.includes('/infoBasica/')) {
      if (holdPolling) {
        heldPoll.push(res);
        return;
      }
      res.end(
        JSON.stringify({
          patrimonioTotal: committed ? 321 : 100,
          rendaMensalEst: 0,
          ativosCarteira: 0,
          distribuicao: [],
        }),
      );
    } else if (/\/wallet\/\d+$/.test(url.pathname)) {
      if (holdPolling) {
        heldPoll.push(res);
        return;
      }
      res.end(JSON.stringify({ assetPositions: [] }));
    } else if (url.pathname === '/api/transactions/options') {
      res.end(
        JSON.stringify({
          assetTypes: [{ code: 'stock', label: 'Ações' }],
          currencies: [{ code: 'BRL', label: 'Real' }],
        }),
      );
    } else if (url.pathname === '/api/transactions' && req.method === 'POST') {
      for await (const chunk of req) void chunk;
      committed = true;
      posts++;
      res.end(JSON.stringify(item));
    } else if (
      /\/wallet\/\d+\/import$/.test(url.pathname) &&
      req.method === 'POST'
    ) {
      for await (const chunk of req) void chunk;
      committed = true;
      posts++;
      res.end(
        JSON.stringify({
          totalRows: 1,
          successCount: 1,
          errorCount: 0,
          errors: [],
        }),
      );
    } else res.writeHead(404).end('{}');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No port');
  origin = `http://127.0.0.1:${address.port}`;
});
beforeEach(() => {
  queries = [];
  delivered = [];
  posts = 0;
  committed = false;
  recentStatus = 200;
  listStatus = 200;
  holdTicker = '';
  holdPolling = false;
  fullHistory = null;
  vi.spyOn(window, 'setInterval');
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    // jsdom File/FormData are not Undici's native constructors. Adapt only the
    // transport boundary, preserving the API-created multipart field/file bytes.
    if (init?.body instanceof FormData) {
      const file = init.body.get('file');
      if (!(file instanceof File)) throw Error('Missing multipart file');
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });
      const boundary = 'i3-frontend-http-fixture';
      init = {
        ...init,
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body: Buffer.concat([
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
          ),
          Buffer.from(bytes),
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      };
    }
    // Intentionally ignore abort for history, still real HTTP: exercise identity guard.
    const response = await nativeFetch(
      new URL(input, origin),
      input.includes('/transactions?') ? { ...init, signal: undefined } : init,
    );
    if (input.includes('/transactions?')) {
      const json = response.json.bind(response);
      response.json = async () => {
        const body = await json();
        delivered.push(input);
        return body;
      };
    }
    return response;
  });
});
afterEach(() => {
  held.splice(0).forEach(({ response }) => response.destroy());
  heldPoll.splice(0).forEach(response => response.destroy());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});
async function start() {
  render(<App />);
  await screen.findByRole('region', { name: 'Resumo da carteira' });
}
async function movements() {
  fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
  await screen.findByRole('button', { name: 'Ações da operação PETR4 42' });
}
function apply(ticker: string, type = '') {
  openFilters();
  fireEvent.change(screen.getByLabelText('Ativo (ticker exato)'), {
    target: { value: ticker },
  });
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: type } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
}
function openFilters() {
  if (!screen.queryByRole('form', { name: 'Filtros de operações' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abrir filtros' }));
}

async function closeDrawer() {
  const dialog = screen.getByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}
async function register() {
  fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
  await screen.findByRole('option', { name: 'Real' });
  for (const [label, value] of [
    ['Ticker', 'PETR4'],
    ['Quantidade', '1'],
    ['Preço unitário', '38,12'],
    ['Data da operação', '30/10/2026'],
  ])
    fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), {
      target: { value },
    });
  fireEvent.change(screen.getByLabelText('Tipo de ativo'), {
    target: { value: 'stock' },
  });
  fireEvent.change(screen.getByLabelText('Moeda'), {
    target: { value: 'BRL' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
  await waitFor(() => expect(posts).toBe(1));
}

describe('I3 HTTP App/H1', () => {
  it('overlay H1: filtros bloqueiam fundo; fechar restaura acionador, + abre só registro e Escape restaura + sem GET', async () => {
    await start();
    await movements();
    const overflow = document.body.style.overflow;
    openFilters();
    const panel = screen.getByRole('dialog', {
      name: 'Filtrar operações',
    });
    const add = screen.getByRole('button', { name: 'Registrar operação' });
    const listRequests = () =>
      queries.filter(
        url =>
          url.pathname === '/api/wallet/7/transactions' &&
          url.searchParams.get('size') === '6',
      );
    const before = listRequests().length;
    expect(add.closest('.transactions__layout')!.hasAttribute('inert')).toBe(
      true,
    );
    fireEvent.keyDown(within(panel).getByRole('heading'), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.body.style.overflow).toBe(overflow);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Abrir filtros' }),
      );
    });
    add.focus();
    fireEvent.click(add);
    const modal = await screen.findByRole('dialog', {
      name: 'Registrar compra ou venda',
    });
    await within(modal).findByRole('option', { name: 'Real' });
    expect(
      screen.queryByRole('dialog', { name: 'Filtrar operações' }),
    ).toBeNull();
    expect(add.closest('[inert]')).toBe(add.closest('.transactions__layout'));
    expect(modal.closest('[inert]')).toBeNull();
    fireEvent.keyDown(within(modal).getByRole('heading'), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.body.style.overflow).toBe(overflow);
      expect(document.activeElement).toBe(add);
    });
    expect(
      screen.queryByRole('dialog', { name: 'Filtrar operações' }),
    ).toBeNull();
    expect(add.closest('[inert]')).toBeNull();
    expect(listRequests()).toHaveLength(before);
    expect(posts).toBe(0);
  });

  it('A5nutR: navega por números e setas H1, desloca a janela e respeita os limites', async () => {
    await start();
    fullHistory = Array.from({ length: 25 }, (_, i) => ({
      ...item,
      id: 42 - i,
    }));
    await movements();
    const nav = within(
      screen.getByRole('navigation', { name: 'Paginação de operações' }),
    );
    const button = (name: string) =>
      nav.getByRole('button', { name }) as HTMLButtonElement;
    async function check(page: number, first: number) {
      await nav.findByText(
        `Exibindo ${page * 6 + 1}–${Math.min(25, page * 6 + 6)} de 25 operações`,
      );
      expect(
        nav.getAllByRole('button', { name: /Página / }).map(b => b.textContent),
      ).toEqual([first, first + 1, first + 2].map(String));
      expect(button(`Página ${page + 1}`).getAttribute('aria-current')).toBe(
        'page',
      );
      expect(button('Anterior').disabled).toBe(page === 0);
      expect(button('Próxima').disabled).toBe(page === 4);
      expect(Object.fromEntries(queries.at(-1)!.searchParams)).toEqual({
        page: String(page),
        size: '6',
      });
    }
    await check(0, 1);
    fireEvent.click(button('Página 3'));
    await check(2, 2);
    fireEvent.click(button('Próxima'));
    await check(3, 3);
    fireEvent.click(button('Página 5'));
    await check(4, 3);
    fireEvent.click(button('Anterior'));
    await check(3, 3);
  });

  it('QA-01: página cheia de 6 operações longas permite última ação/detalhe e ida/volta preservando filtros H1', async () => {
    await start();
    await movements();
    const ticker = 'LONG'.repeat(30);
    const records: HistoryTransaction[] = Array.from(
      { length: 7 },
      (_, index) => ({
        ...item,
        id: 1000 - index,
        ticker,
        type: 'SELL',
        nameAsset: `Ativo${index}-${'NomeSemEspacos'.repeat(20)}`,
        quantity: 123456789012 + index,
        price: 987654321.123456 + index,
        originalPrice: 12345.123456 + index,
        exchangeRate: `${index + 1}.${'1234567890'.repeat(16)}`,
      }),
    );
    fullHistory = records;
    const card = screen.getByRole('region', { name: 'Operações recentes' });
    const overflow = document.body.style.overflow;
    openFilters();
    const form = screen.getByRole('form', {
      name: 'Filtros de operações',
    });
    fireEvent.change(within(form).getByLabelText('Data inicial'), {
      target: { value: '01/10/2026' },
    });
    fireEvent.change(within(form).getByLabelText('Data final'), {
      target: { value: '31/10/2026' },
    });
    const draftTicker = ` ${ticker.toLowerCase()} `;
    apply(draftTicker, 'SELL');
    const listQueries = () =>
      queries.filter(
        url =>
          url.pathname === '/api/wallet/7/transactions' &&
          url.searchParams.get('size') === '6',
      );
    const expectedQuery = (page: number) => ({
      page: String(page),
      size: '6',
      ticker,
      type: 'SELL',
      from: '2026-10-01',
      to: '2026-10-31',
    });
    const table = () => within(card).getByRole('table');
    const summary = screen.getByRole('group', { name: 'Resumo do histórico' });
    await waitFor(() =>
      expect(within(table()).getAllByRole('rowheader')).toHaveLength(6),
    );
    expect(within(table()).getAllByRole('row')).toHaveLength(7); // header +6
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(6);
    expect(
      within(table())
        .getAllByRole('rowheader')
        .every(header => header.textContent === ticker),
    ).toBe(true);
    expect(within(summary).getByText('7')).toBeTruthy();
    expect(within(summary).getByText('Indisponíveis')).toBeTruthy();
    expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual(
      expectedQuery(0),
    );
    await closeDrawer();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.body.style.overflow).toBe(overflow);
      expect(document.activeElement).toBe(
        within(card).getByRole('button', { name: 'Abrir filtros' }),
      );
    });

    // DOM access/event handlers only: jsdom does not measure native scrolling,
    // viewport visibility, clipping, overlap or horizontal overflow.
    const transport = vi.spyOn(globalThis, 'fetch');
    async function openLast(expected: HistoryTransaction) {
      const headers = within(table()).getAllByRole('rowheader');
      const lastRow = headers.at(-1)!.parentElement!;
      expect(lastRow.querySelectorAll('[data-label]')).toHaveLength(6);
      expect(
        lastRow.querySelector('[data-label="Quantidade"]')!.textContent,
      ).toBe(formatPositionValue(expected.quantity));
      expect(
        lastRow.querySelector('[data-label="Preço unitário"]')!.textContent,
      ).toBe(formatHistoryMoney(expected.price, expected.currency));
      const action = within(lastRow).getByRole('button', {
        name: `Ações da operação ${ticker} ${expected.id}`,
      });
      const requests = queries.length;
      const fetches = transport.mock.calls.length;
      fireEvent.click(action);
      fireEvent.click(
        within(lastRow).getByRole('button', { name: 'Visualizar operação' }),
      );
      const detail = await screen.findByRole('region', {
        name: 'Visualizar operação',
      });
      const expectedFields: Record<string, string> = {
        Ticker: ticker,
        Ativo: expected.nameAsset!,
        Quantidade: formatPositionValue(expected.quantity),
        'Preço unitário aplicado': formatHistoryMoney(
          expected.price,
          expected.currency,
        ),
        'Preço unitário original': formatHistoryMoney(
          expected.originalPrice,
          expected.originalCurrency,
        ),
        'Moeda aplicada': 'BRL',
        'Moeda original': 'USD',
        'Taxa de câmbio aplicada': expected.exchangeRate!.replace('.', ','),
        'Data da operação': '30/10/2026',
        'Data de registro': '01/12/2026',
      };
      for (const [label, value] of Object.entries(expectedFields)) {
        expect(
          within(detail).getByText(label, { selector: 'dt' })
            .nextElementSibling!.textContent,
        ).toBe(value);
      }
      expect(queries).toHaveLength(requests); // details use the selected page DTO
      expect(transport).toHaveBeenCalledTimes(fetches); // no invented detail endpoint
      expect(
        screen.queryByRole('form', { name: 'Filtros de operações' }),
      ).toBeNull();
      expect(detail.contains(form)).toBe(false);
      fireEvent.click(within(detail).getByRole('button', { name: 'Fechar' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(
          screen.queryByRole('region', { name: 'Visualizar operação' }),
        ).toBeNull();
        expect(document.body.style.overflow).toBe(overflow);
        expect(document.activeElement).toBe(
          screen.getByRole('button', {
            name: `Ações da operação ${ticker} ${expected.id}`,
          }),
        );
      });
      expect(queries).toHaveLength(requests);
      expect(transport).toHaveBeenCalledTimes(fetches);
    }
    await openLast(records[5]);
    fireEvent.click(within(card).getByRole('button', { name: 'Próxima' }));
    await within(card).findByText('Exibindo 7–7 de 7 operações');
    expect(within(table()).getAllByRole('rowheader')).toHaveLength(1);
    expect(
      (
        within(card).getByRole('button', {
          name: 'Próxima',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual(
      expectedQuery(1),
    );
    await openLast(records[6]);
    fireEvent.click(within(card).getByRole('button', { name: 'Anterior' }));
    await within(card).findByText('Exibindo 1–6 de 7 operações');
    expect(within(table()).getAllByRole('rowheader')).toHaveLength(6);
    expect(
      (
        within(card).getByRole('button', {
          name: 'Anterior',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(within(summary).getByText('7')).toBeTruthy();
    openFilters();
    const restoredForm = screen.getByRole('form', {
      name: 'Filtros de operações',
    });
    expect(
      (
        within(restoredForm).getByLabelText(
          'Ativo (ticker exato)',
        ) as HTMLInputElement
      ).value,
    ).toBe(draftTicker);
    expect(
      (within(restoredForm).getByLabelText('Tipo') as HTMLSelectElement).value,
    ).toBe('SELL');
    expect(
      (within(restoredForm).getByLabelText('Data inicial') as HTMLInputElement)
        .value,
    ).toBe('01/10/2026');
    expect(
      (within(restoredForm).getByLabelText('Data final') as HTMLInputElement)
        .value,
    ).toBe('31/10/2026');
    expect(
      listQueries().map(url => Object.fromEntries(url.searchParams)),
    ).toEqual([
      { page: '0', size: '6' },
      expectedQuery(0),
      expectedQuery(1),
      expectedQuery(0),
    ]);
    expect(posts).toBe(0);
  });

  it('filtros sob demanda consultam H1, alternam detalhes e preservam rascunho sem GET ao abrir/fechar', async () => {
    await start();
    await movements();
    const card = screen.getByRole('region', { name: 'Operações recentes' });
    expect(screen.queryByRole('form')).toBeNull();
    const initialRequests = queries.length;
    openFilters();
    expect(queries).toHaveLength(initialRequests);
    const form = screen.getByRole('form', {
      name: 'Filtros de operações',
    });
    const ticker = within(form).getByLabelText('Ativo (ticker exato)');
    fireEvent.change(ticker, { target: { value: ' vale3 ' } });
    fireEvent.click(
      within(form).getByRole('button', { name: 'Aplicar filtros' }),
    );
    await within(card).findByRole('button', {
      name: 'Ações da operação VALE3 42',
    });
    expect(Object.fromEntries(queries.at(-1)!.searchParams)).toEqual({
      page: '0',
      size: '6',
      ticker: 'VALE3',
    });
    const requests = queries.length;
    await closeDrawer();
    fireEvent.click(
      within(card).getByRole('button', {
        name: 'Ações da operação VALE3 42',
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    const detail = await screen.findByRole('region', {
      name: 'Visualizar operação',
    });
    expect(
      screen.queryByRole('form', { name: 'Filtros de operações' }),
    ).toBeNull();
    expect(detail.contains(form)).toBe(false);
    expect((ticker as HTMLInputElement).value).toBe(' vale3 ');
    fireEvent.click(within(detail).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openFilters();
    expect(
      (screen.getByLabelText('Ativo (ticker exato)') as HTMLInputElement).value,
    ).toBe(' vale3 ');
    expect(queries).toHaveLength(requests);
    expect(posts).toBe(0);
  });

  it('Pencil: resumo usa totalElements HTTP e drawer irmão da lista mantém FX sem buscar detalhe', async () => {
    await start();
    await movements();
    const summary = screen.getByRole('group', { name: 'Resumo do histórico' });
    expect(within(summary).getByText('7')).toBeTruthy();
    expect(within(summary).getByText('Indisponíveis')).toBeTruthy();
    const requests = queries.length;
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    const detail = await screen.findByRole('region', {
      name: 'Visualizar operação',
    });
    expect(within(detail).getByText('5,2300000000000000001')).toBeTruthy();
    expect(
      screen
        .getByRole('region', { name: 'Operações recentes' })
        .contains(detail),
    ).toBe(false);
    expect(queries).toHaveLength(requests);
    await closeDrawer();
    expect(
      screen.queryByRole('region', { name: 'Visualizar operação' }),
    ).toBeNull();
    apply('EMPTY');
    await screen.findByText('Nenhuma operação nesta página.');
    expect(within(summary).getByText('0')).toBeTruthy();
    expect(within(summary).getByText('Indisponíveis')).toBeTruthy();
    expect(posts).toBe(0);
  });

  it('filtros combinados/ticker exato/datas inclusivas/BUY e SELL/paginação e vazio usam servidor', async () => {
    await start();
    await movements();
    openFilters();
    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: '01/10/2026' },
    });
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: '30/10/2026' },
    });
    apply(' petr4 ', 'SELL');
    await waitFor(() =>
      expect(queries.some(q => q.searchParams.get('type') === 'SELL')).toBe(
        true,
      ),
    );
    const q = queries.findLast(q => q.searchParams.get('type') === 'SELL')!;
    expect(Object.fromEntries(q.searchParams)).toEqual({
      page: '0',
      size: '6',
      ticker: 'PETR4',
      type: 'SELL',
      from: '2026-10-01',
      to: '2026-10-30',
    });
    await waitFor(() =>
      expect(screen.queryByText('Carregando histórico...')).toBeNull(),
    );
    await closeDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByText('Exibindo 7–7 de 7 operações');
    expect(queries.at(-1)?.searchParams.get('page')).toBe('1');
    apply('EMPTY', 'BUY');
    await screen.findByText('Nenhuma operação nesta página.');
    expect(queries.at(-1)?.searchParams.get('page')).toBe('0');
    expect(queries.at(-1)?.searchParams.get('type')).toBe('BUY');
    expect(screen.queryByText(/Demonstração|Dividendo|Aporte/)).toBeNull();
  });

  it.each([400, 404, 500])(
    'falha %s independente do resumo/recentes, retry sem substituir por mock',
    async status => {
      await start();
      await screen.findByText('Compra · PETR4');
      listStatus = status;
      fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
      await screen.findByRole('alert');
      expect(screen.queryByText('PETR4')).toBeNull();
      listStatus = 200;
      fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
      await screen.findByText('PETR4');
      expect(posts).toBe(0);
    },
  );

  it('QA-ENV-01: Anterior preserva filtros; intervalo invertido não consulta; limpar reinicia página e omite filtros antigos', async () => {
    await start();
    await movements();
    openFilters();
    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: '01/10/2026' },
    });
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: '30/10/2026' },
    });
    apply(' vale3 ', 'BUY');
    await screen.findByRole('button', { name: 'Ações da operação VALE3 42' });
    await waitFor(() =>
      expect(screen.queryByText('Carregando histórico...')).toBeNull(),
    );
    const listQueries = () =>
      queries.filter(
        url =>
          url.pathname === '/api/wallet/7/transactions' &&
          url.searchParams.get('size') === '6',
      );
    const expectedQuery = (page: number) => ({
      page: String(page),
      size: '6',
      ticker: 'VALE3',
      type: 'BUY',
      from: '2026-10-01',
      to: '2026-10-30',
    });
    expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual(
      expectedQuery(0),
    );
    await closeDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByRole('button', { name: 'Ações da operação VALE3 43' });
    expect(screen.getByText('Exibindo 7–7 de 7 operações')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual(
      expectedQuery(1),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findByRole('button', { name: 'Ações da operação VALE3 42' });
    expect(screen.getByText('Exibindo 1–1 de 7 operações')).toBeTruthy();
    expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual(
      expectedQuery(0),
    );
    // Return to page 2 so clearing must reset a non-zero page, not merely retain 0.
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByRole('button', { name: 'Ações da operação VALE3 43' });
    const queryCount = queries.length;
    openFilters();
    const transport = vi.spyOn(globalThis, 'fetch');
    try {
      fireEvent.change(screen.getByLabelText('Data inicial'), {
        target: { value: '31/10/2026' },
      });
      fireEvent.change(screen.getByLabelText('Data final'), {
        target: { value: '01/10/2026' },
      });
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: 'Aplicar filtros' }),
        );
      });
      expect(screen.getByRole('alert').textContent).toContain(
        'intervalo válido',
      );
      // Observe both the transport boundary and HTTP server: no request was
      // initiated, rather than only asserting before a network packet arrives.
      expect(transport).not.toHaveBeenCalled();
      expect(queries).toHaveLength(queryCount);
      expect(screen.getByText('Exibindo 7–7 de 7 operações')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Ações da operação VALE3 43' }),
      ).toBeTruthy();
      expect(screen.queryByText('Carregando histórico...')).toBeNull();
      expect(screen.queryByText('PETR4')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      await screen.findByRole('button', { name: 'Ações da operação PETR4 42' });
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByText('VALE3')).toBeNull();
      expect(screen.getByText('Exibindo 1–1 de 7 operações')).toBeTruthy();
      expect(Object.fromEntries(listQueries().at(-1)!.searchParams)).toEqual({
        page: '0',
        size: '6',
      });
      expect(transport).toHaveBeenCalledExactlyOnceWith(
        '/api/wallet/7/transactions?page=0&size=6',
        { signal: expect.any(AbortSignal) },
      );
      expect(
        listQueries().map(url => Object.fromEntries(url.searchParams)),
      ).toEqual([
        { page: '0', size: '6' },
        expectedQuery(0),
        expectedQuery(1),
        expectedQuery(0),
        expectedQuery(1),
        { page: '0', size: '6' },
      ]);
      expect(posts).toBe(0);
    } finally {
      transport.mockRestore();
    }
  });

  it('recentes falham sem invalidar resumo; retry e seleção única isolam carteira', async () => {
    recentStatus = 500;
    await start();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Resumo da carteira' }),
    ).toBeTruthy();
    recentStatus = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await screen.findByText('Compra · PETR4');
    fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByText('Compra · TRIP3');
    expect(screen.queryByText('Compra · PETR4')).toBeNull();
  });

  it('JSON HTTP tardio de filtro/carteira ignorando abort não contamina consulta atual; detalhe fecha', async () => {
    await start();
    await movements();
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    await screen.findByText('Preço unitário original');
    await closeDrawer();
    holdTicker = 'OLD';
    apply('OLD');
    await waitFor(() => expect(held.length).toBe(1));
    expect(screen.queryByText('Preço unitário original')).toBeNull();
    apply('LATEST');
    await screen.findByText('LATEST');
    await act(async () => {
      const old = held.shift()!;
      historyResponse(old.response, old.url);
    });
    await waitFor(() =>
      expect(delivered.some(url => url.includes('ticker=OLD'))).toBe(true),
    );
    expect(screen.queryByText('OLD')).toBeNull();
    holdTicker = 'WALLETOLD';
    apply('WALLETOLD');
    await waitFor(() => expect(held.length).toBe(1));
    await closeDrawer();
    fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByText('Compra · TRIP3');
    await act(async () => {
      const old = held.shift()!;
      historyResponse(old.response, old.url);
    });
    await waitFor(() =>
      expect(delivered.some(url => url.includes('ticker=WALLETOLD'))).toBe(
        true,
      ),
    );
    expect(screen.queryByText('WALLETOLD')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
    await screen.findByText('TRIP3');
    expect(screen.queryByRole('form')).toBeNull();
    openFilters();
    expect(
      screen.getByLabelText('Ativo (ticker exato)').getAttribute('value'),
    ).not.toBe('WALLETOLD');
  });

  it('POST confirmado invalida histórico e recente, preserva refresh financeiro e descarta polling anterior', async () => {
    await start();
    await movements();
    holdPolling = true;
    const callback = vi
      .mocked(window.setInterval)
      .mock.calls.findLast(call => call[1] === 300000)?.[0];
    act(() => {
      if (typeof callback === 'function') callback();
    });
    await waitFor(() => expect(heldPoll.length).toBe(2));
    holdPolling = false;
    await register();
    await screen.findByText('COMMITTED');
    expect(queries.filter(q => q.searchParams.get('size') === '6').length).toBe(
      2,
    );
    await act(async () => {
      for (const res of heldPoll.splice(0))
        res.end(
          JSON.stringify({
            patrimonioTotal: 999,
            assetPositions: [],
            distribuicao: [],
          }),
        );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await screen.findByText('Compra · COMMITTED');
    const summary = screen.getByRole('region', { name: 'Resumo da carteira' });
    expect(within(summary).queryByText(/999/)).toBeNull();
    expect(within(summary).getByText(/321,00/)).toBeTruthy();
    expect(posts).toBe(1);
  });

  it('GET falha após POST confirmado: aviso separado, dados anteriores e nenhum reenvio financeiro', async () => {
    await start();
    await movements();
    listStatus = 500;
    await register();
    await screen.findByText(/Dados anteriores desta consulta/);
    expect(screen.getByText('PETR4')).toBeTruthy();
    expect(screen.getByText(/Dados anteriores desta consulta/)).toBeTruthy();
    listStatus = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await screen.findByText('COMMITTED');
    expect(posts).toBe(1);
  });

  it('importação confirmada no destino selecionado atualiza recentes e histórico sem dados fictícios', async () => {
    await start();
    fireEvent.click(
      screen.getByRole('button', { name: /Importação: importar/ }),
    );
    const file = new File(['fixture'], 'operacoes.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Importar movimentações' }),
    );
    await screen.findByText('Importação concluída');
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await screen.findByText('Compra · COMMITTED');
    fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
    await screen.findByText('COMMITTED');
    expect(posts).toBe(1);
  });
});
