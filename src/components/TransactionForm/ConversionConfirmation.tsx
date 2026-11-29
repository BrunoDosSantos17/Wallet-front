import { useEffect, useRef, useState } from 'react';
import { getTransactionExchangeRate } from '../../api/wallet';
import { decimalEdit, positiveDecimal } from './inputs';

interface Props {
  pending: boolean;
  error: string;
  price: string;
  onCancel: () => void;
  onConfirm: (mode: 'CURRENT' | 'MANUAL', rate?: string) => void;
}

export function ConversionConfirmation({ pending, error, price, onCancel, onConfirm }: Props) {
  const [current, setCurrent] = useState(true);
  const [rate, setRate] = useState('');
  const [quoteError, setQuoteError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus();
    function keepFocus(event: FocusEvent) {
      if (!panel.current?.contains(event.target as Node)) title.current?.focus();
    }
    document.addEventListener('focusin', keepFocus);
    return () => document.removeEventListener('focusin', keepFocus);
  }, []);

  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    let active = true;
    getTransactionExchangeRate(controller.signal).then(value => {
      if (active) { setRate(value); setLoading(false); }
    }).catch(() => {
      if (active) { setQuoteError('Não foi possível carregar a cotação USD/BRL. Tente novamente.'); setLoading(false); }
    });
    return () => { active = false; controller.abort(); };
  }, [current, retry]);

  return <div className="transaction-conversion-overlay" onClick={event => {
    if (event.target === event.currentTarget && !pending) onCancel();
  }}>
    <section ref={panel} className="transaction-form" role="dialog" aria-modal="true" aria-labelledby="conversion-title"
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Escape' && !pending) onCancel();
        if (event.key !== 'Tab') return;
        const controls = panel.current!.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');
        const first = controls[0], last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); title.current?.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === title.current)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <h2 id="conversion-title" ref={title} tabIndex={-1}>Confirmar conversão para BRL</h2>
      <p>A posição está em BRL. Misturar moedas altera o preço médio. A operação de USD {price} por unidade será convertida para BRL somente com sua confirmação.</p>
      <label><input type="checkbox" checked={current} disabled={pending} onChange={event => {
        setCurrent(event.target.checked); setRate(''); setQuoteError(''); setLoading(event.target.checked);
      }} />Cotação atual</label>
      <label>Cotação USD/BRL
        <input value={rate} readOnly={current} disabled={pending} inputMode="decimal" aria-busy={loading}
          onChange={event => { if (!current && decimalEdit(event.target.value, 2)) setRate(event.target.value); }} />
      </label>
      {current && <p>A cotação será consultada novamente pelo servidor ao confirmar. A taxa aplicada pode mudar.</p>}
      {loading && <p role="status">Carregando cotação…</p>}
      {quoteError && <p role="alert">{quoteError} <button disabled={pending} onClick={() => {
        setQuoteError(''); setLoading(true); setRetry(value => value + 1);
      }}>Tentar cotação novamente</button></p>}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={pending || loading || !!quoteError || !positiveDecimal(rate.replace(',', '.'))}
          onClick={() => onConfirm(current ? 'CURRENT' : 'MANUAL', current ? undefined : rate.replace(',', '.'))}>
          {pending ? 'Confirmando…' : 'Confirmar conversão'}
        </button>
        <button className="transaction-form__close" disabled={pending} onClick={onCancel}>Voltar sem registrar</button>
      </footer>
    </section>
  </div>;
}
