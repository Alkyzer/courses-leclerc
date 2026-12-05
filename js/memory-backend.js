// Backend en mémoire : même interface que Firebase. Sert au mode démo (?demo=1) et aux tests.

const split = (p) => p.split('/').filter(Boolean);
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export function createMemoryBackend({ online = true, silent = false } = {}) {
  const tree = {};
  const subs = new Set();
  let counter = 0;

  function getAt(path) {
    let node = tree;
    for (const k of split(path)) {
      if (node == null || typeof node !== 'object') return null;
      node = node[k];
    }
    return node === undefined ? null : node;
  }
  function setAt(path, value) {
    const keys = split(path);
    const last = keys.pop();
    let node = tree;
    for (const k of keys) {
      if (node[k] == null || typeof node[k] !== 'object') node[k] = {};
      node = node[k];
    }
    if (value === null || value === undefined) delete node[last];
    else node[last] = clone(value);
  }
  function notify() {
    if (silent) return;
    setTimeout(() => { for (const s of subs) s.cb(clone(getAt(s.path))); }, 0);
  }

  return {
    subscribe(path, cb) {
      const s = { path, cb };
      subs.add(s);
      if (!silent) setTimeout(() => cb(clone(getAt(path))), 0);
      return () => subs.delete(s);
    },
    set(path, value) { setAt(path, value); notify(); },
    update(path, patch) {
      for (const [k, v] of Object.entries(patch)) setAt(`${path}/${k}`, v);
      notify();
    },
    push(path, value) {
      const id = `-m${(counter++).toString(36).padStart(6, '0')}`;
      setAt(`${path}/${id}`, value);
      notify();
      return id;
    },
    remove(path) { setAt(path, null); notify(); },
    onConnection(cb) { setTimeout(() => cb(online), 0); return () => {}; },
  };
}
