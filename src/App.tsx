import { useCallback, useEffect, useState } from 'react';
import { getWallets } from './api/wallet';
import { useWalletInfo } from './hooks/useWalletInfo';
import { useAssetPriceScheduler } from './hooks/useAssetPriceScheduler';
import { DashboardSkeleton } from './components/DashboardSkeleton/DashboardSkeleton';
import { ImportTransactions } from './components/ImportTransactions/ImportTransactions';
import { HoldingsPreview } from './components/HoldingsPreview/HoldingsPreview';
import { Equities } from './components/Equities/Equities';
import { PageHeader } from './components/PageHeader/PageHeader';
import { Portfolio } from './components/Portfolio/Portfolio';
import { PortfolioAllocation } from './components/PortfolioAllocation/PortfolioAllocation';
import { RecentActivity } from './components/RecentActivity/RecentActivity';
import { Sidebar } from './components/Sidebar/Sidebar';
import { SummaryStrip } from './components/SummaryStrip/SummaryStrip';
import { Transactions } from './components/Transactions/Transactions';
import { TransactionForm } from './components/TransactionForm/TransactionForm';
import type {
  Allocation,
  AssetClass,
  WalletAsset,
  WalletBasicInfo,
  WalletResponse,
} from './types/portfolio';
import './App.css';
import {
  AlertCard,
  AlertProvider,
  AlertRegion,
} from './components/AlertCards/AlertCards';

const allocationColors = ['#4b8f6a', '#cc942e', '#4e789e', '#b76d6d'];

function countDistinctAssetsByType(assets: WalletAsset[], assetType: string) {
  return new Set(
    assets
      .filter(asset => asset.tipo.toUpperCase() === assetType.toUpperCase())
      .map(asset => asset.ticker.toUpperCase()),
  ).size;
}

function toAllocation(
  distribution: WalletBasicInfo['distribuicao'][number],
  index: number,
  assets?: WalletAsset[],
): Allocation {
  return {
    id: distribution.nomeAtivo,
    name: distribution.nomeAtivo,
    amount: Number(distribution.valor),
    percentage: Number(
      distribution.percentual.replace('%', '').replace(',', '.'),
    ),
    assetCount:
      distribution.quantidadeAtivos ??
      (assets
        ? countDistinctAssetsByType(assets, distribution.nomeAtivo)
        : null),
    color: allocationColors[index % allocationColors.length],
  };
}

function App() {
  const [activeItem, setActiveItem] = useState('Visão geral');
  const [isRegisteringTransaction, setIsRegisteringTransaction] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true);
  const [selectedClass, setSelectedClass] = useState<AssetClass | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const [isViewingEquities, setIsViewingEquities] = useState(false);
  const [selectedAssetType, setSelectedAssetType] = useState('STOCK');
  const {
    selectedWallet,
    activateWallet,
    isCurrentWallet,
    walletInfo,
    walletAssets,
    walletInfoError,
    walletAssetsError,
    isWalletRefreshing,
    refreshWalletInfo,
    synchronizePrices,
    isSynchronizing,
    synchronizationMessage,
  } = useWalletInfo();
  const walletId = selectedWallet?.id ?? null;
  const walletName = selectedWallet?.name ?? 'Nenhuma carteira selecionada';
  const [wallets, setWallets] = useState<WalletResponse[]>([]);
  const [isLoadingWallets, setIsLoadingWallets] = useState(true);
  const [walletsError, setWalletsError] = useState<string | null>(null);
  const [walletListAttempt, setWalletListAttempt] = useState(0);
  const scheduler = useAssetPriceScheduler();

  const selectWallet = useCallback((wallet: WalletResponse) => {
    setIsRegisteringTransaction(false);
    activateWallet(wallet);
    setSelectedClass(null);
    setActiveItem('Visão geral');
    setIsViewingEquities(false);
  }, [activateWallet]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getWallets(controller.signal)
      .then(available => {
        if (!active) return;
        setWallets(available);
        if (available.length > 0) selectWallet(available[0]);
      })
      .catch(() => {
        if (active) setWalletsError('Não foi possível carregar as carteiras.');
      })
      .finally(() => {
        if (active) setIsLoadingWallets(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [walletListAttempt, selectWallet]);

  function handleTransactionsComplete() {
    // The POST/import is already confirmed. GET failures remain independent.
    if (!isCurrentWallet()) return;
    setHistoryVersion(version => version + 1);
    void refreshWalletInfo();
  }

  function handleNavigate(item: string) {
    setIsRegisteringTransaction(false);
    setActiveItem(item);
    if (item === 'Carteira') {
      setIsViewingEquities(false);
      setSelectedAssetType('STOCK');
    }
  }

  const allocations =
    walletInfo?.distribuicao.map((distribution, index) =>
      toAllocation(distribution, index, walletAssets ?? undefined),
    ) ?? [];
  function openAssetClass(assetType: string) {
    setSelectedClass(assetType);
    setSelectedAssetType(assetType);
    setActiveItem('Carteira');
    setIsViewingEquities(true);
  }
  const hasPatrimony =
    typeof walletInfo?.patrimonioTotal === 'number' &&
    Number.isFinite(walletInfo.patrimonioTotal);

  const isOverview = !['Importação', 'Movimentações', 'Carteira'].includes(
    activeItem,
  );

  return (
    <AlertProvider>
      <div className={`app-shell ${isDarkTheme ? 'app-shell--dark' : ''}${walletId !== null && activeItem === 'Movimentações' ? ' app-shell--transactions' : ''}`}>
        <Sidebar
          activeItem={activeItem}
          isExpanded={isSidebarExpanded}
          onWalletCreated={wallet => {
            setWallets(current => [...current, wallet]);
            selectWallet(wallet);
          }}
          onWalletSelected={wallet => {
            if (wallet.id !== walletId) selectWallet(wallet);
          }}
          onRetryWallets={() => {
            setIsLoadingWallets(true);
            setWalletsError(null);
            setWalletListAttempt(attempt => attempt + 1);
          }}
          wallets={wallets}
          walletsError={walletsError}
          isLoadingWallets={isLoadingWallets}
          onNavigate={handleNavigate}
          onToggle={() => setIsSidebarExpanded(expanded => !expanded)}
          walletId={walletId}
          walletName={walletName}
        />
        <main className="dashboard">
          {walletId !== null && isOverview && (
            <PageHeader
              isDarkTheme={isDarkTheme}
              isRefreshing={isWalletRefreshing || isSynchronizing}
              isSynchronizationEnabled={scheduler.enabled}
              isSynchronizationUpdating={scheduler.loading || scheduler.updating}
              synchronizationError={scheduler.error}
              onSynchronizationRetry={scheduler.retry}
              onRefresh={() => void synchronizePrices()}
              onSynchronizationToggle={() => void scheduler.toggle()}
              onThemeToggle={() => setIsDarkTheme(isDark => !isDark)}
            />
          )}
          <AlertRegion />
          {walletInfoError && (
            <AlertCard title="Dados da carteira">{walletInfoError}</AlertCard>
          )}
          {walletAssetsError && (
            <AlertCard title="Ativos da carteira">
              {walletAssetsError}
            </AlertCard>
          )}
          {synchronizationMessage && (
            <AlertCard key={`${walletId}:${synchronizationMessage}`} title="Sincronização">{synchronizationMessage}</AlertCard>
          )}
          {walletId === null ? (
            <p className="dashboard__status" role="status">
              {isLoadingWallets
                ? 'Carregando carteiras...'
                : walletsError
                  ? 'A lista de carteiras está indisponível. Tente novamente.'
                  : 'Nenhuma carteira cadastrada. Crie uma carteira no menu lateral para começar.'}
            </p>
          ) : activeItem === 'Importação' ? (
            <ImportTransactions
              key={walletId}
              walletId={walletId}
              walletName={walletName}
              onComplete={handleTransactionsComplete}
            />
          ) : activeItem === 'Movimentações' ? (
            <Transactions
              key={walletId}
              walletId={walletId}
              refreshVersion={historyVersion}
              registrationOpen={isRegisteringTransaction}
              onBack={() => handleNavigate('Carteira')}
              onAdd={() => setIsRegisteringTransaction(true)}
            >
              {isRegisteringTransaction && (
                <TransactionForm
                  key={`manual-${walletId}`}
                  walletId={walletId}
                  onClose={() => setIsRegisteringTransaction(false)}
                  onComplete={handleTransactionsComplete}
                />
              )}
            </Transactions>
          ) : activeItem === 'Carteira' ? (
            isViewingEquities ? (
              <Equities
                onBack={() => setIsViewingEquities(false)}
                assetType={selectedAssetType}
                walletName={walletName}
                positions={walletAssets}
                allocation={allocations.find(
                  item => item.id === selectedAssetType,
                )}
                isLoading={isWalletRefreshing}
                error={walletAssetsError}
              />
            ) : (
              <Portfolio
                onBack={() => setActiveItem('Visão geral')}
                onOpenAsset={openAssetClass}
                walletName={walletName}
                positions={walletAssets}
                allocations={allocations}
                totalAmount={walletInfo?.patrimonioTotal ?? null}
                isLoading={isWalletRefreshing}
                error={walletAssetsError}
              />
            )
          ) : (
            <>
              {isWalletRefreshing && !walletInfo ? (
                <DashboardSkeleton />
              ) : walletInfo ? (
                <>
                  <SummaryStrip walletInfo={walletInfo} />
                  <div className="dashboard__top">
                    {hasPatrimony ? (
                      <PortfolioAllocation
                        allocations={allocations}
                        selectedClass={selectedClass}
                        onSelect={openAssetClass}
                        totalAmount={walletInfo.patrimonioTotal}
                      />
                    ) : (
                      <p className="dashboard__status" role="status">
                        Distribuição indisponível: valor de mercado não
                        informado.
                      </p>
                    )}
                    <RecentActivity key={walletId} walletId={walletId} refreshVersion={historyVersion} />
                  </div>
                  {hasPatrimony && (
                    <HoldingsPreview
                      allocations={allocations}
                      selectedClass={selectedClass}
                      onSelect={openAssetClass}
                      onOpenPortfolio={() => handleNavigate('Carteira')}
                    />
                  )}
                </>
              ) : !walletInfoError ? (
                <p className="dashboard__status" role="status">
                  Carregando informações da carteira...
                </p>
              ) : null}
            </>
          )}
        </main>
      </div>
    </AlertProvider>
  );
}

export default App;
