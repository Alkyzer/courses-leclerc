// ==UserScript==
// @name         Courses Leclerc — Remplir mon panier
// @namespace    https://alkyzer.github.io/courses-leclerc/
// @version      1.1.0
// @description  Remplit le panier du Drive Leclerc avec la liste de l'appli Repas & Courses (marques Leclerc d'abord, puis le moins cher).
// @match        https://*.leclercdrive.fr/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      courses-leclerc-719a7-default-rtdb.europe-west1.firebasedatabase.app
// @updateURL    https://alkyzer.github.io/courses-leclerc/drive/courses-leclerc.user.js
// @downloadURL  https://alkyzer.github.io/courses-leclerc/drive/courses-leclerc.user.js
// @run-at       document-idle
// ==/UserScript==

/* Fichier généré par drive/build.mjs — modifier drive/userscript.template.js et js/drive-core.js. */
(function () {
  'use strict';

  const DB = 'https://courses-leclerc-719a7-default-rtdb.europe-west1.firebasedatabase.app';
  const MARQUES = ["Marque Repère","Repère","Délisse","Les Croisés","Tradilège","Turini","Epi d'Or","Notre Jardin","Pêche Océan","Eco+","Eco +","Comptoir du Grain","Saint Azay","Tablier Blanc","Pom'lisse","Fruistar","Jafaden","Manava","Siliss","Dentamyl","Mimosa","Hyperdou","Visior","Clair","Syphon","Elembal","Mamison","Nustikao","P'tit Déli","Grainéa","Douceur du Verger","Frucci","Table du Monde","Tables du Monde","Tablette d'Or","Bio Village","Nos Régions ont du Talent","NRT","Rustica","Tokapi","Panier du Primeur","Férial","De Nos Régions"];

    // Logique pure du script Drive : lecture des pages de recherche, formats, choix du produit.
  // Ce fichier est aussi inclus tel quel dans le script Tampermonkey (voir drive/build.mjs) :
  // pas d'import, que des fonctions.

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

  function decodeEntities(s) {
    return String(s || '')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&(\w+);/g, (m, n) => (n in ENTITIES ? ENTITIES[n] : m));
  }

  /** Texte sans accents, en minuscules, espaces simples — pour comparer. */
  function simplify(s) {
    return decodeEntities(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function normalizeProduct(p) {
    return {
      id: p.iIdProduit,
      nom: decodeEntities(p.sLibelleLigne1).trim(),
      detail: decodeEntities(p.sLibelleLigne2).trim(),
      prix: Number(p.nrPVUnitaireTTC) || 0,
      prixUnite: decodeEntities(p.sPrixParUniteDeMesure || ''),
      dispo: p.eDisponibilite === 0 && (p.iQteDisponible ?? 1) > 0,
      enPanier: Number(p.iQuantitePanier) || 0,
    };
  }

  /** Produits intégrés dans le HTML d'une page de recherche du Drive. */
  function parseSearchHtml(html) {
    const m = String(html).match(/initOptions\('[^']*pnlElementProduit',(\{.*?\})\);\s*Utilitaires/s);
    if (!m) return [];
    try {
      const o = JSON.parse(m[1]);
      return (o.objContenu?.lstElements || [])
        .map((e) => e.objElement)
        .filter((p) => p && p.sType === 'Produit')
        .map(normalizeProduct);
    } catch {
      return [];
    }
  }

  const UNIT = { kg: ['g', 1000], g: ['g', 1], gr: ['g', 1], l: ['ml', 1000], cl: ['ml', 10], ml: ['ml', 1] };
  const num = (s) => parseFloat(String(s).replace(',', '.'));

  /** Format d'un produit : « 2x200g » → { size: 400, unit: 'g' } ; « x12 » → 12 pièces ; inconnu → null. */
  function parseFormat(detail) {
    const s = simplify(detail);
    const U = '(kg|gr|g|cl|ml|l)(?![a-z])';
    let m = s.match(new RegExp(`(\\d+)\\s*x\\s*(\\d+(?:[.,]\\d+)?)\\s*${U}`));
    if (m) { const [u, f] = UNIT[m[3]]; return { size: Math.round(num(m[1]) * num(m[2]) * f), unit: u }; }
    m = s.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${U}`));
    if (m) { const [u, f] = UNIT[m[2]]; return { size: Math.round(num(m[1]) * f), unit: u }; }
    m = s.match(/(?:^|[\s-])x\s*(\d+)\b/);
    if (m) return { size: Number(m[1]), unit: 'pièce' };
    m = s.match(/(?:^|[\s-])(\d+)\s*p\b/);
    if (m) return { size: Number(m[1]), unit: 'pièce' };
    return null;
  }

  function isLeclercBrand(nom, brands) {
    const words = (x) => ` ${simplify(x).replace(/[^a-z0-9+']+/g, ' ').trim()} `;
    const n = words(nom);
    return brands.some((b) => n.includes(words(b)));
  }

  /** Nombre d'unités du produit à mettre au panier pour couvrir la quantité voulue. */
  function unitsNeeded(item, format) {
    const qty = Number(item.qty) || 1;
    if (item.unit === 'paquet' || item.unit === 'boîte') return Math.max(1, Math.ceil(qty - 1e-9));
    if (format && item.unit && format.unit === item.unit && format.size > 0) return Math.max(1, Math.ceil(qty / format.size - 1e-9));
    return 1;
  }

  const round2 = (x) => Math.round(x * 100) / 100;
  const fullName = (p) => (p.detail ? `${p.nom} — ${p.detail}` : p.nom);

  /**
   * Choisit le produit pour une ligne de la liste.
   * item : { qty, unit, exclure?: string[], exact?: string }
   * @returns {{product, units, total}|null}
   */
  function pickProduct(item, products, { brands = [], rememberedId = null } = {}) {
    const avail = products.filter((p) => p.dispo);
    const result = (p) => { const units = unitsNeeded(item, parseFormat(p.detail)); return { product: p, units, total: round2(units * p.prix) }; };

    if (rememberedId != null) {
      const p = avail.find((x) => x.id === rememberedId);
      if (p) return result(p);
    }
    if (item.exact) {
      const target = simplify(item.exact);
      const p = avail.find((x) => simplify(fullName(x)) === target) || avail.find((x) => simplify(x.nom) === simplify(item.exact.split(' — ')[0]));
      if (p) return result(p);
    }
    const excl = (item.exclure || []).map(simplify);
    const incl = (item.inclure || []).map(simplify);
    const cand = avail.filter((p) => {
      const t = simplify(fullName(p));
      if (excl.some((w) => t.includes(w)) || !incl.every((w) => t.includes(w))) return false;
      // Un article compté (citron, oignon…) ne se remplace pas par un liquide (jus).
      if (item.unit === 'pièce' && parseFormat(p.detail)?.unit === 'ml') return false;
      return true;
    });
    if (!cand.length) return null;
    const byCost = (a, b) => a.total - b.total || a.units - b.units;
    const best = cand.map(result).sort(byCost)[0];
    const bestLeclerc = cand.filter((p) => isLeclercBrand(p.nom, brands)).map(result).sort(byCost)[0];
    // Marques Leclerc d'abord… sauf si une autre marque coûte au moins 30 % de moins pour la quantité voulue.
    if (bestLeclerc && !(best.total < bestLeclerc.total * 0.7)) return bestLeclerc;
    return best;
  }



  // ---------- accès à la liste partagée (Firebase, REST) ----------
  const encodeKey = (k) => encodeURIComponent(k).replace(/\./g, '%2E');
  const decodeKey = (k) => decodeURIComponent(k);

  function gm(method, url, body) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method, url,
        headers: { 'Content-Type': 'application/json' },
        data: body == null ? undefined : JSON.stringify(body),
        onload: (r) => (r.status >= 200 && r.status < 300 ? resolve(r.responseText ? JSON.parse(r.responseText) : null) : reject(new Error(`Base ${r.status}`))),
        onerror: () => reject(new Error('Base injoignable')),
      });
    });
  }
  const readDrive = (code) => gm('GET', `${DB}/households/${encodeURIComponent(code)}.json`);
  const patchHousehold = (code, patch) => gm('PATCH', `${DB}/households/${encodeURIComponent(code)}.json`, patch);

  // ---------- site du Drive ----------
  function storeBase() {
    const re = /\/magasin-(\d+)-\d+-[^/?#]+\//;
    for (const a of document.querySelectorAll('a[href*="/magasin-"]')) {
      const m = a.href.match(re);
      if (m) return { base: new URL(a.href).origin + m[0].replace(/\/$/, ''), point: m[1] };
    }
    const m = location.pathname.match(/^\/magasin-(\d+)-\d+-[^/]+/);
    return m ? { base: location.origin + m[0].replace(/\.aspx$/i, ''), point: m[1] } : null;
  }

  async function search(base, q) {
    const r = await fetch(`${base}/recherche.aspx?TexteRecherche=${encodeURIComponent(q)}`, { credentials: 'include' });
    return parseSearchHtml(await r.text());
  }

  // Le site attend la NOUVELLE quantité totale du produit dans le panier (vérifié le 5/12/2026).
  const cartQty = new Map();
  function addToCart(point, product, units) {
    const M = unsafeWindow.Managers && unsafeWindow.Managers.jsWCRS604_MgrPanier;
    if (!M || !M.ModifierQuantiteCommandee) return Promise.reject(new Error('Panier du site introuvable (rechargez la page)'));
    const target = (cartQty.has(product.id) ? cartQty.get(product.id) : product.enPanier || 0) + units;
    return new Promise((resolve, reject) => {
      const d = M.ModifierQuantiteCommandee({ eTypeAction: M.enuTypeAction.iINCREMENTATION_QTE, iIdProduit: product.id, iQuantite: target, sNoPointLivraison: point });
      const ok = () => { cartQty.set(product.id, target); resolve(); };
      if (d && d.done) d.done(ok).fail((e) => reject(new Error(String(e && e.statusText || 'refusé'))));
      else ok();
    });
  }

  // ---------- interface ----------
  const css = `
  #clc-btn{position:fixed;right:18px;bottom:18px;z-index:2147483646;background:#1f6f50;color:#fff;border:0;border-radius:28px;padding:14px 20px;font:600 16px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer}
  #clc-panel{position:fixed;top:0;right:0;bottom:0;width:min(480px,100vw);z-index:2147483647;background:#f6f5f1;color:#1d2522;font:15px system-ui,sans-serif;box-shadow:-8px 0 30px rgba(0,0,0,.2);display:flex;flex-direction:column}
  #clc-panel header{display:flex;align-items:center;gap:8px;padding:14px 16px;background:#1f6f50;color:#fff}
  #clc-panel header h2{flex:1;margin:0;font-size:18px}
  #clc-panel header button{background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer}
  #clc-body{flex:1;overflow:auto;padding:12px 16px}
  #clc-foot{padding:12px 16px;border-top:1px solid #e3e1da;background:#fff}
  .clc-row{background:#fff;border:1px solid #e3e1da;border-radius:12px;padding:10px 12px;margin-bottom:8px}
  .clc-row.skip{opacity:.5}
  .clc-top{display:flex;gap:8px;align-items:baseline}
  .clc-top b{flex:1}
  .clc-prod{color:#495550;font-size:14px;margin-top:3px}
  .clc-prix{font-weight:600;white-space:nowrap}
  .clc-acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
  .clc-acts button,.clc-cand button{border:1px solid #c9c5b9;background:#fff;border-radius:8px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px}
  .clc-cand{margin-top:8px;display:flex;flex-direction:column;gap:4px}
  .clc-cand button{text-align:left;display:flex;gap:8px}
  .clc-cand button span:first-child{flex:1}
  .clc-cand button.leclerc{border-color:#1f6f50}
  .clc-warn{color:#b3402a}
  .clc-ok{color:#1f6f50}
  .clc-main{width:100%;background:#1f6f50;color:#fff;border:0;border-radius:12px;padding:13px;font:600 16px system-ui,sans-serif;cursor:pointer}
  .clc-main:disabled{opacity:.5;cursor:default}
  .clc-total{display:flex;justify-content:space-between;font-size:17px;margin-bottom:10px}
  .clc-input{width:100%;padding:10px;border-radius:10px;border:1px solid #c9c5b9;font:inherit;margin:8px 0}
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }
  const euros = (x) => `${(Number(x) || 0).toFixed(2).replace('.', ',')} €`;
  const choiceKey = (item) => (item.lineKey.includes('|') ? item.lineKey.split('|')[0] : item.lineKey);
  const fmtQty = (item) => { const n = Math.ceil(item.qty - 1e-9); if (item.unit === 'g' || item.unit === 'ml') return `${Math.round(item.qty)} ${item.unit}`; if (item.unit === 'pièce') return String(n); if (item.unit) return `${n} ${item.unit}${n > 1 ? 's' : ''}`; return ''; };

  const btn = el('button', { id: 'clc-btn', text: '🛒 Remplir mon panier', onclick: () => open() });
  document.body.appendChild(btn);

  let panel = null;
  let rows = []; // { item, products, pick, skip, open, status }
  let ctx = null;

  function close() { panel?.remove(); panel = null; }

  function shell() {
    close();
    panel = el('div', { id: 'clc-panel' },
      el('header', {}, el('h2', { text: 'Remplir mon panier' }), el('button', { 'aria-label': 'Fermer', text: '✕', onclick: close })),
      el('div', { id: 'clc-body' }), el('div', { id: 'clc-foot' }));
    document.body.appendChild(panel);
    return { body: panel.querySelector('#clc-body'), foot: panel.querySelector('#clc-foot') };
  }

  function askCode(message) {
    const { body } = shell();
    const input = el('input', { class: 'clc-input', placeholder: 'Code foyer (le même que dans l\'appli)' });
    input.value = GM_getValue('code', '');
    body.append(
      el('p', { text: message || 'Tapez votre code foyer, celui de l\'appli Repas & Courses.' }), input,
      el('button', { class: 'clc-main', text: 'Continuer', onclick: () => {
        const v = input.value.trim().toLowerCase();
        if (!/^[a-z0-9-]{6,40}$/.test(v)) { input.style.borderColor = '#b3402a'; return; }
        GM_setValue('code', v); open();
      } }));
  }

  async function open() {
    const code = GM_getValue('code', '');
    if (!code) return askCode();
    const store = storeBase();
    const { body, foot } = shell();
    if (!store) { body.append(el('p', { class: 'clc-warn', text: 'Ouvrez d\'abord la page de votre magasin Drive (connecté à votre compte).' })); return; }

    body.append(el('p', { text: 'Lecture de la liste…' }));
    let house;
    try { house = await readDrive(code); } catch (e) { body.replaceChildren(el('p', { class: 'clc-warn', text: `Impossible de lire la liste (${e.message}).` })); return; }
    const liste = Array.isArray(house?.drive?.liste) ? house.drive.liste : Object.values(house?.drive?.liste || {});
    if (!liste.length) {
      body.replaceChildren(el('p', { text: `Aucune liste trouvée pour le code « ${code} ». Ouvrez l'appli sur votre téléphone (onglet Liste) puis réessayez.` }),
        el('button', { class: 'clc-main', text: 'Changer de code foyer', onclick: () => askCode() }));
      return;
    }
    const checked = Object.fromEntries(Object.entries(house.checked || {}).map(([k, v]) => [decodeKey(k), v]));
    const choix = Object.fromEntries(Object.entries(house.drive?.choix || {}).map(([k, v]) => [decodeKey(k), v]));
    ctx = { code, store, choix };
    cartQty.clear(); // repartir des quantités réelles du panier (enPanier) à chaque ouverture
    rows = liste.map((item) => ({ item, products: null, pick: null, skip: !!checked[item.lineKey], dejaCoche: !!checked[item.lineKey], open: false, status: '' }));

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      body.replaceChildren(el('p', { text: `Recherche des produits… ${i + 1} / ${rows.length}` }), el('p', { class: 'clc-prod', text: r.item.name }));
      try {
        r.products = await search(store.base, r.item.q || r.item.name);
        r.pick = pickProduct(r.item, r.products, { brands: MARQUES, rememberedId: choix[choiceKey(r.item)]?.id ?? null });
      } catch (e) { r.products = []; r.pick = null; r.status = 'Recherche impossible'; }
    }
    await savePrices();
    render();
  }

  async function savePrices() {
    const patch = {};
    for (const r of rows) {
      // Une ligne déjà cochée (déjà dans le panier) garde son prix dans le total de l'appli.
      patch[`drive/prix/${encodeKey(r.item.lineKey)}`] = r.pick && (!r.skip || r.dejaCoche)
        ? { produit: r.pick.product.nom, prix: r.pick.product.prix, units: r.pick.units, total: r.pick.total, id: r.pick.product.id, qty: r.item.qty }
        : null;
    }
    try { await patchHousehold(ctx.code, patch); } catch { /* l'affichage dans l'appli attendra */ }
  }

  function choose(r, product) {
    r.pick = { product, units: unitsNeeded(r.item, parseFormat(product.detail)), total: 0 };
    r.pick.total = Math.round(r.pick.units * product.prix * 100) / 100;
    r.open = false;
    ctx.choix[choiceKey(r.item)] = { id: product.id, nom: product.nom };
    patchHousehold(ctx.code, { [`drive/choix/${encodeKey(choiceKey(r.item))}`]: { id: product.id, nom: product.nom, detail: product.detail } }).catch(() => {});
    savePrices();
    render();
  }

  function render() {
    if (!panel) return;
    const body = panel.querySelector('#clc-body');
    const foot = panel.querySelector('#clc-foot');
    const actifs = rows.filter((r) => !r.skip);
    const total = actifs.reduce((t, r) => t + (r.pick ? r.pick.total : 0), 0);
    const manquants = actifs.filter((r) => !r.pick).length;

    body.replaceChildren(
      el('p', { class: 'clc-prod', text: 'Marques Leclerc d\'abord, puis le moins cher pour la quantité. « Changer » retient votre choix pour les prochaines fois.' }),
      ...rows.map((r) => {
        const p = r.pick?.product;
        const row = el('div', { class: `clc-row${r.skip ? ' skip' : ''}` },
          el('div', { class: 'clc-top' },
            el('b', { text: r.item.name + (fmtQty(r.item) ? ` — ${fmtQty(r.item)}` : '') }),
            el('span', { class: 'clc-prix', text: p ? euros(r.pick.total) : '' })),
          p ? el('div', { class: 'clc-prod', text: `${r.pick.units} × ${p.nom} — ${p.detail} (${euros(p.prix)})` })
            : el('div', { class: 'clc-prod clc-warn', text: r.status || 'Aucun produit trouvé : choisissez-en un.' }),
          r.status && p ? el('div', { class: r.status.startsWith('✓') ? 'clc-ok' : 'clc-warn', text: r.status }) : null,
          el('div', { class: 'clc-acts' },
            el('button', { text: r.open ? 'Fermer' : 'Changer', onclick: () => { r.open = !r.open; render(); } }),
            r.status.startsWith('✓') ? null : el('button', { text: r.skip ? (r.dejaCoche ? 'Ajouter quand même' : 'Inclure') : 'Ignorer', disabled: running, onclick: () => { r.skip = !r.skip; r.dejaCoche = false; savePrices(); render(); } }),
            p && !running ? el('button', { text: '−', title: 'Une unité de moins', onclick: () => { r.pick.units = Math.max(1, r.pick.units - 1); r.pick.total = Math.round(r.pick.units * p.prix * 100) / 100; savePrices(); render(); } }) : null,
            p && !running ? el('button', { text: '+', title: 'Une unité de plus', onclick: () => { r.pick.units += 1; r.pick.total = Math.round(r.pick.units * p.prix * 100) / 100; savePrices(); render(); } }) : null));
        if (r.open) {
          const cand = (r.products || []).filter((x) => x.dispo).slice(0, 10);
          row.append(el('div', { class: 'clc-cand' }, cand.length ? cand.map((x) => el('button', { class: isLeclercBrand(x.nom, MARQUES) ? 'leclerc' : '', onclick: () => choose(r, x) },
            el('span', { text: `${x.nom} — ${x.detail}` }), el('span', { text: `${euros(x.prix)} · ${x.prixUnite}` }))) : el('span', { text: 'Aucun produit disponible pour cette recherche.' })));
        }
        return row;
      }));

    foot.replaceChildren(
      el('div', { class: 'clc-total' }, el('span', { text: `${actifs.length} article(s)${manquants ? ` · ${manquants} sans produit` : ''}` }), el('b', { text: euros(total) })),
      el('button', { class: 'clc-main', text: running ? 'Ajout en cours…' : 'Tout ajouter au panier', disabled: running || !actifs.some((r) => r.pick && !r.status.startsWith('✓')), onclick: addAll }));
  }

  let running = false;
  async function addAll() {
    if (running) return; // un seul remplissage à la fois : un 2e clic ne double rien
    running = true;
    const todo = rows.filter((r) => !r.skip && r.pick && !r.status.startsWith('✓'));
    const done = {};
    for (const r of todo) {
      if (r.skip || r.status.startsWith('✓')) continue;
      r.status = 'Ajout…'; render();
      try {
        await addToCart(ctx.store.point, r.pick.product, r.pick.units);
        r.status = `✓ Ajouté (${r.pick.units})`;
        done[`checked/${encodeKey(r.item.lineKey)}`] = true;
      } catch (e) { r.status = `Échec : ${e.message}`; }
      render();
      await new Promise((res) => setTimeout(res, 400)); // ménage le site
    }
    running = false;
    render();
    if (Object.keys(done).length) patchHousehold(ctx.code, done).catch(() => {});
    const ko = todo.filter((r) => !r.status.startsWith('✓')).length;
    panel?.querySelector('#clc-foot')?.prepend(el('p', { class: ko ? 'clc-warn' : 'clc-ok',
      text: ko ? `${ko} article(s) non ajouté(s) : réessayez ou ajoutez-les à la main.` : 'Tout est dans le panier. Vérifiez-le, puis choisissez votre créneau et payez sur le site.' }));
  }
})();
