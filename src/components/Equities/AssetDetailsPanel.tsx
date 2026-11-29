import { useEffect, useRef, type ReactNode } from 'react';
import '../DashboardSkeleton/DashboardSkeleton.css';

// Keep the accessible overlay mounted while the detail module is pending.
export function AssetDetailsPanel({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div
      className="equities__details-overlay"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className="equities__details"
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-details-title"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const buttons = dialog.current!.querySelectorAll('button');
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (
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
        <header>
          <h2 id="asset-details-title" ref={heading} tabIndex={-1}>
            Informações do ativo
          </h2>
          <button
            className="equities__icon"
            type="button"
            aria-label="Fechar informações do ativo"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        {children}
        <footer>
          <button type="button" onClick={onClose}>
            Fechar
          </button>
        </footer>
      </section>
    </div>
  );
}

export function AssetDetailsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Carregando informações do ativo"
      aria-busy="true"
      className="equities__details-skeleton"
    >
      <div aria-hidden="true">
        <span className="skeleton-line skeleton-line--title" />
        <dl>
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index}>
              <dt>
                <span className="skeleton-line skeleton-line--label" />
              </dt>
              <dd>
                <span className="skeleton-line skeleton-line--value" />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
