// Backend Firebase Realtime Database (SDK chargé depuis le CDN de Google).
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2';

export async function createFirebaseBackend(config) {
  const { initializeApp } = await import(`${SDK}/firebase-app.js`);
  const db = await import(`${SDK}/firebase-database.js`);
  const app = initializeApp(config);
  const database = db.getDatabase(app);
  const r = (path) => db.ref(database, path);

  return {
    subscribe(path, cb) { return db.onValue(r(path), (snap) => cb(snap.val())); },
    set(path, value) { return db.set(r(path), value); },
    update(path, patch) { return db.update(r(path), patch); },
    push(path, value) { const ref = db.push(r(path)); db.set(ref, value); return ref.key; },
    remove(path) { return db.remove(r(path)); },
    onConnection(cb) { return db.onValue(r('.info/connected'), (snap) => cb(snap.val() === true)); },
  };
}
