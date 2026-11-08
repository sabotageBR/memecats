// Capas e promos dos portais (CrazyGames, Y8, itch.io e GamePush), recompostas em tools/thumb.html com o
// titulo; os icones e o fundo da GamePush saem da mesma cena, sem texto nenhum (4o campo 'semtitulo').
// Sai o PNG exato do canvas (lido do dataURL do #medidas), sem depender do tamanho da janela.
// Uso: [PORTA=n] node tools/capas.mjs [saida=../distribuicao/meme-cats-puzzle] [filtro]
// O filtro (parte do nome, como `itch/`) refaz so as pecas que o contem. PORTA troca a do servidor (6300).
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { servir, RAIZ } from './servir.mjs';

const saida = resolve(process.argv[2] || join(RAIZ, '../distribuicao/meme-cats-puzzle'));
const PECAS = [
  ['crazygames/cover-landscape-1920x1080.png', 1920, 1080],
  ['crazygames/cover-portrait-800x1200.png', 800, 1200],
  ['crazygames/cover-square-800x800.png', 800, 800],
  ['y8/promo-landscape-1920x1080.png', 1920, 1080],
  ['y8/promo-portrait-1080x1920.png', 1080, 1920],
  ['y8/promo-card-760x570.png', 760, 570],
  ['fontes/capa-1080x1620.png', 1080, 1620], // o primeiro quadro do video retrato da CrazyGames
  ['itch/cover-630x500.png', 630, 500], // a capa da itch.io (315:250)
  // GamePush (Promo Materials): as capas com o titulo; os icones e o fundo sem texto
  ['gamepush/cover-1920x1080.png', 1920, 1080],
  ['gamepush/cover-portrait-1080x1920.png', 1080, 1920],
  ['gamepush/icon-1024x1024.png', 1024, 1024, 'semtitulo'],
  ['gamepush/icon-512x384.png', 512, 384, 'semtitulo'],
  ['gamepush/icon-800x1200.png', 800, 1200, 'semtitulo'],
  ['gamepush/background-1920x1080.png', 1920, 1080, 'semtitulo'],
];
const filtro = process.argv[3] || '';

/** Roda o Chrome e devolve o DOM. */
function chrome(args, ms) {
  return new Promise((ok) => {
    const p = spawn('google-chrome', args, { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    const t = setTimeout(() => p.kill('SIGKILL'), ms);
    p.on('close', () => { clearTimeout(t); ok(out); });
  });
}

const porta = Number(process.env.PORTA) || 6300;
const fechar = await servir(porta);
for (const [nome, l, a, semTitulo] of PECAS.filter(([n]) => n.includes(filtro))) {
  const perfil = mkdtempSync(join(tmpdir(), 'mc-capa-'));
  const dom = await chrome(['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${perfil}`, '--window-size=900,900', '--virtual-time-budget=6000', '--dump-dom',
    `http://127.0.0.1:${porta}/tools/thumb.html?capa&l=${l}&a=${a}${semTitulo ? '&semtitulo' : ''}`], 120000);
  rmSync(perfil, { recursive: true, force: true });
  const b64 = (dom.match(/data:image\/png;base64,([^<]+)</) || [])[1];
  if (!b64) { process.stdout.write(`sem PNG: ${nome}\n`); await fechar(); process.exit(1); }
  const arq = join(saida, nome);
  mkdirSync(join(arq, '..'), { recursive: true });
  writeFileSync(arq, Buffer.from(b64, 'base64'));
  if (nome.startsWith('gamepush/')) {
    // a GamePush recusa logo com fundo transparente: a capa ja e opaca, e sai sem o canal alfa (rgb24)
    const tmp = `${arq}.rgb.png`;
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', arq, '-pix_fmt', 'rgb24', tmp]);
    if (r.status !== 0) { process.stdout.write(`ffmpeg falhou: ${nome}\n`); await fechar(); process.exit(1); }
    renameSync(tmp, arq);
  }
  process.stdout.write(`${arq} (${l}x${a})\n`);
}
await fechar();
