/**
 * GamePush (docs.gamepush.com): o index.html do build leva o carregador oficial do painel, que tenta
 * quatro CDNs e entrega o objeto `gp` ao callback onGPInit (nao ha global `gp`). Um <script> classico
 * antes do carregador guarda esse objeto na promessa window.__gp, e o adaptador a espera. O SDK real
 * chega em ~4 s; o jogo nao espera por ele: o primeiro nivel aparece na hora e o SDK liga o resto
 * quando chegar (gameStart, anuncios, idioma). O portal.init() do protocolo desiste de esperar em 8 s
 * (ESPERA_SDK_MS): sem SDK (bloqueador, rede), o jogo segue inteiro, sem botao de video.
 *
 * - gameStart: uma vez por carga, quando o primeiro nivel esta na tela E o SDK chegou, por fora do
 *   protocolo (que segura o envio com o jogo pausado ou sem foco).
 * - gameplayStart/Stop: pelo protocolo, nos mesmos pontos dos outros portais, e balanceados aqui.
 * - Intersticial: so na passagem entre niveis (o protocolo so o pede ali, a partir do nivel 4), so se
 *   gp.ads.isFullscreenAvailable e so com INTERVALO_MS desde o gameStart e desde o anuncio anterior.
 * - Premiado: a Dica, por escolha do jogador, com o aviso de "sem anuncio" da propria GamePush
 *   (showFailedOverlay); o premio so sai com true. O botao so aparece com o SDK pronto e
 *   gp.ads.isRewardedAvailable, conferido de novo no comeco de cada nivel e depois de cada anuncio.
 * - Pausa e som: o gp 'pause' pausa e muta o jogo; o gp.sounds 'mute' e 'mute:sfx' so mutam. Tudo
 *   entra como o mudo do anuncio (audio.mudoParaAnuncio), somado ao botao de som do jogador e sem
 *   gravar por cima da preferencia dele. O jogo nao tem musica: 'mute:music' nao muda nada.
 *
 * Nada aqui usa o gp.player, o gp.storage nem o gp.payments: o save fica no localStorage, com o prefixo.
 */
import { criarPortal } from './protocolo.js';

/**
 * Minimo entre dois anuncios e do gameStart ao primeiro intersticial. O checklist de moderacao da
 * GamePush (tutorials/game-testing-checklist, Advertising): uma das redes da distribuicao nao aceita
 * anuncio logo depois de abrir nem mais de um a cada 3 min, e outra nao aceita anuncio antes de o
 * jogador entender o jogo.
 */
export const INTERVALO_MS = 180000;
/** Ate quando o portal.init() espera o SDK (ms desde a abertura). */
export const ESPERA_SDK_MS = 8000;
/** Os idiomas da interface deste build: outro idioma da plataforma fica no do navegador. */
export const IDIOMAS = ['en', 'pt', 'es', 'ru'];
/** Prazos do protocolo: o aviso de "sem anuncio" da GamePush pode ficar na tela ate o jogador fechar. */
export const PRAZOS = Object.freeze({ init: ESPERA_SDK_MS, semResposta: { next: 8000, reward: 30000 }, teto: 180000 });

/**
 * A promessa do gp que o index.html deixa em window.__gp; sem ela, uma que nunca resolve.
 * @param {any} janela
 * @returns {Promise<any>}
 */
export function esperarGp(janela) {
  try {
    const p = janela && janela.__gp;
    if (p && typeof p.then === 'function') return p;
  } catch { /* ignora */ }
  return new Promise(() => {});
}

/**
 * O idioma da plataforma, so se a interface tem esse idioma.
 * @param {any} gp
 * @param {string[]} [idiomas]
 * @returns {string|null}
 */
export function idiomaGp(gp, idiomas = IDIOMAS) {
  try {
    const cod = String(gp.language || '').slice(0, 2).toLowerCase();
    return idiomas.includes(cod) ? cod : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} [p]
 * @param {any} [p.janela]
 * @param {Promise<any>} [p.sdk] o gp, quando chegar
 * @param {() => number} [p.agora] ms, para o intervalo entre anuncios
 * @param {(fn:() => void, ms:number) => any} [p.agendar]
 * @param {(id:any) => void} [p.cancelar]
 */
export function criarPortalGamePush({ janela = globalThis, sdk = esperarGp(janela), agora = () => performance.now(), agendar, cancelar } = {}) {
  /** @type {any} */
  let gp = null;
  let carregou = false;
  let iniciou = false;
  /** gameStart ou ultimo anuncio pedido (ms); o intersticial so sai INTERVALO_MS depois */
  let marco = 0;
  let emJogoGp = false;
  let ligadosProtocolo = false;
  /** @type {boolean|null} */
  let botao = null;
  let pausaProtocolo = false;
  let pausaGp = false;
  let mudoTudo = false;
  let mudoEfeitos = false;
  let parado = false;
  let calado = false;
  /** @type {null|{aoComecar:() => void, aoTerminar:() => void}} */
  let pendente = null;
  /** @type {((cod:string) => void)|null} */
  let aoIdioma = null;

  /**
   * @template T
   * @param {() => T} fn
   * @param {T} [padrao]
   * @returns {T|undefined}
   */
  function seguro(fn, padrao) {
    try {
      return fn();
    } catch {
      return padrao;
    }
  }

  /** @param {(() => void)|null|undefined} fn */
  function avisar(fn) {
    if (typeof fn === 'function') seguro(fn);
  }

  /** Junta a pausa do protocolo (anuncio, foco, aba) com a do SDK e o mudo da plataforma. */
  function aplicar() {
    const p = pausaProtocolo || pausaGp;
    const m = p || mudoTudo || mudoEfeitos;
    if (m !== calado) {
      calado = m;
      avisar(m ? portal.onAdStart : portal.onAdEnd);
    }
    if (p !== parado) {
      parado = p;
      const f = portal.onPausa;
      if (typeof f === 'function') seguro(() => f(p));
    }
  }

  const premioDisponivel = () => !!gp && !!seguro(() => gp.ads.isRewardedAvailable, false);

  /** O botao de video: SDK pronto e premiado disponivel agora. */
  function atualizarBotao() {
    const v = ligadosProtocolo && premioDisponivel();
    if (v === botao) return;
    botao = v;
    const f = portal.aoAnuncios;
    if (typeof f === 'function') seguro(() => f(v));
  }

  /** gp.gameStart() uma vez: o primeiro nivel na tela e o SDK pronto, na ordem que vier. */
  function tentarIniciar() {
    if (iniciou || !gp || !carregou) return;
    iniciou = true;
    marco = agora();
    seguro(() => gp.gameStart());
  }

  /** @param {any} g */
  function ligar(g) {
    seguro(() => g.on('pause', () => { pausaGp = true; aplicar(); }));
    seguro(() => g.on('resume', () => { pausaGp = false; aplicar(); }));
    mudoTudo = !!seguro(() => g.sounds.isMuted, false);
    mudoEfeitos = !!seguro(() => g.sounds.isSFXMuted, false);
    /** @type {Record<string, () => void>} */
    const som = {
      mute: () => { mudoTudo = true; },
      unmute: () => { mudoTudo = false; },
      'mute:sfx': () => { mudoEfeitos = true; },
      'unmute:sfx': () => { mudoEfeitos = false; },
      // sem musica no jogo: o mudo dela nao cala os efeitos
      'mute:music': () => {},
      'unmute:music': () => {},
    };
    for (const [ev, fn] of Object.entries(som)) seguro(() => g.sounds.on(ev, () => { fn(); aplicar(); }));
    seguro(() => g.ads.on('start', () => { if (pendente) pendente.aoComecar(); }));
    seguro(() => g.ads.on('close', () => { if (pendente) pendente.aoTerminar(); }));
    seguro(() => g.on('change:language', () => {
      const cod = idiomaGp(g);
      if (cod && aoIdioma) seguro(() => /** @type {(cod:string) => void} */ (aoIdioma)(cod));
    }));
    aplicar();
  }

  /**
   * @param {() => any} pedir
   * @param {{aoComecar:() => void, aoTerminar:() => void}} o
   * @returns {Promise<boolean>}
   */
  function mostrar(pedir, o) {
    marco = agora();
    pendente = o;
    /** @type {Promise<any>} */
    let p;
    try {
      p = Promise.resolve(pedir());
    } catch {
      p = Promise.resolve(false);
    }
    return p.then((v) => v === true, () => false).then((v) => {
      pendente = null;
      atualizarBotao();
      return v;
    });
  }

  const adaptador = {
    async iniciar() {
      const g = await sdk;
      if (!g) throw new Error('sem gp');
      gp = g;
      ligar(g);
      tentarIniciar();
      return { anuncios: true, idioma: idiomaGp(g) };
    },
    gameLoadingFinished() { tentarIniciar(); },
    gameplayStart() {
      if (!gp || emJogoGp) return;
      emJogoGp = true;
      seguro(() => gp.gameplayStart());
    },
    gameplayStop() {
      if (!gp || !emJogoGp) return;
      emJogoGp = false;
      seguro(() => gp.gameplayStop());
    },
    /**
     * @param {'next'|'reward'} tipo
     * @param {string} _nome
     * @param {{aoComecar:() => void, aoTerminar:() => void}} o
     * @returns {Promise<boolean>}
     */
    anuncio(tipo, _nome, o) {
      if (!gp) return Promise.resolve(false);
      if (tipo === 'next') {
        // fora do prazo ou sem anuncio: a passagem segue na hora, sem pedir nada ao SDK
        if (!iniciou || agora() - marco < INTERVALO_MS || !seguro(() => gp.ads.isFullscreenAvailable, false)) return Promise.resolve(false);
        return mostrar(() => gp.ads.showFullscreen(), o);
      }
      // o jogador pediu: sem anuncio, a GamePush mostra o aviso dela
      return mostrar(() => gp.ads.showRewardedVideo({ showFailedOverlay: true }), o);
    },
  };

  const base = criarPortal({ adaptador, janela, prazos: PRAZOS, agendar, cancelar });
  base.onPausa = (p) => {
    pausaProtocolo = p;
    aplicar();
  };
  base.aoAnuncios = (ligados) => {
    ligadosProtocolo = ligados;
    atualizarBotao();
  };

  const portal = {
    /** @type {(() => void)|null} */
    onAdStart: null,
    /** @type {(() => void)|null} */
    onAdEnd: null,
    /** @type {((parado:boolean) => void)|null} anuncio, foco perdido, aba escondida ou pausa do SDK */
    onPausa: null,
    /** @type {((ligados:boolean) => void)|null} o botao de video */
    aoAnuncios: null,

    get jogando() { return base.jogando; },
    get jaJogou() { return base.jaJogou; },
    get emAnuncio() { return base.emAnuncio; },
    get sdkPronto() { return base.sdkPronto; },
    get dispositivo() { return null; },

    init() { return base.init(); },
    /** @param {(cod:string) => void} fn */
    ligarIdioma(fn) {
      aoIdioma = fn;
      base.ligarIdioma(fn);
    },
    gameLoadingFinished() {
      carregou = true;
      tentarIniciar();
      base.gameLoadingFinished();
    },
    gameplayStart() { base.gameplayStart(); },
    gameplayStop() { base.gameplayStop(); },
    commercialBreak() { return base.commercialBreak(); },
    rewardedBreak() { return base.rewardedBreak(); },
    /**
     * O jogo mede o comeco de cada nivel: e quando o botao de video volta a tela, e o premiado e
     * conferido de novo.
     * @param {string} [categoria]
     * @param {string} [_valor]
     * @param {string} [acao]
     */
    measure(categoria, _valor, acao) {
      if (categoria === 'level' && acao === 'start') atualizarBotao();
    },
  };
  return portal;
}

export const portal = criarPortalGamePush();
