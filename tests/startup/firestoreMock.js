export * from '../ui/firestoreMock';
const fixture = () => window.startup;
export const getDoc = async ref => {
  const state = fixture();
  const profile = structuredClone(state.profile);
  state.reads++;
  if (state.holdProfile) await new Promise(resolve => state.pendingReads.push(resolve));
  if (state.failProfile) throw new Error('Profile unavailable');
  return { exists: () => Boolean(profile), data: () => profile, id: ref.path.split('/').at(-1) };
};
export const setDoc = async () => {
  fixture().loginWrites++;
  if (fixture().holdMaintenance) await new Promise(() => {});
  if (fixture().failMaintenance) throw new Error('Write unavailable');
};
export const runTransaction = async () => {
  fixture().transactions++;
  if (fixture().holdMaintenance) await new Promise(() => {});
  if (fixture().failMaintenance) throw new Error('Transaction unavailable');
};
export const onSnapshot = () => () => {};
export const getCountFromServer = async () => ({ data: () => ({ count: 0 }) });
