import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Source contracts only: jsdom does not calculate viewport/grid geometry.
const app = readFileSync('src/App.css', 'utf8');
const css = readFileSync('src/components/Transactions/Transactions.css', 'utf8');
const rule = (source: string, selector: string) =>
  source.split(`${selector} {`)[1]?.split('}')[0];
const scoped = (selector: string) => rule(css, `.app-shell--transactions ${selector}`);

describe('Movimentações — contrato de altura/rolagem (não browser)', () => {
  it('limita somente o shell da página com fallback vh/dvh, sem somar header ao viewport', () => {
    expect(rule(app, '.app-shell--transactions')).toContain('height: 100vh;\n  height: 100dvh;');
    expect(rule(app, '.app-shell--transactions')).toContain('min-height: 0');
    expect(rule(app, '.app-shell')).toContain('min-height: 100vh');
    expect(rule(app, '.dashboard')).not.toMatch(/height:|overflow:/);
    expect(app).not.toMatch(/(?:body|#root)\s*\{/);
  });

  it('reserva chrome/alertas em fluxo e permite fallback interno em altura baixa/mobile sem cortar conteúdo', () => {
    const dashboard = rule(app, '.app-shell--transactions > .dashboard');
    for (const declaration of ['display: flex', 'flex-direction: column', 'min-height: 0', 'overflow-y: auto']) {
      expect(dashboard).toContain(declaration);
    }
    expect(rule(app, '.app-shell--transactions .dashboard > :not(.transactions)')).toContain('flex-shrink: 0');
    expect(rule(app, '.app-shell--transactions > .sidebar')).toContain('overflow-y: auto');
    expect(app).toMatch(/@media \(max-width: 820px\) \{\s*\.app-shell--transactions > \.sidebar \{\s*flex-shrink: 0;/);
    expect(app).toContain('max-height: 40%');
    expect(scoped('.transactions')).toContain('min-height: min-content');
    expect(scoped('.transactions')).toContain('grid-template-rows: auto auto auto minmax(min-content, 1fr) 52px');
    expect(scoped('.transactions')).toContain('flex: 1 0 0');
    expect(scoped('.transactions__add')).toContain('position: static');
  });

  it('reduz ancestrais e deixa só a lista rolar quando cabe o chrome, mantendo heading e resumo fora dela', () => {
    for (const selector of ['.transactions__main', '.transactions__table', '.transactions__scroll']) {
      expect(scoped(selector)).toContain('min-height: 0');
    }
    expect(scoped('.transactions__layout')).toContain('grid-template-rows: minmax(0, 1fr)');
    expect(scoped('.transactions__layout')).toContain('min-height: 200px');
    expect(scoped('.transactions__table')).toContain('flex-direction: column');
    expect(scoped('.transactions__summary')).toContain('flex-shrink: 0');
    expect(scoped('.transactions__table > :not(.transactions__scroll)')).toContain('flex-shrink: 0');
    expect(scoped('.transactions__scroll')).toContain('overflow: auto');
    expect(scoped('.transactions__scroll')).toContain('padding-bottom: 8px');
    expect(scoped('.transactions')).toContain('padding-bottom: 0');
  });

  it('mantém detalhes acessíveis no grid desktop/empilhado sem criar containing block para modais fixos', () => {
    expect(scoped('.transactions__details')).toContain('overflow-y: auto');
    expect(css).toMatch(/@media \(max-width: 1250px\) \{\s*\.app-shell--transactions \.transactions__layout--with-details \{\s*grid-template-rows: minmax\(200px, 1fr\) auto;/);
    expect(css).toContain('max-height: 300px');
    expect(css).toMatch(/@media \(max-width: 520px\) \{[\s\S]*?\.app-shell--transactions \.transactions__layout \{\s*min-height: 300px;/);
    expect(css).toContain('grid-template-rows: minmax(300px, 1fr) auto');
    for (const source of [app.split('/* Bound only')[1], css.split('/* The grid')[1]]) {
      expect(source).not.toMatch(/transform:|contain:|position: fixed|overflow: hidden/);
    }
  });
});
