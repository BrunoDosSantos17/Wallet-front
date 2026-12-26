import { useEffect, useRef, useState, type ReactNode } from 'react';
import '../DashboardSkeleton/DashboardSkeleton.css';

// The modal shell stays available even while the detail module is loading.
export function TransactionDrawer({
  id,
  title,
  closeLabel,
  returnFocusId,
  onClose,
  children,
}: {
  id: string;
  title: string;
  closeLabel: string;
  returnFocusId: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [leaving, setLeaving] = useState(false);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(
      () => latestClose.current(),
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 200,
    );
    return () => clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    const trigger =
      document.getElementById(returnFocusId) ?? document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // React owns annotated local backgrounds. Do not restore an old imperative
    // value over a newer registrationOpen prop when this drawer unmounts.
    // Other ancestors' siblings (e.g. sidebar) retain their previous state.
    const background: { element: HTMLElement; inert: boolean }[] = [];
    let current: HTMLElement | null = dialog.current!.parentElement;
    while (current && current !== document.body) {
      for (const sibling of current.parentElement!.children) {
        if (
          sibling !== current &&
          sibling instanceof HTMLElement &&
          !sibling.classList.contains('alert-cards') &&
          !sibling.hasAttribute('data-drawer-background')
        ) {
          background.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      current = current.parentElement;
    }
    heading.current?.focus();
    function containFocus(event: FocusEvent) {
      if (!dialog.current?.contains(event.target as Node))
        heading.current?.focus();
    }
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('focusin', containFocus);
      for (const { element, inert } of background) element.inert = inert;
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [returnFocusId]);
  function close() {
    setLeaving(true);
  }
  return (
    <div
      className={`transactions__overlay${leaving ? ' transactions__overlay--leaving' : ''}`}
      onPointerDown={event => {
        // Keep native focus in the shell until its exit completes.
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        ref={dialog}
        id={id}
        className="transactions__drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            close();
          }
          if (event.key !== 'Tab') return;
          const controls = dialog.current!.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]',
          );
          const first = controls[0];
          const last = controls[controls.length - 1];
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
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <button
            type="button"
            className="transactions__filter-toggle"
            aria-label={closeLabel}
            onClick={close}
          >
            ×
          </button>
        </header>
        {children(close)}
      </section>
    </div>
  );
}

export function TransactionDetailsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Carregando visualização da operação..."
      aria-busy="true"
    >
      <div aria-hidden="true" className="transactions__details-skeleton">
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} className="skeleton-line" />
        ))}
      </div>
    </div>
  );
}
