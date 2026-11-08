// A conferencia do empacotador dos portais: uma build limpa passa nos quatro, e cada sobra reprova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDNS_GAMEPUSH, GAMEPUSH, carregadorGamePush, conferirBuild, extrasGamePush, URLS } from '../tools/empacotar-portal.mjs';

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
  if (portal === 'gamepush') extrasGamePush(d);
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

test('GamePush: a build limpa passa, com o carregador oficial, o russo e a fonte cirilica', () => {
  const d = montar('gamepush');
  try {
    assert.deepEqual(conferirBuild(d, 'gamepush').falhas, []);
    const html = readFileSync(join(d, 'index.html'), 'utf8');
    assert.ok(html.includes(`projectId=${GAMEPUSH.projectId}&publicToken=${GAMEPUSH.publicToken}&callback=onGPInit`));
    assert.ok(html.indexOf('window.onGPInit') < html.indexOf('atob(') && html.indexOf('atob(') < html.indexOf('src/main.js'));
    const b64 = /** @type {RegExpMatchArray} */ (html.match(/atob\("([^"]+)"\)/))[1];
    assert.deepEqual(Buffer.from(b64, 'base64').toString('utf8').split(','), [...CDNS_GAMEPUSH]);
    assert.ok(readFileSync(join(d, 'src/i18n/textos.js'), 'utf8').includes("from './ru.js'"));
    assert.ok(readFileSync(join(d, 'src/render/cena.js'), 'utf8').includes('textoPerfeito()'));
    assert.ok(readFileSync(join(d, 'src/render/palco.js'), 'utf8').includes('falaDe(gato)'));
    assert.ok(readFileSync(join(d, 'src/ui/estilo.css'), 'utf8').includes('nunito-cyrillic-800-normal.woff2'));
    assert.ok(readFileSync(join(d, 'LICENCAS.txt'), 'utf8').includes('Nunito'));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
test('GamePush: o carregador e o do painel, so com os ids trocados', () => {
  const oficial = '((s,c,o,r,e)=>{var f=0,p=0,t={},a=r.map(()=>new AbortController),l=u=>{t[u]=1;var d=c.createElement(o);d.async=1;d.src=u+e;d.onerror=()=>{d.remove();n()};var g=c.getElementsByTagName(o)[0];g.parentNode.insertBefore(d,g)},n=()=>{var u=r.find(u=>!t[u]);u&&l(u)},j=u=>{if(f)return;f=1;a.forEach(x=>x.abort());u?l(u):n()},q=()=>{++p>=r.length&&j()};r.forEach((u,i)=>s.fetch(u,{method:"HEAD",signal:a[i].signal}).then(x=>x.ok?j(u):q()).catch(q));s.setTimeout(j,5000)})(window,document,"script",atob("aHR0cHM6Ly9ncy5lcG9uZXNoLmNvbS9zZGsvZ2FtZS1zY29yZS5qcyxodHRwczovL3MzLmdhbWVwdXNoLmNvbS9maWxlcy9ncy9zZGsvZ2FtZS1zY29yZS5qcyxodHRwczovL3MzLWV1LmdhbWVwdXNoLmNvbS9zZGsvZ2FtZS1zY29yZS5qcyxodHRwczovL2dhbWVwdXNoLmNvbS9zZGsvZ2FtZS1zY29yZS5qcw==").split(","),"?projectId=<ID>&publicToken=<TOKEN>&callback=onGPInit");';
  assert.equal(carregadorGamePush({ projectId: '<ID>', publicToken: '<TOKEN>' }), `<script>\n${oficial}\n</script>\n`);
});
test('GamePush: reprova sem o carregador, com outros ids ou com o onGPInit depois dele', () => {
  const html = (/** @type {string} */ d, /** @type {(t:string) => string} */ f) => writeFileSync(join(d, 'index.html'), f(readFileSync(join(d, 'index.html'), 'utf8')));
  comBuild((d) => html(d, (t) => t.replace(carregadorGamePush(), '')), /sem o carregador oficial/, 'gamepush');
  comBuild((d) => html(d, (t) => t.replace(`projectId=${GAMEPUSH.projectId}`, 'projectId=32793')), /projectId 32793/, 'gamepush');
  comBuild((d) => html(d, (t) => t.replace(`publicToken=${GAMEPUSH.publicToken}`, 'publicToken=XYZ')), /publicToken XYZ/, 'gamepush');
  comBuild((d) => html(d, (t) => t.replace(/<script>window\.__gp[^\n]*\n/, '')), /onGPInit antes/, 'gamepush');
});
test('GamePush: reprova URL fora dos CDNs, caminho absoluto e marca de outro portal', () => {
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `export const u = atob('${Buffer.from('https://exemplo.com/sdk.js').toString('base64')}');\n`), /URL externa no atob/, 'gamepush');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'export const u = \'https://exemplo.com/x.js\';\n'), /URL externa/, 'gamepush');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'export const r = fetch(\'/dados.json\');\n'), /caminho absoluto/, 'gamepush');
  comBuild((d) => writeFileSync(join(d, 'index.html'), readFileSync(join(d, 'index.html'), 'utf8').replace('href="src/ui/estilo.css"', 'href="/src/ui/estilo.css"')), /caminho absoluto/, 'gamepush');
  for (const marca of ['// window.Wavedash', '// o build da itch', '// feito para a CrazyGames', '// ids da Y8', '// feito para a POKI']) {
    comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `${marca}\nexport {};\n`), /marca de outro portal em src\/core\/x\.js/, 'gamepush');
  }
  comBuild((d) => writeFileSync(join(d, 'src/core/itch.js'), 'export {};\n'), /no nome/, 'gamepush');
});
test('GamePush: reprova o save fora do prefixo, clear, console.log e o que o pacote nao usa', () => {
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'localStorage.clear();\n'), /localStorage\.clear\(\)/, 'gamepush');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'localStorage.setItem(\'save\', \'1\');\n'), /localStorage fora do armazenamento/, 'gamepush');
  comBuild((d) => {
    const p = join(d, 'src/core/armazenamento.js');
    writeFileSync(p, readFileSync(p, 'utf8').replace("'memecats.'", "'mc.'"));
  }, /prefixo memecats\./, 'gamepush');
  comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), 'console.log(1);\n'), /console\.log/, 'gamepush');
  for (const uso of ['gp.player.set(\'nivel\', 1);', 'gp.payments.purchase({});', 'window.open(\'x\');', 'alert(\'oi\');', 'confirm(\'sair?\');']) {
    comBuild((d) => writeFileSync(join(d, 'src/core/x.js'), `${uso}\n`), /o pacote da GamePush nao usa/, 'gamepush');
  }
});
