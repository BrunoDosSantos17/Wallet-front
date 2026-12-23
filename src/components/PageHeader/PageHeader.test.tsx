import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHeader } from './PageHeader';

afterEach(() => vi.useRealTimers());

describe('C8 — data do cabeçalho', () => {
  it('usa o dia atual em São Paulo sem confundir com atualização da cotação', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T01:00:00Z'));
    const { container } = render(
      <PageHeader
        isDarkTheme={false}
        isRefreshing={false}
        isSynchronizationEnabled={false}
        isSynchronizationUpdating={false}
        synchronizationError={null}
        onSynchronizationRetry={vi.fn()}
        onRefresh={vi.fn()}
        onSynchronizationToggle={vi.fn()}
        onThemeToggle={vi.fn()}
      />,
    );
    expect(container.querySelector('time')?.textContent).toContain(
      '09 de nov. de 2026',
    );
    expect(screen.getByText(/não indica a data das cotações/)).toBeTruthy();
    expect(screen.queryByText(/12 JUN 2024/)).toBeNull();
  });
});

it('estado desconhecido não é switch falso e não bloqueia manual; erro possui retry e escopo acessível', () => {
  const props = { isDarkTheme: false, isRefreshing: false, isSynchronizationEnabled: null,
    isSynchronizationUpdating: true, synchronizationError: null, onSynchronizationRetry: vi.fn(),
    onRefresh: vi.fn(), onSynchronizationToggle: vi.fn(), onThemeToggle: vi.fn() };
  const { rerender } = render(<PageHeader {...props} />);
  expect(screen.queryByRole('switch')).toBeNull();
  expect((screen.getByRole('button', { name: /Alternar sincronização/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Sincronizar dados da carteira' }));
  expect(props.onRefresh).toHaveBeenCalledOnce();
  rerender(<PageHeader {...props} isDarkTheme isSynchronizationUpdating={false} synchronizationError="Estado não confirmado" />);
  expect(screen.getByRole('alert').textContent).toContain('Estado não confirmado');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar estado novamente' }));
  expect(props.onSynchronizationRetry).toHaveBeenCalledOnce();
  expect(screen.getByText(/Automática global · todas as carteiras desta instância/)).toBeTruthy();
});

it('atualiza apenas a data civil do cabeçalho ao passar o minuto', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-10T02:59:59Z'));
  const { container, unmount } = render(<PageHeader isDarkTheme={false} isRefreshing={false}
    isSynchronizationEnabled={false} isSynchronizationUpdating={false} synchronizationError={null}
    onSynchronizationRetry={vi.fn()} onRefresh={vi.fn()} onSynchronizationToggle={vi.fn()} onThemeToggle={vi.fn()} />);
  act(() => vi.advanceTimersByTime(60_000));
  expect(container.querySelector('time')?.textContent).toContain('10 de nov.');
  unmount();
});
