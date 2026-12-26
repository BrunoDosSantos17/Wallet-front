/// <reference types="node" />
import { createServer, type Server, type ServerResponse } from 'node:http';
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

// Real App/API/fetch over loopback HTTP, controlled contract fixtures only.
// This is not a Spring/H2/PostgreSQL/browser integration test.
const nativeFetch = globalThis.fetch;
let server: Server;
let origin: string;
let status = 200;
let holdPost = false;
let held: ServerResponse | null = null;
let failRefresh = false;
let committed = false;
let emptyWallets = false;
let completedPosts = 0;
let disconnectPost = false;
let conversionScenario = false;
let quoteReads = 0;
let marketCurrencyUnavailable = false;
const reads: string[] = [];
const bodies: string[] = [];
const messages: Record<number, string> = {
  400: 'Operação retroativa não permitida',
  404: 'Ticker não localizado',
  409: 'Saldo insuficiente para venda',
};

function finishPost(response: ServerResponse) {
  if (conversionScenario && !JSON.parse(bodies[bodies.length - 1]).conversion) {
    response.writeHead(409).end(JSON.stringify({code:'CONVERSION_REQUIRED',message:'Confirme USD para BRL',positionVersion:4,operationKey:'http-context'}));
    return;
  }
  if (status === 200) committed = true;
  response.writeHead(status).end(
    JSON.stringify(
      status === 200
        ? {
            nameWallet: 'Reserva',
            nameAsset: 'Ativo POST',
            quantity: 999,
            price: 999,
            date: '2026-11-21',
            id: 42,
            type: 'BUY',
            ticker: 'PETR4',
            transactionDate: '2026-11-20',
            ...(conversionScenario ? {currency:'BRL',originalCurrency:'USD',originalPrice:38.12,exchangeRate:'5.23',price:199.3676} : {}),
          }
        : { message: messages[status] },
    ),
  );
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    const url = request.url!;
    if (url === '/api/transactions/exchange-rate') {
      quoteReads += 1;
      response.end(JSON.stringify({rate:'5.123456789'}));
      return;
    }
    if (url === '/api/transactions/options') {
      response.end(JSON.stringify({assetTypes:[{code:'stock',label:'Ações'}],currencies:[{code:'BRL',label:'Real'},{code:'USD',label:'Dólar'}]}));
      return;
    }
    if (request.method === 'POST' && url === '/api/transactions') {
      let body = '';
      for await (const chunk of request) body += chunk.toString();
      bodies.push(body);
      if (disconnectPost) {
        response.destroy();
        return;
      }
      if (holdPost) held = response;
      else finishPost(response);
      return;
    }
    reads.push(url);
    if (/^\/api\/wallet\/\d+\/transactions\?/.test(url)) {
      const params = new URL(url, 'http://fixture').searchParams;
      response.end(JSON.stringify(historyPage([], Number(params.get('page')), Number(params.get('size')))));
    } else if (url === '/api/wallet') {
      response.end(
        JSON.stringify(
          emptyWallets
            ? []
            : [
                { id: 7, name: 'Reserva' },
                { id: 12, name: 'Viagem' },
              ],
        ),
      );
    } else if (url === '/api/wallet/scheduler/asset-price' && request.method === 'GET') {
      response.setHeader('Cache-Control', 'no-store');
      response.end(JSON.stringify({ enabled: false }));
    } else if (url.includes('/infoBasica/')) {
      if (committed && failRefresh) {
        response.writeHead(503).end('{}');
        return;
      }
      const total = marketCurrencyUnavailable ? 0 : url.endsWith('/12') ? 200 : committed ? 321 : 100;
      response.end(
        JSON.stringify({
          patrimonioTotal: total,
          avisos: marketCurrencyUnavailable ? ['PatrimonioParcial'] : [],
          rendaMensalEst: 0,
          ativosCarteira: 1,
          distribuicao: [
            {
              nomeAtivo: 'STOCK',
              valor: String(total),
              percentual: '100%',
              quantidade: '1',
              quantidadeAtivos: 1,
            },
          ],
        }),
      );
    } else if (url === '/api/wallet/7' || url === '/api/wallet/12') {
      if (committed && failRefresh) {
        response.writeHead(503).end('{}');
        return;
      }
      const travel = url.endsWith('/12');
      response.end(
        JSON.stringify({
          assetPositions: [
            {
              ticker: travel ? 'TRIP3' : 'PETR4',
              assetName: 'Ativo da API GET',
              assetType: 'STOCK',
              quantity: committed && !travel ? 3 : 1,
              averagePrice: 10,
              totalCost: committed && !travel ? 30 : 10,
              currency: marketCurrencyUnavailable ? 'USD' : 'BRL',
              quoteCurrency: marketCurrencyUnavailable ? null : 'BRL',
              currentPrice: marketCurrencyUnavailable ? null : 20,
              marketValue: marketCurrencyUnavailable ? null : committed && !travel ? 60 : 20,
              lastPriceUpdate: null,
            },
          ],
        }),
      );
    } else if (url === '/api/currencies/USD-BRL') {
      response.end(
        JSON.stringify({ bid: 5, code: 'USD', codein: 'BRL', name: 'Dólar' }),
      );
    } else response.writeHead(404).end('{}');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing loopback port');
  origin = `http://127.0.0.1:${address.port}`;
});
afterEach(() => {
  held?.destroy();
  held = null;
  vi.unstubAllGlobals();
  status = 200;
  holdPost = false;
  failRefresh = false;
  committed = false;
  emptyWallets = false;
  completedPosts = 0;
  disconnectPost = false;
  conversionScenario = false;
  quoteReads = 0;
  marketCurrencyUnavailable = false;
  reads.length = 0;
  bodies.length = 0;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve())),
  );
});

async function start() {
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const response = await nativeFetch(new URL(input, origin), init);
    if (input === '/api/transactions') {
      await response.clone().text();
      completedPosts += 1;
    }
    return response;
  });
  render(<App />);
  await screen.findByRole('region', { name: 'Resumo da carteira' });
  fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
  await screen.findByRole('table');
  expect(screen.queryByRole('dialog')).toBeNull();
  const add = screen.getByRole('button', { name: 'Registrar operação' });
  const overflow = document.body.style.overflow;
  add.focus();
  fireEvent.click(add);
  return { add, overflow };
}
async function expectRegistrationClosed({ add, overflow }: Awaited<ReturnType<typeof start>>) {
  // The dialog can disappear before React runs the passive cleanup.
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe(overflow);
    expect(document.activeElement).toBe(add);
    expect(screen.getByRole('button', { name: 'Registrar operação' })).toBe(add);
  });
}
async function fill(type = 'BUY') {
  await screen.findByRole('option', { name: 'Real' });
  for (const [name, value] of [
    ['Ticker', ' petr4 '],
    ['Quantidade', '0,123456789012'],
    ['Preço unitário', '38.12'],
    ['Data da operação', '20/11/2026'],
  ]) {
    fireEvent.change(screen.getByLabelText(new RegExp(`^${name}`)), {
      target: { value },
    });
  }
  fireEvent.change(screen.getByLabelText('Tipo de operação'), {
    target: { value: type },
  });
  fireEvent.change(screen.getByLabelText('Tipo de ativo'), { target: { value: 'stock' } });
  fireEvent.change(screen.getByLabelText('Moeda'), { target: { value: 'BRL' } });
}
function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
}
async function release() {
  await waitFor(() => expect(held).not.toBeNull());
  await act(async () => {
    finishPost(held!);
    held = null;
  });
}
function metric() {
  return within(
    screen.getByRole('region', { name: 'Resumo da carteira' }),
  ).getByText('Patrimônio total').parentElement!.textContent;
}

it('viewport HTTP: escopo acompanha navegação, popup e alerta ficam fora da lista e voltar restaura página normal', async () => {
  const registration = await start();
  const shell = document.querySelector('.app-shell')!;
  expect(shell.classList.contains('app-shell--transactions')).toBe(true);
  const main = screen.getByRole('main');
  const movements = screen.getByRole('region', { name: 'Movimentações' });
  expect(movements.querySelector('.transactions__scroll')).toBeNull();
  const list = movements.querySelector('.transactions__results')!;
  expect(main.contains(movements)).toBe(true);
  expect(list.contains(screen.getByRole('table'))).toBe(true);
  for (const control of [
    screen.getByRole('heading', { name: 'Movimentações' }),
    screen.getByRole('heading', { name: 'Operações recentes' }),
    screen.getByRole('button', { name: 'Registrar operação' }),
    screen.getByRole('dialog'),
  ]) expect(list.contains(control)).toBe(false);
  expect(screen.getByRole('dialog').closest('.transactions')).toBe(movements);
  expect(document.querySelector('.page-header')).toBeNull();

  await fill();
  status = 400;
  submit();
  const alert = await screen.findByRole('alert');
  expect(alert.closest('.alert-cards')?.parentElement).toBe(main);
  expect(list.contains(alert)).toBe(false);
  expect(shell.classList.contains('app-shell--transactions')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  await expectRegistrationClosed(registration);
  fireEvent.click(screen.getByRole('button', { name: /Voltar para carteira/ }));
  expect(shell.classList.contains('app-shell--transactions')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
  expect(document.querySelector('.page-header')).not.toBeNull();
  expect(shell.classList.contains('app-shell--transactions')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
  expect(shell.classList.contains('app-shell--transactions')).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(bodies).toHaveLength(1);
  expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(1);
});

it('QA-01 HTTP: unknown market currency shows API partiality without converting the USD cost or fabricating market values', async () => {
  marketCurrencyUnavailable = true;
  await start();
  fireEvent.click(screen.getByRole('button',{name:'Fechar'}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button',{name:'Visão geral'}));
  expect(screen.getByText('Valor parcial; há cotações sem moeda BRL comprovada ou indisponíveis')).toBeTruthy();
  expect(metric()).toMatch(/R\$\s*0,00/);
  expect(bodies).toHaveLength(0);
  expect(reads.filter(url=>url==='/api/wallet/7')).toHaveLength(1);
});

it('currency HTTP: challenge does not refresh, cancel does not post, CURRENT confirms explicit original request and reports applied rate', async () => {
  conversionScenario = true;
  await start();
  await fill();
  fireEvent.change(screen.getByLabelText('Moeda'), {target:{value:'USD'}});
  submit();
  await screen.findByRole('dialog',{name:'Confirmar conversão para BRL'});
  await waitFor(()=>expect(quoteReads).toBe(1));
  expect(bodies).toHaveLength(1);
  expect(reads.filter(url=>url==='/api/wallet/7')).toHaveLength(1);
  expect(committed).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Voltar sem registrar'}));
  expect(bodies).toHaveLength(1);
  submit();
  await screen.findByRole('dialog',{name:'Confirmar conversão para BRL'});
  await waitFor(()=>expect((screen.getByRole('button',{name:'Confirmar conversão'}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  await screen.findByText(/Taxa USD\/BRL aplicada: 5.23/);
  expect(bodies).toHaveLength(3);
  expect(JSON.parse(bodies[2])).toMatchObject({walletId:7,ticker:'PETR4',currency:'USD',price:38.12,conversion:{mode:'CURRENT',positionVersion:4,operationKey:'http-context'}});
  expect(JSON.parse(bodies[2]).conversion).not.toHaveProperty('rate');
  await waitFor(()=>expect(reads.filter(url=>url==='/api/wallet/7')).toHaveLength(2));
});

it('currency HTTP: manual rate is a numeric wire token', async () => {
  conversionScenario = true;
  await start(); await fill();
  fireEvent.change(screen.getByLabelText('Moeda'),{target:{value:'USD'}}); submit();
  await screen.findByRole('dialog',{name:'Confirmar conversão para BRL'});
  fireEvent.click(screen.getByLabelText('Cotação atual'));
  fireEvent.change(screen.getByLabelText('Cotação USD/BRL'),{target:{value:'5,12'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  await waitFor(()=>expect(bodies).toHaveLength(2));
  expect(bodies[1]).toContain('"rate":5.12');
  await screen.findByText(/Taxa USD\/BRL aplicada/);
});

it.each([200,409])('currency HTTP: old confirmed response %i cannot clear or alert a reopened wallet form', async responseStatus => {
  conversionScenario=true;
  await start();await fill();
  fireEvent.change(screen.getByLabelText('Moeda'),{target:{value:'USD'}});submit();
  await screen.findByRole('dialog',{name:'Confirmar conversão para BRL'});
  await waitFor(()=>expect((screen.getByRole('button',{name:'Confirmar conversão'}) as HTMLButtonElement).disabled).toBe(false));
  holdPost=true;
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  await waitFor(()=>expect(held).not.toBeNull());
  fireEvent.click(screen.getByRole('button',{name:/⇄.*Reserva/}));
  fireEvent.click(screen.getByRole('button',{name:'Viagem'}));
  await screen.findByRole('region',{name:'Resumo da carteira'});
  fireEvent.click(screen.getByRole('button',{name:'Movimentações'}));
  fireEvent.click(screen.getByRole('button',{name:'Registrar operação'}));
  await fill();
  fireEvent.change(screen.getByLabelText('Ticker'),{target:{value:'NEW12'}});
  status=responseStatus;
  await release();
  await waitFor(()=>expect(completedPosts).toBe(2));
  expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('NEW12');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('dialog',{name:'Confirmar conversão para BRL'})).toBeNull();
  expect(JSON.parse(bodies[1]).walletId).toBe(7);
  expect(reads.filter(url=>url==='/api/wallet/12')).toHaveLength(1);
});

describe('I2 — integração frontend HTTP local com fixtures', () => {
  it.each(
    (['BUY', 'SELL'] as const).flatMap(type =>
      ['BRL', 'USD'].flatMap(currency =>
        ['100.000,00', '100000,00', '999.999,99', '999999,99', '1.000.000,00', '1000000,00'].map(price => ({ type, currency, price })))),
  )('QA-02 HTTP: $type $currency preço $price envia token exato sem blur nem conversão automática', async ({ type, currency, price: value }) => {
    await start();
    await fill(type);
    fireEvent.change(screen.getByLabelText('Moeda'), { target: { value: currency } });
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    price.focus();
    fireEvent.change(price, { target: { value } });
    expect(price.value).toBe(value);
    expect(document.activeElement).toBe(price);
    // Direct submit while focused: no click-induced blur, same handler as implicit Enter.
    fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain(`"price":${value.replaceAll('.', '').replace(',', '.')}`);
    expect(JSON.parse(bodies[0])).toMatchObject({ type, currency, quantity: 0.123456789012 });
    expect(bodies[0]).not.toContain('"conversion"');
    expect(quoteReads).toBe(0);
    expect(screen.queryByRole('dialog', { name: /convers/i })).toBeNull();
    expect(price.value).toBe('');
    expect(price.placeholder).toBe('00,00');
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await waitFor(() => expect(metric()).toContain('321,00'));
  });

  it.each([
    ['1.000,00', '1000.00'],
    ['999.999,99', '999999.99'],
    ['1.000.000,00', '1000000.00'],
  ])('QA-02 HTTP: %s mantém magnitude e precisão no corpo bruto %s após ciclos blur', async (value, wire) => {
    await start();
    await fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    fireEvent.change(price, { target: { value } });
    for (let cycle = 0; cycle < 3; cycle++) {
      price.focus();
      fireEvent.blur(price);
      expect(price.value).toBe(value);
    }
    fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    // Assert the decimal wire token itself, not a floating-point reconstruction.
    expect(bodies[0]).toContain(`"price":${wire}`);
    expect(quoteReads).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await waitFor(() => expect(metric()).toContain('321,00'));
  });

  it.each(['1000000,01', '1.000.000,01', '9.007.199.254.740.993,12'])('teto %s recusa edição inteira sem HTTP e permite correção sem blur', async value => {
    await start(); await fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    const previous = price.value;
    fireEvent.change(price, { target: { value } });
    const feedback = within(screen.getByRole('dialog')).getByRole('status');
    expect(feedback.textContent).toContain('Preço unitário deve ser no máximo 1.000.000,00.');
    expect(price.getAttribute('aria-describedby')).toBe(feedback.id);
    expect(price.value).toBe(previous);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(bodies).toHaveLength(0);
    fireEvent.change(price, { target: { value: '1000000,00' } });
    expect(within(screen.getByRole('dialog')).queryByRole('status')).toBeNull();
    fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain('"price":1000000.00');
    expect(quoteReads).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await waitFor(() => expect(metric()).toContain('321,00'));
  });

  it('edição recusada em campo vazio não envia; submit explícito posterior usa somente preço retido válido', async () => {
    await start(); await fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    fireEvent.change(price, { target: { value: '' } });
    fireEvent.change(price, { target: { value: '1000001' } });
    expect(price.value).toBe('');
    fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
    expect(bodies).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toContain('preço maiores que zero');
    fireEvent.change(price, { target: { value: '1000000,00' } });
    fireEvent.change(price, { target: { value: '1000000,01' } });
    expect(price.value).toBe('1000000,00');
    expect(within(screen.getByRole('dialog')).getByRole('status').textContent).toContain('mantém o último valor válido');
    // Direct submit exercises the implicit-Enter handler, not native browser keyboard navigation.
    fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain('"price":1000000.00');
    expect(quoteReads).toBe(0);
    expect(within(screen.getByRole('dialog')).queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    await waitFor(() => expect(metric()).toContain('321,00'));
  });

  it.each([200, 409])(
    'QA-ENV-01: resposta antiga HTTP%i não limpa/fecha/alerta popup reaberto na mesma carteira',
    async oldStatus => {
      status = oldStatus;
      holdPost = true;
      await start();
      await fill();
      submit();
      await waitFor(() => expect(held).not.toBeNull());
      const oldDialog = screen.getByRole('dialog');
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
      fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
      const nextDialog = screen.getByRole('dialog');
      expect(nextDialog).not.toBe(oldDialog);
      await fill('SELL');
      fireEvent.change(screen.getByLabelText('Ticker'), {
        target: { value: 'VALE3' },
      });
      fireEvent.change(screen.getByLabelText('Quantidade'), {
        target: { value: '0' },
      });
      submit();
      const newAlert = screen.getByRole('alert');
      expect(newAlert.textContent).toContain('data válida');
      expect(bodies).toHaveLength(1);

      await release();
      await waitFor(() => expect(completedPosts).toBe(1));
      const afterOldReads = oldStatus === 200 ? 2 : 1;
      await waitFor(() => {
        expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(afterOldReads);
        expect(reads.filter(url => url === '/api/wallet/infoBasica/7')).toHaveLength(afterOldReads);
      });
      expect(screen.getByRole('dialog')).toBe(nextDialog);
      expect(screen.getByRole('alert')).toBe(newAlert);
      expect(screen.queryByText('Operação registrada')).toBeNull();
      expect(screen.queryByText(messages[409])).toBeNull();
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('VALE3');
      expect((screen.getByLabelText('Quantidade') as HTMLInputElement).value).toBe('0');
      expect((screen.getByLabelText('Tipo de operação') as HTMLSelectElement).value).toBe('SELL');
      expect((screen.getByRole('button', { name: 'Registrar' }) as HTMLButtonElement).disabled).toBe(false);
      expect(JSON.parse(bodies[0]).walletId).toBe(7);
      expect(reads.some(url => url.endsWith('/12'))).toBe(false);

      // New instance still owns its own synchronous duplicate-submit guard.
      status = 200;
      fireEvent.change(screen.getByLabelText('Quantidade'), {
        target: { value: '2' },
      });
      act(() => {
        submit();
        fireEvent.submit(screen.getByRole('form', { name: 'Registro manual de operação' }));
      });
      await waitFor(() => expect(held).not.toBeNull());
      expect(bodies).toHaveLength(2);
      expect(JSON.parse(bodies[1])).toMatchObject({ walletId: 7, ticker: 'VALE3', type: 'SELL', quantity: 2 });
      expect(screen.queryByRole('alert')).toBeNull();
      expect((screen.getByRole('button', { name: 'Registrar' }) as HTMLButtonElement).disabled).toBe(true);
      expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(afterOldReads);
      await release();
      await screen.findByText('Operação registrada');
      await waitFor(() => {
        expect(completedPosts).toBe(2);
        expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(afterOldReads + 1);
        expect(reads.filter(url => url === '/api/wallet/infoBasica/7')).toHaveLength(afterOldReads + 1);
      });
      expect(screen.getByRole('dialog')).toBe(nextDialog);
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
      expect(bodies).toHaveLength(2);
    },
  );

  it('trocar carteira antes do envio descarta popup/campos; próximo + captura novo destino', async () => {
    await start();
    await fill('SELL');
    fireEvent.click(screen.getByRole('button', { name: /⇄.*Reserva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
    await screen.findByRole('region', { name: 'Resumo da carteira' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bodies).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Tipo de operação') as HTMLSelectElement).value).toBe('BUY');
    await fill();
    submit();
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    expect(JSON.parse(bodies[0]).walletId).toBe(12);
    await waitFor(() => expect(reads.filter(url => url === '/api/wallet/12')).toHaveLength(2));
    await waitFor(() => expect(reads.filter(url => url === '/api/wallet/infoBasica/12')).toHaveLength(2));
  });

  it('popup fecha após saída sem POST, restaura + e reabre limpo para registro', async () => {
    const registration = await start();
    await fill('SELL');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.getByRole('dialog').parentElement!.className).toContain('--closing');
    await expectRegistrationClosed(registration);
    expect(bodies).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Tipo de operação') as HTMLSelectElement).value).toBe('BUY');
    await fill();
    submit();
    await screen.findByText('Operação registrada');
    expect(bodies).toHaveLength(1);
    expect(JSON.parse(bodies[0]).walletId).toBe(7);
    await waitFor(() => expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(2));
    await waitFor(() => expect(reads.filter(url => url === '/api/wallet/infoBasica/7')).toHaveLength(2));
  });

  it('QA-01: polling antigo já consumido, entregue após refreshPOST, não sobrescreve resumo nem posições novos', async () => {
    const interval = vi.spyOn(window, 'setInterval');
    let releaseOld!: () => void;
    const deliveryGate = new Promise<void>(resolve => {
      releaseOld = resolve;
    });
    let retainPolling = false;
    const consumed: Array<{
      url: string;
      value: unknown;
      bodyUsed: boolean;
      signal: AbortSignal | null | undefined;
    }> = [];
    const deliveries: Promise<unknown>[] = [];
    const delivered: string[] = [];

    try {
      await start();
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      expect(metric()).toContain('100,00');
      fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
      fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
      const polling = interval.mock.calls
        .filter(([, delay]) => delay === 300000)
        .at(-1)?.[0];
      if (typeof polling !== 'function')
        throw new Error('Missing active wallet polling callback');

      vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
        // Capture this choice before nativeFetch awaits. Only the polling pair
        // is retained; POST and its subsequent refresh still use real HTTP.
        const retain =
          retainPolling &&
          (input === '/api/wallet/infoBasica/7' || input === '/api/wallet/7');
        const response = await nativeFetch(new URL(input, origin), init);
        if (retain) {
          const readJson = response.json.bind(response);
          response.json = () => {
            const delivery = readJson().then(async value => {
              // Body has already been received and parsed. Aborting fetch can
              // no longer prevent this successful old value from arriving.
              consumed.push({
                url: input,
                value,
                bodyUsed: response.bodyUsed,
                signal: init?.signal,
              });
              await deliveryGate;
              delivered.push(input);
              return value;
            });
            deliveries.push(delivery);
            return delivery;
          };
        }
        return response;
      });

      retainPolling = true;
      act(() => {
        polling();
      });
      await waitFor(() => expect(consumed).toHaveLength(2));
      retainPolling = false;
      expect(
        consumed.every(
          item => item.bodyUsed && item.signal && !item.signal.aborted,
        ),
      ).toBe(true);
      expect(
        consumed.find(item => item.url.includes('infoBasica'))?.value,
      ).toEqual(expect.objectContaining({ patrimonioTotal: 100 }));
      expect(
        consumed.find(item => item.url === '/api/wallet/7')?.value,
      ).toEqual(
        expect.objectContaining({
          assetPositions: [expect.objectContaining({ quantity: 1 })],
        }),
      );

      await fill();
      submit();
      await screen.findByText('Operação registrada');
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      await waitFor(() => expect(metric()).toContain('321,00'));
      expect(delivered).toHaveLength(0);
      expect(consumed.every(item => item.signal?.aborted)).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Ações do ativo PETR4' }),
      );
      fireEvent.click(screen.getByRole('button', { name: /Informação/ }));
      const details = await screen.findByRole('dialog');
      await waitFor(() =>
        expect(details.textContent).toContain('Ativo da API GET'),
      );
      expect(within(details).getByText('3')).toBeTruthy();

      // Release only after both refreshed values have been rendered. Await the
      // delivery promises and React work, not a guessed timeout or network timer.
      await act(async () => {
        releaseOld();
        await Promise.all(deliveries);
      });
      expect(delivered).toHaveLength(2);
      expect(within(screen.getByRole('dialog')).getByText('3')).toBeTruthy();
      expect(within(screen.getByRole('dialog')).queryByText('1')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      expect(metric()).toContain('321,00');
      expect(metric()).not.toContain('100,00');
      expect(bodies).toHaveLength(1);
      expect(
        reads.filter(url => url === '/api/wallet/infoBasica/7'),
      ).toHaveLength(3);
      expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(3);
      expect(
        screen.queryByText('Não foi possível carregar os dados da carteira.'),
      ).toBeNull();
    } finally {
      retainPolling = false;
      await act(async () => {
        releaseOld();
        await Promise.allSettled(deliveries);
      });
      interval.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it.each(['BUY', 'SELL'])(
    '%s captura destino e payload, bloqueia repetição e confirma com GETs, não com valores POST',
    async type => {
      holdPost = true;
      await start();
      expect(screen.getByRole('dialog').textContent).not.toMatch(/Reserva|ID 7|Tipo validado|Carteira de destino/);
      expect(screen.queryByText('Prévia de demonstração.')).toBeNull();
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Registrar compra ou venda' }),
      );
      await fill(type);
      fireEvent.change(screen.getByLabelText('Preço unitário'), {
        target: { value: '100000,00' },
      });
      fireEvent.blur(screen.getByLabelText('Preço unitário'));
      expect((screen.getByLabelText('Preço unitário') as HTMLInputElement).value).toBe('100.000,00');
      // Invalid semantic calendar date must not reach the HTTP fixture.
      fireEvent.change(screen.getByLabelText(/^Data da operação/), {
        target: { value: '31/02/2026' },
      });
      submit();
      expect(bodies).toHaveLength(0);
      fireEvent.change(screen.getByLabelText(/^Data da operação/), {
        target: { value: '20/11/2026' },
      });
      act(() => {
        submit();
        fireEvent.submit(
          screen.getByRole('form', { name: 'Registro manual de operação' }),
        );
      });
      await waitFor(() => expect(bodies).toHaveLength(1));
      expect((screen.getByRole('button', { name: 'Fechar' }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(screen.getByRole('dialog').parentElement!.className).not.toContain('--closing');
      expect(bodies[0]).toContain('"quantity":0.123456789012');
      expect(bodies[0]).toContain('"price":100000.00');
      expect(JSON.parse(bodies[0])).toEqual({
        walletId: 7,
        assetType: 'stock',
        currency: 'BRL',
        ticker: 'PETR4',
        type,
        quantity: 0.123456789012,
        price: 100000,
        date: '20/11/2026',
      });
      expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(1);
      expect(
        reads.filter(url => url === '/api/wallet/infoBasica/7'),
      ).toHaveLength(1);
      expect(screen.queryByText('Operação registrada')).toBeNull();
      await release();
      await screen.findByText('Operação registrada');
      await waitFor(() =>
        expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(2),
      );
      expect(
        reads.filter(url => url === '/api/wallet/infoBasica/7'),
      ).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      await waitFor(() => expect(metric()).toContain('321,00'));
      expect(metric()).not.toContain('999');
      fireEvent.click(screen.getByRole('button', { name: 'Carteira' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'Abrir detalhes de Ações' }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Ações do ativo PETR4' }),
      );
      fireEvent.click(screen.getByRole('button', { name: /Informação/ }));
      const details = await screen.findByRole('dialog');
      await waitFor(() =>
        expect(details.textContent).toContain('Ativo da API GET'),
      );
      expect(within(details).getByText('3')).toBeTruthy();
      expect(details.textContent).not.toContain('999');
    },
  );

  it.each([400, 404, 409])(
    'erro HTTP%i preserva inputs e não confirma nem dispara GETs de sucesso',
    async code => {
      status = code;
      await start();
      await fill('SELL');
      submit();
      await screen.findByText(messages[code]);
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe(
        ' petr4 ',
      );
      expect(
        (screen.getByLabelText('Quantidade') as HTMLInputElement).value,
      ).toBe('0,123456789012');
      expect(
        (screen.getByLabelText('Tipo de operação') as HTMLSelectElement).value,
      ).toBe('SELL');
      expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(1);
      expect(
        reads.filter(url => url === '/api/wallet/infoBasica/7'),
      ).toHaveLength(1);
      expect(screen.queryByText('Operação registrada')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
      expect(metric()).toContain('100,00');
    },
  );

  it('sucesso financeiro seguido de falha de leitura mantém dados antigos e avisa desatualização', async () => {
    failRefresh = true;
    await start();
    await fill();
    submit();
    await screen.findByText('Operação registrada');
    await screen.findByText('Não foi possível carregar os dados da carteira.');
    expect(
      screen.getByText(/Não foi possível atualizar os ativos/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
    expect(metric()).toContain('100,00');
    expect(metric()).not.toContain('999');
  });

  it.each([200, 409])(
    'trocar carteira com POST pendente (%i) não cancela operação nem atualiza/suja destino novo',
    async code => {
      status = code;
      holdPost = true;
      await start();
      await fill();
      submit();
      await waitFor(() => expect(bodies).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: /⇄.*Reserva/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Viagem' }));
      await screen.findByRole('region', { name: 'Resumo da carteira' });
      expect(metric()).toContain('200,00');
      await release();
      // Flush the HTTP completion; POST is deliberately not aborted on unmount.
      await waitFor(() => expect(completedPosts).toBe(1));
      expect(JSON.parse(bodies[0]).walletId).toBe(7);
      expect(reads.filter(url => url === '/api/wallet/12')).toHaveLength(1);
      expect(
        reads.filter(url => url === '/api/wallet/infoBasica/12'),
      ).toHaveLength(1);
      expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(1);
      expect(metric()).toContain('200,00');
      fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Registrar operação' }));
      expect(screen.getByRole('dialog').textContent).not.toMatch(/Viagem|ID 12|Tipo validado/);
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe(
        '',
      );
      expect(screen.queryByText('Operação registrada')).toBeNull();
      expect(screen.queryByText(messages[409])).toBeNull();
    },
  );

  it('conexão interrompida mantém campos, não faz retry nem confirma sucesso', async () => {
    disconnectPost = true;
    await start();
    await fill();
    submit();
    await screen.findByText(
      'Não foi possível confirmar a operação. Confira a carteira antes de reenviar.',
    );
    expect(bodies).toHaveLength(1);
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe(
      ' petr4 ',
    );
    expect(reads.filter(url => url === '/api/wallet/7')).toHaveLength(1);
    expect(screen.queryByText('Operação registrada')).toBeNull();
  });

  it('sem carteira não oferece envio de operação', async () => {
    emptyWallets = true;
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
      nativeFetch(new URL(input, origin), init),
    );
    render(<App />);
    await screen.findByText(/Nenhuma carteira cadastrada. Crie/);
    fireEvent.click(screen.getByRole('button', { name: 'Movimentações' }));
    expect(
      screen.queryByRole('button', { name: 'Registrar operação' }),
    ).toBeNull();
    expect(bodies).toHaveLength(0);
  });
});
