import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTransaction, getTransactionOptions } from '../../api/wallet';
import { TransactionForm } from './TransactionForm';

vi.mock('../../api/wallet', async importOriginal => ({ ...await importOriginal<typeof import('../../api/wallet')>(), createTransaction: vi.fn(), getTransactionOptions: vi.fn() }));
const post = vi.mocked(createTransaction);
const onComplete = vi.fn();

function Popup() {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)}>Registrar operação</button>
    {open && <TransactionForm walletId={7} onClose={() => setOpen(false)} onComplete={onComplete} />}
  </>;
}

function openPopup() {
  const trigger = screen.getByRole('button', { name: 'Registrar operação' });
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
}

function fill() {
  for (const [label, value] of [
    ['Ticker', ' petr4 '],
    ['Quantidade', '0,123456789012'],
    ['Preço unitário', '38.12'],
    ['Data da operação', '29/02/2024'],
  ])
    fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), {
      target: { value },
    });
  fireEvent.change(screen.getByLabelText('Tipo de ativo'), { target: { value: 'stock' } });
  fireEvent.change(screen.getByLabelText('Moeda'), { target: { value: 'BRL' } });
}
function submit() {
  fireEvent.submit(
    screen.getByRole('form', { name: 'Registro manual de operação' }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTransactionOptions).mockResolvedValue({
    assetTypes: [{ code: 'stock', label: 'Ações' }, { code: 'stock_abroad', label: 'Ações no exterior' }],
    currencies: [{ code: 'BRL', label: 'Real' }, { code: 'USD', label: 'Dólar' }],
  });
  post.mockResolvedValue({
    nameWallet: 'Reserva',
    nameAsset: 'Petrobras',
    quantity: 1,
    price: 38,
    date: '2026-11-21',
  });
});
afterEach(() => vi.useRealTimers());

describe('Registro manual', () => {
  it.each(['999999,99', '999.999,99', '1000000,00', '1.000.000,00'])('preço limite %s envia exato sem blur', async value => {
    render(<Popup />); openPopup(); await act(async () => {}); fill();
    fireEvent.change(screen.getByLabelText('Preço unitário'), { target: { value } });
    submit(); await act(async () => {});
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: value.replaceAll('.', '').replace(',', '.') }));
  });

  it.each(['1000001', '1000000.01', '1000000,01', '1.000.000,01', '9007199254740993,12'])('edição %s é recusada inteira mantendo preço válido; corrigir limpa aviso', async value => {
    render(<Popup />); openPopup(); await act(async () => {}); fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    fireEvent.change(price, { target: { value } });
    expect(price.value).toBe('38.12');
    const feedback = screen.getByRole('status');
    expect(feedback.textContent).toContain('Preço unitário deve ser no máximo 1.000.000,00.');
    expect(feedback.textContent).toContain('mantém o último valor válido');
    expect(price.getAttribute('aria-describedby')).toBe(feedback.id);
    expect(price.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: /^Registrar$/ }).hasAttribute('disabled')).toBe(false);
    expect(post).not.toHaveBeenCalled();
    fireEvent.blur(price);
    expect(price.value).toBe('38,12');
    fireEvent.change(price, { target: { value: '1000000,00' } });
    expect(screen.queryByRole('status')).toBeNull();
    expect(price.hasAttribute('aria-describedby')).toBe(false);
    fireEvent.blur(price); expect(price.value).toBe('1.000.000,00');
    submit(); await act(async () => {});
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: '1000000.00' }));
  });

  it('não acrescenta inteiros/centavos acima do teto; apagar e redigitar milhares continua possível', async () => {
    render(<Popup />); openPopup(); await act(async () => {});
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    for (const value of ['1', '10', '100', '1000', '10000', '100000', '1000000']) {
      fireEvent.change(price, { target: { value } });
      expect(price.value).toBe(value);
    }
    fireEvent.change(price, { target: { value: '10000001' } });
    expect(price.value).toBe('1000000');
    fireEvent.change(price, { target: { value: '1000000,00' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(price, { target: { value: '1000000,01' } });
    expect(price.value).toBe('1000000,00');
    fireEvent.change(price, { target: { value: '100000,00' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(price, { target: { value: '' } });
    fireEvent.change(price, { target: { value: '1.000.000,01' } });
    expect(price.value).toBe('');
    expect(price.placeholder).toBe('00,00');
    expect(screen.getByRole('status').textContent).toContain('Edição recusada');
    fireEvent.change(price, { target: { value: '1000,00' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.blur(price);
    expect(price.value).toBe('1.000,00');
    expect(post).not.toHaveBeenCalled();
  });

  it('submit explícito enquanto aviso existe envia somente último preço válido, nunca edição rejeitada', async () => {
    render(<Popup />); openPopup(); await act(async () => {}); fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    price.focus();
    for (const value of ['1000001', '1000002', '1000003']) fireEvent.change(price, { target: { value } });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(price.value).toBe('38.12');
    submit(); await act(async () => {});
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: '38.12' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(['100000,00', '100.000,00'])('reblur/refocus de %s não muda magnitude; submit direto sem blur conserva preço', async value => {
    render(<Popup />);
    openPopup();
    await act(async () => {});
    fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    fireEvent.change(price, { target: { value } });
    for (let cycle = 0; cycle < 3; cycle++) {
      price.focus();
      fireEvent.blur(price);
      expect(price.value).toBe('100.000,00');
    }
    price.focus();
    // Restore the requested raw/grouped text and submit while price still owns focus.
    // This exercises the submit handler used by implicit Enter, not native browser Enter.
    fireEvent.change(price, { target: { value } });
    for (const invalid of ['100.000000', '100000.009', '100.000,009']) {
      fireEvent.change(price, { target: { value: invalid } });
      expect(price.value).toBe(value);
    }
    expect(document.activeElement).toBe(price);
    submit();
    await act(async () => {});
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: '100000.00' }));
  });

  it.each(['1,', '1.', '100.000,', ',', '.'])('separador parcial %s não envia nem muda escala; corrigir permite envio sem blur', async partial => {
    render(<Popup />);
    openPopup();
    await act(async () => {});
    fill();
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    fireEvent.change(price, { target: { value: partial } });
    fireEvent.blur(price);
    expect(price.value).toBe(partial);
    submit();
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(price, { target: { value: '1000,00' } });
    price.focus();
    submit();
    await act(async () => {});
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: '1000.00' }));
  });

  it('preço vazio tem placeholder acessível, sem maxlength, aceita mais de quatro caracteres e rejeita edições inválidas inteiras', async () => {
    render(<Popup />);
    openPopup();
    await act(async () => {});
    const price = screen.getByRole('textbox', { name: 'Preço unitário' }) as HTMLInputElement;
    expect(price.value).toBe('');
    expect(price.placeholder).toBe('00,00');
    expect(price.hasAttribute('maxlength')).toBe(false);
    fill();
    fireEvent.change(price, { target: { value: '100000,00' } });
    fireEvent.blur(price);
    expect(price.value).toBe('100.000,00');
    // A full replacement also represents the value after a paste; no silent truncation.
    for (const value of ['12345,678', '12345.678', '-1', '+1', '1e4', '1E4', 'abc', '1.23,45', '1,234.56', '12 345,67']) {
      fireEvent.change(price, { target: { value } });
      expect(price.value).toBe('100.000,00');
    }
    submit();
    await act(async () => {});
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ price: '100000.00' }));
    expect(price.value).toBe('');
    expect(price.placeholder).toBe('00,00');
  });

  it('preserva digitação, seleção e exclusão antes de agrupar no blur; aceita colagem BR sem mudar magnitude', async () => {
    render(<Popup />);
    openPopup();
    await act(async () => {});
    const price = screen.getByLabelText('Preço unitário') as HTMLInputElement;
    for (const value of ['1', '10', '100', '1000', '1000,', '1000,0', '1000,00']) {
      fireEvent.change(price, { target: { value } });
      expect(price.value).toBe(value);
    }
    price.setSelectionRange(2, 2);
    fireEvent.change(price, { target: { value: '10100,00', selectionStart: 3, selectionEnd: 3 } });
    expect(price.selectionStart).toBe(3);
    fireEvent.change(price, { target: { value: '1000,00' } });
    fireEvent.blur(price);
    expect(price.value).toBe('1.000,00');
    for (const value of ['1.000,00', '100.000,00', '100.000']) {
      fireEvent.change(price, { target: { value } });
      fireEvent.blur(price);
      expect(price.value).toBe(value === '100.000' ? '100.000,00' : value);
    }
    fireEvent.change(price, { target: { value: '' } });
    fireEvent.blur(price);
    expect(price.value).toBe('');
  });

  it('QA-ENV-01: ações repetidas aos100ms não reiniciam saída nem fecham a próxima instância', () => {
    vi.useFakeTimers();
    render(<Popup />);
    const trigger = openPopup();
    const restoredFocus = vi.spyOn(trigger, 'focus');
    try {
      const dialog = screen.getByRole('dialog');
      const ticker = screen.getByLabelText('Ticker');
      fill();
      fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
      act(() => vi.advanceTimersByTime(100));
      // Programmatic + is intentional: a pointer cannot cross the overlay.
      fireEvent.click(trigger);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      fireEvent.click(dialog.parentElement!);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      fireEvent.click(dialog.parentElement!);
      submit();
      submit();
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(screen.getByLabelText('Ticker')).toBe(ticker);
      expect(restoredFocus).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(99));
      expect(screen.getByRole('dialog')).toBe(dialog);
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(restoredFocus).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(trigger);
      fireEvent.click(trigger);
      const nextDialog = screen.getByRole('dialog');
      expect(nextDialog).not.toBe(dialog);
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole('dialog')).toBe(nextDialog);
      expect(document.activeElement).toBe(screen.getByRole('heading'));
      expect(restoredFocus).toHaveBeenCalledOnce();
      expect(post).not.toHaveBeenCalled();
      expect(onComplete).not.toHaveBeenCalled();
    } finally {
      restoredFocus.mockRestore();
    }
  });

  it.each(['Fechar', 'Escape', 'backdrop'])('abre somente pelo +, fecha por %s após animação e restaura foco', method => {
    vi.useFakeTimers();
    render(<Popup />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const trigger = openPopup();
    const dialog = screen.getByRole('dialog', { name: 'Registrar compra ou venda' });
    const title = screen.getByRole('heading');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(title);
    expect(document.body.style.overflow).toBe('hidden');
    expect(dialog.querySelector('footer')!.textContent).toBe('RegistrarFechar');
    expect(dialog.textContent).not.toMatch(/Reserva|ID 7|Carteira de destino|Tipo validado/);
    // Clicking inside is not backdrop dismissal.
    fireEvent.click(title);
    expect(dialog.parentElement!.className).not.toContain('--closing');
    if (method === 'Fechar') fireEvent.click(screen.getByRole('button', { name: method }));
    else if (method === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape' });
    else fireEvent.click(dialog.parentElement!);
    expect(dialog.parentElement!.className).toContain('--closing');
    act(() => vi.advanceTimersByTime(199));
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(document.activeElement).not.toBe(trigger);
    // Even programmatic submission during exit cannot create a transaction.
    fill();
    submit();
    expect(post).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).not.toBe('hidden');
    expect(onComplete).not.toHaveBeenCalled();
    openPopup();
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
  });

  it('mantém foco no modal (Tab, Shift+Tab e tentativa externa)', async () => {
    render(<Popup />);
    const trigger = openPopup();
    await act(async () => {});
    const dialog = screen.getByRole('dialog');
    const first = screen.getByLabelText('Tipo de operação');
    const last = screen.getByRole('button', { name: 'Fechar' });
    fireEvent.keyDown(screen.getByRole('heading'), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    trigger.focus();
    expect(document.activeElement).toBe(screen.getByRole('heading'));
    fireEvent.keyDown(dialog, { key: 'Enter' });
    expect(post).not.toHaveBeenCalled();
  });

  it('reduced motion elimina espera e unmount limpa timer e scroll', () => {
    vi.useFakeTimers();
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('matchMedia', matchMedia);
    const { unmount } = render(<Popup />);
    openPopup();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    act(() => vi.advanceTimersByTime(0));
    expect(screen.queryByRole('dialog')).toBeNull();
    openPopup();
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    const closeTimer = timer.mock.results[0].value;
    unmount();
    expect(clear).toHaveBeenCalledWith(closeTimer);
    expect(document.body.style.overflow).not.toBe('hidden');
    timer.mockRestore();
    clear.mockRestore();
    vi.unstubAllGlobals();
  });

  it.each(['BUY', 'SELL'] as const)(
    'envia %s com destino, decimais intactos e data local; limpa somente no sucesso',
    async type => {
      render(
        <TransactionForm
          walletId={7}
          onClose={vi.fn()}
          onComplete={onComplete}
        />,
      );
      expect(screen.queryByText(/Carteira de destino|Tipo validado|ID 7/)).toBeNull();
      await act(async () => {});
      fill();
      fireEvent.change(screen.getByLabelText('Tipo de operação'), {
        target: { value: type },
      });
      fireEvent.change(screen.getByLabelText('Tipo de ativo'), {
        target: { value: 'stock_abroad' },
      });
      await act(async () => submit());
      expect(post).toHaveBeenCalledExactlyOnceWith({
        walletId: 7,
        ticker: 'PETR4',
        type,
        quantity: '0.123456789012',
        price: '38.12',
        date: '29/02/2024',
        assetType: 'stock_abroad',
        currency: 'BRL',
      });
      expect(onComplete).toHaveBeenCalledOnce();
      expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe(
        '',
      );
      expect(screen.getByRole('alert').textContent).toContain(
        'Operação registrada',
      );
    },
  );

  it.each([
    ['Ticker', ' '],
    ['Quantidade', '0'],
    ['Preço unitário', '0,00'],
    ['Data da operação', '29/02/2023'],
    ['Data da operação', '31/04/2026'],
    ['Data da operação', '01/13/2026'],
    ['Data da operação', '00/01/2026'],
    ['Data da operação', '01/01/0000'],
  ])('rejeita %s=%s sem chamar API', async (label, value) => {
    render(
      <TransactionForm
        walletId={7}
        onClose={vi.fn()}
        onComplete={onComplete}
      />,
    );
    await act(async () => {});
    fill();
    fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), {
      target: { value },
    });
    await act(async () => submit());
    expect(post).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('data válida');
  });

  it('sem carteira impede envio mesmo em submit programático', async () => {
    render(
      <TransactionForm
        walletId={null}
        onClose={vi.fn()}
        onComplete={onComplete}
      />,
    );
    expect(
      (
        screen.getByRole('button', {
          name: 'Registrar',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    await act(async () => submit());
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'Selecione uma carteira',
    );
  });

  it('trava síncrona impede submits consecutivos enquanto aguarda confirmação', async () => {
    let resolve!: (
      value: Awaited<ReturnType<typeof createTransaction>>,
    ) => void;
    post.mockImplementation(
      () =>
        new Promise(done => {
          resolve = done;
        }),
    );
    render(
      <TransactionForm
        walletId={7}
        onClose={vi.fn()}
        onComplete={onComplete}
      />,
    );
    await act(async () => {});
    fill();
    act(() => {
      submit();
      submit();
    });
    expect(post).toHaveBeenCalledOnce();
    expect(
      (
        screen.getByRole('button', {
          name: 'Registrar',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(onComplete).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect((screen.getByRole('button', { name: 'Fechar' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.click(dialog.parentElement!);
    expect(dialog.parentElement!.className).not.toContain('--closing');
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('heading'));
    expect(
      (screen.getByLabelText('Quantidade') as HTMLInputElement).value,
    ).toBe('0,123456789012');
    await act(async () =>
      resolve({
        nameWallet: 'Reserva',
        nameAsset: 'Petrobras',
        quantity: 1,
        price: 1,
        date: '2026-11-21',
      }),
    );
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('mantém campos na falha, permite nova tentativa e não restaura alerta expirado ao editar', async () => {
    vi.useFakeTimers();
    post.mockRejectedValue(new Error('Saldo insuficiente'));
    render(
      <TransactionForm
        walletId={7}
        onClose={vi.fn()}
        onComplete={onComplete}
      />,
    );
    await act(async () => {});
    fill();
    await act(async () => submit());
    expect(screen.getByRole('alert').textContent).toContain(
      'Saldo insuficiente',
    );
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe(
      ' petr4 ',
    );
    expect(onComplete).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole('alert').className).toContain('leaving');
    act(() => vi.advanceTimersByTime(300));
    fireEvent.change(screen.getByLabelText('Ticker'), {
      target: { value: 'VALE3' },
    });
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => submit());
    expect(screen.getByRole('alert').textContent).toContain(
      'Saldo insuficiente',
    );
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('fallback em erro sem envelope não confirma sucesso', async () => {
    post.mockRejectedValue(null);
    render(
      <TransactionForm
        walletId={7}
        onClose={vi.fn()}
        onComplete={onComplete}
      />,
    );
    await act(async () => {});
    fill();
    await act(async () => submit());
    expect(screen.getByRole('alert').textContent).toContain(
      'Confira a carteira antes de reenviar',
    );
    expect(onComplete).not.toHaveBeenCalled();
  });
});
