import { useEffect, useState } from 'react';
import { getTransactionHistory } from '../api/wallet';
import type { HistoryPage, HistoryQuery } from '../types/history';

interface HistoryState {
  identity: string;
  scope: string;
  data: HistoryPage | null;
  loading: boolean;
  error: string | null;
}

export function useTransactionHistory(
  walletId: number,
  query: HistoryQuery,
  refreshVersion: number,
) {
  const scope = JSON.stringify([walletId, query]);
  const [attempt, setAttempt] = useState(0);
  const identity = JSON.stringify([scope, refreshVersion, attempt]);
  const [state, setState] = useState<HistoryState>({
    identity,
    scope,
    data: null,
    loading: true,
    error: null,
  });
  // A guarded render reset invalidates the old request before a new scope commits,
  // without reading refs during render or cascading a loading update from an effect.
  if (state.identity !== identity) {
    setState({
      identity,
      scope,
      data: state.scope === scope ? state.data : null,
      loading: true,
      error: null,
    });
  }
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    // Capture the complete scope; cleanup identity guards even fetch implementations
    // that ignore abort or already consumed the response body.
    const [, capturedQuery] = JSON.parse(scope) as [number, HistoryQuery];
    getTransactionHistory(walletId, capturedQuery, controller.signal)
      .then(data => {
        if (active)
          setState(previous =>
            previous.identity === identity
              ? { identity, scope, data, loading: false, error: null }
              : previous,
          );
      })
      .catch(error => {
        if (active)
          setState(previous =>
            previous.identity === identity
              ? {
                  identity,
                  scope,
                  data: previous.scope === scope ? previous.data : null,
                  loading: false,
                  error:
                    error instanceof Error
                      ? error.message
                      : 'Histórico indisponível.',
                }
              : previous,
          );
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [scope, walletId, refreshVersion, attempt, identity]);
  const current =
    state.identity === identity
      ? state
      : {
          identity,
          scope,
          data: state.scope === scope ? state.data : null,
          loading: true,
          error: null,
        };
  return { ...current, retry: () => setAttempt(value => value + 1) };
}
