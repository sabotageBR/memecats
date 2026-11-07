// O adaptador da itch.io, sem navegador: nenhum SDK, nenhum anuncio, o idioma do navegador e o jogo
// igual sem nada na janela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarAdaptadorItch } from '../portais/itch.js';
import { criarPortal } from '../portais/protocolo.js';

const fonte = readFileSync(new URL('../portais/itch.js', import.meta.url), 'utf8');

test('itch: sem anuncio e sem idioma de plataforma', async () => {
  assert.deepEqual(await criarAdaptadorItch().iniciar(), { anuncios: false, idioma: null });
});

test('itch: o portal fica sem anuncios, o intervalo e a dica por video nao fazem nada', async () => {
  /** @type {Record<string, Function[]>} */
  const ouv = {};
  const janela = { addEventListener: (/** @type {string} */ n, /** @type {Function} */ f) => { (ouv[n] ||= []).push(f); } };
  const portal = criarPortal({ adaptador: criarAdaptadorItch(), janela });
  /** @type {boolean[]} */
  const anuncios = [];
  portal.aoAnuncios = (v) => anuncios.push(v);
  await portal.init();
  portal.gameLoadingFinished();
  portal.gameplayStart();
  assert.equal(portal.sdkPronto, false);
  assert.deepEqual(anuncios, [false]);
  assert.equal(await portal.commercialBreak(), false);
  assert.equal(await portal.rewardedBreak(), false);
  // o foco perdido pausa como nos outros portais
  /** @type {boolean[]} */
  const pausas = [];
  portal.onPausa = (p) => pausas.push(p);
  for (const f of ouv.blur || []) f({});
  for (const f of ouv.focus || []) f({});
  assert.deepEqual(pausas, [true, false]);
});

test('itch: o adaptador nao carrega script, nao pede rede e nao cita SDK nenhum', () => {
  const codigo = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/carregarScript|fetch\(|https?:|XMLHttpRequest|localStorage/.test(codigo));
  assert.ok(!/poki|y8|crazy|wavedash|gamedistribution/i.test(fonte));
});
