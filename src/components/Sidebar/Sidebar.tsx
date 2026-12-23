import { useState } from 'react';
import { createWallet } from '../../api/wallet';
import type { WalletResponse } from '../../types/portfolio';
import './Sidebar.css';
import { AlertCard } from '../AlertCards/AlertCards';

interface SidebarProps {
  activeItem: string;
  isExpanded: boolean;
  onWalletCreated: (wallet: WalletResponse) => void;
  onWalletSelected: (wallet: WalletResponse) => void;
  onRetryWallets: () => void;
  wallets: WalletResponse[];
  isLoadingWallets: boolean;
  walletsError: string | null;
  onNavigate: (item: string) => void;
  onToggle: () => void;
  walletId: number | null;
  walletName: string;
}

const navigation = [
  { label: 'Visão geral', icon: '▦' },
  { label: 'Carteira', icon: '◒' },
  { label: 'Movimentações', icon: '↕' },
  { label: 'Metas', icon: '◎' },
];

export function Sidebar({
  activeItem,
  isExpanded,
  onWalletCreated,
  onWalletSelected,
  onRetryWallets,
  wallets,
  isLoadingWallets,
  walletsError,
  onNavigate,
  onToggle,
  walletId,
  walletName,
}: SidebarProps) {
  const [isWalletMenuOpen, setIsWalletMenuOpen] = useState(false);
  const [isCreatingWallet, setIsCreatingWallet] = useState(false);
  const [newWalletName, setNewWalletName] = useState('');
  const [walletError, setWalletError] = useState<string | null>(null);
  const [isSubmittingWallet, setIsSubmittingWallet] = useState(false);

  const activeWalletName =
    wallets.find(wallet => wallet.id === walletId)?.name ?? walletName;

  async function handleCreateWallet() {
    if (isSubmittingWallet) return;
    const name = newWalletName.trim();

    if (!name) {
      setWalletError('Informe o nome da carteira.');
      return;
    }

    setIsSubmittingWallet(true);
    setWalletError(null);

    try {
      const wallet = await createWallet(name);
      onWalletCreated(wallet);
      setNewWalletName('');
      setIsCreatingWallet(false);
    } catch {
      setWalletError('Não foi possível criar a carteira.');
    } finally {
      setIsSubmittingWallet(false);
    }
  }

  return (
    <aside className={`sidebar ${isExpanded ? '' : 'sidebar--collapsed'}`}>
      <button
        aria-expanded={isExpanded}
        className="sidebar__brand"
        onClick={onToggle}
        type="button"
      >
        <span className="sidebar__brand-name">NOVA / CAPITAL</span>
        <span className="sidebar__brand-toggle" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </button>
      {walletsError && (
        <AlertCard title="Lista de carteiras">
          {walletsError}
          <button
            type="button"
            disabled={isLoadingWallets}
            onClick={onRetryWallets}
          >
            Tentar novamente
          </button>
        </AlertCard>
      )}
      <p className="sidebar__portfolio-label">
        MINHA CARTEIRA
        <br />
        Patrimônio em foco
      </p>
      <button
        aria-expanded={isWalletMenuOpen}
        className="portfolio-switcher"
        onClick={() => {
          setWalletError(null);
          setIsWalletMenuOpen(open => !open);
          setIsCreatingWallet(false);
        }}
        type="button"
      >
        <span>⇄</span>
        <span>{activeWalletName}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {isWalletMenuOpen && (
        <div className="sidebar__wallet-creation">
          <button
            className="sidebar__new-wallet"
            disabled={isLoadingWallets}
            onClick={() => {
              setIsCreatingWallet(visible => !visible);
              setWalletError(null);
            }}
            type="button"
          >
            <span aria-hidden="true">+</span> Nova carteira
          </button>
          {isCreatingWallet && (
            <form
              className="sidebar__wallet-form"
              onSubmit={event => {
                event.preventDefault();
                void handleCreateWallet();
              }}
            >
              <label htmlFor="wallet-name">NOME DA CARTEIRA</label>
              <div>
                <input
                  autoFocus
                  disabled={isSubmittingWallet}
                  id="wallet-name"
                  onChange={event => setNewWalletName(event.target.value)}
                  placeholder="Ex.: Reserva de viagem"
                  value={newWalletName}
                />
                <button
                  aria-label="Criar carteira"
                  disabled={isSubmittingWallet}
                  type="submit"
                >
                  →
                </button>
              </div>
              {walletError && (
                <AlertCard title="Criação da carteira">{walletError}</AlertCard>
              )}
            </form>
          )}
          {isLoadingWallets ? (
            <small className="sidebar__wallet-status">
              Carregando carteiras...
            </small>
          ) : (
            <div className="sidebar__wallet-list">
              {wallets.length === 0 && !walletsError && (
                <small>Nenhuma carteira cadastrada.</small>
              )}
              {wallets.map(wallet => (
                <button
                  className={
                    wallet.id === walletId ? 'sidebar__wallet--active' : ''
                  }
                  key={wallet.id}
                  onClick={() => onWalletSelected(wallet)}
                  type="button"
                >
                  <i aria-hidden="true" />
                  {wallet.name}
                </button>
              ))}
            </div>
          )}
          {walletError && !isCreatingWallet && (
            <AlertCard title="Criação da carteira">{walletError}</AlertCard>
          )}
        </div>
      )}
      <nav className="sidebar__nav" aria-label="Navegação principal">
        {navigation.map(item => (
          <button
            className={`sidebar__nav-item ${activeItem === item.label ? 'sidebar__nav-item--active' : ''}`}
            key={item.label}
            aria-label={item.label}
            aria-current={activeItem === item.label ? 'page' : undefined}
            onClick={() => onNavigate(item.label)}
            type="button"
          >
            <span aria-hidden="true">{item.icon}</span>
            <span className="sidebar__nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
      <button
        aria-label="Importação: importar movimentações"
        title="Importar movimentações"
        aria-current={activeItem === 'Importação' ? 'page' : undefined}
        className={`sidebar__import ${activeItem === 'Importação' ? 'sidebar__import--active' : ''}`}
        onClick={() => onNavigate('Importação')}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M12 16V3M7 8l5-5 5 5M5 21h14" />
        </svg>
        <span className="sidebar__import-copy">
          <strong>Importação</strong>
        </span>
      </button>
      <div className="sidebar__spacer" />
      <section className="sidebar__help">
        <strong>Próximo passo</strong>
        <p>Defina uma meta para acompanhar sua evolução.</p>
        <button type="button" onClick={() => onNavigate('Metas')}>
          Criar meta <span aria-hidden="true">→</span>
        </button>
      </section>
    </aside>
  );
}
