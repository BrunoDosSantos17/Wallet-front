import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Source contracts only: jsdom does not calculate viewport/grid geometry.
const app = readFileSync('src/App.css', 'utf8');
const css = readFileSync(
  'src/components/Transactions/Transactions.css',
  'utf8',
);
const rule = (source: string, selector: string) =>
  source.split(`${selector} {`)[1]?.split('}')[0];

describe('Movimentações — contrato de altura/rolagem (não browser)', () => {
  it('mantém contornos sem depender dos fundos claros ou bloquear cores forçadas', () => {
    expect(rule(css, '.transactions tbody tr')).toContain(
      'outline: 1px solid var(--movement-line)',
    );
    expect(rule(css, '.transactions__badge')).toContain(
      'border: 1px solid currentColor',
    );
    expect(rule(css, '.transactions__badge--buy')).toContain('#e5f4e9');
    expect(rule(css, '.transactions__badge--sell')).toContain('#fce9e9');
    expect(css).not.toMatch(/forced-color-adjust:\s*none/);
  });

  it('aplica tokens e dimensões do Pencil FjmGt sem tipografia serifada ou alterar outras páginas', () => {
    expect(rule(css, '.transactions')).toContain(
      "--movement-display: 'Manrope', 'Inter', system-ui, sans-serif",
    );
    expect(rule(css, '.transactions h1,\n.transactions h2')).toContain(
      'font-family: var(--movement-display)',
    );
    expect(rule(css, '.transactions__summary')).toContain('min-height: 78px');
    expect(css).not.toContain('.transactions__layout--with-details');
    expect(rule(css, '.transactions__badge')).toContain('width: 88px');
    expect(rule(css, '.transactions__badge')).toContain('height: 26px');
    expect(
      rule(css, '.transactions tbody td,\n.transactions tbody th'),
    ).toContain('height: 58px');
    expect(rule(css, '.transactions__details dl div')).toContain(
      'min-height: 58px',
    );
    expect(rule(css, '.transactions__menu button')).toContain(
      'min-height: 34px',
    );
    expect(
      rule(css, '.transactions .transactions__row--sell .transactions__price'),
    ).toContain('var(--movement-red)');
  });
  it('usa a rolagem do documento, sem encurtar nem recortar a tabela', () => {
    expect(rule(app, '.app-shell')).toContain('min-height: 100vh');
    expect(app).not.toMatch(/overflow-y:|(?:body|#root)\s*\{/);
    expect(css).not.toContain('.transactions__scroll');
    for (const selector of [
      '.transactions',
      '.transactions__results',
      '.transactions__table',
      '.transactions table',
    ]) {
      expect(rule(css, selector)).not.toMatch(
        /overflow:|overflow-y:|^\s*(?:max-)?height:/m,
      );
    }
    expect(rule(css, '.transactions__pagination')).toContain(
      'justify-content: space-between',
    );
    expect(rule(css, '.transactions__pagination div button')).toContain(
      'min-width: 30px',
    );
  });

  it('substitui fluxo por overlay fixed sem containing block nos ancestrais', () => {
    expect(rule(css, '.transactions__overlay')).toContain('position: fixed');
    expect(rule(css, '.transactions__overlay')).toContain('z-index: 90');
    expect(rule(css, '.transactions__drawer')).toContain('overflow-y: auto');
    expect(rule(css, '.transactions__drawer')).toContain('height: 100dvh');
    expect(rule(css, '.transactions__drawer')).toContain(
      'width: min(368px, 100vw)',
    );
    expect(css).toContain('transactions-drawer-out 200ms');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    for (const source of [
      app,
      rule(css, '.transactions'),
      rule(css, '.transactions__layout'),
    ]) {
      expect(source).not.toMatch(/transform:|contain:|position: fixed/);
    }
  });

  it('reduz mínimos intrínsecos sem cortar dados nem esconder overflow no documento', () => {
    for (const selector of [
      '.transactions',
      '.transactions__layout',
      '.transactions__main',
      '.transactions__table,\n.transactions__details',
      '.transactions__results',
      '.transactions__details',
      '.transactions__details dl',
      '.transactions__details dl div',
      '.transactions__filters label',
    ]) {
      expect(rule(css, selector)).toContain('min-width: 0');
    }
    for (const selector of [
      '.transactions__layout',
      '.transactions__results',
      '.transactions__details dl',
      '.transactions__filters label',
    ]) {
      expect(rule(css, selector)).toContain(
        'grid-template-columns: minmax(0, 1fr)',
      );
    }
    expect(rule(css, '.transactions__summary')).toContain(
      'repeat(2, minmax(0, 1fr))',
    );
    expect(rule(css, '.transactions')).toContain('overflow-wrap: anywhere');
    expect(rule(css, '.transactions__details dd')).toContain(
      'overflow-wrap: anywhere',
    );
    expect(rule(css, '.transactions table')).toContain('min-width: 0');
    expect(rule(css, '.transactions table')).not.toMatch(/min-width: \d{3}px/);
    expect(rule(css, '.transactions__filters input')).toContain('width: 100%');
    expect(
      rule(css, '.transactions__filters input,\n.transactions__filters select'),
    ).toContain('min-width: 0');
    expect(rule(css, '.transactions__details footer')).toContain(
      'flex-wrap: wrap',
    );
    expect(css + app).not.toMatch(
      /overflow-x:\s*(hidden|clip)|text-overflow:\s*ellipsis/,
    );
    expect(css.match(/white-space:\s*nowrap/g)).toHaveLength(1); // sr-only only
  });

  it('empilha operações pelo espaço do card (sidebar/detalhes), sem remover colunas/valores/ações', () => {
    expect(rule(css, '.transactions__table')).toContain(
      'container: operations / inline-size',
    );
    const responsive = css.split(
      '@container operations (max-width: 640px) {',
    )[1]!;
    expect(responsive).toBeTruthy();
    expect(responsive).toContain(
      'grid-template-columns: minmax(0, 1fr) minmax(0, 2fr)',
    );
    expect(responsive).toContain('content: attr(data-label)');
    expect(responsive).toContain('height: auto');
    expect(responsive).toContain('overflow: hidden'); // only the accessible header
    expect(rule(responsive, '  .transactions thead')).toContain(
      'clip-path: inset(50%)',
    );
    expect(responsive).not.toMatch(/display: none|text-overflow|overflow-x/);
  });

  it('FyWnY: painel368/24/18 overlay, campos64px, ícone30/17 e +52 com reserva abaixo dos modais', () => {
    expect(rule(css, '.transactions__drawer')).toContain('padding: 24px');
    expect(rule(css, '.transactions__filter-panel')).toContain('gap: 18px');
    expect(rule(css, '.transactions__drawer')).toContain('overflow-y: auto');
    expect(rule(css, '.transactions__filters label')).toContain(
      'min-height: 64px',
    );
    expect(rule(css, '.transactions__filters button')).toContain(
      'min-height: 42px',
    );
    expect(rule(css, '.transactions__filter-toggle')).toContain('width: 30px');
    const source = readFileSync(
      'src/components/Transactions/Transactions.tsx',
      'utf8',
    );
    expect(source).toContain('width="17"');
    expect(rule(css, '.transactions__main')).toContain('position: relative');
    const add = rule(css, '.transactions__add');
    for (const value of [
      'position: absolute',
      'z-index: 3',
      'width: 52px',
      'height: 52px',
      '0 5px 14px',
    ])
      expect(add).toContain(value);
    expect(rule(css, '.transactions .transactions__table')).toContain(
      'padding-bottom: 84px',
    );
    expect(css).not.toContain('max-height: min(710px, 70dvh)');
    expect(
      readFileSync(
        'src/components/TransactionForm/TransactionForm.css',
        'utf8',
      ),
    ).toContain('z-index: 100');
  });
});
