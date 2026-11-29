import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WalletAsset } from '../../types/portfolio';
import { Equities } from './Equities';

const stock: WalletAsset = {
  tipo: 'STOCK',
  ticker: 'REAL3',
  assetName: 'Empresa real',
  quantity: 0.125,
  averagePrice: 10,
  totalCost: 7,
  currentPrice: 20,
  marketValue: 99,
  lastPriceUpdate: '2026-11-17T15:30:45',
};
const props = {
  onBack: vi.fn(),
  assetType: 'STOCK',
  walletName: 'Reserva',
  positions: [stock],
  isLoading: false,
  error: null,
};
function openMenu(ticker = 'REAL3') {
  fireEvent.click(
    screen.getByRole('button', { name: `Ações do ativo ${ticker}` }),
  );
}
async function openDetails() {
  openMenu();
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

describe('Equities — ações e dados reais', () => {
  it.each([10, 1, 0, null])(
    'QA-01: refresh para %s mantém paginação e crescimento limitado a dez',
    async count => {
      const positions = Array.from({ length: 12 }, (_, i) => ({
        ...stock,
        ticker: i === 0 ? 'REAL3' : `ATIVO${i}`,
      }));
      const { rerender } = render(
        <Equities {...props} positions={positions} />,
      );
      await openDetails();
      rerender(<Equities {...props} positions={positions} isLoading />);
      expect(
        screen.getByRole('region', { name: 'Lista de ativos' }).className,
      ).not.toContain('--expanded');
      rerender(
        <Equities
          {...props}
          positions={count === null ? null : positions.slice(0, count)}
        />,
      );
      const list = screen.getByRole('region', { name: 'Lista de ativos' });
      expect(list.className).not.toContain('--expanded');
      expect(list.getAttribute('tabindex')).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Mostrar menos' }),
      ).toBeNull();
      if (count !== null)
        expect(
          screen.getByRole('navigation', { name: 'Paginação de ativos' }),
        ).toBeTruthy();
      else
        expect(
          screen.queryByRole('navigation', { name: 'Paginação de ativos' }),
        ).toBeNull();
      if (count !== null && count > 0)
        expect(screen.getByRole('dialog')).toBeTruthy();
      else expect(screen.queryByRole('dialog')).toBeNull();
      rerender(<Equities {...props} positions={positions} />);
      expect(list.className).not.toContain('--expanded');
      expect(list.querySelectorAll('article')).toHaveLength(10);
      expect(
        screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
      ).toBeNull();
      expect(
        screen
          .getByRole('button', { name: 'Página 1' })
          .getAttribute('aria-current'),
      ).toBe('page');
    },
  );

  it('novo modelo remove resumo, busca nome/ticker sem case/espaços e não confunde nenhum resultado com classe vazia', () => {
    render(
      <Equities
        {...props}
        positions={[
          stock,
          { ...stock, ticker: 'VALE3', assetName: 'Mineração' },
          { ...stock, ticker: 'FII11', tipo: 'FII' },
        ]}
      />,
    );
    expect(
      screen.queryByRole('region', { name: 'Resumo da classe' }),
    ).toBeNull();
    expect(screen.getByText('2 ativos cadastrados')).toBeTruthy();
    expect(screen.getByText('NOME DA AÇÃO')).toBeTruthy();
    expect(screen.getByText('VALOR')).toBeTruthy();
    const search = screen.getByRole('searchbox', {
      name: 'Buscar por nome ou ticker',
    });
    fireEvent.change(search, { target: { value: '  rEaL3 ' } });
    expect(screen.getByRole('article', { name: 'REAL3' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'VALE3' })).toBeNull();
    expect(screen.getByText('Exibindo 1–1 de 1 ativos')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'MINERAÇÃO' } });
    expect(screen.getByRole('article', { name: 'VALE3' })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'não existe' } });
    expect(
      screen.getByText('Nenhum ativo encontrado para esta busca.'),
    ).toBeTruthy();
    expect(screen.queryByText('Nenhuma posição nesta classe.')).toBeNull();
    expect(screen.getByText('Exibindo 0–0 de 0 ativos')).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Próxima página',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.change(search, { target: { value: '' } });
    expect(
      screen
        .getByRole('region', { name: 'Lista de ativos' })
        .querySelectorAll('article'),
    ).toHaveLength(2);
    expect(screen.queryByText('FII11')).toBeNull();
  });

  it('pagina dez resultados reais, fecha menu/painel na navegação e limita página após refresh sem reabrir seleção', async () => {
    const positions = Array.from({ length: 21 }, (_, i) => ({
      ...stock,
      ticker: i === 0 ? 'REAL3' : `ATIVO${i}`,
    }));
    const { rerender } = render(<Equities {...props} positions={positions} />);
    const previous = screen.getByRole('button', {
      name: 'Página anterior',
    }) as HTMLButtonElement;
    const next = screen.getByRole('button', {
      name: 'Próxima página',
    }) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    expect(
      screen
        .getByRole('button', { name: 'Página 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(screen.getByText('Exibindo 1–10 de 21 ativos')).toBeTruthy();
    await openDetails();
    fireEvent.click(next);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('REAL3')).toBeNull();
    expect(screen.getByText('Exibindo 11–20 de 21 ativos')).toBeTruthy();
    openMenu('ATIVO10');
    fireEvent.click(screen.getByRole('button', { name: 'Página 3' }));
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getByText('Exibindo 21–21 de 21 ativos')).toBeTruthy();
    expect(next.disabled).toBe(true);
    fireEvent.click(previous);
    expect(screen.getByRole('article', { name: 'ATIVO10' })).toBeTruthy();
    rerender(<Equities {...props} positions={[stock]} />);
    expect(screen.getByText('Exibindo 1–1 de 1 ativos')).toBeTruthy();
    rerender(<Equities {...props} positions={positions} />);
    expect(screen.getByText('Exibindo 1–10 de 21 ativos')).toBeTruthy();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('busca fecha seleção/menu, reseta página; carteira/classe resetam busca', async () => {
    const positions = Array.from({ length: 11 }, (_, i) => ({
      ...stock,
      ticker: i === 0 ? 'REAL3' : `ATIVO${i}`,
    }));
    const { rerender } = render(<Equities {...props} positions={positions} />);
    const search = screen.getByRole('searchbox');
    await openDetails();
    fireEvent.change(search, { target: { value: 'REAL3' } });
    expect(screen.queryByRole('dialog')).toBeNull();
    openMenu();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.queryByRole('group')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    fireEvent.change(search, { target: { value: 'real' } });
    expect(screen.getByRole('article', { name: 'REAL3' })).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(
      screen.getByRole('navigation', { name: 'Paginação de ativos' }),
    ).toBeTruthy();
    fireEvent.change(search, { target: { value: 'Empresa' } });
    expect(
      screen.getByRole('region', { name: 'Lista de ativos' }).className,
    ).not.toContain('--expanded');
    expect(
      screen
        .getByRole('button', { name: 'Página 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
    rerender(<Equities {...props} walletName="Outra" positions={positions} />);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'real' },
    });
    rerender(
      <Equities
        {...props}
        assetType="FII"
        positions={positions.map(p => ({ ...p, tipo: 'FII' }))}
      />,
    );
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('NOME DO ATIVO')).toBeTruthy();
  });

  it('dez ativos não inventam página2 nem botão expandir; nome ausente e lista indisponível permanecem seguros', () => {
    const positions = Array.from({ length: 10 }, (_, i) => ({
      ...stock,
      ticker: `ATIVO${i}`,
      assetName: '',
    }));
    const { rerender } = render(<Equities {...props} positions={positions} />);
    expect(screen.queryByRole('button', { name: 'Página 2' })).toBeNull();
    expect(screen.queryByText(/Mostrar mais/)).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'ATIVO9' },
    });
    expect(screen.getByRole('article', { name: 'ATIVO9' })).toBeTruthy();
    rerender(<Equities {...props} positions={null} isLoading error="rede" />);
    expect(screen.getByText('Contagem indisponível')).toBeTruthy();
    expect(
      screen.queryByRole('navigation', { name: 'Paginação de ativos' }),
    ).toBeNull();
    expect(screen.queryByText(/Nenhum ativo encontrado/)).toBeNull();
  });

  it('dialog sobreposto mantém layout, contém Tab/Shift+Tab, fecha no backdrop e restaura foco', async () => {
    const { container } = render(<Equities {...props} />);
    const layout = container.querySelector('.equities__layout')!;
    const table = container.querySelector('.equities__table');
    const layoutClass = layout.className;
    const details = await openDetails();
    expect(details.getAttribute('aria-modal')).toBe('true');
    expect(layout.className).toBe(layoutClass);
    expect(container.querySelector('.equities__table')).toBe(table);
    const heading = within(details).getByRole('heading');
    const first = within(details).getByRole('button', {
      name: 'Fechar informações do ativo',
    });
    const last = within(details).getByRole('button', { name: /^Fechar$/ });
    fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'Tab', shiftKey: true });
    fireEvent.click(heading);
    expect(screen.getByRole('dialog')).toBe(details);
    fireEvent.click(details.parentElement!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ações do ativo REAL3' }),
    );
    expect(layout.className).toBe(layoutClass);
  });

  it.each([null, 'inválido', '2026-01-02T00:00:59'])(
    'atualização %s no painel',
    async lastPriceUpdate => {
      render(
        <Equities {...props} positions={[{ ...stock, lastPriceUpdate }]} />,
      );
      const details = await openDetails();
      expect(
        within(details).getByText(
          lastPriceUpdate?.includes('T') ? '02/01/2026 00:00' : 'Indisponível',
        ),
      ).toBeTruthy();
      expect(details.textContent).not.toMatch(/NaN|AM|PM|UTC|BRT/);
    },
  );

  it('EA-QA-01: menu não reaparece quando ticker removido retorna na mesma carteira/classe', () => {
    const { rerender } = render(<Equities {...props} />);
    openMenu();
    expect(screen.getByRole('group', { name: 'Ações de REAL3' })).toBeTruthy();
    rerender(<Equities {...props} positions={[]} />);
    expect(screen.queryByRole('group')).toBeNull();
    rerender(<Equities {...props} positions={[{ ...stock }]} />);
    expect(screen.queryByRole('group')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Ações do ativo REAL3' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    openMenu();
    expect(screen.getByRole('group', { name: 'Ações de REAL3' })).toBeTruthy();
  });

  it('EA-QA-01: painel não reabre quando ticker removido retorna; exige nova escolha', async () => {
    const { rerender } = render(<Equities {...props} />);
    await openDetails();
    rerender(<Equities {...props} positions={[]} />);
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    rerender(<Equities {...props} positions={[{ ...stock }]} />);
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    await openDetails();
    expect(screen.getByText('Quantidade')).toBeTruthy();
  });

  it('preserva seleção/menu no refresh com mesmo ticker e atualiza dados reais; limpa quando ticker muda de classe ou lista fica indisponível', async () => {
    const { rerender } = render(<Equities {...props} />);
    await openDetails();
    rerender(
      <Equities
        {...props}
        positions={[{ ...stock, totalCost: 123 }]}
        isLoading
      />,
    );
    expect(
      within(
        screen.getByRole('dialog', { name: 'Informações do ativo' }),
      ).getByText(/^R\$\s123,00$/),
    ).toBeTruthy();
    openMenu();
    rerender(
      <Equities
        {...props}
        positions={[{ ...stock, totalCost: 456 }]}
        error="rede"
      />,
    );
    expect(screen.getByRole('group', { name: 'Ações de REAL3' })).toBeTruthy();
    expect(
      within(
        screen.getByRole('dialog', { name: 'Informações do ativo' }),
      ).getByText(/^R\$\s456,00$/),
    ).toBeTruthy();
    rerender(<Equities {...props} positions={[{ ...stock, tipo: 'FII' }]} />);
    rerender(<Equities {...props} />);
    expect(screen.queryByRole('group')).toBeNull();
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
    await openDetails();
    openMenu();
    rerender(<Equities {...props} positions={null} />);
    rerender(<Equities {...props} />);
    expect(screen.queryByRole('group')).toBeNull();
    expect(
      screen.queryByRole('dialog', { name: 'Informações do ativo' }),
    ).toBeNull();
  });
  it.each(['STOCK', 'FII', 'FIXED_INCOME'])(
    'formata dinheiro %s em BRL com duas casas, sem recalcular DTO',
    async assetType => {
      render(
        <Equities
          {...props}
          assetType={assetType}
          positions={[
            { ...stock, tipo: assetType },
            { ...stock, tipo: 'OUTROS', ticker: 'EXCLUIDO' },
          ]}
        />,
      );
      expect(screen.queryByText('EXCLUIDO')).toBeNull();
      const row = within(screen.getByRole('article', { name: 'REAL3' }));
      expect(row.getByTitle('Preço atual').textContent).toMatch(/^R\$\s20,00$/);
      expect(row.getByTitle('Valor de mercado').textContent).toMatch(
        /^R\$\s99,00$/,
      );
      expect(screen.queryByText('Quantidade')).toBeNull();
      const details = await openDetails();
      expect(within(details).getByText('0,125')).toBeTruthy();
      expect(within(details).getByText(/^R\$\s10,00$/)).toBeTruthy();
      expect(within(details).getByText(/^R\$\s7,00$/)).toBeTruthy();
      expect(within(details).getByText('17/11/2026 15:30')).toBeTruthy();
      expect(details.textContent).not.toMatch(/UTC|BRT|demonstração/);
    },
  );

  it.each(['STOCK_ABROAD', 'ETF', 'BDR', 'OUTROS', 'UNKNOWN'])(
    'mantém %s neutro sem inventar moeda e preserva nulos/zero',
    async assetType => {
      render(
        <Equities
          {...props}
          assetType={assetType}
          positions={[
            {
              ...stock,
              tipo: assetType,
              currentPrice: null,
              marketValue: 0,
              lastPriceUpdate: null,
              quantity: 0,
              assetName: '',
            },
          ]}
        />,
      );
      const row = screen.getByRole('article', { name: 'REAL3' });
      expect(within(row).getByText(/Posição zerada/)).toBeTruthy();
      expect(within(row).getByTitle('Preço atual').textContent).toBe(
        'Indisponível',
      );
      expect(within(row).getByTitle('Valor de mercado').textContent).toBe('0');
      const details = await openDetails();
      expect(within(details).getByText('—')).toBeTruthy();
      expect(within(details).getAllByText('Indisponível')).toHaveLength(2);
      expect(details.textContent).not.toMatch(/R\$|USD|UTC|BRT/);
    },
  );

  it('menu fecha fora, toggle/Escape restauram foco; detalhes só após opção e fecham por Escape/botões', async () => {
    render(<Equities {...props} />);
    expect(
      screen.queryByRole('heading', { name: 'Informações do ativo' }),
    ).toBeNull();
    const trigger = screen.getByRole('button', {
      name: 'Ações do ativo REAL3',
    });
    openMenu();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByText('Quantidade')).toBeNull();
    fireEvent.pointerDown(
      screen.getByRole('group', { name: 'Ações de REAL3' }),
    );
    expect(screen.getByRole('group')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group')).toBeNull();
    openMenu();
    openMenu();
    expect(screen.queryByRole('group')).toBeNull();
    openMenu();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await openDetails();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Informações do ativo' }),
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(screen.getByText('Quantidade')).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByText('Quantidade')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await openDetails();
    fireEvent.click(
      screen.getByRole('button', { name: 'Fechar informações do ativo' }),
    );
    expect(screen.queryByText('Quantidade')).toBeNull();
    await openDetails();
    fireEvent.click(screen.getByRole('button', { name: /^Fechar$/ }));
    expect(screen.queryByText('Quantidade')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para carteira/ }),
    );
    expect(props.onBack).toHaveBeenCalled();
  });

  it('footer após linhas, todos os ativos acessíveis só por páginas; reseta carteira/classe/menu/painel', async () => {
    const positions = Array.from({ length: 12 }, (_, i) => ({
      ...stock,
      ticker: i === 0 ? 'REAL3' : `ATIVO${i}`,
    }));
    const { rerender } = render(<Equities {...props} positions={positions} />);
    const list = screen.getByRole('region', { name: 'Lista de ativos' });
    const next = screen.getByRole('button', { name: 'Próxima página' });
    expect(list.querySelectorAll('article')).toHaveLength(10);
    expect(next.closest('footer')?.previousElementSibling).toBe(list);
    expect(
      screen.queryByRole('button', { name: /Mostrar (mais|menos)/ }),
    ).toBeNull();
    const tickers = new Set(
      Array.from(list.querySelectorAll('article'), row =>
        row.getAttribute('aria-label'),
      ),
    );
    fireEvent.click(next);
    expect(list.querySelectorAll('article')).toHaveLength(2);
    for (const row of list.querySelectorAll('article'))
      tickers.add(row.getAttribute('aria-label'));
    expect([...tickers]).toEqual(positions.map(position => position.ticker));
    expect(list.getAttribute('tabindex')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Página 1' }));
    await openDetails();
    fireEvent.click(next);
    expect(screen.queryByText('Quantidade')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Página 1' }));
    expect(list.querySelectorAll('article')).toHaveLength(10);
    await openDetails();
    rerender(<Equities {...props} walletName="Viagem" positions={positions} />);
    expect(screen.queryByText('Quantidade')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Página 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
    openMenu();
    rerender(
      <Equities
        {...props}
        assetType="FII"
        positions={positions.map(p => ({ ...p, tipo: 'FII' }))}
      />,
    );
    expect(screen.queryByRole('group')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Página 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('distingue vazio, falha, carregamento e dados anteriores; não soma resumo nem aceita não finitos', () => {
    const { rerender } = render(<Equities {...props} assetType="FII" />);
    expect(screen.getByText('Nenhuma posição nesta classe.')).toBeTruthy();
    rerender(<Equities {...props} positions={null} isLoading error="rede" />);
    expect(screen.queryByText('Nenhuma posição nesta classe.')).toBeNull();
    expect(screen.getByText('Posições indisponíveis.')).toBeTruthy();
    expect(screen.getByText('Carregando posições...')).toBeTruthy();
    rerender(
      <Equities
        {...props}
        error="rede"
        positions={[{ ...stock, currentPrice: NaN, marketValue: Infinity }]}
        allocation={{
          id: 'STOCK',
          name: 'Ações',
          amount: NaN,
          percentage: 0,
          assetCount: 1,
          color: '#000',
        }}
      />,
    );
    expect(screen.getByText(/Posições da última consulta/)).toBeTruthy();
    expect(screen.getAllByText('Indisponível')).toHaveLength(2);
    expect(screen.queryByText(/Mostrar mais/)).toBeNull();
    rerender(
      <Equities
        {...props}
        positions={[{ ...stock, currentPrice: 0, marketValue: 1.235 }]}
        allocation={{
          id: 'STOCK',
          name: 'Ações',
          amount: 987,
          percentage: 100,
          assetCount: 1,
          color: '#000',
        }}
      />,
    );
    expect(screen.getByTitle('Preço atual').textContent).toMatch(/^R\$\s0,00$/);
    expect(screen.getByTitle('Valor de mercado').textContent).toMatch(
      /^R\$\s1,24$/,
    );
    expect(
      screen.queryByRole('region', { name: 'Resumo da classe' }),
    ).toBeNull();
    expect(screen.queryByText(/987,00/)).toBeNull();
  });
});
