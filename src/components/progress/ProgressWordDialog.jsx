import { useEffect, useRef, useState } from 'react';
import { X, Search } from 'lucide-react';
import './progress.css';

const searchable = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function ProgressWordDialog({ words, masteredOnly, course, onClose }) {
  const dialogRef = useRef(null);
  const [search, setSearch] = useState('');
  const es = course === 'es';
  const title = masteredOnly ? (es ? 'Palabras consolidadas' : 'Palavras consolidadas') : (es ? 'Palabras estudiadas' : 'Palavras estudadas');
  const selected = words.filter(word => !masteredOnly || word.mastered);
  const term = searchable(search.trim());
  const matches = selected.filter(word => !term || searchable(`${word.term} ${word.translation}`).includes(term));

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="progress-words-dialog" aria-labelledby="progress-words-title" onClose={onClose}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      <div className="progress-words-heading">
        <div><p>{es ? 'Tu vocabulario' : 'Seu vocabulário'}</p><h2 id="progress-words-title">{title}</h2></div>
        <button type="button" className="progress-words-close" aria-label={es ? 'Cerrar lista' : 'Fechar lista'} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
      <label className="progress-words-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label={es ? 'Buscar palabra o traducción' : 'Buscar palavra ou tradução'} placeholder={es ? 'Buscar palabra o traducción' : 'Buscar palavra ou tradução'} value={search} onChange={event => setSearch(event.target.value)} /></label>
      <p className="progress-words-count" role="status">{matches.length} / {selected.length} {es ? 'palabras' : 'palavras'}</p>
      <div className="progress-words-scroll">
        {!matches.length ? <p className="progress-words-empty">{term ? (es ? 'No se encontraron palabras.' : 'Nenhuma palavra encontrada.') : (es ? 'Todavía no hay palabras en esta lista.' : 'Ainda não há palavras nesta lista.')}</p> : (
          <ul className="progress-words-list">{matches.map(word => <li key={word.id}>
            <div><strong lang={course}>{word.term || (es ? 'Palabra sin nombre' : 'Palavra sem nome')}</strong><span>{word.translation || '—'}</span></div>
            <small className={word.mastered ? 'is-mastered' : ''}>{word.mastered ? 'Consolidada' : (es ? 'En aprendizaje' : 'Em aprendizado')}</small>
          </li>)}</ul>
        )}
      </div>
    </dialog>
  );
}
