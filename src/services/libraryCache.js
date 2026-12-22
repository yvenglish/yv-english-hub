import { collection, getDocs, getDocsFromServer, query, where } from 'firebase/firestore';
import { auth, db } from '../config/firebase';

// Episódios da biblioteca compartilhados entre a home, a busca do menu e a página da Biblioteca:
// quem chega primeiro baixa, os outros reaproveitam. Depois de 5 minutos, busca de novo.
const MAX_AGE_MS = 5 * 60 * 1000;
let entry;
export const invalidateLibraryCache = () => { entry = undefined; };
const keyFor = course => [auth.currentUser?.uid, course].join('/');
export const getCachedEpisodes = course =>
  entry?.key === keyFor(course) && Date.now() - entry.at < MAX_AGE_MS ? entry.data : null;

export const getEpisodes = (course, { refresh = false } = {}) => {
  const cached = getCachedEpisodes(course);
  if (!refresh && cached) return Promise.resolve(cached);
  const key = keyFor(course);
  if (entry?.key === key && entry.pending) return entry.pending;
  const next = { key };
  entry = next;
  next.pending = (refresh ? getDocsFromServer : getDocs)(query(collection(db, 'library_episodes'), where('course', '==', course)))
    .then(snap => {
      next.data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      next.at = Date.now();
      return next.data;
    })
    .finally(() => { next.pending = null; });
  return next.pending;
};

// Adianta o código da página e os episódios (chamado ao abrir o menu ou passar o mouse em "Biblioteca")
export const preloadLibrary = course => {
  import('../pages/Library');
  getEpisodes(course).catch(() => {});
};
