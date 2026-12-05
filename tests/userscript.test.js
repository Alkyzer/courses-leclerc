import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('le script Tampermonkey se construit et contient la logique du Drive', () => {
  execFileSync('node', ['drive/build.mjs']);
  const src = readFileSync('drive/courses-leclerc.user.js', 'utf8');
  assert.match(src, /@match\s+https:\/\/\*\.leclercdrive\.fr\/\*/);
  assert.match(src, /@connect\s+courses-leclerc-719a7-default-rtdb\.europe-west1\.firebasedatabase\.app/);
  assert.ok(!/__[A-Z_]+__/.test(src), 'aucun repère oublié');
  assert.ok(!/^\s*export /m.test(src), 'pas d\'export dans un script classique');
  new vm.Script(src); // syntaxe valide
  assert.match(src, /function pickProduct/);
  assert.match(src, /"Délisse"/);
});
