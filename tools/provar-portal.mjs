// Prova um build de portal num Chrome de verdade, pelo DevTools Protocol, em tres partes:
// 1. em 127.0.0.1, com os ganchos: joga, perde o foco na revelacao (relogio, cena, agenda, contador
//    e animacoes param, e o som muta), volta, e o contador passa de nivel sem gameplayStart;
// 2. so na Y8, com um SDK falso servido no lugar do verdadeiro e ids de teste (no build final, os ids
//    dele, e o falso desde a parte 1): o intervalo so na
//    entrada do nivel 4, mudo e pausa quando o anuncio comeca, rewarded so por escolha, idioma;
// 3. com um dominio de fora (portal.teste): sem ganchos, sem parametro, sem botao de video, so o
//    SDK do portal na rede, e o nivel 1 jogado com toques ate o nivel 2.
// Uso: node tools/provar-portal.mjs <y8|crazygames> [pasta das telas que a CrazyGames olha]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RAIZ, servir } from './servir.mjs';

const portal = process.argv[2];
const SDK = { y8: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js', crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' };
if (!SDK[portal] || !existsSync(join(RAIZ, 'dist-portais', portal, 'index.html'))) {
  process.stdout.write('uso: node tools/provar-portal.mjs <y8|crazygames> [pasta] (depois do empacotar-portal)\n');
  process.exit(1);
}
const pastaTelas = process.argv[3] ? resolve(process.argv[3]) : null;
// build final: os ids reais vao nela, e o SDK real nunca entra (a prova nao fala com a Y8 em nome do jogo)
const idsBuild = portal === 'y8' ? readFileSync(join(RAIZ, 'dist-portais/y8/src/core/ids.js'), 'utf8') : '';
const comIds = portal === 'y8' && !idsBuild.includes('"appId":""');
const porta = 6301, portaDep = 9630;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANHOS = [[800, 450], [821, 462], [907, 510], [1080, 607], [1920, 1080], [390, 844]];
const fechar = await servir(porta);
const perfil = mkdtempSync(join(tmpdir(), 'mc-prova-'));
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--lang=en-US',
  '--host-resolver-rules=MAP portal.teste 127.0.0.1', '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${portaDep}`, `--user-data-dir=${perfil}`, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
const falhas = [];
const conferir = (ok, msg) => { process.stdout.write(`${ok ? 'ok   ' : 'FALHA'} ${msg}\n`); if (!ok) falhas.push(msg); };
async function sair() {
  chrome.kill('SIGKILL');
  await fechar();
  await espera(200);
  rmSync(perfil, { recursive: true, force: true });
  process.stdout.write(`\n${falhas.length ? `${falhas.length} falhas` : 'tudo certo'}\n`);
  process.exit(falhas.length ? 1 : 0);
}
let alvo = null;
for (let k = 0; k < 60 && !alvo; k++) {
  await espera(250);
  try { alvo = (await (await fetch(`http://127.0.0.1:${portaDep}/json`)).json()).find((t) => t.type === 'page') || null; } catch { /* ignora */ }
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pendentes = new Map();
const ouvintes = new Map();
const erros = [];
/** @type {string[]} */
let externos = [];
const pedidos404 = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(String(ev.data));
  if (m.id && pendentes.has(m.id)) { pendentes.get(m.id)(m); pendentes.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Network.requestWillBeSent') {
    const u = m.params.request.url;
    if (/^https?:/.test(u) && !/^http:\/\/(127\.0\.0\.1|portal\.teste):/.test(u)) externos.push(u);
  }
  // o favicon e pedido da aba do navegador, nao do jogo: dentro do iframe do portal ele nao sai
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !m.params.response.url.endsWith('/favicon.ico')) pedidos404.push(`${m.params.response.status} ${m.params.response.url}`);
  if (ouvintes.has(m.method)) ouvintes.get(m.method)(m.params);
});
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pendentes.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const av = async (expr) => (await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
/** Espera a expressao valer; devolve se valeu. */
async function ate(expr, ms = 12000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await av(expr)) return true;
    await espera(40);
  }
  return false;
}
/** Toque de verdade no canvas: passa pela captura do portal e pelo jogo. */
const tocar = (x, y) => av(`(() => {
  const cv = document.getElementById('cena');
  for (const t of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(t, { clientX: ${x}, clientY: ${y}, pointerId: 1, bubbles: true, pointerType: 'mouse' }));
})()`);
/** Uma impressao do que o canvas mostra agora. */
const HASH = "(() => { const t = document.getElementById('cena').toDataURL('image/jpeg', 0.6); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; })()";
/** Resolve o nivel atual, uma troca por vez, com o automatico desligado. */
async function resolver() {
  await ate("__mc.J.fase === 'jogando'");
  for (let k = 0; k < 80 && (await av("__mc.J.fase === 'jogando'")); k++) {
    await av('(() => { const d = __mc.dica(); if (d) __mc.executar(d.a, d.b); })()');
    await espera(170);
  }
}

await cmd('Page.enable');
await cmd('Runtime.enable');
await cmd('Network.enable');
await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
// navegador em ingles, seja qual for a maquina: assim o idioma do portal aparece de verdade
await cmd('Emulation.setUserAgentOverride', { userAgent: await av('navigator.userAgent'), acceptLanguage: 'en-US' });
const FALSO = `window.__y8 = { ads: [], durante: null };
window.y8 = {
  emitReadyEvent() { window.dispatchEvent(new Event('y8sdk.ready')); },
  sdk() {
    return {
      init: async (a, b) => { __y8.init = [a.appId, b.gameId]; },
      getPlatformLocale: async () => window.__y8Locale || 'pt-BR',
      showAd(o) {
        __y8.ads.push(o.type);
        __y8.noPedido = [__mc.audio.calado, __mc.relogio.parado];
        setTimeout(() => {
          o.beforeAd();
          const t = __mc.relogio.agora();
          __y8.durante = [__mc.audio.calado, __mc.relogio.parado, __mc.J.nivel];
          setTimeout(() => {
            __y8.parouRelogio = __mc.relogio.agora() === t;
            if (o.type === 'reward') o.adViewed();
            o.afterAd();
            o.adBreakDone({ breakStatus: 'viewed' });
          }, 500);
        }, 120);
      },
    };
  },
};`;
/** Responde pelo SDK real e, no rascunho, tambem pelos ids. */
function rotaFalsa(p) {
  const ids = p.request.url.endsWith('src/core/ids.js');
  cmd('Fetch.fulfillRequest', {
    requestId: p.requestId,
    responseCode: 200,
    responseHeaders: [{ name: 'content-type', value: 'text/javascript' }],
    body: Buffer.from(ids ? "export const IDS = { appId: 'teste', gameId: '1' };\n" : FALSO).toString('base64'),
  });
}
if (comIds) {
  ouvintes.set('Fetch.requestPaused', rotaFalsa);
  await cmd('Network.setCacheDisabled', { cacheDisabled: true });
  await cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://cdn.y8.com/*' }] });
}
const base = `/dist-portais/${portal}/index.html`;
const local = `http://127.0.0.1:${porta}${base}`;

// --------------------------------------------------- 1. o jogo e a pausa
process.stdout.write('\n1. local, com ganchos\n');
await cmd('Page.navigate', { url: `${local}?lang=en&nivel=2` });
conferir(await ate('!!(window.__mc && __mc.J.tab)'), 'o jogo abriu');
conferir((await av('document.title')) === 'Meme Cats Puzzle', 'titulo Meme Cats Puzzle');
if (portal === 'crazygames') conferir(await ate("window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.environment === 'local'", 6000), 'SDK real da CrazyGames carregado');
else if (comIds) conferir(await ate('!!window.__y8', 3000), 'com ids, o SDK sobe, e e o falso');
else conferir(!(await av("!!document.querySelector('script[src*=\"minimal-sdk\"]')")), 'sem ids, o SDK da Y8 nem carrega');
await ate("__mc.J.fase === 'jogando'");
await espera(300);
const c0 = await av('(() => { const r = __mc.cena.layout.celula(__mc.J.tab.pos.findIndex((p, c) => p !== c)); return [r.x + r.w / 2, r.y + r.h / 2]; })()');
await tocar(c0[0], c0[1]);
conferir(await av('__mc.portal.jogando'), 'gameplayStart so com o toque');
await av('__mc.audio.iniciar()');
await resolver();
conferir(await ate("document.getElementById('bProximo').classList.contains('contando')"), 'o contador 3, 2, 1 comecou depois da reacao');
const h1 = await av(HASH);
await espera(250);
const h2 = await av(HASH);
await av("window.dispatchEvent(new Event('blur'))");
await espera(120);
const LEITURA = "[__mc.relogio.agora(), __mc.J.fase, __mc.J.nivel, document.getElementById('contaNum').textContent, __mc.relogio.parado, __mc.audio.calado]";
const ANIMA = "document.getElementById('bProximo').querySelector('circle').getAnimations().map((a) => a.playState).join()";
const a = await av(LEITURA);
const ha = await av(HASH);
const anima = await av(ANIMA);
await espera(2000);
const b = await av(LEITURA);
const hb = await av(HASH);
conferir(h1 !== h2, 'a cena anda sem pausa (o teste de imagem enxerga movimento)');
conferir(a[4] === true && a[0] === b[0], `sem foco, o relogio para (${a[0]} -> ${b[0]})`);
conferir(ha === hb, 'sem foco, a cena congela');
conferir(a[3] === b[3] && a[2] === b[2] && b[1] === 'revelando', `sem foco, o contador nao anda (${a[3]} -> ${b[3]}, nivel ${b[2]})`);
conferir(anima === 'paused', `sem foco, o anel do contador para (${anima})`);
conferir(a[5] === true, 'sem foco, o som muta');
await av("window.dispatchEvent(new Event('focus'))");
await espera(200);
const c = await av(LEITURA);
conferir(c[4] === false && c[0] > b[0] && c[0] - b[0] < 700, `com o foco de volta, o relogio segue sem saltar (${b[0]} -> ${c[0]})`);
conferir(c[5] === false, 'com o foco de volta, o som volta');
conferir(await ate(`__mc.J.nivel === ${b[2] + 1}`, 5000), 'o contador termina e passa de nivel');
conferir(!(await av('__mc.portal.jogando')), 'o contador nao chama gameplayStart');
await ate("__mc.J.fase === 'jogando'");
// aba escondida, sem blur
await av("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
conferir((await av('__mc.relogio.parado')) === true, 'aba escondida sem blur tambem pausa');
await av("Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
conferir((await av('__mc.relogio.parado')) === false, 'a aba de volta solta a pausa');
// album: o palco anda no mesmo relogio
await av("document.getElementById('bAlbum').click()");
await av("document.querySelector('.figurinha:not(.bloqueada)').click()");
await ate("!document.getElementById('aPalco').hidden", 3000);
await espera(300);
await av("window.dispatchEvent(new Event('blur'))");
await espera(120);
const HALB = "document.getElementById('aTela').toDataURL('image/jpeg', 0.6).length + ':' + document.getElementById('aTela').toDataURL('image/jpeg', 0.6).slice(-200)";
const a1 = await av(HALB);
await espera(900);
conferir(a1 === (await av(HALB)), 'sem foco, o palco do album congela');
await av("window.dispatchEvent(new Event('focus'))");
await av("document.getElementById('aFechar').click()");
conferir(!erros.length, `sem erros na pagina ${erros.slice(0, 2).join(' | ')}`);
conferir(!pedidos404.length, `sem pedido quebrado ${pedidos404.slice(0, 3).join(' | ')}`);
if (pastaTelas) {
  mkdirSync(pastaTelas, { recursive: true });
  for (const [l, h] of TAMANHOS) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: l, height: h, deviceScaleFactor: 1, mobile: false });
    await espera(700);
    const s = await cmd('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(pastaTelas, `${portal}-${l}x${h}.png`), Buffer.from(s.result.data, 'base64'));
  }
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
}
// as 4 celulas do nivel 1 nesta tela, para a parte 3 jogar sem ganchos
await cmd('Page.navigate', { url: `${local}?lang=en&nivel=1` });
await ate('!!(window.__mc && __mc.J.tab)');
await ate("__mc.J.fase === 'jogando'");
const celulas = await av('[0, 1, 2, 3].map((c) => { const r = __mc.cena.layout.celula(c); return [r.x + r.w / 2, r.y + r.h / 2]; })');

// --------------------------------------------------- 2. anuncios, com SDK falso
if (portal === 'y8') {
  process.stdout.write(`\n2. Y8 com SDK falso e ${comIds ? 'os ids do zip' : 'ids de teste'} (a logica, nao o anuncio de verdade)\n`);
  if (!comIds) {
    ouvintes.set('Fetch.requestPaused', rotaFalsa);
    await cmd('Network.setCacheDisabled', { cacheDisabled: true });
    await cmd('Fetch.enable', { patterns: [{ urlPattern: '*/src/core/ids.js' }, { urlPattern: 'https://cdn.y8.com/*' }] });
  }
  await cmd('Page.navigate', { url: `${local}?nivel=2` });
  conferir(await ate('!!(window.__mc && window.__y8 && __mc.portal.sdkPronto)'), 'com ids, o adaptador liga o SDK');
  if (comIds) {
    const [, appId, gameId] = idsBuild.match(/"appId":"([^"]+)","gameId":"([^"]+)"/);
    const init = await av('JSON.stringify(__y8.init)');
    conferir(init === JSON.stringify([appId, gameId]), `os ids do zip chegam ao init do SDK: ${init}`);
  }
  conferir(await ate("getComputedStyle(document.getElementById('bDica')).display !== 'none'", 3000), 'com SDK, o botao de video aparece');
  conferir((await av("document.getElementById('aTitulo').textContent")) === 'Álbum de gatos', 'o idioma do portal entra (pt-BR)');
  await ate("__mc.J.fase === 'jogando'");
  await espera(300);
  const c1 = await av('(() => { const r = __mc.cena.layout.celula(__mc.J.tab.pos.findIndex((p, c) => p !== c)); return [r.x + r.w / 2, r.y + r.h / 2]; })()');
  await tocar(c1[0], c1[1]);
  await av("document.getElementById('bDica').click()");
  conferir(await ate("__y8.ads.join() === 'reward'", 3000), 'rewarded so pelo toque na dica');
  conferir(await ate('__mc.J.dicas === 1', 3000), 'o premio veio com adViewed');
  await resolver();
  await av('__mc.proximo()'); // nivel 3
  await ate('__mc.J.nivel === 3');
  conferir((await av("__y8.ads.join()")) === 'reward', 'sem intervalo na entrada do nivel 3');
  await resolver();
  await av('__mc.proximo()'); // nivel 4
  conferir(await ate("__y8.ads.join() === 'reward,next'", 3000), 'intervalo na entrada do nivel 4');
  const no = await av('__y8.noPedido');
  conferir(no[0] === false && no[1] === false, 'no pedido do anuncio, sem mudo e sem pausa');
  conferir(await ate('__y8.durante && __y8.parouRelogio === true'), 'com o anuncio na tela, relogio parado');
  const dur = await av('__y8.durante');
  conferir(dur[0] === true && dur[1] === true, 'quando o anuncio comeca, mudo e pausa');
  conferir(await ate("__mc.J.fase === 'jogando' || __mc.J.fase === 'entrando'"), 'o jogo volta depois do anuncio');
  conferir((await av('__mc.audio.calado')) === false && (await av('__mc.relogio.parado')) === false, 'som e relogio voltam');
  conferir(!(await av('__mc.portal.jogando')), 'sem gameplayStart ate o proximo toque');
  if (!comIds) {
    await cmd('Fetch.disable');
    ouvintes.delete('Fetch.requestPaused');
  }
} else process.stdout.write('\n2. CrazyGames: sem anuncios na Basic Launch, nada a provar\n');

// --------------------------------------------------- 3. o que o publico alcanca
process.stdout.write('\n3. dominio de fora, com o gancho de teste plantado\n');
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `window.__memecatsTeste = { nivel: 9, fixo: true };${comIds ? " window.__y8Locale = 'en';" : ''}` });
externos = [];
erros.length = 0;
await cmd('Page.navigate', { url: `http://portal.teste:${porta}${base}?nivel=12&auto=200&lang=es&revelar` });
await ate("document.getElementById('placaNum').textContent !== ''");
await espera(2500);
conferir((await av('typeof window.__mc')) === 'undefined', 'window.__mc nao existe');
conferir((await av("document.getElementById('placaNum').textContent")) === '1', '?nivel e ?auto nao valem: nivel 1');
conferir((await av("document.getElementById('placaRotulo').textContent")) === 'Level', '?lang nao vale');
if (comIds) {
  conferir(!(await av("document.body.classList.contains('sem-anuncio')")), 'com ids e SDK, sem a marca sem-anuncio');
  conferir((await av("getComputedStyle(document.getElementById('bDica')).display")) !== 'none', 'com ids e SDK, o botao de video aparece');
} else {
  conferir(await av("document.body.classList.contains('sem-anuncio')"), 'sem SDK ou sem ids, sem-anuncio');
  conferir((await av("getComputedStyle(document.getElementById('bDica')).display")) === 'none', 'o botao de video sumiu');
}
conferir(!(await av("document.querySelector('script[src*=\"sdkcheck\"]') || null")), 'sem banco de testes');
for (const r of ['tools', 'test', 'arte', 'docs', 'marketing', 'package.json', 'CLAUDE.md']) conferir(!existsSync(join(RAIZ, 'dist-portais', portal, r)), `${r} fora da build`);
const fora = [...new Set(externos)].filter((u) => !u.startsWith(SDK[portal]) && !u.includes('crazygames.com'));
conferir(!fora.length, `rede so com o SDK do portal ${fora.slice(0, 3).join(' | ')}`);
if (comIds) conferir(new Set(externos).size === 1 && externos[0] === SDK.y8, 'com ids, so o SDK sai para fora, e o falso responde');
else if (portal === 'y8') conferir(!externos.length, 'sem ids, nenhum pedido externo');
for (let k = 0; k < 4 && !(await av("document.getElementById('placa').classList.contains('revelado')")); k++) {
  for (const [p, q] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) {
    await tocar(...celulas[p]);
    await espera(80);
    await tocar(...celulas[q]);
    await espera(450);
    if (await av("document.getElementById('placa').classList.contains('revelado')")) break;
  }
}
conferir(await ate("document.getElementById('placa').classList.contains('revelado')", 3000), `${comIds ? 'com SDK' : 'sem SDK'}, o nivel 1 fecha com toques`);
conferir(await ate("!document.getElementById('placa').classList.contains('revelado') && document.getElementById('placaNum').textContent === '2'", 12000), 'e passa ao nivel 2');
conferir(!erros.length, `sem erros na pagina ${erros.slice(0, 2).join(' | ')}`);
ws.close();
await sair();
