// A conferencia do empacotador dos portais: uma build limpa passa nos quatro, e cada sobra reprova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conferirBuild, URLS } from '../tools/empacotar-portal.mjs';

const raiz = fileURLToPath(new URL('..', import.meta.url));

/** Uma build como a do empacotador, numa pasta temporaria (a arte vem inteira). */
function montar(portal = 'y8') {
  const d = mkdtempSync(join(tmpdir(), 'mc-build-'));
  for (const item of ['index.html', 'LICENCAS.txt', 'src']) cpSync(join(raiz, item), join(d, item), { recursive: true });
  rmSync(join(d, 'src/core/poki.js'));
  cpSync(join(raiz, 'portais/protocolo.js'), join(d, 'src/core/protocolo.js'));
  cpSync(join(raiz, `portais/${portal}.js`), join(d, 'src/core/portal.js'));
  if (portal === 'y8') writeFileSync(join(d, 'src/core/ids.js'), 'export const IDS = { appId: \'\', gameId: \'\' };\n');
  const html = readFileSync(join(d, 'index.html'), 'utf8').replace(/<!-- Unico script[^\n]*\n<script src="https:[^\n]*\n/, '');
  writeFileSync(join(d, 'index.html'), html);
  const dep = join(d, 'src/core/depuracao.js');
  writeFileSync(dep, readFileSync(dep, 'utf8').replace(/\n {2}\/\/ banco de testes[^\n]*\n[^\n]*__memecatsTeste;\n[^\n]*\n[^\n]*\n {2}\}\n/, '\n'));
  return d;
}

const comBuild = (/** @type {(d:string) => void} */ mexer, /** @type {RegExp} */ esperado, portal = 'wavedash') => {
  const d = montar(portal);
  try {
    mexer(d);
    const { falhas } = conferirBuild(d, /** @type {any} */ (portal));
    assert.ok(falhas.some((x) => esperado.test(x)), `esperava ${esperado}, veio ${JSON.stringify(falhas)}`);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
};

test('a build limpa passa nos quatro portais', () => {
  for (const portal of ['y8', 'crazygames', 'wavedash', 'itch']) {
    const d = montar(portal);
    try {
      assert.deepEqual(conferirBuild(d, /** @type {any} */ (portal)).falhas, [], portal);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  }
});

test('reprova a marca da Poki e URL fora do SDK do portal', () => {
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), '// feito para a POKI\nexport {};\n'), /marca de outro portal em src\/core\/x\.js/, 'y8');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'export const u = \'https://exemplo.com/x.js\';\n'), /URL externa/, 'crazygames');
});

test('Wavedash: reprova qualquer URL externa, ate o SDK de um portal', () => comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `export const u = '${URLS.y8}';\n`), /URL externa/));
test('Wavedash: reprova a marca de outro portal no conteudo', () => {
  for (const marca of ['// feito para a CrazyGames', '// ids da Y8', '// o SDK da GameDistribution']) {
    comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `${marca}\nexport {};\n`), /marca de outro portal em src\/core\/x\.js/);
  }
});
test('Wavedash: reprova a marca de outro portal no nome', () => comBuild((d) => writeFileSync(join(d, 'src/core/y8.js'), 'export {};\n'), /no nome/));
test('Wavedash: reprova o build sem a chamada Wavedash.init', () => comBuild((d) => {
  const p = join(d, 'src/core/portal.js');
  writeFileSync(p, readFileSync(p, 'utf8').replace(/Wavedash\.init\(/g, 'Wavedash.iniciar('));
}, /sem a chamada Wavedash\.init/));
test('Wavedash: reprova console.log, import quebrado e build sem index.html', () => {
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'console.log(1);\n'), /console\.log/);
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'import \'./nao-existe.js\';\n'), /import quebrado/);
  comBuild((d) => rmSync(join(d, 'index.html')), /sem index\.html/);
});
test('itch: reprova qualquer URL externa e a marca de outro portal, a Wavedash inclusive', () => {
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `export const u = '${URLS.crazygames}';\n`), /URL externa/, 'itch');
  for (const marca of ['// window.Wavedash', '// feito para a CrazyGames', '// ids da Y8', '// feito para a POKI']) {
    comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `${marca}\nexport {};\n`), /marca de outro portal em src\/core\/x\.js/, 'itch');
  }
  comBuild((d) => writeFileSync(join(d, 'src/core/wavedash.js'), 'export {};\n'), /no nome/, 'itch');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'console.log(1);\n'), /console\.log/, 'itch');
});
