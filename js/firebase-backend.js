// Backend Firebase Realtime Database (SDK chargé depuis le CDN de Google).
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2';

export async function createFirebaseBackend(config) {
  const { initializeApp } = await import(`${SDK}/firebase-app.js`);
  const db = await import(`${SDK}/firebase-database.js`);
  const app = initializeApp(config);
  const database = db.getDatabase(app);
  const r = (path) => db.ref(database, path);

  // Erreurs (règles non publiées, accès refusé…) remontées à l'interface.
  const errorSubs = new Set();
  const fail = (e) => { for (const cb of errorSubs) cb(e); };
  const guard = (promise) => { promise.catch(fail); };

  return {
    subscribe(path, cb) { return db.onValue(r(path), (snap) => cb(snap.val()), fail); },
    set(path, value) { guard(db.set(r(path), value)); },
    update(path, patch) { guard(db.update(r(path), patch)); },
    push(path, value) { const ref = db.push(r(path), value); guard(ref); return ref.key; },
    remove(path) { guard(db.remove(r(path))); },
    onConnection(cb) { return db.onValue(r('.info/connected'), (snap) => cb(snap.val() === true)); },
    onError(cb) { errorSubs.add(cb); return () => errorSubs.delete(cb); },
  };
}
