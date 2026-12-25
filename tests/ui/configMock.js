export const db = {};
export const storage = {};
export const auth = { currentUser: { uid: 'u1', getIdToken: async () => 'fixture-token' } };
export const getMessagingSafe = async () => null;
