import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// A tradução fica ancorada à palavra, fora do contêiner com overflow do Daily.
// Mantém a aparência compacta do The Fluency Times e só abre abaixo se não houver espaço acima.
export default function DailyWordPopover({ selection, label, onClose, id }) {
  const panelRef = useRef(null);
  const [position, setPosition] = useState(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const anchor = selection.anchor;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const place = () => {
      if (!anchor.isConnected) { closeRef.current(); return; }
      const rect = anchor.getBoundingClientRect();
      const scrollArea = anchor.closest('[data-daily-scroll]')?.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      const minTop = Math.max(8, scrollArea?.top || 0);
      const maxBottom = Math.min(height - 8, scrollArea?.bottom || height);
      if (rect.bottom <= minTop || rect.top >= maxBottom) { closeRef.current(); return; }
      const { width: tipWidth, height: tipHeight } = panel.getBoundingClientRect();
      const horizontal = Math.max(12, Math.min(rect.left + rect.width / 2 - tipWidth / 2, width - tipWidth - 12));
      const below = rect.top - tipHeight - 8 < minTop && (maxBottom - rect.bottom >= tipHeight + 8 || maxBottom - rect.bottom > rect.top - minTop);
      const vertical = below ? rect.bottom + 8 : rect.top - tipHeight - 8;
      setPosition({ left: horizontal, top: Math.max(8, Math.min(vertical, height - tipHeight - 8)) });
    };
    const outside = event => {
      if (!anchor.contains(event.target) && !panel.contains(event.target)) closeRef.current();
    };
    const escape = event => { if (event.key === 'Escape') { event.stopPropagation(); closeRef.current(); } };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(panel);
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [selection.anchor]);
  return createPortal(
    <div ref={panelRef} id={id} role="tooltip" className="daily-word-popover"
      style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? 'visible' : 'hidden' }}>
      <strong>{selection.translation}</strong>
      <span aria-live="polite" className="daily-word-progress">{label}</span>
    </div>,
    document.body
  );
}
