/**
 * O russo, so no build da GamePush. tools/empacotar-portal.mjs copia este arquivo para src/i18n/ru.js
 * e o liga ao jogo sem mudar os arquivos que os outros builds levam:
 * - src/i18n/textos.js ganha TEXTOS.ru (RU), os rotulos do botao de video (ROTULOS) e a marca do
 *   idioma em uso (marcarIdioma, chamada a cada textos(idioma));
 * - render/cena.js pega a palavra do PERFECT aqui (textoPerfeito), e render/palco.js, a fala de cada
 *   gato (falaDe);
 * - os nomes dos gatos entram no catalogo (nome.ru) pelo nomearGatos, chamado no textos.js.
 * As letras cirilicas vem da Nunito (src/ui/fontes/nunito-cyrillic-*), declarada como parte da
 * familia "Fredoka" so para o bloco cirilico (unicode-range, no fim do src/ui/estilo.css).
 */
/** A interface em russo (as mesmas chaves de src/i18n/textos.js). */
export const RU = Object.freeze({
  nivel: 'Уровень', som: 'Звук', album: 'Альбом котиков', espiar: 'Подсмотреть', dica: 'Подсказка за видео', proximo: 'Дальше', fechar: 'Закрыть',
  gatos: 'Котики', novo: 'Новый!', repetir: 'Нажми на кота!',
  comum: 'Обычный', raro: 'Редкий', epico: 'Эпический', lendario: 'Легендарный',
});

/** O botao da Dica diz que e um video (o selo VIDEO vem do CSS); aqui, o title e o aria-label. */
export const ROTULOS = Object.freeze({
  en: { dica: 'Hint: watch a video' },
  pt: { dica: 'Dica: assista a um vídeo' },
  es: { dica: 'Pista: mira un vídeo' },
});

/**
 * Os nomes em russo (ate 22 letras, como os outros). Os memes conhecidos ficam como circulam em
 * russo: Шлёпа (Big Floppa), Длиннокот (Longcat), Потолочный кот (Ceiling Cat).
 * @type {Readonly<Record<string, string>>}
 */
export const NOMES = Object.freeze({
  crying: 'Плачущий кот',
  polite: 'Вежливый кот',
  wig: 'Кот в парике',
  smudge: 'Кот Смадж',
  salad: 'Кот и салат',
  driving: 'Кот за рулём',
  ok: 'Кот ОК',
  maxwell: 'Кот Максвелл',
  floppa: 'Шлёпа',
  cucumber: 'Кот и огурец',
  bongo: 'Бонго-кот',
  spaghetti: 'Кот со спагетти',
  screaming: 'Кричащий кот',
  staring: 'Глазеющий кот',
  wet: 'Мокрый кот',
  tuxedo: 'Кот в смокинге',
  longcat: 'Длиннокот',
  bread: 'Кот в хлебе',
  breading: 'Кот в панировке',
  ceiling: 'Потолочный кот',
  hipster: 'Кот-хипстер',
  boat: 'Кот «Куплю лодку»',
  business: 'Кот-бизнесмен',
  maru: 'Мару',
  monorail: 'Кот-монорельс',
  sockington: 'Сокингтон',
  venus: 'Венера',
  surprised: 'Удивлённый кот',
  serious: 'Серьёзный кот',
});

/** A fala que salta na revelacao, quando muda em russo ('?!' e '!!!' ficam). */
export const FALAS = Object.freeze({
  driving: 'ВРУМ',
  ok: 'ОК!',
  floppa: 'ШЛЁПА',
  bongo: 'БОНГО!',
  spaghetti: 'НЯМ',
  screaming: 'А-А-А!',
  longcat: 'ДЛИИИННЫЙ',
});

export const PERFEITO = Object.freeze({ ru: 'ИДЕАЛЬНО!', outros: 'PERFECT!' });

/**
 * Poe o nome russo em cada gato do catalogo (o ingles, se faltar).
 * @param {readonly { id: string, nome: Record<string, string> }[]} catalogo
 */
export function nomearGatos(catalogo) {
  for (const g of catalogo) g.nome.ru = NOMES[g.id] || g.nome.en;
}

let atual = 'en';

/**
 * O idioma que o jogo pediu por ultimo a textos(): marca o <html lang> (o selo VIDEO do CSS segue
 * ele) e, no russo, ja pede a fonte cirilica, para o canvas nao desenhar o PERFECT em outra letra.
 * @param {string} idioma
 */
export function marcarIdioma(idioma) {
  atual = idioma;
  try {
    document.documentElement.lang = idioma;
    if (idioma === 'ru') {
      document.fonts.load('700 24px Fredoka', 'Жж').catch(() => {});
      document.fonts.load('600 24px Fredoka', 'Жж').catch(() => {});
    }
  } catch { /* fora do navegador */ }
}

/** @returns {string} */
export const idiomaAtual = () => atual;

/** A palavra do nivel sem erro. */
export const textoPerfeito = () => (atual === 'ru' ? PERFEITO.ru : PERFEITO.outros);

/**
 * @param {{ id: string, fala: string }} gato
 * @returns {string}
 */
export const falaDe = (gato) => (atual === 'ru' && /** @type {Record<string, string>} */ (FALAS)[gato.id]) || gato.fala;
