// Monta a build da Poki: copia so o jogo para dist/, confere e zipa em
// dist-poki/meme-cats-puzzle-<versao>.zip (index.html na raiz do zip).
// Uso: node tools/empacotar.mjs
//
// Alvo californiagames.io (PlataformaSDK): node tools/empacotar.mjs --alvo=californiagames [--saida=pasta]
// Monta em dist-californiagames/: a tag da Poki vira a da SDK do portal (/sdk/v1/plataforma-sdk.js,
// servida pela origem de jogos, nunca copiada para o build), o src/core/poki.js sai e o adaptador
// portais/californiagames.js entra como src/core/plataforma.js (o import do src/main.js e trocado).
// Nenhuma URL externa. O zip vai para ../distribuicao/memecats/californiagames/build/
// (meme-cats-puzzle-californiagames-<versao>.zip e .sha256). As midias do portal ficam na pasta da
// distribuicao. A build da Poki (sem --alvo) sai igual.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { RAIZ } from './servir.mjs';

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
  const [k, ...v] = a.slice(2).split('=');
  return [k, v.length ? v.join('=') : true];
}));
const ALVO = args.alvo || 'poki';
if (!['poki', 'californiagames'].includes(ALVO)) {
  process.stdout.write(`alvo desconhecido: ${ALVO} (poki | californiagames)\n`);
  process.exit(2);
}
const CG = ALVO === 'californiagames';
const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
const dist = join(RAIZ, CG ? 'dist-californiagames' : 'dist');
const saida = CG ? resolve(args.saida || join(RAIZ, '..', 'distribuicao', 'memecats', 'californiagames', 'build')) : join(RAIZ, 'dist-poki');
const nomeZip = CG ? `meme-cats-puzzle-californiagames-${versao}` : `meme-cats-puzzle-${versao}`;
const zip = join(saida, `${nomeZip}.zip`);
const PERMITIDA = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';
/** A tag da Poki no index.html (com o comentario de cima) e a da SDK do californiagames que entra no lugar. */
const TAG_POKI = /<!-- Unico script externo permitido pela Poki\. -->\n<script src="https:\/\/game-cdn\.poki\.com\/scripts\/v2\/poki-sdk\.js"><\/script>/;
const TAG_SDK_CG = '<!-- SDK do portal: servida pela origem de jogos, nunca copiada para o build. -->\n<script src="/sdk/v1/plataforma-sdk.js"></script>';
const IMPORT_POKI = "from './core/poki.js';";
const IMPORT_CG = "from './core/plataforma.js';";

/** @param {string} d @returns {string[]} */
const listar = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? listar(p) : [p];
});

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const item of ['index.html', 'LICENCAS.txt', 'src']) cpSync(join(RAIZ, item), join(dist, item), { recursive: true });

const falhas = [];
if (CG) falhas.push(...prepararCalifornia(dist));
const arquivos = listar(dist);
const html = readFileSync(join(dist, 'index.html'), 'utf8');
if (!/viewport-fit=cover/.test(html)) falhas.push('index.html sem viewport-fit=cover');
if (!CG && !html.includes(PERMITIDA)) falhas.push('index.html sem o SDK da Poki');
if (CG) falhas.push(...conferirCalifornia(dist, html, arquivos));
let bruto = 0;
let gz = 0;
for (const p of arquivos) {
  const r = relative(dist, p);
  const dados = readFileSync(p);
  bruto += dados.length;
  gz += gzipSync(dados, { level: 9 }).length;
  if (extname(p) === '.map') falhas.push(`mapa de fonte na build: ${r}`);
  if (/\.(html|js|css)$/.test(p)) {
    const t = dados.toString('utf8');
    for (const u of t.match(/https?:\/\/[^\s"'`)<>]+/g) || []) if (CG || u !== PERMITIDA) falhas.push(`URL externa em ${r}: ${u}`);
    if (/console\.(log|info|debug)\s*\(/.test(t)) falhas.push(`console.log em ${r}`);
  }
}
if (gz > 5 * 1024 * 1024) falhas.push(`build acima de 5 MB gzip (${gz} bytes)`);
if (falhas.length) {
  process.stdout.write('FALHOU:\n  ' + falhas.join('\n  ') + '\n');
  process.exit(1);
}

mkdirSync(saida, { recursive: true });
rmSync(zip, { force: true });
const z = spawnSync('zip', CG ? ['-qr', '-X', zip, '.', '-x', '*.DS_Store'] : ['-qr', '-X', zip, '.'], { cwd: dist, encoding: 'utf8' });
if (z.status !== 0) {
  process.stdout.write('zip falhou: ' + z.stderr + '\n');
  process.exit(1);
}
const teste = spawnSync('unzip', ['-tq', zip], { encoding: 'utf8' });
const lista = spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).stdout.trim().split('\n');
if (teste.status !== 0 || !lista.includes('index.html')) {
  process.stdout.write('zip invalido ou sem index.html na raiz\n');
  process.exit(1);
}
const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
const tam = statSync(zip).size;
writeFileSync(join(saida, `${nomeZip}.sha256`), `${sha}  ${nomeZip}.zip\n`);
process.stdout.write(`build${CG ? ' californiagames' : ''} ok: ${arquivos.length} arquivos, ${(bruto / 1024).toFixed(0)} KB (${(gz / 1024).toFixed(0)} KB gzip)\n`);
process.stdout.write(`${CG ? zip : relative(RAIZ, zip)}: ${(tam / 1024).toFixed(0)} KB, sha256 ${sha}\n`);
// imagem original de meme (sem licenca verificada) vai na build: lembrar antes de enviar
try {
  const origem = JSON.parse(readFileSync(join(RAIZ, 'arte/origem.json'), 'utf8'));
  const { COM_ARTE } = await import(new URL('../src/arte/manifesto.js', import.meta.url).href);
  const originais = Object.keys(COM_ARTE).filter((id) => origem[id] && origem[id].tipo === 'original');
  if (originais.length) process.stdout.write(`aviso: ${originais.length} imagem(ns) original(is) de meme sem licenca verificada na build; ${CG ? 'a moderacao do portal pode recusar' : 'a Poki recusa'} IP de terceiros sem licenca\n`);
} catch { /* ignora */ }
if (!existsSync(zip)) process.exit(1);

/**
 * Alvo californiagames: troca a tag da Poki pela da SDK do portal e o wrapper da Poki pelo adaptador.
 * @param {string} d a pasta da build
 * @returns {string[]} falhas
 */
function prepararCalifornia(d) {
  const f = [];
  const caminhoHtml = join(d, 'index.html');
  const html = readFileSync(caminhoHtml, 'utf8');
  if (!TAG_POKI.test(html)) f.push('index.html: a tag da Poki (com o comentario) nao foi encontrada para trocar');
  else writeFileSync(caminhoHtml, html.replace(TAG_POKI, TAG_SDK_CG));
  const caminhoMain = join(d, 'src/main.js');
  const main = readFileSync(caminhoMain, 'utf8');
  if (main.split(IMPORT_POKI).length !== 2) f.push('src/main.js: o import do poki.js nao aparece exatamente uma vez');
  else writeFileSync(caminhoMain, main.replace(IMPORT_POKI, IMPORT_CG));
  rmSync(join(d, 'src/core/poki.js'), { force: true });
  cpSync(join(RAIZ, 'portais/californiagames.js'), join(d, 'src/core/plataforma.js'));
  return f;
}

/**
 * Regras da documentacao da SDK que o build do portal precisa cumprir.
 * @param {string} d @param {string} html @param {string[]} lista
 * @returns {string[]} falhas
 */
function conferirCalifornia(d, html, lista) {
  const f = [];
  const head = html.split(/<\/head>/i)[0];
  if (!/<script src="\/sdk\/v1\/plataforma-sdk\.js"><\/script>/.test(head)) f.push('index.html sem a tag da SDK no <head>');
  const modulo = html.search(/<script[^>]+type="module"/);
  if (modulo >= 0 && html.indexOf('plataforma-sdk.js') > modulo) f.push('a SDK deve vir antes dos scripts do jogo');
  if (/poki/i.test(html)) f.push('index.html ainda menciona a Poki');
  for (const p of lista) {
    const r = relative(d, p);
    if (/(^|\/)sdk\/v\d|plataforma-sdk\.js$/.test(r)) f.push(`a SDK nao vai no build: ${r}`);
    if (!/\.js$/.test(p)) continue;
    const t = readFileSync(p, 'utf8');
    if (/from\s+['"][^'"]*poki\.js['"]|import\(\s*['"][^'"]*poki\.js/.test(t)) f.push(`${r} ainda importa o poki.js`);
    if (/localStorage\.clear|sessionStorage\.clear/.test(t)) f.push(`${r} limpa o storage inteiro (a origem e compartilhada)`);
    if (/movePill|openExternalLink|window\.open\(/.test(t)) f.push(`${r}: pilula, link externo ou janela nova (proibido no portal)`);
  }
  return f;
}
