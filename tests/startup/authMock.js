import { auth } from './configMock';
const listeners = new Set();
export const onAuthStateChanged = (_auth, callback) => {
  listeners.add(callback);
  queueMicrotask(() => { if (listeners.has(callback)) callback(auth.currentUser); });
  return () => listeners.delete(callback);
};
window.startup.emitUser = user => {
  auth.currentUser = user;
  listeners.forEach(fn => fn(user));
};
export const signOut = async () => {
  window.startup.signOuts++;
  window.startup.emitUser(null);
};
export const signInWithEmailAndPassword = async () => {};
export const sendPasswordResetEmail = async () => {};
