/**
 * itch.io (itch.io/docs/creators/html5): o jogo roda num iframe de html-classic.itch.zone, numa
 * subpasta do upload, sem SDK, sem anuncio e sem conta. O adaptador nao carrega nada e nao chama
 * ninguem: o protocolo fica so com o foco e a aba (perdidos, pausam e mutam), o botao da Dica nao
 * aparece (anuncios: false) e o intervalo entre niveis nao faz nada. O idioma e o do navegador.
 *
 * O progresso fica no localStorage, e la a origem e a mesma de todos os jogos HTML da itch: o
 * core/armazenamento.js so le e grava chaves com o prefixo do jogo e nunca apaga nem varre nada.
 * Em troca, a origem nao muda de um upload para o outro, e o save passa para a versao nova.
 */
import { criarPortal } from './protocolo.js';

/** O adaptador sem SDK: nenhum anuncio e nenhum idioma de plataforma. */
export function criarAdaptadorItch() {
  return {
    async iniciar() {
      return { anuncios: false, idioma: null };
    },
    gameLoadingFinished() {},
    gameplayStart() {},
    gameplayStop() {},
  };
}

export const portal = criarPortal({ adaptador: criarAdaptadorItch() });
