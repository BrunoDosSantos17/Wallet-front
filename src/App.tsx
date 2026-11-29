import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getWalletAssets,
  getWalletBasicInfo,
  getWallets,
  refreshWalletBasicInfo,
  setAssetPriceScheduler,
} from './api/wallet';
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
import { AssetPriceSchedulerAction } from './types/scheduler';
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
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true);
  const [selectedClass, setSelectedClass] = useState<AssetClass | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const [isViewingEquities, setIsViewingEquities] = useState(false);
  const [selectedAssetType, setSelectedAssetType] = useState('STOCK');
  const [selectedWallet, setSelectedWallet] = useState<WalletResponse | null>(
    null,
  );
  const walletId = selectedWallet?.id ?? null;
  const walletName = selectedWallet?.name ?? 'Nenhuma carteira selecionada';
  const [wallets, setWallets] = useState<WalletResponse[]>([]);
  const [isLoadingWallets, setIsLoadingWallets] = useState(true);
  const [walletsError, setWalletsError] = useState<string | null>(null);
  const [walletListAttempt, setWalletListAttempt] = useState(0);
  const [walletInfo, setWalletInfo] = useState<WalletBasicInfo | null>(null);
  const [walletAssets, setWalletAssets] = useState<WalletAsset[] | null>(null);
  const [walletInfoError, setWalletInfoError] = useState<string | null>(null);
  const [walletAssetsError, setWalletAssetsError] = useState<string | null>(
    null,
  );
  const [synchronizationError, setSynchronizationError] = useState<
    string | null
  >(null);
  const request = useRef({
    version: 0,
    controller: null as AbortController | null,
  });
  const activeWalletId = useRef<number | null>(null);
  const [isWalletRefreshing, setIsWalletRefreshing] = useState(true);
  const [isSynchronizationEnabled, setIsSynchronizationEnabled] =
    useState(true);
  const [isSynchronizationUpdating, setIsSynchronizationUpdating] =
    useState(false);

  const selectWallet = useCallback((wallet: WalletResponse) => {
    setIsRegisteringTransaction(false);
    activeWalletId.current = wallet.id;
    request.current.version += 1;
    request.current.controller?.abort();
    setSelectedWallet(wallet);
    setWalletInfo(null);
    setWalletAssets(null);
    setWalletInfoError(null);
    setWalletAssetsError(null);
    setSelectedClass(null);
    setIsWalletRefreshing(true);
    setActiveItem('Visão geral');
    setIsViewingEquities(false);
  }, []);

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

  const refreshWalletInfo = useCallback(
    async (shouldUpdate = false) => {
      if (walletId === null || walletId !== activeWalletId.current) return;
      request.current.controller?.abort();
      const controller = new AbortController();
      const version = ++request.current.version;
      request.current.controller = controller;
      setIsWalletRefreshing(true);

      const [basicInfo, assets] = await Promise.allSettled([
        shouldUpdate
          ? refreshWalletBasicInfo(walletId, controller.signal)
          : getWalletBasicInfo(walletId, controller.signal),
        getWalletAssets(walletId, controller.signal),
      ]);
      // Abort alone is not enough: a response may already have completed.
      if (version !== request.current.version || controller.signal.aborted)
        return;

      if (basicInfo.status === 'fulfilled') {
        setWalletInfo(basicInfo.value);
        setWalletInfoError(null);
      } else {
        setWalletInfoError('Não foi possível carregar os dados da carteira.');
      }
      if (assets.status === 'fulfilled') {
        setWalletAssets(assets.value);
        setWalletAssetsError(null);
      } else {
        setWalletAssetsError(
          'Não foi possível atualizar os ativos. Posições e contagem por classe podem estar desatualizadas ou indisponíveis.',
        );
      }
      setIsWalletRefreshing(false);
    },
    [walletId],
  );

  useEffect(() => {
    const currentRequest = request.current;
    const initialRefreshId = window.setTimeout(() => {
      void refreshWalletInfo();
    }, 0);
    const intervalId = window.setInterval(
      () => {
        void refreshWalletInfo();
      },
      5 * 60 * 1000,
    );

    return () => {
      window.clearTimeout(initialRefreshId);
      window.clearInterval(intervalId);
      currentRequest.version += 1;
      currentRequest.controller?.abort();
    };
  }, [refreshWalletInfo]);

  async function handleSynchronizationToggle() {
    const nextState = !isSynchronizationEnabled;
    const action = nextState
      ? AssetPriceSchedulerAction.Activate
      : AssetPriceSchedulerAction.Deactivate;

    setIsSynchronizationUpdating(true);
    setSynchronizationError(null);

    try {
      await setAssetPriceScheduler(action);
      setIsSynchronizationEnabled(nextState);
    } catch {
      setSynchronizationError(
        'Não foi possível alterar a sincronização automática.',
      );
    } finally {
      setIsSynchronizationUpdating(false);
    }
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
              isRefreshing={isWalletRefreshing}
              isSynchronizationEnabled={isSynchronizationEnabled}
              isSynchronizationUpdating={isSynchronizationUpdating}
              onRefresh={() => void refreshWalletInfo(true)}
              onSynchronizationToggle={() => void handleSynchronizationToggle()}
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
          {synchronizationError && (
            <AlertCard title="Sincronização">{synchronizationError}</AlertCard>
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
              onComplete={() => void refreshWalletInfo()}
            />
          ) : activeItem === 'Movimentações' ? (
            <Transactions
              key={walletId}
              onBack={() => handleNavigate('Carteira')}
              onAdd={() => setIsRegisteringTransaction(true)}
            >
              {isRegisteringTransaction && (
                <TransactionForm
                  key={`manual-${walletId}`}
                  walletId={walletId}
                  onClose={() => setIsRegisteringTransaction(false)}
                  onComplete={() => void refreshWalletInfo()}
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
                    <RecentActivity />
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
