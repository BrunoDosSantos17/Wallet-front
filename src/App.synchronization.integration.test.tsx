/// <reference types="node" />
import { createServer, type Server, type ServerResponse } from 'node:http';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { historyPage } from './test/historyFixtures';

// App/hooks/API/fetch/HTTP are real. Only the loopback backend is a contract fixture.
const nativeFetch = globalThis.fetch;
let server: Server, origin: string;
let enabled = false, stateStatus = 200, commandStatus = 200, refreshStatus = 200;
let malformed = false, updated = false, holdState = false, holdCommand = false, holdRefresh = false;
let stateResponses: ServerResponse[] = [], commandResponses: ServerResponse[] = [], refreshResponses: ServerResponse[] = [];
let failures: string[] = [];
const requests: Array<{ method: string; path: string; body: string }> = [];
const summary = (value = 700) => ({ patrimonioTotal: value, rendaMensalEst: 0, ativosCarteira: 2,
  distribuicao: [{ nomeAtivo: 'STOCK', percentual: '100,00%', valor: String(value), quantidade: '2', quantidadeAtivos: 2 }], avisos: [] });
const position = (ticker: string) => ({
  ticker, assetName: ticker, assetType: 'STOCK', quantity: 1, averagePrice: 10, totalCost: 10,
  currentPrice: updated && ticker === 'OK3' ? 321 : 20,
  marketValue: updated && ticker === 'OK3' ? 321 : 20,
  quoteCurrency: 'BRL', currency: 'BRL',
  lastPriceUpdate: updated && ticker === 'OK3' ? '2026-12-21T12:00:00' : '2026-12-19T10:00:00',
});
function sendState(res: ServerResponse) {
  res.writeHead(stateStatus, { 'Cache-Control': 'no-store' }).end(JSON.stringify({ enabled }));
}
function sendCommand(res: ServerResponse) {
  res.setHeader('Content-Type', 'text/plain');
  res.writeHead(commandStatus).end(commandStatus === 200 ? 'Comando recebido' : 'Falha');
}
function sendRefresh(res: ServerResponse) {
  if (refreshStatus === 200) updated = true;
  res.writeHead(refreshStatus).end(malformed ? '{}' : JSON.stringify(
    refreshStatus === 404 || refreshStatus === 500 ? { message: 'Erro' } :
      { summary: summary(updated ? 321 : 700), failedTickers: failures },
  ));
}
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk.toString();
    const path = req.url!, method = req.method!;
    requests.push({ method, path, body });
    res.setHeader('Content-Type', 'application/json');
    if (path === '/api/wallet/scheduler/asset-price' && method === 'GET') {
      if (holdState) stateResponses.push(res); else sendState(res);
    } else if (/^\/api\/wallet\/scheduler\/asset-price\/(ATIVAR|DESATIVAR)$/.test(path) && method === 'POST') {
      if (commandStatus === 200) enabled = path.endsWith('/ATIVAR');
      if (holdCommand) commandResponses.push(res); else sendCommand(res);
    } else if (/^\/api\/wallet\/\d+\/price-refresh$/.test(path) && method === 'POST') {
      if (holdRefresh) refreshResponses.push(res); else sendRefresh(res);
    } else if (path === '/api/wallet' && method === 'GET') {
      res.end(JSON.stringify([{ id: 7, name: 'Reserva' }, { id: 12, name: 'Viagem' }]));
    } else if (/^\/api\/wallet\/infoBasica\/(7|12)$/.test(path) && method === 'GET') {
      res.end(JSON.stringify(summary(path.endsWith('/12') ? 1200 : updated ? 321 : 700)));
    } else if (/^\/api\/wallet\/(7|12)$/.test(path) && method === 'GET') {
      res.end(JSON.stringify({ assetPositions: [position('OK3'), position('FAIL3')] }));
    } else if (/^\/api\/wallet\/\d+\/transactions\?/.test(path)) {
      const query = new URL(path, 'http://fixture').searchParams;
      res.end(JSON.stringify(historyPage([], Number(query.get('page')), Number(query.get('size')))));
    } else if (path === '/api/currencies/USD-BRL') {
      res.end(JSON.stringify({ bid: 5, code: 'USD', codein: 'BRL', name: 'Dólar' }));
    } else res.writeHead(404).end('{}');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No fixture port');
  origin = `http://127.0.0.1:${address.port}`;
});
beforeEach(() => {
  enabled = false; stateStatus = commandStatus = refreshStatus = 200;
  malformed = updated = holdState = holdCommand = holdRefresh = false;
  failures = []; requests.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    nativeFetch(typeof input === 'string' ? new URL(input, origin) : input, init));
});
afterEach(() => {
  for (const res of [...stateResponses, ...commandResponses, ...refreshResponses]) if (!res.writableEnded) res.end('{}');
  stateResponses = []; commandResponses = []; refreshResponses = [];
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});
const count = (path: string) => requests.filter(req => req.path === path).length;
const manual = () => screen.getByRole('button', { name: 'Sincronizar dados da carteira' }) as HTMLButtonElement;
const total = () => within(screen.getByRole('region', { name: 'Resumo da carteira' })).getAllByText(/R\$/)[0].textContent;
async function ready() {
  await screen.findByRole('region', { name: 'Resumo da carteira' });
  await waitFor(() => expect(manual().disabled).toBe(false));
}
function switchWallet() {
  fireEvent.click(screen.getByRole('button', { name: /⇄\s*Reserva/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
}

it('remoto OFF, manual independente, POST sem body e GETs canônicos posteriores com falha parcial legível', async () => {
  failures = ['FAIL3']; holdRefresh = true;
  render(<App />); await ready();
  expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
  expect(screen.getByText(/todas as carteiras desta instância/)).toBeTruthy();
  fireEvent.click(manual()); fireEvent.click(manual()); fireEvent.click(manual());
  await waitFor(() => expect(refreshResponses).toHaveLength(1));
  expect(manual().disabled).toBe(true);
  expect(count('/api/wallet/infoBasica/7')).toBe(1);
  await act(async () => sendRefresh(refreshResponses[0]));
  await waitFor(() => expect(total()).toContain('321,00'));
  expect(screen.getByRole('alert').textContent).toContain('Sincronização parcial. Falha em: FAIL3');
  expect(screen.getByRole('alert').textContent).not.toContain('sem falhas');
  expect(count('/api/wallet/7/price-refresh')).toBe(1);
  expect(count('/api/wallet/infoBasica/7')).toBe(2);
  expect(count('/api/wallet/7')).toBe(2);
  expect(requests.find(req => req.path.endsWith('/price-refresh'))).toEqual({
    method: 'POST', path: '/api/wallet/7/price-refresh', body: '',
  });
  expect(requests.some(req => req.path.includes('/atualizar'))).toBe(false);
  expect(requests.some(req => req.method === 'POST' && req.path.includes('/scheduler/'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }));
  fireEvent.click(await screen.findByRole('button', { name: /Ações do ativo FAIL3/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Informação' }));
  await screen.findByText(/19\/12\/2026/);
});

it('estado desconhecido/carregando não presume AUTO; erro inicial possui retry sem bloquear manual', async () => {
  holdState = true;
  render(<App />); await ready();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText('CONSULTANDO')).toBeTruthy();
  expect(manual().disabled).toBe(false);
  stateStatus = 503;
  await waitFor(() => expect(stateResponses).toHaveLength(1));
  await act(async () => sendState(stateResponses[0]));
  expect(await screen.findByRole('alert')).toBeTruthy();
  holdState = false; stateStatus = 200;
  fireEvent.click(screen.getByRole('button', { name: 'Consultar estado novamente' }));
  await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false'));
  expect(count('/api/wallet/scheduler/asset-price')).toBe(2);
});

it.each([409, 500])('comando falha HTTP %s, reconcilia sem reenviar e preserva remoto OFF', async status => {
  commandStatus = status; holdCommand = true;
  render(<App />); await ready();
  const toggle = screen.getByRole('switch');
  fireEvent.click(toggle); fireEvent.click(toggle);
  await waitFor(() => expect(commandResponses).toHaveLength(1));
  expect((toggle as HTMLButtonElement).disabled).toBe(true);
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  await act(async () => sendCommand(commandResponses[0]));
  expect((await screen.findByRole('alert')).textContent).toContain('confirmar o comando');
  expect(count('/api/wallet/scheduler/asset-price/ATIVAR')).toBe(1);
  expect(count('/api/wallet/scheduler/asset-price')).toBe(2);
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(manual().disabled).toBe(false);
});

it('ativa/desativa global confirmado por GET, carteira não é recarregada e troca mantém OFF', async () => {
  render(<App />); await ready();
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'));
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false'));
  expect(count('/api/wallet/infoBasica/7')).toBe(1);
  switchWallet(); await ready();
  expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
  expect(count('/api/wallet/scheduler/asset-price')).toBe(3);
  expect(requests.filter(req => req.method === 'POST')).toEqual([
    { method: 'POST', path: '/api/wallet/scheduler/asset-price/ATIVAR', body: '' },
    { method: 'POST', path: '/api/wallet/scheduler/asset-price/DESATIVAR', body: '' },
  ]);
});

it.each([502, 504, 404, 500, 'malformed'] as const)('refresh %s não declara sucesso; relê sem apagar último estado', async mode => {
  refreshStatus = typeof mode === 'number' ? mode : 200;
  malformed = mode === 'malformed'; failures = ['FAIL3'];
  render(<App />); await ready();
  fireEvent.click(manual());
  expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível');
  expect(screen.getByRole('alert').textContent).not.toContain('sem falhas');
  await waitFor(() => expect(manual().disabled).toBe(false));
  expect(total()).toContain(mode === 'malformed' ? '321,00' : '700,00');
  expect(count('/api/wallet/infoBasica/7')).toBe(2);
  if (mode === 504) expect(screen.getByRole('alert').textContent).toContain('tempo limite');
});

it('conclusão manual da carteira antiga não alerta nem recarrega seleção nova', async () => {
  holdRefresh = true; failures = ['FAIL3'];
  render(<App />); await ready();
  fireEvent.click(manual());
  await waitFor(() => expect(refreshResponses).toHaveLength(1));
  switchWallet(); await ready();
  expect(total()).toContain('1.200,00');
  await act(async () => sendRefresh(refreshResponses[0]));
  await waitFor(() => expect(count('/api/wallet/12')).toBe(1));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(total()).toContain('1.200,00');
  expect(count('/api/wallet/infoBasica/12')).toBe(1);
  expect(count('/api/wallet/7/price-refresh')).toBe(1);
  expect(count('/api/wallet/12/price-refresh')).toBe(0);
});

it('lista vazia de falhas não inventa quantidade de sucessos nem data da última cotação', async () => {
  render(<App />); await ready();
  fireEvent.click(manual());
  expect((await screen.findByRole('alert')).textContent).toContain('Consulta concluída sem falhas');
  expect(screen.getByRole('alert').textContent).toContain('sem atualização elegível');
  await waitFor(() => expect(total()).toContain('321,00'));
  expect(screen.getByText(/não indica a data das cotações/)).toBeTruthy();
  expect(count('/api/wallet/7/price-refresh')).toBe(1);
});

it('polling HTTP já consumido mas retido até depois do POST manual não sobrescreve fontes atuais', async () => {
  const interval = vi.spyOn(window, 'setInterval');
  let capture = false, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const consumed: Response[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : String(input);
    const response = await nativeFetch(new URL(url, origin), init);
    if (capture && (url === '/api/wallet/infoBasica/7' || url === '/api/wallet/7')) {
      const json = response.json.bind(response);
      response.json = async () => {
        const value = await json();
        consumed.push(response);
        await gate;
        return value;
      };
    }
    return response;
  });
  try {
    render(<App />); await ready();
    const poll = interval.mock.calls.filter(([, delay]) => delay === 300_000).at(-1)?.[0];
    if (typeof poll !== 'function') throw new Error('Missing wallet polling callback');
    capture = true;
    act(() => poll());
    await waitFor(() => expect(consumed).toHaveLength(2));
    expect(consumed.every(response => response.bodyUsed)).toBe(true);
    capture = false;
    // A newer polling read releases the real UI control while the older
    // response bodies stay retained, even across the subsequent manual POST.
    act(() => poll());
    await waitFor(() => expect(manual().disabled).toBe(false));
    fireEvent.click(manual());
    await waitFor(() => expect(total()).toContain('321,00'));
    expect(screen.getByRole('alert').textContent).toContain('sem falhas');
    await act(async () => release());
    expect(total()).toContain('321,00');
    expect(count('/api/wallet/7/price-refresh')).toBe(1);
    expect(count('/api/wallet/infoBasica/7')).toBe(4);
  } finally { release(); }
});
