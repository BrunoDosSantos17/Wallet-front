import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Vitest stubs CSS imports; inspect the actual source contract, not that stub.
const styles = readFileSync('src/components/Equities/Equities.css', 'utf8');

it('novo frame usa tabela756/padding24, linhas44/gap7, fontes/tokens e busca/paginação sem resumo', () => {
  expect(styles).not.toContain('equities__summary');
  const table = styles.match(/\.equities__table \{([^}]+)\}/)?.[1];
  expect(table).toContain('min-height: 756px');
  expect(table).toContain('padding: 24px');
  expect(table).toContain('gap: 7px');
  expect(styles).toContain(
    'grid-template-columns: 106px minmax(70px, 1fr) 170px 170px 32px',
  );
  expect(styles).toMatch(
    /\.equities__row-main \{\s*min-height: 44px;\s*font-size: 12px;/,
  );
  expect(styles).toContain('min-height: 40px');
  expect(styles).toContain('min-height: 34px');
  expect(styles).not.toContain('equities__rows--expanded');
  expect(styles).not.toContain('equities__more');
  expect(styles).toContain("button[aria-current='page']");
  expect(styles).toContain('--equities-green: #2d8a5b');
  expect(styles).toContain('Manrope, Inter');
});

it('menu compacto mantém alvo44px e painel fixo anima sem layout; reduced-motion desliga painel/skeleton', () => {
  const menu = styles.match(/\.equities__menu \{([^}]+)\}/)?.[1];
  expect(menu).toContain('width: max-content');
  expect(menu).toContain('padding: 4px');
  const item = styles.match(/\.equities__menu button \{([^}]+)\}/)?.[1];
  expect(item).toContain('min-height: 44px');
  expect(item).toContain('min-width: 44px');
  expect(styles).toMatch(/\.equities__details \{\s*position: fixed;/);
  expect(styles).toContain('right: 0');
  expect(styles).toContain('width: min(380px, 100vw)');
  expect(styles).toContain('overflow-y: auto');
  expect(styles).toContain('animation: equities-details-enter 220ms ease-out');
  expect(styles).toContain('transform: translateX(24px)');
  expect(styles).toContain('opacity: 0');
  expect(styles).toMatch(
    /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.equities__details,\s*\.equities__details-skeleton \.skeleton-line\s*\{\s*animation: none;/,
  );
  expect(styles).not.toContain('equities__layout--with-details');
});
