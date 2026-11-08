// O adaptador da GamePush, sem navegador, com um gp falso e o relogio falso: o gameStart unico, a
// espera de 8 s, o intervalo de 180 s do intersticial, o premio so com true, o botao de video que some
// sem anuncio, a pausa e o mudo da plataforma, o idioma e o russo do build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ESPERA_SDK_MS, INTERVALO_MS, criarPortalGamePush, esperarGp, idiomaGp } from '../portais/gamepush.js';
import { FALAS, NOMES, ROTULOS, RU, falaDe, marcarIdioma, nomearGatos, textoPerfeito } from '../portais/gamepush-ru.js';
import { CATALOGO } from '../src/jogo/catalogo.js';
import { textos } from '../src/i18n/textos.js';
import { criarRelogioFalso, esvaziar } from './apoio/relogio-falso.js';

/** Um emissor como os do gp real: on(ev, fn) e emitir(ev). */
function emissor() {
  /** @type {Record<string, Function[]>} */
  const ouv = {};
  return {
    on: (/** @type {string} */ ev, /** @type {Function} */ fn) => { (ouv[ev] ||= []).push(fn); },
    emitir: (/** @type {string} */ ev, /** @type {any[]} */ ...a) => { for (const f of ouv[ev] || []) f(...a); },
    tem: (/** @type {string} */ ev) => (ouv[ev] || []).length > 0,
  };
}

/**
 * O gp falso: registra as chamadas em `log`. Os anuncios ficam pendentes ate `fecharAnuncio(v)`, com
 * os eventos do SDK real (ads start/close, gp pause/resume, sounds mute/unmute).
 * @param {{ idioma?: string, fullscreen?: boolean, premiado?: boolean, mudo?: boolean }} [o]
 */
function gpFalso(o = {}) {
  /** @type {any[]} */
  const log = [];
  const gpEv = emissor();
  const somEv = emissor();
  const adsEv = emissor();
  const estado = { fullscreen: o.fullscreen ?? true, premiado: o.premiado ?? true };
  /** @type {((v:boolean) => void)|null} */
  let fechar = null;
  const anuncio = (/** @type {string} */ fn, /** @type {any} */ opcoes) => {
    log.push(opcoes === undefined ? fn : [fn, opcoes]);
    return new Promise((ok) => {
      adsEv.emitir('start');
      gpEv.emitir('pause');
      somEv.emitir('mute');
      fechar = (v) => {
        adsEv.emitir('close', v);
        gpEv.emitir('resume');
        somEv.emitir('unmute');
        fechar = null;
        ok(v);
      };
    });
  };
  const gp = {
    language: o.idioma ?? 'en',
    on: gpEv.on,
    gameStart: () => log.push('gameStart'),
    gameplayStart: () => log.push('gameplayStart'),
    gameplayStop: () => log.push('gameplayStop'),
    sounds: { on: somEv.on, isMuted: !!o.mudo, isSFXMuted: false, isMusicMuted: false },
    ads: {
      on: adsEv.on,
      get isFullscreenAvailable() { return estado.fullscreen; },
      get isRewardedAvailable() { return estado.premiado; },
      showFullscreen: () => anuncio('showFullscreen'),
      showRewardedVideo: (/** @type {any} */ op) => anuncio('showRewardedVideo', op),
    },
  };
  return {
    gp, log, estado, gpEv, somEv,
    /** @param {boolean} v */
    fecharAnuncio(v) { if (fechar) fechar(v); },
    conta: (/** @type {string} */ fn) => log.filter((x) => x === fn || (Array.isArray(x) && x[0] === fn)).length,
  };
}

/** Janela falsa: foco e aba, como a do navegador. */
function janelaFalsa() {
  /** @type {Record<string, Function[]>} */
  const ouv = {};
  const alvo = (/** @type {string} */ p) => ({ addEventListener(/** @type {string} */ n, /** @type {Function} */ f) { (ouv[p + n] ||= []).push(f); } });
  return { ...alvo(''), document: { ...alvo('doc:'), hidden: false }, disparar(/** @type {string} */ n) { for (const f of ouv[n] || []) f({}); } };
}

/**
 * O portal com um SDK que chega quando `chegar(gp)` for chamado (ou ja chegado, com `pronto`).
 * @param {{ pronto?: boolean, gp?: ReturnType<typeof gpFalso> }} [o]
 */
function montar(o = {}) {
  const r = criarRelogioFalso(0);
  const falso = o.gp || gpFalso();
  /** @type {(gp:any) => void} */
  let chegar = () => {};
  const sdk = new Promise((ok) => { chegar = ok; });
  if (o.pronto !== false) chegar(falso.gp);
  const janela = janelaFalsa();
  const p = criarPortalGamePush({ janela, sdk, agora: r.agora, agendar: r.agendar, cancelar: r.cancelar });
  /** @type {string[]} */
  const ev = [];
  /** @type {boolean[]} */
  const botao = [];
  /** @type {string[]} */
  const idiomas = [];
  p.onAdStart = () => ev.push('mudo');
  p.onAdEnd = () => ev.push('som');
  p.onPausa = (v) => ev.push(v ? 'pausa' : 'segue');
  p.aoAnuncios = (v) => botao.push(v);
  p.ligarIdioma((cod) => idiomas.push(cod));
  return { p, r, falso, chegar: () => chegar(falso.gp), janela, ev, botao, idiomas };
}

/** O jogo carregado, o SDK pronto e o jogador ja jogando: pronto para os anuncios. */
async function jogando(/** @type {any} */ o) {
  const m = montar(o);
  m.p.init();
  await esvaziar();
  m.p.gameLoadingFinished();
  m.p.gameplayStart();
  await esvaziar();
  return m;
}

test('gameStart: uma vez, quando o nivel esta na tela e o SDK chegou', async () => {
  const { p, falso } = montar();
  p.init();
  await esvaziar();
  assert.equal(falso.conta('gameStart'), 0, 'o SDK chegou, mas o jogo ainda nao mostrou o nivel');
  p.gameLoadingFinished();
  assert.equal(falso.conta('gameStart'), 1);
  p.gameLoadingFinished();
  p.gameplayStart();
  p.gameplayStop();
  await esvaziar();
  assert.equal(falso.conta('gameStart'), 1);
});

test('gameStart: o SDK depois do jogo chama na chegada, mesmo sem foco', async () => {
  const { p, falso, chegar, janela } = montar({ pronto: false });
  p.init();
  janela.disparar('blur');
  p.gameLoadingFinished();
  await esvaziar();
  assert.equal(falso.conta('gameStart'), 0);
  chegar();
  await esvaziar();
  assert.equal(falso.conta('gameStart'), 1);
});

test('sem SDK: o init desiste em 8 s, o jogo segue sem anuncio, e o SDK atrasado ainda liga tudo', async () => {
  const { p, r, falso, chegar, botao } = montar({ pronto: false });
  let pronto = false;
  p.init().then(() => { pronto = true; });
  p.gameLoadingFinished();
  r.avancar(ESPERA_SDK_MS - 1);
  await esvaziar();
  assert.equal(pronto, false);
  r.avancar(1);
  await esvaziar();
  assert.equal(pronto, true);
  assert.equal(p.sdkPronto, false);
  p.gameplayStart();
  p.gameplayStop();
  assert.equal(await p.commercialBreak(), false);
  assert.equal(await p.rewardedBreak(), false);
  p.measure('level', '2', 'start');
  assert.ok(!botao.includes(true), 'sem SDK, o botao de video nao aparece');
  // o SDK chega em 9 s: gameStart na hora e o botao de video
  r.avancar(1000);
  chegar();
  await esvaziar();
  assert.equal(falso.conta('gameStart'), 1);
  assert.equal(p.sdkPronto, true);
  assert.equal(botao.at(-1), true);
});

test('intersticial: so com 180 s desde o gameStart e desde o anterior, e so se disponivel', async () => {
  const { p, r, falso } = await jogando();
  r.avancar(60000);
  assert.equal(await p.commercialBreak(), true);
  assert.equal(falso.conta('showFullscreen'), 0, 'aos 60 s do gameStart nao ha anuncio');
  r.avancar(INTERVALO_MS - 60000 - 1);
  await p.commercialBreak();
  assert.equal(falso.conta('showFullscreen'), 0);
  r.avancar(1);
  p.gameplayStart();
  const a = p.commercialBreak();
  await esvaziar();
  assert.equal(falso.conta('showFullscreen'), 1, 'aos 180 s, sim');
  falso.fecharAnuncio(true);
  await a;
  r.avancar(INTERVALO_MS - 1);
  p.gameplayStart();
  await p.commercialBreak();
  assert.equal(falso.conta('showFullscreen'), 1, 'menos de 180 s depois do anterior');
  r.avancar(1);
  falso.estado.fullscreen = false;
  p.gameplayStart();
  await p.commercialBreak();
  assert.equal(falso.conta('showFullscreen'), 1, 'indisponivel, nao pede');
  falso.estado.fullscreen = true;
  p.gameplayStart();
  const b = p.commercialBreak();
  await esvaziar();
  assert.equal(falso.conta('showFullscreen'), 2);
  falso.fecharAnuncio(false);
  await b;
});

test('intersticial: o premiado tambem conta para os 180 s', async () => {
  const { p, r, falso } = await jogando();
  r.avancar(INTERVALO_MS);
  const v = p.rewardedBreak();
  await esvaziar();
  falso.fecharAnuncio(true);
  assert.equal(await v, true);
  r.avancar(60000);
  p.gameplayStart();
  await p.commercialBreak();
  assert.equal(falso.conta('showFullscreen'), 0);
});

test('premiado: com o aviso de falha da GamePush, e o premio so com true', async () => {
  const { p, falso } = await jogando();
  const a = p.rewardedBreak();
  await esvaziar();
  assert.deepEqual(falso.log.find((x) => Array.isArray(x)), ['showRewardedVideo', { showFailedOverlay: true }]);
  falso.fecharAnuncio(false);
  assert.equal(await a, false);
  const b = p.rewardedBreak();
  await esvaziar();
  falso.fecharAnuncio(true);
  assert.equal(await b, true);
});

test('botao de video: so com o premiado disponivel, conferido a cada nivel', async () => {
  const falso = gpFalso({ premiado: false });
  const { p, botao } = montar({ gp: falso });
  await p.init();
  await esvaziar();
  p.measure('level', '1', 'start');
  assert.deepEqual(botao, [false]);
  falso.estado.premiado = true;
  p.measure('button', 'hint', 'visible');
  assert.deepEqual(botao, [false], 'so o comeco do nivel confere');
  p.measure('level', '2', 'start');
  assert.deepEqual(botao, [false, true]);
  falso.estado.premiado = false;
  p.measure('level', '3', 'start');
  assert.deepEqual(botao, [false, true, false]);
});

test('anuncio: o jogo pausa e cala durante ele, e volta depois', async () => {
  const { p, falso, ev } = await jogando();
  ev.length = 0;
  const a = p.rewardedBreak();
  await esvaziar();
  assert.deepEqual(ev, ['mudo', 'pausa']);
  falso.fecharAnuncio(true);
  await a;
  // o SDK solta a pausa antes do som: o jogo segue mudo ate o unmute dele
  assert.deepEqual(ev, ['mudo', 'pausa', 'segue', 'som']);
  assert.equal(falso.conta('gameplayStop'), 1, 'o gameplay para antes do anuncio');
});

test('mudo da plataforma: so cala, sem pausar; e soma com a pausa do SDK', async () => {
  const { p, falso, ev } = montar();
  await p.init();
  await esvaziar();
  falso.somEv.emitir('mute');
  assert.deepEqual(ev, ['mudo']);
  falso.somEv.emitir('unmute');
  assert.deepEqual(ev, ['mudo', 'som']);
  falso.somEv.emitir('mute:sfx');
  falso.gpEv.emitir('pause');
  falso.gpEv.emitir('resume');
  assert.deepEqual(ev, ['mudo', 'som', 'mudo', 'pausa', 'segue'], 'os efeitos seguem mudos depois da pausa');
  falso.somEv.emitir('mute:music');
  falso.somEv.emitir('unmute:sfx');
  assert.deepEqual(ev, ['mudo', 'som', 'mudo', 'pausa', 'segue', 'som'], 'sem musica no jogo: o mudo dela nao cala nada');
});

test('mudo da plataforma ja ligado na chegada do SDK', async () => {
  const { p, ev } = montar({ gp: gpFalso({ mudo: true }) });
  await p.init();
  await esvaziar();
  assert.deepEqual(ev, ['mudo']);
});

test('foco perdido e pausa do SDK juntos: o jogo so segue quando os dois acabam', async () => {
  const { p, falso, janela, ev } = montar();
  await p.init();
  await esvaziar();
  janela.disparar('blur');
  falso.gpEv.emitir('pause');
  janela.disparar('focus');
  assert.deepEqual(ev, ['mudo', 'pausa']);
  falso.gpEv.emitir('resume');
  assert.deepEqual(ev, ['mudo', 'pausa', 'som', 'segue']);
});

test('gameplayStart e gameplayStop balanceados no SDK', async () => {
  const { p, falso } = montar();
  await p.init();
  await esvaziar();
  p.gameLoadingFinished();
  p.gameplayStop();
  p.gameplayStart();
  p.gameplayStart();
  p.gameplayStop();
  p.gameplayStop();
  assert.deepEqual(falso.log.filter((x) => /^gameplay/.test(x)), ['gameplayStart', 'gameplayStop']);
});

test('idioma: o da plataforma so quando o jogo o tem', async () => {
  for (const [lingua, esperado] of [['ru', ['ru']], ['pt', ['pt']], ['es', ['es']], ['fr', []], ['tr', []]]) {
    const { p, idiomas } = montar({ gp: gpFalso({ idioma: /** @type {string} */ (lingua) }) });
    await p.init();
    await esvaziar();
    assert.deepEqual(idiomas, esperado, String(lingua));
  }
  assert.equal(idiomaGp({ language: 'pt-BR' }), 'pt');
  assert.equal(idiomaGp({ get language() { throw new Error('x'); } }), null);
});

test('esperarGp: a promessa do index.html, ou uma que nunca resolve', async () => {
  const gp = {};
  assert.equal(await esperarGp({ __gp: Promise.resolve(gp) }), gp);
  let veio = false;
  esperarGp({}).then(() => { veio = true; });
  await esvaziar();
  assert.equal(veio, false);
});

test('o portal tem tudo o que o main.js usa', () => {
  const usados = new Set([...readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').matchAll(/\bportal\.(\w+)/g)].map((m) => m[1]));
  const { p } = montar();
  usados.delete('js'); // o import de './core/portal.js'
  for (const nome of usados) assert.ok(nome in p, nome);
});

test('o adaptador nao usa player, storage, payments, link externo nem marca de outro portal', () => {
  for (const arq of ['../portais/gamepush.js', '../portais/gamepush-ru.js', '../portais/gamepush.css']) {
    const t = readFileSync(new URL(arq, import.meta.url), 'utf8');
    const codigo = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/gp\.(player|storage|payments)|window\.open|\balert\(|\bconfirm\(|\bprompt\(|localStorage|console\./.test(codigo), arq);
    assert.ok(!/poki|y8|crazy|wavedash|gamedistribution|\bitch\b/i.test(t), arq);
    assert.ok(!/https?:\/\//.test(t), arq);
  }
});

test('russo: a interface inteira, os 29 nomes e as falas', () => {
  assert.deepEqual(Object.keys(RU).sort(), Object.keys(textos('en')).sort());
  for (const [k, v] of Object.entries(RU)) assert.match(v, /[А-Яа-яЁё]/, k);
  for (const g of CATALOGO) {
    assert.ok(NOMES[g.id], `sem nome russo: ${g.id}`);
    assert.ok([...NOMES[g.id]].length <= 22, g.id);
    assert.match(NOMES[g.id], /[А-Яа-яЁё]/, g.id);
  }
  for (const id of Object.keys(NOMES)) assert.ok(CATALOGO.some((g) => g.id === id), id);
  for (const id of Object.keys(FALAS)) assert.ok(CATALOGO.some((g) => g.id === id && g.fala), id);
  for (const l of Object.keys(ROTULOS)) assert.ok(/video|vídeo/i.test(ROTULOS[/** @type {'en'} */ (l)].dica), l);
  assert.match(RU.dica, /видео/);
  // nomearGatos numa copia: o catalogo dos outros testes fica como esta
  const copia = CATALOGO.map((g) => ({ id: g.id, nome: { ...g.nome } }));
  nomearGatos(copia);
  assert.equal(copia.find((g) => g.id === 'floppa')?.nome.ru, 'Шлёпа');
  assert.ok(copia.every((g) => g.nome.ru));
});

test('russo: o PERFECT e as falas seguem o idioma em uso', () => {
  const floppa = /** @type {any} */ (CATALOGO.find((g) => g.id === 'floppa'));
  const smudge = /** @type {any} */ (CATALOGO.find((g) => g.id === 'smudge'));
  marcarIdioma('ru');
  assert.equal(textoPerfeito(), 'ИДЕАЛЬНО!');
  assert.equal(falaDe(floppa), 'ШЛЁПА');
  assert.equal(falaDe(smudge), '?!');
  marcarIdioma('en');
  assert.equal(textoPerfeito(), 'PERFECT!');
  assert.equal(falaDe(floppa), 'FLOPPA');
});
