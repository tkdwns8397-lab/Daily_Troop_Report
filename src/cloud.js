import { initializeApp } from 'firebase/app';
import { getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, doc, collection, getDocFromServer, getDocsFromServer, orderBy, query, limit, onSnapshot, runTransaction, serverTimestamp, connectFirestoreEmulator } from 'firebase/firestore';
import aliases from './login-ids.json';
import { koreaDay } from './report.js';

const config = {
  apiKey: 'AIzaSyCW_Pv-xkRUZajtWZn-w1aG8m8adO0evG4',
  projectId: 'dailytroopreport', authDomain: 'dailytroopreport.firebaseapp.com',
  appId: '1:154136094333:web:e267d65fd12bd6eaccf314', messagingSenderId: '154136094333',
  storageBucket: 'dailytroopreport.firebasestorage.app'
};
const localTest = ['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator');
const app = initializeApp(localTest ? { ...config, projectId: 'demo-dtr', apiKey: 'demo-key' } : config);
const auth = getAuth(app), db = getFirestore(app);
if (localTest) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
export const session = callback => onAuthStateChanged(auth, callback);
export async function login(email, pass) {
  await setPersistence(auth, browserSessionPersistence);
  const id = email.trim().toLowerCase();
  const address = Object.hasOwn(aliases, id) ? aliases[id] : id;
  return signInWithEmailAndPassword(auth, address, pass);
}
export const logout = () => signOut(auth);
export async function member(uid) {
  const snap = await getDocFromServer(doc(db, 'dtrMembers', uid));
  return snap.data();
}
const history = unit => collection(db, 'dtrUnits', unit, 'reports');
const daily = (unit, day) => doc(history(unit), day);
export async function loadDraft(unit, day) {
  const current = await getDocFromServer(daily(unit, day));
  if (current.exists()) return { data: current.data(), source: day };
  const prev = await getDocsFromServer(query(history(unit), orderBy('updatedAt', 'desc'), limit(1)));
  const last = prev.docs[0];
  return !last || last.id >= day ? {} : { data: last.data(), source: last.id };
}
export function watch(unit, day, receive, fail) {
  return onSnapshot(daily(unit,day), { includeMetadataChanges: true }, snap => receive(snap.data(), !snap.metadata.fromCache && !snap.metadata.hasPendingWrites), fail);
}
export async function submit(unit, day, uid, data, base) {
  const ref = daily(unit, day);
  return runTransaction(db, async tx => {
    if (koreaDay() !== day) throw Error('날짜가 바뀌었습니다. 오늘 보고를 다시 열어 주세요.');
    const snap = await tx.get(ref), revision = snap.data()?.revision ?? 0;
    if (revision !== base) throw Error('다른 기기에서 먼저 수정했습니다. 최신 보고를 다시 불러오세요.');
    tx.set(ref, { ...data, revision: base + 1, author: uid, updatedAt: serverTimestamp() });
    return base + 1;
  });
}
