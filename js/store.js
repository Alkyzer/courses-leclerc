// État partagé du foyer, au-dessus d'un backend (Firebase ou mémoire).
// Chaque action écrit uniquement sa propre feuille : deux téléphones ne s'écrasent pas.

export function validateCode(code) {
  return typeof code === 'string' && /^[A-Za-z0-9-]{6,40}$/.test(code.trim());
}

// Firebase interdit . # $ [ ] / dans les clés.
export const encodeKey = (k) => encodeURIComponent(k).replace(/\./g, '%2E');
export const decodeKey = (k) => decodeURIComponent(k);

const decodeObj = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [decodeKey(k), v]));
const MAX_HISTORY = 4;

export const clampPersonnes = (n) => { const x = typeof n === 'number' ? n : NaN; return Number.isFinite(x) ? Math.min(8, Math.max(1, Math.round(x))) : 2; };

export function normalize(raw) {
  raw = raw || {};
  const dinners = Object.entries(raw.week?.dinners || {})
    .filter(([, d]) => d && d.recipeId)
    .map(([slot, d]) => ({ slot: Number(slot), recipeId: d.recipeId, midi: !!d.midi }))
    .sort((a, b) => a.slot - b.slot);
  return {
    dinners,
    pantry: decodeObj(raw.pantry),
    checked: decodeObj(raw.checked),
    extras: { ...(raw.extras || {}) },
    quotidien: { ...(raw.quotidien || {}) },
    favorites: { ...(raw.favorites || {}) },
    history: { ...(raw.history || {}) },
    personnes: clampPersonnes(raw.settings?.personnes ?? 2),
    habituels: { ...(raw.habituels || {}) },
    driveListe: Array.isArray(raw.drive?.liste) ? raw.drive.liste : Object.values(raw.drive?.liste || {}),
    drivePrix: decodeObj(raw.drive?.prix),
  };
}

export function createStore(backend, rawCode, { storage = globalThis.localStorage } = {}) {
  if (!validateCode(rawCode)) throw new Error('Code foyer invalide');
  const code = rawCode.trim().toLowerCase();
  const root = `households/${code}`;
  const cacheKey = `courses:${code}`;
  const listeners = new Set();

  let raw = {};
  try { raw = JSON.parse(storage?.getItem(cacheKey) || '{}') || {}; } catch { raw = {}; }

  const emit = () => { const s = normalize(raw); for (const cb of listeners) cb(s); };

  let synced = false; // vrai dès que le serveur a répondu une fois
  backend.subscribe(root, (value) => {
    synced = true;
    raw = value || {};
    try { storage?.setItem(cacheKey, JSON.stringify(raw)); } catch { /* stockage plein ou bloqué */ }
    emit();
  });

  const p = (...parts) => [root, ...parts].join('/');
  let lastPublished = null;
  const toggle = (path, current) => (current ? backend.remove(path) : backend.set(path, true));
  const nextSlot = () => {
    const used = new Set(Object.keys(raw.week?.dinners || {}).map(Number));
    let i = 0; while (used.has(i)) i++; return i;
  };

  return {
    code,
    onChange(cb) { listeners.add(cb); cb(normalize(raw)); return () => listeners.delete(cb); },
    onOnline(cb) { return backend.onConnection(cb); },
    onError(cb) { return backend.onError ? backend.onError(cb) : () => {}; },
    state: () => normalize(raw),

    setWeek(recipeIds) {
      const dinners = Object.fromEntries(recipeIds.map((id, i) => [i, { recipeId: id, midi: false }]));
      backend.update(root, { 'week/dinners': dinners, 'week/startedAt': Date.now() });
    },
    setDinner(slot, recipeId) { backend.update(p('week', 'dinners', slot), { recipeId }); },
    addDinner(recipeId) { backend.set(p('week', 'dinners', nextSlot()), { recipeId, midi: false }); },
    toggleMidi(slot) { backend.set(p('week', 'dinners', slot, 'midi'), !raw.week?.dinners?.[slot]?.midi); },
    removeDinner(slot) { backend.remove(p('week', 'dinners', slot)); },

    setPersonnes(n) { backend.set(p('settings', 'personnes'), clampPersonnes(n)); },
    setPantry(key, value) { backend.set(p('pantry', encodeKey(key)), value); },
    toggleChecked(lineKey) { const k = encodeKey(lineKey); toggle(p('checked', k), raw.checked?.[k]); },
    toggleQuotidien(id) { toggle(p('quotidien', encodeKey(id)), raw.quotidien?.[encodeKey(id)]); },
    toggleHabituel(id) { toggle(p('habituels', encodeKey(id)), raw.habituels?.[encodeKey(id)]); },
    publishDriveList(items) {
      if (!synced) return; // jamais depuis une copie locale : elle peut être vide ou périmée
      const json = JSON.stringify(items);
      if (json === lastPublished || json === JSON.stringify(normalize(raw).driveListe)) { lastPublished = json; return; }
      lastPublished = json;
      backend.set(p('drive', 'liste'), items);
    },
    toggleFavorite(id) { toggle(p('favorites', encodeKey(id)), raw.favorites?.[encodeKey(id)]); },
    addExtra(name, rayon) {
      const n = String(name || '').trim().slice(0, 80);
      if (!n) return null;
      return backend.push(p('extras'), { name: n, rayon: rayon || 'Quotidien' });
    },
    removeExtra(id) {
      backend.update(root, { [`extras/${id}`]: null, [`checked/${encodeKey(`x:${id}`)}`]: null });
    },

    newWeek() {
      const ids = normalize(raw).dinners.map((d) => d.recipeId);
      const entries = Object.entries(raw.history || {}).sort((a, b) => a[1].at - b[1].at);
      const patch = { week: null, pantry: null, checked: null, extras: null, quotidien: null, habituels: null, 'drive/prix': null };
      if (ids.length) {
        const lastAt = entries.length ? entries.at(-1)[1].at : 0;
        backend.push(p('history'), { at: Math.max(Date.now(), lastAt + 1), recipeIds: ids });
        const excess = entries.length + 1 - MAX_HISTORY;
        for (let i = 0; i < excess; i++) patch[`history/${entries[i][0]}`] = null;
      }
      backend.update(root, patch);
    },
  };
}
