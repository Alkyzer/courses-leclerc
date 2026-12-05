// Construit drive/courses-leclerc.user.js à partir du modèle et de js/drive-core.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { FIREBASE_CONFIG } from '../js/config.js';
import { MARQUES_LECLERC } from '../js/data/courant.js';

const root = new URL('..', import.meta.url);
const pkgVersion = '1.1.0';
const core = readFileSync(new URL('js/drive-core.js', root), 'utf8')
  .replace(/^export \{[^}]*\};?\s*$/gm, '')
  .replace(/^export /gm, '');
const db = FIREBASE_CONFIG?.databaseURL || 'https://exemple.firebasedatabase.app';
const out = readFileSync(new URL('drive/userscript.template.js', root), 'utf8')
  .replace('__VERSION__', process.env.USERSCRIPT_VERSION || pkgVersion)
  .replace('__DB_HOST__', new URL(db).host)
  .replace('__DB_URL__', db.replace(/\/$/, ''))
  .replace('__MARQUES__', JSON.stringify(MARQUES_LECLERC))
  .replace('/*__DRIVE_CORE__*/', core.split('\n').map((l) => (l ? `  ${l}` : l)).join('\n'));
writeFileSync(new URL('drive/courses-leclerc.user.js', root), out);
console.log('drive/courses-leclerc.user.js écrit');
