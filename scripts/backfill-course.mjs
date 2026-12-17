// node scripts/backfill-course.mjs PROJECT_ID [--apply]
// Usa Application Default Credentials. Sem --apply apenas lista os documentos.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const [, , projectId, mode] = process.argv;
if (!projectId || projectId.startsWith('-') || (mode && mode !== '--apply')) {
  throw new Error('Informe PROJECT_ID e, opcionalmente, --apply');
}
const db = getFirestore(initializeApp({ projectId }));
for (const name of ['library_episodes', 'voice_lab_challenges', 'games', 'decks',
  'daily_bank', 'extra_contents', 'vocabulary_global']) {
  for await (const snapshot of db.collection(name).select('course').stream()) {
    if (snapshot.get('course')) continue;
    console.log(projectId, snapshot.ref.path, '-> en');
    if (mode === '--apply') {
      await snapshot.ref.update({ course: 'en' }, { lastUpdateTime: snapshot.updateTime });
    }
  }
}
