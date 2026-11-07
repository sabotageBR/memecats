// Monta a build de um portal sem a Poki: copia o jogo para dist-portais/<portal>/, troca o wrapper
// da Poki pelo adaptador de portais/ e zipa com index.html na raiz. Reprova se sobrar a marca de
// outro portal em nome ou conteudo de arquivo, URL de fora do SDK do portal, console.log, import
// quebrado ou arte que o manifesto pede e nao veio (conferirBuild, testada em
// test/empacotar-portal.test.js). Na Wavedash, nenhuma URL externa, nenhuma marca de outro portal e
// a chamada Wavedash.init no build. Na itch.io, nenhuma URL externa e nenhuma marca de outro portal, a
// Wavedash inclusive (sem SDK nenhum).
// Uso: [Y8_APP_ID=.. Y8_GAME_ID=..] node tools/empacotar-portal.mjs <y8|crazygames|wavedash|itch> [pasta do zip]
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { RAIZ } from './servir.mjs';

// a Wavedash injeta o SDK dela na pagina, e a itch.io nao tem SDK: esses builds nao pedem URL nenhuma
export const URLS = {
  y8: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js',
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  wavedash: '',
  itch: '',
};
// na Wavedash e na itch, a marca de qualquer outro portal reprova nos arquivos de texto (tambem o "y8"
// solto); numa imagem, os nomes longos so viram aviso, como a marca da Poki. Na itch, tambem a Wavedash.
/** @type {Partial<Record<keyof typeof URLS, RegExp>>} */
const MARCAS = { wavedash: /crazy ?games|gamedistribution|y8\.com/i, itch: /crazy ?games|gamedistribution|y8\.com|wavedash/i };
/** @type {Partial<Record<keyof typeof URLS, RegExp>>} */
const MARCAS_NOME = { wavedash: /y8|crazy|gamedistribution/i, itch: /y8|crazy|gamedistribution|wavedash/i };
const MARCA_Y8 = /\by8\b/i;

/** @param {string} d @returns {string[]} */
const listar = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? listar(p) : [p];
});

/** Tira os comentarios, para o import de JSDoc nao contar como import de verdade. */
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * Confere uma build pronta (menos a arte do manifesto, que pede import). Falhas vazias = pode zipar.
 * @param {string} dist
 * @param {'y8'|'crazygames'|'wavedash'|'itch'} portal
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
  return { falhas, avisos };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portal = /** @type {'y8'|'crazygames'|'wavedash'|'itch'} */ (process.argv[2]);
  if (!Object.hasOwn(URLS, portal)) {
    process.stdout.write('uso: node tools/empacotar-portal.mjs <y8|crazygames|wavedash|itch> [pasta do zip]\n');
    process.exit(1);
  }
  const saidaZip = resolve(process.argv[3] || join(RAIZ, '../distribuicao/meme-cats-puzzle', portal));
  const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
  const dist = join(RAIZ, 'dist-portais', portal);
  const ids = { appId: process.env.Y8_APP_ID || '', gameId: process.env.Y8_GAME_ID || '' };
  const semIds = portal === 'y8' && !(ids.appId && ids.gameId);
  const nome = (sufixo) => `meme-cats-puzzle-${portal}-${versao}${sufixo}.zip`;
  const zip = join(saidaZip, nome(semIds ? '-sem-ids' : ''));

  /** Troca um trecho que tem de existir uma vez so. */
  function trocar(t, de, para, oque) {
    if (t.split(de).length !== 2) throw new Error(`${oque} mudou: confira tools/empacotar-portal.mjs`);
    return t.replace(de, para);
  }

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
  if (portal === 'crazygames' || portal === 'wavedash' || portal === 'itch') {
    // a CrazyGames e a Wavedash recebem a pasta: o zip extraido fica ao lado, com o mesmo nome (na
    // itch, para conferir e provar)
    const pasta = zip.replace(/\.zip$/, '');
    rmSync(pasta, { recursive: true, force: true });
    if (spawnSync('unzip', ['-q', zip, '-d', pasta]).status !== 0) throw new Error('unzip da pasta');
  }
  const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
  process.stdout.write(`${zip}: ${arquivos.length} arquivos, ${(statSync(zip).size / 1024).toFixed(0)} KB, sha256 ${sha}\n`);
  for (const a of avisos) process.stdout.write(`AVISO: ${a}\n`);
  if (semIds) process.stdout.write('AVISO: sem Y8_APP_ID e Y8_GAME_ID, o zip sai sem anuncios: serve de rascunho, nao de envio final\n');
  process.stdout.write('AVISO: as imagens dos gatos sao de terceiros, sem licenca verificada (CLAUDE.md, Arte)\n');
}
