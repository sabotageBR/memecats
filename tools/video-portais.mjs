// Videos e screenshots dos portais: jogo real, do build do portal (dist-portais/<portal>), jogado
// com toques de verdade no canvas. O relogio virtual (tools/relogio-virtual.js) entra antes da
// pagina, entao cada quadro e exato, em velocidade de jogo, por mais lento que o Chrome sem GPU
// seja. Os ganchos (window.__mc) so existem porque a pagina abre em 127.0.0.1; a captura mostra a
// tela do publico, sem os botoes de video.
//   node tools/video-portais.mjs video <nivel> <LxA> <dpr> <saida.mp4> [seg=21] [portal=y8]
//   node tools/video-portais.mjs prints <pasta> [portal=y8]   (com itch: os 5 da itch, em 1280x800;
//        com gamepush: os 6 da GamePush em 1280x720 e em 720x1280)
//   node tools/video-portais.mjs grades <LxA> [portal=y8]    a grade de cada nivel nessa tela
// PORTA e PORTA_DEV trocam as portas do servidor e do DevTools (6302 e 9631). IDIOMA troca o idioma da
// interface (en; o build da GamePush tem tambem ru). Os CDNs da GamePush ficam bloqueados: a captura
// nunca carrega o SDK de verdade.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { RAIZ, servir } from './servir.mjs';
import { fonteRelogio } from './relogio-virtual.js';

const [modo, ...args] = process.argv.slice(2);
const FPS = 30;
/** Quadros da previa parada que ficam fora do video (ela vai do quadro 1 ao 22, a 30 fps). */
const PREVIA_FORA = 22;
const porta = Number(process.env.PORTA) || 6302, portaDep = Number(process.env.PORTA_DEV) || 9631;
const IDIOMA = process.env.IDIOMA || 'en';
const portal = modo === 'video' ? args[5] || 'y8' : modo === 'prints' ? args[1] || 'y8' : args[1] || 'y8';
if (!existsSync(join(RAIZ, 'dist-portais', portal, 'index.html'))) {
  process.stdout.write(`falta dist-portais/${portal}: rode tools/empacotar-portal.mjs ${portal}\n`);
  process.exit(1);
}

/**
 * Screenshots: cada um e um momento de uma partida. nivel e gato escolhem a grade e a imagem;
 * trocas diz ate onde jogar. As imagens de 16:9 enchem a tela larga, e as de 4:3, a padrao.
 * momento: meio (peca na mao), combo (selo 2x, 3x...), perfeito, reacao (a revelacao, em t s), album
 * (aberto, com todos os gatos).
 */
const CENAS = {
  standard: [
    { nivel: 2, momento: 'reacao', t: 0.75 }, // Polite: a primeira e a thumb da Y8
    { nivel: 4, momento: 'reacao', t: 0.32 }, // Smudge, ?!
    { nivel: 8, momento: 'meio', trocas: 9 }, // Maxwell
    { nivel: 17, momento: 'reacao', t: 0.3 }, // Longcat, LOOONG
    { nivel: 21, gato: 'serious', momento: 'combo', trocas: 8 },
    { nivel: 15, momento: 'perfeito' }, // Wet
  ],
  widescreen: [
    { nivel: 13, momento: 'reacao', t: 0.5 }, // Screaming, AAAH!
    { nivel: 9, momento: 'meio', trocas: 8 }, // Floppa
    { nivel: 12, momento: 'combo', trocas: 6 }, // Spaghetti
    { nivel: 1, momento: 'reacao', t: 1.2 }, // Crying
    { nivel: 10, momento: 'meio', trocas: 7 }, // Cucumber
    { nivel: 27, momento: 'perfeito' }, // Venus
  ],
  // itch.io: 16:10, a proporcao do embed de 960x600
  itch: [
    { nivel: 9, momento: 'meio', trocas: 8 }, // Floppa
    { nivel: 12, momento: 'combo', trocas: 6 }, // Spaghetti
    { nivel: 13, momento: 'reacao', t: 0.5 }, // Screaming, AAAH!
    { nivel: 15, momento: 'perfeito' }, // Wet
    { nivel: 8, momento: 'meio', trocas: 9 }, // Maxwell
  ],
  // GamePush: 16:9 e 9:16, nos tamanhos da loja; as reacoes com fala e o PERFECT mostram o russo
  gamepush: [
    { nivel: 9, momento: 'meio', trocas: 8 }, // Floppa
    { nivel: 12, momento: 'combo', trocas: 6 }, // Spaghetti
    { nivel: 13, momento: 'reacao', t: 0.5 }, // Screaming, AAAH!
    { nivel: 15, momento: 'perfeito' }, // Wet
    { nivel: 11, momento: 'album' }, // o album com os 29 gatos (os nomes no idioma)
    { nivel: 8, momento: 'meio', trocas: 9 }, // Maxwell
  ],
};

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const fechar = await servir(porta);
const perfil = mkdtempSync(join(tmpdir(), 'mc-video-'));
const quadros = mkdtempSync(join(tmpdir(), 'mc-quadros-'));
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  // o SDK da Y8 tambem fica de fora: com os ids no build, ele servia um intersticial de verdade na passagem de
  // nivel, no meio da gravacao (visto em 2026-11-12)
  '--hide-scrollbars', '--host-resolver-rules=MAP gs.eponesh.com ~NOTFOUND, MAP *.gamepush.com ~NOTFOUND, MAP gamepush.com ~NOTFOUND, MAP cdn.y8.com ~NOTFOUND, MAP *.y8.com ~NOTFOUND',
  `--remote-debugging-port=${portaDep}`, `--user-data-dir=${perfil}`, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
let alvo = null;
for (let k = 0; k < 60 && !alvo; k++) {
  await espera(250);
  try { alvo = (await (await fetch(`http://127.0.0.1:${portaDep}/json`)).json()).find((t) => t.type === 'page') || null; } catch { /* ignora */ }
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pendentes = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(String(ev.data));
  if (m.id && pendentes.has(m.id)) { pendentes.get(m.id)(m); pendentes.delete(m.id); }
});
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pendentes.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const av = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`pagina: ${r.result.exceptionDetails.exception?.description || expr}`);
  return r.result?.result?.value;
};

/**
 * O jogador da captura: arrasta a peca da dica com pointerdown, pointermove e pointerup no canvas
 * (o mesmo caminho do mouse), com folga entre as trocas, e toca no proximo depois da reacao.
 */
const JOGADOR = `window.__jogador = (() => {
  const cv = document.getElementById('cena');
  const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
  const centro = (c) => { const r = __mc.cena.layout.celula(c); return [r.x + r.w / 2, r.y + r.h / 2]; };
  const mc = { gesto: null, folga: 0, n: 0, reacao: 1.8, parado: false };
  mc.passo = () => {
    const J = __mc.J;
    if (mc.parado) return;
    if (mc.gesto) {
      const g = mc.gesto;
      g.q++;
      const k = Math.min(1, g.q / g.total);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const x = g.a[0] + (g.b[0] - g.a[0]) * e, y = g.a[1] + (g.b[1] - g.a[1]) * e;
      ev('pointermove', x, y);
      if (k >= 1) {
        ev('pointerup', x, y);
        mc.gesto = null;
        mc.folga = 5 + (mc.n * 7) % 5;
      }
      return;
    }
    if (mc.folga > 0) { mc.folga--; return; }
    if (J.fase === 'jogando') {
      const d = __mc.dica();
      if (!d) return;
      const a = centro(d.a), b = centro(d.b);
      ev('pointerdown', a[0], a[1]);
      mc.gesto = { a, b, q: 0, total: 9 + (mc.n % 3) };
      mc.n++;
    } else if (J.fase === 'revelando' && !document.getElementById('bProximo').hidden && __mc.cena.palco.tempo(__mc.relogio.agora()) >= mc.reacao) {
      document.getElementById('bProximo').click();
    }
  };
  /** As animacoes de CSS nao seguem o relogio virtual: andam aqui, um quadro por vez. */
  mc.css = () => {
    for (const a of document.getAnimations()) {
      if (!a.__virtual) { a.__virtual = true; a.pause(); a.currentTime = 0; }
      a.currentTime += ${1000 / FPS};
      if (a.currentTime >= a.effect.getComputedTiming().endTime) a.finish();
    }
  };
  mc.quadro = (n = 1) => {
    for (let i = 0; i < n; i++) { mc.passo(); window.__relogio.quadro(); mc.css(); }
  };
  return mc;
})();`;

/** Abre o build numa tela e deixa o jogo no primeiro quadro do nivel, parado no relogio virtual. */
async function abrir(l, a, dpr, nivel, gato, extra = '') {
  await cmd('Emulation.setDeviceMetricsOverride', { width: l, height: a, deviceScaleFactor: dpr, mobile: false });
  await cmd('Page.navigate', { url: `http://127.0.0.1:${porta}/dist-portais/${portal}/index.html?lang=${IDIOMA}&nivel=${nivel}${gato ? `&gato=${gato}` : ''}${extra}` });
  await espera(300);
  for (let k = 0; k < 400 && !(await av("!!(window.__mc && __mc.J.tab && __mc.J.fase === 'entrando')")); k++) await espera(25);
  // a fonte e real: sem ela, o primeiro PERFECT sairia em outra letra
  // (com o cirilico, onde o build tem: a fonte russa entra na mesma familia)
  await av("Promise.all([document.fonts.load('700 24px Fredoka', 'Aa\u0416'), document.fonts.load('600 24px Fredoka', 'Aa\u0416')]).then(() => { window.__fonte = true; })");
  for (let k = 0; k < 100 && !(await av('!!window.__fonte')); k++) await espera(25);
  await espera(250); // o init do portal assenta, e a tela fica a do publico
  await av("document.body.classList.add('sem-anuncio')");
  await av(JOGADOR);
}

async function foto(arq) {
  const s = await cmd('Page.captureScreenshot', { format: 'png' });
  mkdirSync(dirname(arq), { recursive: true });
  writeFileSync(arq, Buffer.from(s.result.data, 'base64'));
}

/** Joga quadro a quadro ate a condicao (expressao na pagina) valer. */
async function ate(cond, limite = 3000) {
  for (let i = 0; i < limite; i++) {
    if (await av(cond)) return i;
    await av('__jogador.quadro()');
  }
  throw new Error(`nao chegou em: ${cond}`);
}

/** Leva a partida ao momento da cena. */
async function cena(c) {
  const G = '__jogador', J = '__mc.J';
  if (c.momento === 'album') {
    // o jogador da captura fica parado: o album cobre a partida, que nao anda
    await av(`${G}.parado = true; ${G}.quadro(20)`);
    await espera(1500); // as miniaturas chegam pela rede local, fora do relogio virtual
    await av(`${G}.quadro(10)`);
  } else if (c.momento === 'meio') {
    // o jogador respira antes da ultima troca: o selo do combo some e a peca na mao aparece
    await ate(`${J}.tab.jogadas >= ${c.trocas} && !${G}.gesto`);
    await av(`${G}.parado = true; ${G}.quadro(32); ${G}.parado = false; ${G}.folga = 0`);
    await ate(`${G}.gesto && ${G}.gesto.q >= 6`);
  } else if (c.momento === 'combo') {
    await ate(`${J}.tab.jogadas >= ${c.trocas} && ${J}.seq >= 2 && !${G}.gesto`);
    await av(`${G}.quadro(10)`);
  } else if (c.momento === 'perfeito') {
    await ate(`${J}.fase === 'revelando'`);
    await av(`${G}.quadro(${Math.round(0.72 * FPS)})`);
  } else {
    await ate(`__mc.cena.palco.tempo(__mc.relogio.agora()) >= ${c.t}`);
  }
}

let erros = 0;
if (modo === 'grades') {
  const [L, A] = args[0].split('x').map(Number);
  for (let n = 1; n <= 32; n++) {
    await abrir(L, A, 1, n);
    process.stdout.write(`${n}\t${await av("[__mc.J.gato.id, __mc.J.tab.cols + 'x' + __mc.J.tab.lins, __mc.J.tab.pos.length].join('\\t')")}\n`);
  }
} else {
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: fonteRelogio({ fps: FPS }) });
  if (modo === 'prints') {
    const pasta = args[0];
    const conjuntos = portal === 'itch' ? [['itch', 1280, 800]]
      : portal === 'gamepush' ? [['gamepush', 1280, 720, 'landscape'], ['gamepush', 720, 1280, 'portrait']]
        : [['standard', 760, 570], ['widescreen', 1280, 720]];
    for (const [tipo, l, a, nomeGp] of conjuntos) {
      for (const [i, c] of CENAS[tipo].entries()) {
        await abrir(l, a, 1, c.nivel, c.gato, c.momento === 'album' ? '&album&todos' : '');
        await cena(c);
        const arq = join(pasta, tipo === 'itch' ? `screenshot-${i + 1}-${l}x${a}.png`
          : tipo === 'gamepush' ? `screenshot-${nomeGp}-${i + 1}-${l}x${a}.png` : `screenshot-${tipo}-${i + 1}-${l}x${a}.png`);
        await foto(arq);
        process.stdout.write(`${arq}: ${await av("[__mc.J.gato.id, __mc.J.tab.cols + 'x' + __mc.J.tab.lins, __mc.J.fase].join(' ')")}\n`);
      }
    }
  } else {
    const [nivel, tam, dprTxt, saida, segTxt] = args;
    const [L, A] = tam.split('x').map(Number);
    const seg = Number(segTxt || 21);
    await abrir(L, A, Number(dprTxt), nivel);
    // O jogo segura a imagem inteira, parada, por 750 ms antes de embaralhar (ENTRADA_SEGURA, em
    // src/render/cena.js): do quadro 1 ao 22. O video comeca no ultimo deles, e o primeiro quadro ja e o
    // embaralhar. A Y8 recusa video com "sudden stops/pauses" (o do Clock Tinker, em 2026-11-12); por
    // isso a gravacao e de um nivel so, longo o bastante para que a previa do seguinte fique depois dos 21 s.
    await av(`__jogador.quadro(${PREVIA_FORA})`);
    if (await av("__mc.J.fase !== 'entrando'")) throw new Error('o nivel saiu da previa antes da hora');
    const total = seg * FPS;
    for (let i = 0; i < total; i++) {
      if (i) await av('__jogador.quadro()');
      const s = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(quadros, `${String(i).padStart(5, '0')}.jpg`), Buffer.from(s.result.data, 'base64'));
    }
    mkdirSync(dirname(saida), { recursive: true });
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', join(quadros, '%05d.jpg'), '-an',
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-profile:v', 'high', '-threads', '4',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', saida]);
    if (r.status !== 0) erros++;
    process.stdout.write(`${saida}: nivel ${nivel} -> ${await av('__mc.J.nivel')}\n`);
  }
  erros += (await av('window.__relogio.erros().length')) || 0;
}
ws.close();
chrome.kill('SIGKILL');
await fechar();
await espera(200);
rmSync(perfil, { recursive: true, force: true });
rmSync(quadros, { recursive: true, force: true });
if (erros) process.stdout.write(`${erros} erros na pagina\n`);
process.exit(erros ? 1 : 0);
