import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TransactionDrawer } from './TransactionDrawer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('impede o backdrop de desfocar o shell nativamente, sem cancelar pointer dentro do painel', () => {
  render(drawer());
  const panel = screen.getByRole('dialog');
  const close = within(panel).getByRole('button', { name: 'Fechar painel' });
  close.focus();
  const backdropPointer = createEvent.pointerDown(panel.parentElement!, {
    bubbles: true,
    cancelable: true,
  });
  fireEvent(panel.parentElement!, backdropPointer);
  expect(backdropPointer.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(close);
  const insidePointer = createEvent.pointerDown(screen.getByRole('textbox'), {
    bubbles: true,
    cancelable: true,
  });
  fireEvent(screen.getByRole('textbox'), insidePointer);
  expect(insidePointer.defaultPrevented).toBe(false);
});

function drawer(onClose = vi.fn()) {
  return (
    <>
      <button id="drawer-trigger">Abrir</button>
      <TransactionDrawer
        id="test-drawer"
        title="Painel"
        closeLabel="Fechar painel"
        returnFocusId="drawer-trigger"
        onClose={onClose}
      >
        {close => (
          <>
            <input aria-label="Ativo" />
            <select aria-label="Tipo">
              <option>Compra</option>
            </select>
            <button disabled>Indisponível</button>
            <button onClick={close}>Último</button>
          </>
        )}
      </TransactionDrawer>
    </>
  );
}

it('foca heading, contém foco, faz wrap com inputs/select e restaura inert/overflow/foco no unmount', () => {
  const { unmount } = render(drawer());
  const panel = screen.getByRole('dialog', { name: 'Painel' });
  const heading = within(panel).getByRole('heading');
  const first = within(panel).getByRole('button', { name: 'Fechar painel' });
  const last = within(panel).getByRole('button', { name: 'Último' });
  expect(document.activeElement).toBe(heading);
  expect(document.body.style.overflow).toBe('hidden');
  expect(screen.getByText('Abrir').inert).toBe(true);
  fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'Tab' });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
  screen.getByRole('textbox').focus();
  fireEvent.keyDown(document.activeElement!, { key: 'a' });
  expect(document.activeElement).toBe(screen.getByRole('textbox'));
  screen.getByText('Abrir').focus(); // jsdom does not enforce native inert.
  expect(document.activeElement).toBe(heading);
  unmount();
  expect(document.body.style.overflow).toBe('');
});

it.each(['Escape', 'backdrop', 'button'])(
  'fecha por %s uma vez após200ms, sem reiniciar prazo; restaura acionador ainda montado',
  method => {
    vi.useFakeTimers();
    const close = vi.fn();
    const trigger = document.createElement('button');
    trigger.id = 'drawer-trigger';
    trigger.inert = false;
    document.body.append(trigger);
    const { unmount } = render(drawer(close));
    const panel = screen.getByRole('dialog');
    const request = () => {
      if (method === 'Escape') fireEvent.keyDown(panel, { key: 'Escape' });
      else if (method === 'backdrop') fireEvent.click(panel.parentElement!);
      else fireEvent.click(screen.getByText('Último'));
    };
    fireEvent.click(panel);
    expect(close).not.toHaveBeenCalled();
    request();
    act(() => vi.advanceTimersByTime(100));
    request();
    expect(close).not.toHaveBeenCalled();
    expect(panel.parentElement!.className).toContain('--leaving');
    act(() => vi.advanceTimersByTime(100));
    expect(close).toHaveBeenCalledOnce();
    unmount();
    expect(trigger.inert).toBe(false);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  },
);

it('cancela saída ao desmontar e preserva bloqueio anterior', () => {
  vi.useFakeTimers();
  document.body.style.overflow = 'clip';
  const previous = document.createElement('aside');
  previous.inert = true;
  document.body.append(previous);
  const close = vi.fn();
  const { unmount } = render(drawer(close));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  unmount();
  act(() => vi.runAllTimers());
  expect(close).not.toHaveBeenCalled();
  expect(previous.inert).toBe(true);
  expect(document.body.style.overflow).toBe('clip');
  previous.remove();
  document.body.style.overflow = '';
});

it('reduced motion não espera animação; usa callback vigente', () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  const old = vi.fn(),
    current = vi.fn();
  const { rerender } = render(drawer(old));
  rerender(drawer(current));
  fireEvent.click(screen.getByText('Último'));
  act(() => vi.advanceTimersByTime(0));
  expect(current).toHaveBeenCalledOnce();
  expect(old).not.toHaveBeenCalled();
});
