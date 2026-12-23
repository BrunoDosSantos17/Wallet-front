/// <reference types="node" />
import { createServer, type Server } from 'node:http';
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
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import App from './App';
import { historyPage } from './test/historyFixtures';

// Real App, components, API mapper, fetch and HTTP; only the server is a controlled
// contract fixture. The adapter resolves browser-relative URLs in Node's fetch.
const nativeFetch = globalThis.fetch;
let server: Server;
let origin: string;
let failPositions = false;
let longPortfolio = false;
let refreshedPositions: (typeof position)[] | null = null;
const requests: string[] = [];
const position = {
  ticker: 'REAL3',
  assetName: 'Empresa HTTP',
  assetType: 'STOCK',
  quantity: 0.125,
  averagePrice: 10,
  totalCost: 1.25,
  currentPrice: 20,
  marketValue: 2.5,
  lastPriceUpdate: '2026-11-17T15:30:00',
};
const distribution = {
  nomeAtivo: 'STOCK',
  valor: '700',
  percentual: '100,00%',
  quantidade: '0.125',
  quantidadeAtivos: 1,
};

function longWalletPositions(travel: boolean) {
  const stocks = Array.from({ length: travel ? 11 : 12 }, (_, index) => ({
    ...position,
    ticker: `${travel ? 'VIA' : 'RES'}${index}`,
    assetName: `${travel ? 'Viagem' : 'Reserva'} HTTP ${index}`,
    quantity: 0.375,
    averagePrice: 11,
    totalCost: 71,
    currentPrice: 23,
    marketValue: 99,
  }));
  return travel
    ? stocks
    : [...stocks, { ...position, ticker: 'RENDA', assetType: 'FIXED_INCOME' }];
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = request.url!;
    requests.push(url);
    response.setHeader('Content-Type', 'application/json');
    if (url === '/api/wallet/scheduler/asset-price' && request.method === 'GET') {
      response.setHeader('Cache-Control', 'no-store');
      response.end(JSON.stringify({ enabled: false }));
    } else if (failPositions && url === '/api/wallet/7') {
      response.writeHead(503).end(JSON.stringify({ message: 'Indisponível' }));
    } else if (/^\/api\/wallet\/\d+\/transactions\?/.test(url)) {
      const params = new URL(url, 'http://fixture').searchParams;
      response.end(JSON.stringify(historyPage([], Number(params.get('page')), Number(params.get('size')))));
    } else if (url === '/api/wallet') {
      response.end(
        JSON.stringify([
          { id: 7, name: 'Reserva' },
          { id: 12, name: 'Viagem' },
        ]),
      );
    } else if (url.includes('/infoBasica/')) {
      const travel = url.includes('/12');
      response.end(
        JSON.stringify({
          patrimonioTotal: longPortfolio
            ? travel
              ? 2000
              : 1200
            : travel
              ? 0
              : 700,
          rendaMensalEst: 0,
          ativosCarteira: longPortfolio ? (travel ? 11 : 13) : travel ? 0 : 1,
          distribuicao: longPortfolio
            ? [
                {
                  ...distribution,
                  valor: travel ? '2000' : '1000',
                  quantidadeAtivos: travel ? 11 : 12,
                },
                ...(!travel
                  ? [
                      {
                        ...distribution,
                        nomeAtivo: 'FIXED_INCOME',
                        valor: '200',
                        quantidadeAtivos: 1,
                      },
                    ]
                  : []),
              ]
            : travel
              ? []
              : [
                  distribution,
                  {
                    ...distribution,
                    nomeAtivo: 'FII',
                    valor: '0',
                    percentual: '0,00%',
                    quantidadeAtivos: 0,
                  },
                ],
        }),
      );
    } else if (url === '/api/wallet/7') {
      response.end(
        JSON.stringify({
          id: 7,
          name: 'Reserva',
          assetPositions:
            refreshedPositions ??
            (longPortfolio
              ? longWalletPositions(false)
              : [
                  position,
                  {
                    ...position,
                    assetType: null,
                    ticker: 'OUTRO',
                    quantity: 0,
                    averagePrice: 0,
                    totalCost: 0,
                    currentPrice: null,
                    marketValue: null,
                    lastPriceUpdate: null,
                  },
                ]),
        }),
      );
    } else if (url === '/api/wallet/12') {
      response.end(
        JSON.stringify({
          id: 12,
          name: 'Viagem',
          assetPositions: longPortfolio ? longWalletPositions(true) : [],
        }),
      );
    } else if (url === '/api/currencies/USD-BRL') {
      response.end(
        JSON.stringify({ bid: 5.1, code: 'USD', codein: 'BRL', name: 'Dólar' }),
      );
    } else {
      response
        .writeHead(404)
        .end(JSON.stringify({ message: 'Não encontrado' }));
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('No local HTTP port');
  origin = `http://127.0.0.1:${address.port}`;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  failPositions = false;
  longPortfolio = false;
  refreshedPositions = null;
  requests.length = 0;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve())),
  );
});

function renderApp() {
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
    nativeFetch(new URL(input, origin), init),
  );
  return render(<App />);
}

describe('I1 — integração frontend HTTP local (não backend/banco real)', () => {
  it('QA-01: polling HTTP reduz página2 de12 para10 e reintroduz12 sem restaurar página obsoleta', async () => {
    longPortfolio = true;
    const interval = vi.spyOn(window, 'setInterval');
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    const poll = interval.mock.calls
      .filter(([, delay]) => delay === 300000)
      .at(-1)?.[0];
    if (typeof poll !== 'function')
      throw new Error('Polling callback not registered');
    const refreshCurrentWallet = poll;
    async function refresh(count: number) {
      refreshedPositions = Array.from({ length: count }, (_, i) => ({
        ...position,
        ticker: `RES${i}`,
      }));
      act(() => {
        refreshCurrentWallet();
      });
      await waitFor(() =>
        expect(screen.queryByText('Carregando posições...')).toBeNull(),
      );
    }
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(screen.getByText('Exibindo 11–12 de 12 ativos')).toBeTruthy();
    await refresh(10);
    expect(
      screen.getByRole('region', { name: 'Lista de ativos' }).className,
    ).not.toContain('--expanded');
    expect(screen.getByText('Exibindo 1–10 de 10 ativos')).toBeTruthy();
    expect(
      screen.getByRole('navigation', { name: 'Paginação de ativos' }),
    ).toBeTruthy();
    await refresh(12);
    expect(
      screen
        .getByRole('region', { name: 'Lista de ativos' })
        .querySelectorAll('article'),
    ).toHaveLength(10);
    expect(
      screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
    ).toBeNull();
    expect(screen.getByText('Exibindo 1–10 de 12 ativos')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(screen.getByText('Exibindo 11–12 de 12 ativos')).toBeTruthy();
    expect(requests.filter(url => url === '/api/wallet/7')).toHaveLength(3);
  });

  it('novo modelo integra busca, páginas de10 e informação real sem novos GETs; reseta busca entre carteiras', async () => {
    longPortfolio = true;
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    expect(screen.getByText('12 ativos cadastrados')).toBeTruthy();
    expect(
      screen.queryByRole('region', { name: 'Resumo da classe' }),
    ).toBeNull();
    expect(screen.getByText('Exibindo 1–10 de 12 ativos')).toBeTruthy();
    const walletRequests = requests.filter(url =>
      url.startsWith('/api/wallet'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    expect(screen.getByText('Exibindo 11–12 de 12 ativos')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'RES11' })).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações do ativo RES11' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Informação' }));
    const panel = await screen.findByRole('dialog', {
      name: 'Informações do ativo',
    });
    expect(await within(panel).findByText('0,375')).toBeTruthy();
    expect(within(panel).getByText(/^R\$\s99,00$/)).toBeTruthy();
    fireEvent.keyDown(
      screen.getByRole('heading', { name: 'Informações do ativo' }),
      { key: 'Escape' },
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ações do ativo RES11' }),
    );
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: '  res11 ' } });
    expect(screen.getByText('Exibindo 1–1 de 1 ativos')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'Reserva HTTP 10' } });
    expect(screen.getByRole('article', { name: 'RES10' })).toBeTruthy();
    expect(screen.queryByText('RES11')).toBeNull();
    fireEvent.change(search, { target: { value: 'inexistente' } });
    expect(
      screen.getByText('Nenhum ativo encontrado para esta busca.'),
    ).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(
      screen
        .getByRole('region', { name: 'Lista de ativos' })
        .querySelectorAll('article'),
    ).toHaveLength(2);
    expect(screen.getByText('Exibindo 11–12 de 12 ativos')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
    ).toBeNull();
    expect(requests.filter(url => url.startsWith('/api/wallet'))).toEqual(
      walletRequests,
    );
    fireEvent.change(search, { target: { value: 'RES11' } });
    fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Exibindo 1–10 de 11 ativos')).toBeTruthy();
    expect(screen.queryByText('RES11')).toBeNull();
  });

  it('EA-QA-01: refresh HTTP remove/reintroduz ativo sem reabrir painel/menu, preservando seleção em atualização do mesmo ativo', async () => {
    const interval = vi.spyOn(window, 'setInterval');
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    const poll = interval.mock.calls
      .filter(([, delay]) => delay === 300000)
      .at(-1)?.[0];
    if (typeof poll !== 'function')
      throw new Error('Polling callback not registered');
    const refreshCurrentWallet = poll;
    async function refresh(positions: (typeof position)[]) {
      refreshedPositions = positions;
      act(() => {
        refreshCurrentWallet();
      });
      await waitFor(() =>
        expect(screen.queryByText('Carregando posições...')).toBeNull(),
      );
    }
    function menu() {
      fireEvent.click(
        screen.getByRole('button', { name: 'Ações do ativo REAL3' }),
      );
    }
    async function details() {
      menu();
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Informação',
        }),
      );
      const panel = await screen.findByRole('dialog', {
        name: 'Informações do ativo',
      });
      await within(panel).findByText('Quantidade');
      return panel;
    }
    await details();
    await refresh([{ ...position, totalCost: 77 }]);
    expect(
      within(
        screen.getByRole('dialog', { name: 'Informações do ativo' }),
      ).getByText(/^R\$\s77,00$/),
    ).toBeTruthy();
    await refresh([]);
    expect(screen.getByText('Nenhuma posição nesta classe.')).toBeTruthy();
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    await refresh([{ ...position }]);
    expect(screen.getByRole('article', { name: 'REAL3' })).toBeTruthy();
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    await details();
    fireEvent.click(
      screen.getByRole('button', { name: 'Fechar informações do ativo' }),
    );
    menu();
    await refresh([{ ...position, currentPrice: 25 }]);
    expect(screen.getByRole('group', { name: 'Ações de REAL3' })).toBeTruthy();
    await refresh([]);
    expect(screen.queryByRole('group')).toBeNull();
    await refresh([{ ...position }]);
    expect(screen.queryByRole('group')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Ações do ativo REAL3' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    await details();
    fireEvent.keyDown(
      screen.getByRole('heading', { name: 'Informações do ativo' }),
      { key: 'Escape' },
    );
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    expect(requests.filter(url => url === '/api/wallet/7')).toHaveLength(7);
  });
  it('integra lista longa paginada, detalhes DTO, outra classe e reset de seleção/página entre carteiras', async () => {
    longPortfolio = true;
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    const list = screen.getByRole('region', { name: 'Lista de ativos' });
    expect(
      screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
    ).toBeNull();
    expect(list.querySelectorAll('article')).toHaveLength(10);
    expect(screen.queryByText('RES11')).toBeNull();
    expect(screen.queryByText('RENDA')).toBeNull();
    expect(
      screen.queryByRole('region', { name: 'Resumo da classe' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(list.querySelectorAll('article')).toHaveLength(2);
    expect(screen.getByRole('article', { name: 'RES11' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Página 1' }));
    const last = screen.getByRole('article', { name: 'RES8' });
    expect(screen.queryByText('Quantidade')).toBeNull();
    fireEvent.click(
      within(last).getByRole('button', { name: 'Ações do ativo RES8' }),
    );
    expect(screen.queryByText('Quantidade')).toBeNull();
    const requestsBeforeDetails = requests.filter(url =>
      url.startsWith('/api/wallet'),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Informação',
      }),
    );
    const panel = await screen.findByRole('dialog', {
      name: 'Informações do ativo',
    });
    await within(panel).findByText('Quantidade');
    for (const value of ['0,375', '17/11/2026 15:30'])
      expect(within(panel).getByText(value)).toBeTruthy();
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.parentElement?.className).toBe('equities__details-overlay');
    expect(list.closest('.equities__layout')?.className).toBe(
      'equities__layout',
    );
    for (const value of [11, 71, 23, 99])
      expect(
        within(panel).getByText(new RegExp(`^R\\$\\s${value},00$`)),
      ).toBeTruthy();
    expect(requests.filter(url => url.startsWith('/api/wallet'))).toEqual(
      requestsBeforeDetails,
    );
    expect(
      requests.every(url =>
        [
          '/api/wallet',
          '/api/wallet/infoBasica/7',
          '/api/wallet/7',
          '/api/wallet/7/transactions?page=0&size=5',
          '/api/wallet/scheduler/asset-price',
          '/api/currencies/USD-BRL',
        ].includes(url),
      ),
    ).toBe(true); // No invented detail GET; independent currency load may finish concurrently.
    fireEvent.keyDown(
      screen.getByRole('heading', { name: 'Informações do ativo' }),
      { key: 'Escape' },
    );
    expect(screen.queryByText('Quantidade')).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir detalhes de Renda fixa' }),
    );
    expect(screen.getByRole('heading', { name: 'Renda fixa' })).toBeTruthy();
    expect(screen.getByRole('article', { name: 'RENDA' })).toBeTruthy();
    expect(screen.queryByText('RES0')).toBeNull();
    expect(screen.queryByText(/Mostrar mais/)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    expect(screen.getByText('Exibindo 1–10 de 12 ativos')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Ações do ativo RES8' }),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Informação',
      }),
    );
    await screen.findByRole('dialog', { name: 'Informações do ativo' });

    fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    expect(screen.queryByRole('heading', { name: 'Ações' })).toBeNull();
    expect(screen.queryByText('RES8')).toBeNull();
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    const travelList = screen.getByRole('region', { name: 'Lista de ativos' });
    expect(
      screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
    ).toBeNull();
    expect(travelList.querySelectorAll('article')).toHaveLength(10);
    expect(screen.queryByText('VIA10')).toBeNull();
    expect(screen.queryByText('RES0')).toBeNull();
    expect(screen.getByText('11 ativos cadastrados')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(travelList.querySelectorAll('article')).toHaveLength(1);
    expect(screen.getByRole('article', { name: 'VIA10' })).toBeTruthy();
    expect(screen.queryByText('Quantidade')).toBeNull();
    expect(requests).toContain('/api/wallet/7');
    expect(requests).toContain('/api/wallet/12');
  });

  it('navega com IDs reais, separa custo/mercado, trata nulos, zero, classe vazia e troca de carteira', async () => {
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(
      within(
        screen.getByText('Distribuição da carteira').closest('section')!,
      ).getByRole('button', { name: /STOCK.*700,00/ }),
    );
    expect(await screen.findByRole('heading', { name: 'Ações' })).toBeTruthy();
    const row = within(screen.getByRole('article', { name: 'REAL3' }));
    expect(row.getByTitle('Valor de mercado').textContent).toMatch(
      /^R\$\s2,50$/,
    );
    fireEvent.click(row.getByRole('button', { name: 'Ações do ativo REAL3' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Informação',
      }),
    );
    const panel = await screen.findByRole('dialog', {
      name: 'Informações do ativo',
    });
    await within(panel).findByText('Quantidade');
    expect(within(panel).getByText(/^R\$\s1,25$/)).toBeTruthy();
    expect(within(panel).getByText('0,125')).toBeTruthy();
    expect(screen.queryByText('OUTRO')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir detalhes de Outros' }),
    );
    expect(screen.getByRole('heading', { name: 'Outros' })).toBeTruthy();
    const other = within(screen.getByRole('article', { name: 'OUTRO' }));
    expect(other.getByText(/Posição zerada/)).toBeTruthy();
    expect(other.getAllByText('Indisponível')).toHaveLength(2);
    expect(screen.getByText('1 ativo cadastrado')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Abrir detalhes de Fundos imobiliários',
      }),
    );
    expect(screen.getByText('Nenhuma posição nesta classe.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    fireEvent.click(
      screen.getByRole('button', { name: /Ver análise completa/ }),
    );
    expect(
      await screen.findByText('Nenhuma posição nesta carteira.'),
    ).toBeTruthy();
    expect(screen.getByText(/Viagem · 0 classes/)).toBeTruthy();
    expect(screen.queryByText('REAL3')).toBeNull();
    expect(requests).toContain('/api/wallet/7');
    expect(requests).toContain('/api/wallet/12');
    expect(requests.some(url => url.includes('/wallet/1/'))).toBe(false);
  });

  it('falha HTTP de posições não descarta resumo nem transforma indisponibilidade em carteira vazia', async () => {
    failPositions = true;
    renderApp();
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    expect((await screen.findByRole('alert')).textContent).toContain('ativos');
    fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
    expect(screen.getByText('Posições indisponíveis.')).toBeTruthy();
    expect(screen.queryByText('Nenhuma posição nesta carteira.')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    expect(screen.getByText('Posições indisponíveis.')).toBeTruthy();
    expect(screen.queryByText('Nenhuma posição nesta classe.')).toBeNull();
    expect(screen.getByText('Contagem indisponível')).toBeTruthy();
  });
});
