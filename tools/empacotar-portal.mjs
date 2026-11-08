// Monta a build de um portal sem a Poki: copia o jogo para dist-portais/<portal>/, troca o wrapper
// da Poki pelo adaptador de portais/ e zipa com index.html na raiz. Reprova se sobrar a marca de
// outro portal em nome ou conteudo de arquivo, URL de fora do SDK do portal, console.log, import
// quebrado ou arte que o manifesto pede e nao veio (conferirBuild, testada em
// test/empacotar-portal.test.js). Na Wavedash, nenhuma URL externa, nenhuma marca de outro portal e
// a chamada Wavedash.init no build. Na itch.io, nenhuma URL externa e nenhuma marca de outro portal, a
// Wavedash inclusive (sem SDK nenhum). Na GamePush, o carregador oficial com o projectId e o publicToken
// do jogo, o onGPInit antes dele, nenhuma URL fora dos quatro CDNs do carregador, nenhuma marca de outro
// portal (a Wavedash e a itch inclusive), nenhum caminho absoluto, nada de gp.player/storage/payments,
// window.open, alert, confirm ou prompt, e o russo (extrasGamePush).
// Uso: [Y8_APP_ID=.. Y8_GAME_ID=..] node tools/empacotar-portal.mjs <y8|crazygames|wavedash|itch|gamepush> [pasta do zip]
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { RAIZ } from './servir.mjs';

// a Wavedash injeta o SDK dela na pagina, e a itch.io nao tem SDK: esses builds nao pedem URL nenhuma.
// Na GamePush, as URLs do SDK vao em base64 no carregador oficial (CDNS_GAMEPUSH), e nenhuma outra.
export const URLS = {
  y8: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js',
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  wavedash: '',
  itch: '',
  gamepush: '',
};
// na Wavedash e na itch, a marca de qualquer outro portal reprova nos arquivos de texto (tambem o "y8"
// solto); numa imagem, os nomes longos so viram aviso, como a marca da Poki. Na itch, tambem a Wavedash.
/** @type {Partial<Record<keyof typeof URLS, RegExp>>} */
const MARCAS = {
  wavedash: /crazy ?games|gamedistribution|y8\.com/i,
  itch: /crazy ?games|gamedistribution|y8\.com|wavedash/i,
  gamepush: /crazy ?games|gamedistribution|y8\.com|wavedash|\bitch(?:\.io)?\b/i,
};
/** @type {Partial<Record<keyof typeof URLS, RegExp>>} */
const MARCAS_NOME = { wavedash: /y8|crazy|gamedistribution/i, itch: /y8|crazy|gamedistribution|wavedash/i, gamepush: /y8|crazy|gamedistribution|wavedash|itch/i };
const MARCA_Y8 = /\by8\b/i;

/** O projeto do jogo na GamePush (painel, Public Zone > Install Code): os dois sao publicos, vao no HTML. */
export const GAMEPUSH = Object.freeze({ projectId: '32797', publicToken: 'CcTqk1BWU3BHybO57KE6RGI4lHn48rL0' });
/** Os quatro CDNs que o carregador oficial tenta, na ordem (o atob dele). */
export const CDNS_GAMEPUSH = Object.freeze([
  'https://gs.eponesh.com/sdk/game-score.js',
  'https://s3.gamepush.com/files/gs/sdk/game-score.js',
  'https://s3-eu.gamepush.com/sdk/game-score.js',
  'https://gamepush.com/sdk/game-score.js',
]);
/** Ate 200 MB de zip no Game Hosting. */
const LIMITE_ZIP_GAMEPUSH = 200 * 1024 * 1024;

/**
 * O carregador oficial do painel (Public Zone > Install Code), copiado como veio: so o projectId e o
 * publicToken mudam. Ele chama window.onGPInit(gp) quando o SDK chega.
 * @param {{projectId:string, publicToken:string}} [p]
 */
export function carregadorGamePush({ projectId, publicToken } = GAMEPUSH) {
  return `<script>
((s,c,o,r,e)=>{var f=0,p=0,t={},a=r.map(()=>new AbortController),l=u=>{t[u]=1;var d=c.createElement(o);d.async=1;d.src=u+e;d.onerror=()=>{d.remove();n()};var g=c.getElementsByTagName(o)[0];g.parentNode.insertBefore(d,g)},n=()=>{var u=r.find(u=>!t[u]);u&&l(u)},j=u=>{if(f)return;f=1;a.forEach(x=>x.abort());u?l(u):n()},q=()=>{++p>=r.length&&j()};r.forEach((u,i)=>s.fetch(u,{method:"HEAD",signal:a[i].signal}).then(x=>x.ok?j(u):q()).catch(q));s.setTimeout(j,5000)})(window,document,"script",atob("${Buffer.from(CDNS_GAMEPUSH.join(',')).toString('base64')}").split(","),"?projectId=${projectId}&publicToken=${publicToken}&callback=onGPInit");
</script>
`;
}
/** Antes do carregador: o gp chega pelo callback, e o adaptador (src/core/portal.js) espera esta promessa. */
export const ESPERA_GP = '<script>window.__gp = new Promise(function (ok) { window.onGPInit = ok; });</script>\n';

/** Tira os comentarios de JS (e de CSS), para o caminho e a URL de um comentario nao contarem. */
const semComentariosJs = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');

/** @param {string} d @returns {string[]} */
const listar = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? listar(p) : [p];
});

/** Tira os comentarios, para o import de JSDoc nao contar como import de verdade. */
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * O que so a GamePush confere: o carregador oficial com os ids do jogo e o onGPInit antes dele, as
 * URLs dentro do atob, caminho absoluto, o save so com o prefixo do jogo e o que o pacote nao pode usar.
 * @param {string} dist
 * @param {string[]} arquivos
 * @param {string[]} falhas
 */
function conferirGamePush(dist, arquivos, falhas) {
  const pagina = join(dist, 'index.html');
  const html = existsSync(pagina) ? readFileSync(pagina, 'utf8') : '';
  const carregador = carregadorGamePush();
  const iCarregador = html.indexOf(carregador);
  if (iCarregador < 0) {
    const ids = html.match(/projectId=([^&"]*)&publicToken=([^&"]*)&callback=onGPInit/);
    if (ids && (ids[1] !== GAMEPUSH.projectId || ids[2] !== GAMEPUSH.publicToken)) falhas.push(`carregador da GamePush com projectId ${ids[1]} e publicToken ${ids[2]}; os do jogo sao ${GAMEPUSH.projectId} e ${GAMEPUSH.publicToken}`);
    else falhas.push('sem o carregador oficial da GamePush no index.html');
  } else if (html.indexOf(carregador, iCarregador + 1) >= 0) falhas.push('o carregador da GamePush aparece duas vezes');
  const iGp = html.indexOf(ESPERA_GP.trim());
  if (iGp < 0 || (iCarregador >= 0 && iGp > iCarregador)) falhas.push('sem o window.onGPInit antes do carregador da GamePush');
  if (iCarregador >= 0 && html.indexOf('src/main.js') < iCarregador) falhas.push('o carregador da GamePush depois do jogo');
  for (const p of arquivos) {
    const r = relative(dist, p);
    if (!/\.(html|js|css)$/.test(p)) continue;
    const t = readFileSync(p, 'utf8');
    // as URLs escondidas em base64: so os quatro CDNs do carregador
    for (const m of t.matchAll(/atob\(\s*["']([A-Za-z0-9+/=]+)["']\s*\)/g)) {
      for (const u of Buffer.from(m[1], 'base64').toString('utf8').split(',')) if (!CDNS_GAMEPUSH.includes(u)) falhas.push(`URL externa no atob em ${r}: ${u}`);
    }
    // a GamePush serve o build numa subpasta: caminho absoluto da 404
    const absoluto = extname(p) === '.html' ? t.match(/\b(?:src|href)\s*=\s*["']\/[^"']*/i)
      : extname(p) === '.css' ? t.match(/url\(\s*["']?\/[^)"']*/i)
        : semComentariosJs(t).match(/(?:from\s+|import\(\s*|fetch\(\s*|new URL\(\s*|\.src\s*=\s*)["'`]\/[^"'`]*/);
    if (absoluto) falhas.push(`caminho absoluto em ${r}: ${absoluto[0]}`);
    if (extname(p) !== '.js') continue;
    const c = semComentariosJs(t);
    if (/\bclear\s*\(\s*\)/.test(c) && /localStorage|sessionStorage/.test(c)) falhas.push(`localStorage.clear() em ${r}`);
    if (/localStorage/.test(c) && r !== join('src', 'core', 'armazenamento.js')) falhas.push(`localStorage fora do armazenamento em ${r}`);
    if (/\.(?:removeItem|key)\s*\(/.test(c) && /localStorage/.test(c)) falhas.push(`o save apaga ou varre chaves em ${r}`);
    const proibido = c.match(/\bgp\.(?:player|storage|payments)\b|\bwindow\.open\s*\(|(?:^|[^.\w])(?:alert|confirm|prompt)\s*\(/m);
    if (proibido) falhas.push(`${proibido[0].trim()} em ${r}: o pacote da GamePush nao usa`);
  }
  const arm = join(dist, 'src/core/armazenamento.js');
  if (!existsSync(arm) || !/export const PREFIXO_PADRAO = 'memecats\.';/.test(readFileSync(arm, 'utf8'))) falhas.push('o save sem o prefixo memecats. (src/core/armazenamento.js)');
}

/**
 * Confere uma build pronta (menos a arte do manifesto, que pede import). Falhas vazias = pode zipar.
 * @param {string} dist
 * @param {'y8'|'crazygames'|'wavedash'|'itch'|'gamepush'} portal
 * @returns {{falhas:string[], avisos:string[]}}
 */
export function conferirBuild(dist, portal) {
  const falhas = [];
  const avisos = [];
  const arquivos = listar(dist);
  const marcas = MARCAS[portal];
  const marcasNome = MARCAS_NOME[portal];
  for (const p of arquivos) {
    const r = relative(dist, p);
    if (/poki/i.test(r) || (marcasNome && marcasNome.test(r))) falhas.push(`marca de outro portal no nome: ${r}`);
    if (/\.map$/.test(r)) falhas.push(`mapa de fonte na build: ${r}`);
    const bruto = readFileSync(p);
    if (!/\.(html|js|css|txt)$/.test(p)) {
      // imagem e fonte: a marca aqui so pode ser acaso dos bytes, e o arquivo nao muda por isso
      const achou = bruto.toString('latin1').match(marcas ? new RegExp(`poki|${marcas.source}`, 'i') : /poki/i);
      if (achou) avisos.push(`bytes que formam "${achou[0]}" em ${r}, na posicao ${achou.index}`);
      continue;
    }
    const t = bruto.toString('utf8');
    const achou = t.match(/.{0,40}poki.{0,40}/i);
    if (achou) falhas.push(`marca de outro portal em ${r}: ${achou[0]}`);
    if (marcas) {
      const outra = t.match(new RegExp(`.{0,40}(${marcas.source}|${MARCA_Y8.source}).{0,40}`, 'i'));
      if (outra) falhas.push(`marca de outro portal em ${r}: ${outra[0]}`);
    }
    if (extname(p) === '.txt') continue;
    if (/__memecatsTeste|sdkcheck/.test(t)) falhas.push(`banco de testes em ${r}`);
    for (const u of t.match(/https?:\/\/[^\s"'`)<>]+/g) || []) if (u !== URLS[portal]) falhas.push(`URL externa em ${r}: ${u}`);
    if (/console\.(log|info|debug)\s*\(/.test(t)) falhas.push(`console.log em ${r}`);
    if (extname(p) === '.js') {
      const c = semComentarios(t);
      const alvos = [
        ...c.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'";]*?from\s+['"]([^'"]+)['"]/g),
        ...c.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g),
        ...c.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
      ];
      for (const m of alvos) {
        if (!m[1].startsWith('.') || !existsSync(join(dirname(p), m[1]))) falhas.push(`import quebrado em ${r}: ${m[1]}`);
      }
    }
  }
  const pagina = join(dist, 'index.html');
  const html = existsSync(pagina) ? readFileSync(pagina, 'utf8') : '';
  if (!html) falhas.push('sem index.html na raiz');
  else {
    if (!html.includes('src/main.js')) falhas.push('index.html sem o jogo');
    if (!/viewport-fit=cover/.test(html)) falhas.push('index.html sem viewport-fit=cover');
  }
  if (arquivos.length > 1500) falhas.push(`${arquivos.length} arquivos, acima do limite da CrazyGames`);
  // itch.io: ate 1.000 arquivos e 240 caracteres de caminho
  if (portal === 'itch' && arquivos.length > 1000) falhas.push(`${arquivos.length} arquivos, acima do limite da itch.io`);
  if (portal === 'itch') for (const p of arquivos) if (relative(dist, p).length > 240) falhas.push(`caminho acima de 240 caracteres: ${relative(dist, p)}`);
  // so o jogo vai: nada de tools/, test/, arte/ ou docs/
  for (const item of readdirSync(dist)) if (!['index.html', 'LICENCAS.txt', 'src'].includes(item)) falhas.push(`fora do jogo: ${item}`);
  // sem o init a Wavedash deixa o jogo escondido atras da tela de carregamento dela
  if (portal === 'wavedash' && !arquivos.some((p) => p.endsWith('.js') && /\bWavedash\.init\(/.test(readFileSync(p, 'utf8')))) falhas.push('sem a chamada Wavedash.init no build');
  if (portal === 'gamepush') conferirGamePush(dist, arquivos, falhas);
  return { falhas, avisos };
}

/** Troca um trecho que tem de existir uma vez so. */
function trocar(t, de, para, oque) {
  if (t.split(de).length !== 2) throw new Error(`${oque} mudou: confira tools/empacotar-portal.mjs`);
  return t.replace(de, para);
}

/** Licenca da fonte cirilica, acrescentada ao LICENCAS.txt do build da GamePush. */
const LICENCA_NUNITO = `
Nunito (SIL Open Font License 1.1) - arquivos src/ui/fontes/nunito-cyrillic-*
---------------------------------------------------------------------------
Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito)

So as letras cirilicas (o russo do build da GamePush), nos pesos 700 e 800, do pacote
@fontsource/nunito 5.3.0. Licenciada sob a mesma SIL Open Font License, Version 1.1,
cujo texto inteiro esta acima, na secao da Fredoka.
`;

/**
 * O que so o build da GamePush leva, sobre a build comum dos portais (que ja tem o adaptador em
 * src/core/portal.js): o carregador do SDK no index.html, o russo e a fonte cirilica. Os arquivos
 * do jogo que os outros builds tambem levam so mudam aqui, na copia do build.
 * @param {string} dist
 */
export function extrasGamePush(dist) {
  const pagina = join(dist, 'index.html');
  const MAIN = '<script type="module" src="src/main.js"></script>';
  writeFileSync(pagina, trocar(readFileSync(pagina, 'utf8'), MAIN, `${ESPERA_GP}${carregadorGamePush()}${MAIN}`, 'o script do jogo no index.html'));

  // o russo: os textos, os nomes dos gatos, o PERFECT e as falas
  cpSync(join(RAIZ, 'portais/gamepush-ru.js'), join(dist, 'src/i18n/ru.js'));
  const textosJs = join(dist, 'src/i18n/textos.js');
  let t = readFileSync(textosJs, 'utf8');
  t = trocar(t, 'export function textos(idioma) {\n', 'export function textos(idioma) {\n  marcarIdioma(idioma);\n', 'textos() em src/i18n/textos.js');
  t += `
// GamePush: o russo (tools/empacotar-portal.mjs acrescenta este bloco so neste build)
import { CATALOGO as CATALOGO_RU } from '../jogo/catalogo.js';
import { RU, ROTULOS, marcarIdioma, nomearGatos } from './ru.js';

/** @type {any} */ (TEXTOS).ru = RU;
for (const [l, r] of Object.entries(ROTULOS)) Object.assign(/** @type {any} */ (TEXTOS)[l], r);
nomearGatos(/** @type {any} */ (CATALOGO_RU));
`;
  writeFileSync(textosJs, t);
  const cena = join(dist, 'src/render/cena.js');
  let c = readFileSync(cena, 'utf8');
  c = trocar(c, "const PERFEITO_TXT = 'PERFECT!';\n", "import { textoPerfeito } from '../i18n/ru.js'; // GamePush: a palavra no idioma em uso\n", 'o PERFECT de src/render/cena.js');
  c = trocar(c, '  function desenharPerfeito(agora) {\n', '  function desenharPerfeito(agora) {\n    const PERFEITO_TXT = textoPerfeito();\n', 'desenharPerfeito em src/render/cena.js');
  writeFileSync(cena, c);
  const palco = join(dist, 'src/render/palco.js');
  let pl = readFileSync(palco, 'utf8');
  pl = trocar(pl, 'txt: gato.fala,', 'txt: falaDe(gato),', 'a fala de src/render/palco.js');
  writeFileSync(palco, `import { falaDe } from '../i18n/ru.js'; // GamePush: a fala no idioma em uso\n${pl}`);

  // a fonte cirilica e a licenca dela; o CSS do russo, do toque longo e do selo de video
  for (const f of readdirSync(join(RAIZ, 'portais/gamepush-fontes'))) cpSync(join(RAIZ, 'portais/gamepush-fontes', f), join(dist, 'src/ui/fontes', f));
  const estilo = join(dist, 'src/ui/estilo.css');
  writeFileSync(estilo, readFileSync(estilo, 'utf8') + readFileSync(join(RAIZ, 'portais/gamepush.css'), 'utf8'));
  const lic = join(dist, 'LICENCAS.txt');
  writeFileSync(lic, readFileSync(lic, 'utf8') + LICENCA_NUNITO);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portal = /** @type {'y8'|'crazygames'|'wavedash'|'itch'|'gamepush'} */ (process.argv[2]);
  if (!Object.hasOwn(URLS, portal)) {
    process.stdout.write('uso: node tools/empacotar-portal.mjs <y8|crazygames|wavedash|itch|gamepush> [pasta do zip]\n');
    process.exit(1);
  }
  const saidaZip = resolve(process.argv[3] || join(RAIZ, '../distribuicao/meme-cats-puzzle', portal));
  const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
  const dist = join(RAIZ, 'dist-portais', portal);
  const ids = { appId: process.env.Y8_APP_ID || '', gameId: process.env.Y8_GAME_ID || '' };
  const semIds = portal === 'y8' && !(ids.appId && ids.gameId);
  const nome = (sufixo) => `meme-cats-puzzle-${portal}-${versao}${sufixo}.zip`;
  const zip = join(saidaZip, nome(semIds ? '-sem-ids' : ''));

  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  for (const item of ['index.html', 'LICENCAS.txt', 'src']) cpSync(join(RAIZ, item), join(dist, item), { recursive: true });

  rmSync(join(dist, 'src/core/poki.js'));
  cpSync(join(RAIZ, 'portais/protocolo.js'), join(dist, 'src/core/protocolo.js'));
  cpSync(join(RAIZ, `portais/${portal}.js`), join(dist, 'src/core/portal.js'));
  if (portal === 'y8') writeFileSync(join(dist, 'src/core/ids.js'), `export const IDS = ${JSON.stringify(ids)};\n`);

  const TAG = '<!-- Unico script externo permitido pela Poki. -->\n<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>\n';
  const pagina = join(dist, 'index.html');
  // o botao de video nasce escondido: so aparece se o SDK disser que ha anuncio
  const html = trocar(trocar(readFileSync(pagina, 'utf8'), TAG, '', 'a tag do SDK da Poki'), '<body>', '<body class="sem-anuncio">', 'o <body>');
  writeFileSync(pagina, html);

  // o banco de testes do SDK nao vai ao publico: fora do localhost, nada liga os ganchos (__mc)
  // (o texto do bloco vai sem a indentacao daqui: e o trecho exato de src/core/depuracao.js)
  const BANCO = `  // banco de testes do SDK: tools/empacotar-portal.mjs tira este bloco da build dos portais
  const teste = /** @type {any} */ (globalThis).__memecatsTeste;
  if (!local && teste && typeof teste === 'object') {
    return { ...NADA, ganchos: true, nivel: Math.max(0, teste.nivel | 0), fixo: !!teste.fixo };
  }
`;
  const depuracao = join(dist, 'src/core/depuracao.js');
  writeFileSync(depuracao, trocar(readFileSync(depuracao, 'utf8'), BANCO, '', 'o bloco do banco de testes'));
  if (portal === 'gamepush') extrasGamePush(dist);

  const { falhas, avisos } = conferirBuild(dist, portal);
  const arquivos = listar(dist);
  // o que o manifesto promete tem de ter vindo
  const { COM_ARTE } = await import(pathToFileURL(join(dist, 'src/arte/manifesto.js')).href);
  for (const [id, info] of Object.entries(COM_ARTE)) {
    for (const a of [info.arq, 'mini.webp']) if (!existsSync(join(dist, 'src/arte', id, a))) falhas.push(`arte faltando: ${id}/${a}`);
  }
  if (falhas.length) {
    process.stdout.write('FALHOU:\n  ' + falhas.join('\n  ') + '\n');
    process.exit(1);
  }

  mkdirSync(saidaZip, { recursive: true });
  rmSync(zip, { force: true });
  if (!semIds) rmSync(join(saidaZip, nome('-sem-ids')), { force: true });
  const z = spawnSync('zip', ['-qr', '-X', zip, '.'], { cwd: dist, encoding: 'utf8' });
  if (z.status !== 0) throw new Error(`zip: ${z.stderr}`);
  const lista = spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).stdout.trim().split('\n');
  if (spawnSync('unzip', ['-tq', zip]).status !== 0 || !lista.includes('index.html')) throw new Error('zip invalido ou sem index.html na raiz');
  if (portal === 'gamepush' && statSync(zip).size > LIMITE_ZIP_GAMEPUSH) throw new Error('zip acima de 200 MB, o limite do Game Hosting da GamePush');
  if (portal === 'crazygames' || portal === 'wavedash' || portal === 'itch' || portal === 'gamepush') {
    // a CrazyGames e a Wavedash recebem a pasta: o zip extraido fica ao lado, com o mesmo nome (na
    // itch e na GamePush, para conferir e provar)
    const pasta = zip.replace(/\.zip$/, '');
    rmSync(pasta, { recursive: true, force: true });
    if (spawnSync('unzip', ['-q', zip, '-d', pasta]).status !== 0) throw new Error('unzip da pasta');
    if (portal === 'gamepush') {
      // a pasta extraida tem de ser o zip: os mesmos arquivos, byte a byte, que a build
      const soma = (/** @type {string} */ d) => listar(d).map((p) => `${relative(d, p)} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`).sort().join('\n');
      if (soma(pasta) !== soma(dist)) throw new Error(`a pasta ${basename(pasta)} difere do zip`);
    }
  }
  const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
  process.stdout.write(`${zip}: ${arquivos.length} arquivos, ${(statSync(zip).size / 1024).toFixed(0)} KB, sha256 ${sha}\n`);
  for (const a of avisos) process.stdout.write(`AVISO: ${a}\n`);
  if (semIds) process.stdout.write('AVISO: sem Y8_APP_ID e Y8_GAME_ID, o zip sai sem anuncios: serve de rascunho, nao de envio final\n');
  process.stdout.write('AVISO: as imagens dos gatos sao de terceiros, sem licenca verificada (CLAUDE.md, Arte)\n');
}
