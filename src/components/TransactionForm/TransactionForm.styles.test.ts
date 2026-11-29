import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/components/TransactionForm/TransactionForm.css', 'utf8');

describe('Contrato CSS do popup (estático, não browser)', () => {
  it('feedback local usa token de erro sem estourar grade responsiva', () => {
    expect(css).toContain('.transaction-form .transaction-form__price-feedback {\n  grid-column: 1 / -1;\n  margin: 0;\n  color: var(--movement-red);\n}');
  });
  it('placeholder de preço usa tom muted translúcido visível sem alterar outros campos', () => {
    expect(css).toContain('.transaction-form input[placeholder="00,00"]::placeholder {\n  color: var(--movement-muted);\n  opacity: 0.7;\n}');
  });
  it('usa overlay fixo, scroll interno, dimensão responsiva e tokens de Operações recentes', () => {
    expect(css).toContain('position: fixed');
    expect(css).toContain('inset: 0');
    expect(css).toContain('width: min(600px, 100%)');
    expect(css).toContain('max-height: calc(100dvh - 40px)');
    expect(css).toContain('overflow-y: auto');
    expect(css).toContain('font: 700 18px Georgia, serif');
    expect(css).toContain('color: var(--movement-ink)');
    expect(css).toContain('.transaction-form .transaction-form__close {\n  background: var(--movement-red)');
  });
  it('tem entrada/saída reais e reduz movimento sem animação', () => {
    for (const animation of ['transaction-overlay-in', 'transaction-overlay-out', 'transaction-dialog-in', 'transaction-dialog-out']) {
      expect(css).toContain(`@keyframes ${animation}`);
      expect(css).toContain(`animation: ${animation} 200ms`);
    }
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation: none');
  });
});
