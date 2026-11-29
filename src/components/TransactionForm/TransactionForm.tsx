import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createTransaction, getTransactionOptions, ConversionRequiredError } from '../../api/wallet';
import type { TransactionType, TransactionOptions, CreateTransactionRequest } from '../../types/portfolio';
import { decimalEdit, dateMask, positiveDecimal, validDate, unitPriceDecimal, unitPriceDisplay } from './inputs';
import { ConversionConfirmation } from './ConversionConfirmation';
import { exceedsUnitPriceLimit, UNIT_PRICE_LIMIT_MESSAGE } from '../../utils/transactionPrice';
import { AlertCard } from '../AlertCards/AlertCards';
import './TransactionForm.css';

interface TransactionFormProps {
  walletId: number | null;
  onClose: () => void;
  onComplete: () => void;
}

export function TransactionForm({
  walletId,
  onClose,
  onComplete,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionType>('BUY');
  const [ticker, setTicker] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [priceEditRejected, setPriceEditRejected] = useState(false);
  const [date, setDate] = useState('');
  const [assetType, setAssetType] = useState('');
  const [currency, setCurrency] = useState('');
  const [options, setOptions] = useState<TransactionOptions | null>(null);
  const [optionsError, setOptionsError] = useState('');
  const [retry, setRetry] = useState(0);
  const [challenge, setChallenge] = useState<{ request: CreateTransactionRequest; version: number; key: string } | null>(null);
  const challengeOpen = useRef(false);
  const hadChallenge = useRef(false);
  const [conversionError, setConversionError] = useState('');
  const alive = useRef(true);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [closing, setClosing] = useState(false);
  const leaving = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState<{
    id: number;
    text: string;
    success: boolean;
  } | null>(null);
  const noticeId = useRef(0);

  // Restore only after the nested dialog has committed its unmount and removed
  // its focus listener; competing synchronous traps would bounce indefinitely.
  useEffect(() => {
    if (!challenge) {
      challengeOpen.current = false;
      if (hadChallenge.current) heading.current?.focus();
    }
    hadChallenge.current = !!challenge;
  }, [challenge]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getTransactionOptions(controller.signal).then(data => {
      if (active) setOptions(data);
    }).catch(() => { if (active) setOptionsError('Não foi possível carregar as opções da operação.'); });
    return () => { active = false; controller.abort(); };
  }, [retry]);

  useEffect(() => {
    alive.current = true;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    heading.current?.focus();
    function keepFocus(event: FocusEvent) {
      if (!challengeOpen.current && !dialog.current?.contains(event.target as Node))
        heading.current?.focus();
    }
    document.addEventListener('focusin', keepFocus);
    return () => {
      alive.current = false;
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
      document.body.style.overflow = overflow;
      document.removeEventListener('focusin', keepFocus);
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);

  function close() {
    if (inFlight.current || leaving.current || challengeOpen.current) return;
    leaving.current = true;
    setClosing(true);
    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    closeTimer.current = setTimeout(onClose, reduced ? 0 : 200);
  }

  function notify(text: string, success = false) {
    setNotice({ id: ++noticeId.current, text, success });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || leaving.current || challengeOpen.current) return;
    if (walletId === null || walletId <= 0) {
      notify('Selecione uma carteira antes de registrar uma operação.');
      return;
    }
    const normalizedQuantity = quantity.trim().replace(',', '.');
    const normalizedPrice = unitPriceDecimal(price) ?? '';
    if (
      !ticker.trim() ||
      !positiveDecimal(normalizedQuantity) ||
      !positiveDecimal(normalizedPrice) ||
      !options?.assetTypes.some(option => option.code === assetType) ||
      !options?.currencies.some(option => option.code === currency) ||
      !validDate(date.trim())
    ) {
      notify(
        'Informe ticker, quantidade e preço maiores que zero e uma data válida em dd/MM/yyyy. Na quantidade, use vírgula ou ponto decimal, sem separador de milhar. No preço, use até duas casas decimais; agrupamento brasileiro é aceito.',
      );
      return;
    }
    if (exceedsUnitPriceLimit(normalizedPrice)) {
      notify(UNIT_PRICE_LIMIT_MESSAGE);
      return;
    }
    await send({
        walletId,
        ticker: ticker.trim().toUpperCase(),
        type,
        quantity: normalizedQuantity,
        price: normalizedPrice,
        date: date.trim(),
        assetType, currency,
      });
  }

  async function send(request: CreateTransactionRequest) {
    if (inFlight.current || leaving.current) return;
    inFlight.current = true;
    setPending(true);
    setNotice(null);
    setConversionError('');
    let result;
    try {
      result = await createTransaction(request);
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ConversionRequiredError) {
        challengeOpen.current = true;
        setChallenge({ request, version: error.positionVersion, key: error.operationKey });
        return;
      }
      if (challengeOpen.current) {
        setConversionError(error instanceof Error ? error.message : 'Não foi possível confirmar. Nenhuma operação confirmada.');
        return;
      }
      notify(
        error instanceof Error && error.message !== 'Failed to fetch'
          ? error.message
          : 'Não foi possível confirmar a operação. Confira a carteira antes de reenviar.',
      );
      return;
    } finally {
      inFlight.current = false;
      if (alive.current) setPending(false);
    }
    if (!alive.current) { onComplete(); return; }
    // Do not derive balances or positions from the POST response.
    setTicker('');
    setQuantity('');
    setPrice('');
    setPriceEditRejected(false);
    setDate('');
    setAssetType('');
    setCurrency('');
    setChallenge(null);
    notify(result.exchangeRate != null ? `Operação confirmada. Taxa USD/BRL aplicada: ${result.exchangeRate}. Preço convertido por unidade: BRL ${result.price}.` : 'Operação confirmada. Recarregando dados pela API.', true);
    onComplete();
  }

  return (
    <div
      className={`transaction-form-overlay${closing ? ' transaction-form-overlay--closing' : ''}`}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        ref={dialog}
        className="transaction-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-transaction-title"
        inert={!!challenge}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            close();
          }
          if (event.key !== 'Tab') return;
          const controls = dialog.current!.querySelectorAll<HTMLElement>(
            'input:not(:disabled), select:not(:disabled), button:not(:disabled)',
          );
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (!first) {
            event.preventDefault();
            heading.current?.focus();
          } else if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === heading.current)
          ) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <h2 id="manual-transaction-title" ref={heading} tabIndex={-1}>
          Registrar compra ou venda
        </h2>
        {walletId === null && (
          <p role="status">Selecione uma carteira para registrar operações.</p>
        )}
        <form
          aria-label="Registro manual de operação"
          noValidate
          onSubmit={event => void submit(event)}
          aria-busy={pending}
        >
          {!options && !optionsError && <p role="status">Carregando opções…</p>}
          {optionsError && <p role="alert">{optionsError} <button type="button" onClick={() => {
            setOptionsError(''); setRetry(value => value + 1);
          }}>Tentar opções novamente</button></p>}
          <fieldset disabled={pending || closing || walletId === null || !options}>
            <legend>Dados da operação</legend>
            <label>
              Tipo de operação
              <select
                value={type}
                onChange={event =>
                  setType(event.target.value as TransactionType)
                }
              >
                <option value="BUY">Compra</option>
                <option value="SELL">Venda</option>
              </select>
            </label>
            <label>
              Ticker
              <input
                required
                value={ticker}
                onChange={event => setTicker(event.target.value)}
                autoCapitalize="characters"
              />
            </label>
            <label>
              Quantidade
              <input
                required
                inputMode="decimal"
                value={quantity}
                onChange={event => { if (decimalEdit(event.target.value)) setQuantity(event.target.value); }}
              />
            </label>
            <label>
              Preço unitário
              <input
                required
                placeholder="00,00"
                inputMode="decimal"
                value={price}
                aria-describedby={priceEditRejected ? 'unit-price-limit-feedback' : undefined}
                onChange={event => {
                  const decimal = unitPriceDecimal(event.target.value);
                  if (decimal === null) return;
                  if (exceedsUnitPriceLimit(decimal)) {
                    setPriceEditRejected(true);
                    return;
                  }
                  setPrice(event.target.value);
                  setPriceEditRejected(false);
                }}
                onBlur={() => setPrice(unitPriceDisplay(price))}
              />
            </label>
            {priceEditRejected && (
              <p id="unit-price-limit-feedback" className="transaction-form__price-feedback" role="status">
                {UNIT_PRICE_LIMIT_MESSAGE} Edição recusada; o campo mantém o último valor válido.
              </p>
            )}
            <label>
              Data da operação (dd/MM/yyyy)
              <input
                required
                placeholder="dd/MM/yyyy"
                inputMode="numeric"
                value={date}
                onChange={event => { const masked = dateMask(event.target.value); if (masked !== null) setDate(masked); }}
              />
            </label>
            <label>
              Tipo de ativo
              <select value={assetType} onChange={event => setAssetType(event.target.value)}>
                <option value="">Selecione</option>
                {options?.assetTypes.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
              </select>
            </label>
            <label>
              Moeda
              <select value={currency} onChange={event => setCurrency(event.target.value)}>
                <option value="">Selecione</option>
                {options?.currencies.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
              </select>
            </label>
          </fieldset>
          <footer>
            <button
              type="submit"
              disabled={pending || closing || walletId === null || !options}
            >
              Registrar
            </button>
            <button
              className="transaction-form__close"
              type="button"
              disabled={pending || closing}
              onClick={close}
            >
              Fechar
            </button>
          </footer>
        </form>
        {notice && (
          <AlertCard
            key={notice.id}
            title={
              notice.success ? 'Operação registrada' : 'Registro de operação'
            }
            tone={notice.success ? 'warning' : 'error'}
          >
            {notice.text}
          </AlertCard>
        )}
      </section>
      {challenge && <ConversionConfirmation price={challenge.request.price} pending={pending} error={conversionError}
        onCancel={() => {
          if (inFlight.current) return;
          setChallenge(null); setConversionError('');
        }} onConfirm={(mode, rate) => void send({ ...challenge.request, conversion: {
          mode, rate, positionVersion: challenge.version, operationKey: challenge.key,
        } })} />}
    </div>
  );
}
