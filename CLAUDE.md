# Meme Cats Puzzle

Quebra-cabeça de troca com gatos de meme, para a Poki. É inspirado no Brainrot Puzzle (Playrea), que fez 1 milhão de partidas num dia em maio de 2025. Feito **só com HTML + JavaScript**: ES modules nativos, canvas 2D e WebAudio, no mesmo padrão do `../colortrain`. Nada de bundler, framework ou TypeScript. O jogo publicado não tem dependência nenhuma, e as ferramentas usam o Node 18+, o Chrome, o ImageMagick (`magick`) e o `zip`/`unzip`.

O plano aprovado fica em `~/.claude/plans/leia-esse-artigo-e-hidden-swing.md`.

## Regra do jogo
- **Imagem e grade.** A imagem de um gato vira uma grade de peças. Ela aparece inteira por um instante e embaralha num desarranjo: nenhuma peça começa no lugar.
- **Troca.** Arrastar uma peça até outra, ou tocar numa e depois na outra, troca as duas.
- **Trava e cola.** Peça no lugar certo trava (clique, brilho, não mexe mais). Peças certas vizinhas perdem a borda entre si, e a imagem vai colando.
- **Combo.** Cada troca que trava pelo menos uma peça é um acerto. A nota sobe um grau por acerto e nunca chega ao fim: é um tom de Shepard (`notaSemFim` em `audio.js`). A partir do 2º acerto seguido aparece o selo 2x, 3x… sobre a peça, com a cor mudando a cada dois acertos. Uma troca que não trava nada zera o combo. A dica também conta como acerto.
- **PERFECT!** Nível montado sem nenhuma troca que não travou. O selo bate na tela e a revelação espera `PERFEITO_MS` (1 s). O `?revelar` não mostra o PERFECT.
- **Revelação.** Montada a imagem, o gato ganha vida com a reação do meme (animação, fala e som) e entra no álbum. O botão ▶ leva ao próximo gato. Tocar no gato repete a reação.
  - **Contador:** quando a reação acaba, o ▶ conta 3, 2, 1 (número no botão e anel branco esvaziando) e passa sozinho. Se o jogador tocar no gato, abrir o álbum ou esconder a aba, o contador para e o ▶ só pulsa. Fica em `contar` e `pararContagem` (`main.js`), com `J.conta`.
- **Sem derrota e sem cronômetro.**
  - **Espiar:** uma vez por nível, mostra a imagem inteira por 2 s.
  - **Empacou:** depois de 3 trocas seguidas que não travam (`ERROS_AJUDA`), o Espiar recarrega e o botão da Dica pulsa até o próximo acerto. O vídeo continua só por escolha do jogador.
  - **Dica:** vídeo recompensado que coloca uma peça certa.
- **Curva** (`src/jogo/curva.js`): 2x2 (tutorial com a mão), 3x3, 3x4, 4x4, 4x5, 5x5, 5x6 e 6x6. A curva termina no último gato (hoje o nível 29). Do nível 30 em diante, os gatos voltam como variantes, com a grade girando entre 5x5, 5x6 e 6x6.
- **Imagem retangular:** o quadro tem a proporção da imagem, sem corte. `gradeParaImagem` troca a grade da curva por uma com quase o mesmo número de peças e peças perto de quadradas (até 8x8). Uma foto 16:9 no nível 10, por exemplo, vira 5x3. O `main.js` passa um limite de colunas e linhas para o lado menor da peça não ficar abaixo de `PECA_MIN` (56 px CSS). Só o celular em pé muda: do nível 12 em diante, a foto 16:9 fica em até 6x3 ou 6x4.
- **Peças iguais** (`src/jogo/iguais.js`): áreas lisas da foto (parede branca, fundo verde, tarja preta) viram peças que ninguém distingue. Peças que parecem iguais formam uma classe e travam em qualquer célula da classe; parte delas já começa travada.

## Estrutura
- **`src/jogo/`: lógica pura** (sem DOM, sem relógio e sem sorteio fora de `core/rng.js`):
  - `tabuleiro.js`: `pos[celula] = peca`, `classe` opcional, trocar, travar, `dica`, `colada`;
  - `curva.js`: `grade` e `gradeParaImagem`;
  - `iguais.js`: classes de peças iguais a partir da imagem reduzida;
  - `catalogo.js`: os 29 gatos, com nomes EN/PT/ES, raridade, `reacao`, `cor`, `olhos` e `fala`.
- **`src/render/`:**
  - `layout.js`: geometria pura;
  - `cena.js`: moldura, peças com tween e cola, seleção, arrasto, mão, espiada, selo de combo, PERFECT e revelação;
  - `palco.js`: as 8 reações. Cada pose é função pura do tempo, e as `BATIDAS` são os mesmos instantes que o som usa. Na foto sem recorte, a imagem inteira é a figurinha que faz a reação (pode sair do quadro);
  - `imagens.js`: arte pelo manifesto ou gato provisório, cache de até 3 gatos, miniaturas e a amostra para as peças iguais;
  - `provisorio.js`: o gato desenhado em canvas, só para quando a imagem falha ao carregar.
- **`src/arte/`: arte processada**, que é **gerada** por `npm run arte`. O `manifesto.js` também é gerado; não edite à mão.
- **`src/core/`:**
  - `portal.js`: o portal do jogo. Aqui reexporta o `poki.js`; as builds da Y8, da CrazyGames, da Wavedash e da itch.io trocam este arquivo pelo adaptador delas;
  - `poki.js`, cópia do colortrain, com fila e prazos;
  - `relogio.js`: o relógio do jogo (`agora`, `depois` e `pausar`), que os portais param;
  - `audio.js`: síntese, incluindo a voz de gato por formantes, a nota sem fim do combo e os sons das reações;
  - `armazenamento.js`, `depuracao.js` e `rng.js`.
- **`src/ui/`:**
  - `album.js`: figurinhas por raridade e um palco que repete a reação a cada toque;
  - `estilo.css`;
  - as fontes Fredoka (OFL, em `LICENCAS.txt`).
- **`src/main.js`** liga tudo. O estado do jogo fica no objeto `J`:
  - `J.fase` percorre `carregando`, `entrando`, `jogando`, `revelando` e `trocando`;
  - `J.gen` sobe a cada `iniciarNivel`. Todo callback assíncrono (o `await` do anúncio e do carregamento de imagem, o `depois(ms, fn)`) guarda a geração e desiste se ela mudou. Timer ou `await` novo no `main.js` precisa da mesma guarda, senão vaza para o nível seguinte;
  - o save (chave `save`, `VERSAO_SAVE = 1`) guarda nível, mudo e gatos do álbum. Gato que sai do catálogo é filtrado na carga. Mudou o formato, suba a versão.
- **Ordem dos gatos = ordem dos níveis:** `gatoDoNivel(n)` é `CATALOGO[n-1]`, e a última linha de `CURVA` fecha no total de gatos. Para tirar, pôr ou reordenar gatos, use a curadoria (ver Arte). Ela mexe junto em:
  - `catalogo.js`, `CURVA` e o manifesto;
  - `arte/bruto/<id>/`, `arte/origem.json` e `arte/removidos/`.

  Depois, atualize à mão os números deste arquivo e do `docs/arte/guia.md`. Os testes do catálogo não fixam a ordem nem o número de gatos.
- **Arte:**
  - `arte/bruto/<id>/` recebe a entrada de cada gato;
  - `arte/origem.json` registra a origem de cada gato;
  - `docs/arte/guia.md` e `docs/arte/prompts.md` têm as regras e os prompts para arte de IA.

## Convenções
- Código e comentários em português, comentários em ASCII. 2 espaços, aspas simples, ponto e vírgula, `catch { /* ignora */ }`. JSDoc no lugar de tipos.
- Fronteiras vigiadas por `test/estilo.test.js`:
  - só `portal.js` importa `poki.js`, e só `main.js` importa `portal.js`;
  - nada de escrever "Poki" em `src/` fora desses dois arquivos: a build dos portais copia o `src/` inteiro e reprova a marca;
  - só `relogio.js` lê o tempo e agenda (a exceção é o timer do mudo em `audio.js`);
  - só `armazenamento.js` toca o `localStorage`;
  - só `depuracao.js` lê a URL;
  - `src/jogo/` não usa sorteio, DOM nem relógio. O teste procura o texto, inclusive em comentário: `Math.random`, `document.`, `window.`, `Date.now`, `performance.now` e `setTimeout`;
  - sem `console.log`, `console.info` nem `console.debug`;
  - a única URL externa é o SDK da Poki, e cada adaptador de `portais/` só cita o SDK do próprio portal;
  - o `index.html` pede `viewport-fit=cover`.
- **Um relógio só:** `relogio.agora()` (`core/relogio.js`), passado como `agora` para a cena, o palco e o álbum. Timer novo usa `depois` (`main.js`), nunca `setTimeout`. O carimbo do `requestAnimationFrame` não é usado.
- O texto é quase todo em ícone. EN é o padrão, com PT e ES em `src/i18n/textos.js`. Os nomes dos gatos ficam no catálogo.
- **Toda proposta visual vai como imagem ou protótipo jogável**, nunca como descrição (preferência do usuário vinda do colortrain).

## Arte
- **Estado atual (2026-10-06, depois da curadoria):** os 29 gatos usam as **imagens originais dos memes**. Há dois grupos:
  - 23 vieram do usuário em `~/Downloads/memes-cat-final`;
  - 6 foram enviadas na curadoria: `wig`, `salad`, `ok`, `tuxedo`, `surprised` e `serious`. O título delas foi dado por Claude a partir da imagem.

  Cada uma está em `arte/bruto/<id>/imagem.(jpg|webp)`, registrada em `arte/origem.json` com `"tipo": "original"`, o nome do arquivo e o sha256.
  - **Sem corte:** o jogo recebe o arquivo byte a byte.
  - **Com corte:** 9 gatos foram cortados nas bordas (campo `corte`), e o jogo recebe o recorte em JPEG.
  - **Excluídos na curadoria:** banana, bingus, fits-sits (a caixa da LEGO), german, grumpy, keyboard, lil-bub, nyan, omg, pusheen, side-eye e wiwiwi, guardados em `arte/removidos/`.
- **Risco aberto, decisão do usuário:** essas imagens são fotos e artes de terceiros sem licença verificada.
  - A Poki recusa IP sem licença.
  - As marcas registradas conhecidas (Grumpy Cat, Keyboard Cat, Nyan Cat e Pusheen) saíram na curadoria.
  - Os logos de terceiros saíram com os gatos: a Know Your Meme (Keyboard Cat), a caixa da LEGO (If I Fits), o Animal Planet (Lil Bub) e a silhueta do soldado (German Cat). Fica a legenda do próprio meme no Should Buy a Boat Cat ("I should buy a boat.").
  - O `npm run arte` e o `npm run poki` avisam disso a cada execução.
  - Para publicar, troque pelas versões de IA (o caminho abaixo continua pronto) ou obtenha as licenças.
- **Dois tipos de entrada** por gato em `arte/bruto/<id>/`, decididos pelo registro em `arte/origem.json`:
  - `"tipo": "original"`: só `imagem.(jpg|png|webp)`, usada como veio. Registro: `arquivo`, `fonte`, `data`, `edicoes` e, se houver, `sha256`, que o `npm run arte` e o teste conferem;
  - **IA + edição**, o padrão: `fundo.png` (o cenário sem o gato) e `gato.png` (o recorte transparente, no mesmo enquadramento), ou só `imagem.png` sem recorte. Registro: `ferramenta`, `plano`, `prompt`, `data`, `edicoes`. Sai em WebP quadrado de 1024 px.
- `npm run arte`:
  - valida o registro;
  - gera os arquivos e a `mini.webp` de 256 px;
  - regenera o manifesto (`{ arq, gato }` por gato);
  - avisa se a carga inicial passar de 1,5 MB.
- **Curadoria** (`tools/curadoria.html`, aberta pelo `npm run servir`): o usuário reordena os níveis (arrastando, com ◀ ▶ ou pelo número), corta bordas, exclui gatos e adiciona imagens novas. Nada muda até salvar.
  - **Gravação:** pelo `POST /__curadoria` (`tools/curadoria.mjs`), sem ImageMagick, porque o navegador codifica as imagens. O servidor confere o pedido inteiro antes de gravar e recusa sem mexer em nada se faltar gato, sumir uma reação, um nome passar de 22 letras etc.
  - **O que reescreve:** `src/jogo/catalogo.js` (as linhas existentes vão intactas, na ordem nova), `src/jogo/curva.js` (a última faixa termina no número de gatos) e `src/arte/manifesto.js` (via `tools/manifesto.mjs`, o mesmo do `arte.mjs`).
  - **Corte:** o original em `arte/bruto/<id>/` fica intacto (o sha256 vale para ele). O campo `corte` (`{ x, y, w, h }`, em px do original) vai para `arte/origem.json`, e `src/arte/<id>/imagem.jpg` recebe o recorte (JPEG 92) com a `mini.webp` nova. Sem corte, volta a cópia byte a byte. O `npm run arte` aplica o mesmo corte com o `magick`, e o teste confere o tamanho.
  - **Imagem nova:** entra direto no catálogo, na posição escolhida. Os bytes vão como vieram para `arte/bruto/<id>/imagem.<ext>`, com registro `"tipo": "original"`. O título vai em EN, PT e ES (até 22 letras), e a fala é opcional. A reação é escolhida ou, se for automática, fica com a menos usada. A raridade é escolhida (padrão `comum`). A `cor` sai da faixa de cor dominante da imagem, e `olhos` fica no padrão. Se a reação for chorar ou brilhar, meça os `olhos` à mão.
  - **Exclusão:** nada é apagado. `arte/bruto/<id>/`, o registro e a linha do catálogo vão para `arte/removidos/<id>/`; `src/arte/<id>/` sai da build.
  - **Testes:** os do catálogo não fixam mais a ordem nem o número de gatos; a curva acompanha.
- **Sem arte no manifesto, ou se a imagem falhar, o jogo usa o gato provisório.**
- Os campos `cor` e `olhos` do catálogo foram medidos nas imagens atuais. `olhos` só é usado nas reações chorar e brilhar. Trocou a imagem, meça de novo.

## Poki
- O SDK entra por uma tag síncrona no `<head>`, com o comentário "Unico script externo permitido pela Poki".
- **Eventos:**
  - `gameLoadingFinished` quando o primeiro nível aparece;
  - `gameplayStart` só em pointerdown ou clique real; tocar no gato revelado não conta;
  - `gameplayStop` na revelação e ao abrir o álbum.
- **`commercialBreak`** só na passagem entre níveis (o ▶ ou o fim do contador), a partir da entrada do nível 4 (`NIVEIS_SEM_INTERVALO = 3`). O contador nunca chama `gameplayStart`: o próximo nível espera um toque real.
- **Rewarded** (dica) só por escolha do jogador, e o prêmio só vale com `=== true`. Sem SDK, os botões de vídeo somem. No localhost o prêmio é liberado para testes.
- **Som:** fica mudo antes do anúncio e quando a aba fica oculta.
- **Telemetria:** os nomes ficam fixos.
  - `measure('level', N, 'start'|'complete')`: o funil de progresso.
  - `measure('level', N, 'stuck')`: o jogador empacou no nível. Aparece em Other Events.
  - `measure('button', 'peek'|'hint', 'visible'|'interact')`: botões de ajuda. Aparece em Interaction Events. `visible` sai no começo do nível (o da Dica só com SDK) e quando o Espiar recarrega.

## Portais Y8, CrazyGames, Wavedash, itch.io e GamePush
- **Sem a Poki no zip:** `tools/empacotar-portal.mjs` tira o `poki.js`, põe no lugar o adaptador de `portais/` e a `portais/protocolo.js`, tira a tag do SDK da Poki e o bloco do banco de testes da `depuracao.js` e reprova o que sobrar: `poki` em nome ou conteúdo de texto, URL de fora do SDK do portal, `console.log`, import quebrado ou arte do manifesto que não veio. Bytes de imagem que formem `poki` por acaso só viram aviso: relate, não altere a imagem.
- **Regras do protocolo:** mudo e pausa só quando o anúncio começa; foco perdido e aba escondida pausam e mutam; sem resposta, os anúncios desligam na sessão.
- **Pausa:** `portal.onPausa` chama `pausarJogo`, que para `core/relogio.js` e as animações de CSS (`body.pausado`). Cena, palco, álbum, contador e toda a agenda param juntos, e a volta não salta. A Poki não pede pausa: lá o relógio é o `performance.now()`.
- **Anúncios:** valem as regras de `main.js` e as da seção Poki. O contador 3, 2, 1 nunca chama `gameplayStart`. Na Y8 só existem `next` (a passagem) e `reward` (a dica); o pre-roll é dela.
- **Botão de vídeo:** o `<body>` da build nasce com `sem-anuncio`, e o botão só aparece se o SDK disser que há anúncio. Sem SDK ou sem ids, o jogo segue sem ele.
- **Y8:** os ids entram por `Y8_APP_ID` e `Y8_GAME_ID`; sem eles, o zip leva `-sem-ids` no nome e sai sem anúncios. Com o build final, a `provar-portal` usa o SDK falso desde o início, sem nunca carregar o real, e confere que os ids do zip chegam ao `init`.
- **CrazyGames:** o zip é o da Basic Launch, sem anúncios. A Full Launch pede os anúncios, o `muteAudio`, o progresso no `SDK.data` e tirar o botão de vídeo da tela de jogo, porque a regra de anúncios proíbe pedido de rewarded em jogo ativo.
- **Capturas:** rodam sobre `dist-portais/<portal>/` em 127.0.0.1, o único lugar em que os ganchos existem, e mostram a tela do público (sem o botão de vídeo). As portas das ferramentas novas são 6300 a 6302 e 9630 e 9631; `PORTA` troca a do servidor no `capas` e no `video-portais`, e `PORTA_DEV` a do DevTools no `video-portais`.
- **Imagens:** seguem as de terceiros, sem licença verificada (ver Arte). Nada em capa, vídeo ou texto de portal diz que o jogo tem direitos sobre elas.
- **Wavedash** (`portais/wavedash.js`, `test/wavedash.test.js`): a plataforma injeta `window.Wavedash` antes do jogo; não há script nem anúncio (`anuncios: false`: o botão da Dica não aparece e o intervalo não faz nada). O `Wavedash.init()` tira o jogo de trás da tela de carregamento dela e sai **uma vez, por fora do protocolo**: o `portal` revela no `gameLoadingFinished` (que aqui sai quando a imagem do 1º nível está pronta, sem rAF) e no `gameplayStart` antes de seguir, porque o protocolo segura o envio com o jogo pausado ou sem foco, e escondido o jogador não devolve o foco. Reserva de 8 s no adaptador. Barra de carregamento em 0,2, 0,5, 0,8 (o `load` da página, que aqui costuma chegar depois do init) e 1. O idioma vem do `getUserLanguage()` só se for en, pt ou es. A conferência (`conferirBuild`, testada em `test/empacotar-portal.test.js`) reprova na Wavedash qualquer URL externa, marca de outro portal em texto (`y8`, `crazygames`, `gamedistribution`, também em comentário; numa imagem, só aviso) e a falta do `Wavedash.init(`: por isso `src/` e `portais/protocolo.js` não citam portal nenhum. A prova é `node ../distribuicao/provar-wavedash.mjs <zip> --porta n` (e `--toque --largura 390 --altura 844`). A capa é a paisagem da CrazyGames, que só tem o título; o vídeo sai de `fontes/jogo-16x9.mp4` sem o 1º quadro (o fundo vazio antes da imagem) e sem áudio.
- **itch.io** (`portais/itch.js`, `test/itch.test.js`, branch `itch`): sem SDK nenhum e sem anúncio (`anuncios: false`: o botão da Dica não aparece e o intervalo não faz nada, como na Wavedash; o Espiar segue grátis), sem `Wavedash.init` e sem save na nuvem. O idioma é o do navegador. O build é o da Wavedash com outro `src/core/portal.js`.
  - A itch roda o jogo num iframe de `html-classic.itch.zone`, numa subpasta do upload, e essa origem é a mesma de todos os jogos HTML da itch. O `core/armazenamento.js` só lê e grava chaves `memecats.` e nunca apaga nem varre nada; em troca, o save passa de um upload para o outro.
  - A conferência reprova URL externa e marca de outro portal em texto (a Wavedash inclusive, também em comentário e no nome de arquivo; numa imagem, só aviso), mais de 1.000 arquivos e caminho acima de 240 caracteres. O zip sai com a pasta extraída ao lado, em `../distribuicao/meme-cats-puzzle/itch/`.
  - A prova é `node ../distribuicao/provar-itch.mjs <zip> --porta n --embed --largura 960 --altura 600 --prefixo memecats.` (e `--toque --largura 390 --altura 844`).
  - Capa: `node tools/capas.mjs ../distribuicao/meme-cats-puzzle itch/`. Screenshots: `node tools/video-portais.mjs prints ../distribuicao/meme-cats-puzzle/itch itch` (os 5 de `CENAS.itch`, em 1280 × 800).
- **GamePush** (`portais/gamepush.js`, `portais/gamepush-ru.js`, `portais/gamepush.css`, `portais/gamepush-fontes/`, `test/gamepush.test.js`, branch `gamepush`, sobre a `itch`): o build da itch com o SDK da GamePush, os anúncios e o russo. Projeto 32797; o projectId e o publicToken ficam em `GAMEPUSH` no empacotador e vão no HTML (são públicos).
  - **SDK:** o empacotador põe no `index.html`, antes do `src/main.js`, a promessa `window.__gp` (que o `onGPInit` resolve) e o carregador oficial do painel, copiado como veio (`carregadorGamePush`). O jogo não espera o SDK: o primeiro nível aparece na hora. O `portal.init()` desiste em 8 s (`ESPERA_SDK_MS`); o SDK que chega depois ainda liga o `gameStart`, os anúncios e o idioma. Sem SDK, o jogo segue inteiro, sem botão de vídeo.
  - **Eventos:** `gp.gameStart()` uma vez por carga, com o primeiro nível na tela e o SDK pronto, por fora do protocolo (sai com o jogo pausado ou sem foco). `gameplayStart`/`gameplayStop` pelo protocolo, nos pontos da Poki, balanceados no adaptador.
  - **Anúncios:** o intersticial é o `commercialBreak` da passagem de nível (a partir da entrada do nível 4), só com `isFullscreenAvailable` e 180 s (`INTERVALO_MS`) desde o `gameStart` e desde o anúncio anterior, o premiado inclusive. O premiado é a Dica: `showRewardedVideo({ showFailedOverlay: true })`, prêmio só com `true`. O botão só aparece com o SDK pronto e `isRewardedAvailable`, conferido a cada começo de nível (`measure('level', n, 'start')`) e depois de cada anúncio; o selo dele diz VIDEO (ВИДЕО, VÍDEO) pelo `<html lang>`. Sem preloader e sem sticky.
  - **Pausa e som:** o `gp.on('pause')` pausa e muta; o `gp.sounds` `mute` e `mute:sfx` só mutam (o jogo não tem música). Tudo entra pelo `onAdStart`/`onPausa` do jogo, somado ao foco e à aba do protocolo, sem tocar no botão de som do jogador.
  - **Russo:** só neste build. O `gamepush-ru.js` vira `src/i18n/ru.js`; o empacotador acrescenta ao `textos.js` o `TEXTOS.ru`, os rótulos da Dica ("Hint: watch a video") e os nomes russos dos gatos (`nomearGatos`), marca o idioma a cada `textos()` (`marcarIdioma`, que também põe o `<html lang>`), e troca o PERFECT do `cena.js` e a fala do `palco.js` pelos do idioma em uso (ИДЕАЛЬНО!, ШЛЁПА...). A Fredoka não tem cirílico: a Nunito (OFL, `@fontsource/nunito` 5.3.0, pesos 700 e 800) entra na família "Fredoka" só no bloco cirílico (`unicode-range`).
  - **CSS** (`gamepush.css`, acrescentado ao `estilo.css` do build): a fonte, o `-webkit-touch-callout: none`, o selo VIDEO e nomes que quebram por palavra em vez de reticências (figurinhas, título do álbum e, no celular em pé, a placa do gato revelado, com a raridade na borda de cima).
  - **Conferência** (`conferirGamePush`, testada em `test/empacotar-portal.test.js`): reprova sem o carregador oficial ou com outros ids, sem o `onGPInit` antes dele, URL fora dos quatro CDNs (também no `atob`), caminho absoluto, marca de outro portal (a Wavedash e a itch inclusive), `localStorage` fora do `armazenamento.js`, `clear()`, prefixo diferente de `memecats.`, `console.log`, `gp.player`/`gp.storage`/`gp.payments`, `window.open`, `alert`, `confirm` e `prompt`; o zip acima de 200 MB; e a pasta extraída diferente do build.
  - **Prova:** `node ../distribuicao/provar-gamepush.mjs <zip> --porta n --projeto 32797 --token <token> --prefixo memecats.` nos modos `ok`, `bloqueado`, `lento`, `sem-anuncio` e `falha-anuncio` (os comandos estão no `textos.md`). No `--toque`, um toque no vão entre o Espiar e a Dica cai no botão mais perto (ajuste de toque do Chrome): os cliques de espera ficam longe dos botões.
  - **Materiais:** capas, ícones e fundo com `node tools/capas.mjs ../distribuicao/meme-cats-puzzle gamepush/` (os ícones e o fundo pelo `?capa&semtitulo` do `thumb.html`). Screenshots com `IDIOMA=en node tools/video-portais.mjs prints ../distribuicao/meme-cats-puzzle/gamepush gamepush` e `IDIOMA=ru ... gamepush/ru gamepush` (os 6 de `CENAS.gamepush`, em 1280 × 720 e 720 × 1280; a captura bloqueia os CDNs da GamePush).

| Comando | O que faz |
|---|---|
| `[Y8_APP_ID=.. Y8_GAME_ID=..] node tools/empacotar-portal.mjs <y8\|crazygames\|wavedash\|itch\|gamepush> [pasta]` | Build do portal em `dist-portais/<portal>/` e zip (padrão: `../distribuicao/meme-cats-puzzle/<portal>/`); na CrazyGames, na Wavedash, na itch e na GamePush, também a pasta extraída |
| `node tools/provar-portal.mjs <y8\|crazygames> [pasta]` | Abre o build no Chrome: pausa inteira, anúncios com SDK falso (Y8) e o que o público alcança num domínio de fora; com pasta, grava as telas que a CrazyGames olha |
| `node tools/capas.mjs [saida] [filtro]` | Capas e promos dos portais (`?capa` em `tools/thumb.html`); o filtro (como `itch/`) refaz só as peças que o contêm |
| `node tools/video-portais.mjs video <nivel> <LxA> <dpr> <saida.mp4> [seg] [portal]` | Gravação contínua, com relógio virtual, jogada com toques no canvas |
| `[IDIOMA=ru] node tools/video-portais.mjs prints <pasta> [portal]` | Os 12 screenshots da Y8 (cenas em `CENAS`); com `itch`, os 5 da itch em 1280 × 800; com `gamepush`, os 6 da GamePush em 1280 × 720 e 720 × 1280 |
| `node tools/video-portais.mjs grades <LxA> [portal]` | A grade de cada nível nessa tela |

Depois das capturas: `bash ../distribuicao/montar-videos.sh meme-cats-puzzle` e `node ../distribuicao/conferir.mjs meme-cats-puzzle`.

Gravações usadas em `distribuicao/meme-cats-puzzle/fontes/`: nível 29 (o Serious Cat, 7x5, do embaralhar ao PERFECT aos 18,3 s e à reação) em `960x540` dpr 2, `540x810` dpr 2 e `640x480` dpr 1,5 (portal `y8`) e `540x960` dpr 2 (portal `gamepush`, `IDIOMA=en`), com 21 s.
- **Sem pausa no vídeo:** a Y8 recusa vídeo com "sudden stops/pauses" (o do Clock Tinker, em 2026-11-12). O jogo segura a imagem inteira, parada, por 750 ms no começo de cada nível, então a gravação é de **um nível só**: começa no último quadro dessa prévia (`PREVIA_FORA`) e o nível tem de durar até o fim dos 21 s, sem o próximo entrar. Até 2026-11-12 era o nível 4, com 0,7 s parados no começo e 0,5 s na entrada do Salad.
- **Sem anúncio no vídeo:** o Chrome da captura bloqueia o SDK da Y8 (`cdn.y8.com`). Com os ids no build, ele servia um intersticial de verdade na passagem de nível.

## Comandos
- `npm test` (`node --test test/*.test.js`, sem dependências): lógica, curva, catálogo, manifesto de arte, wrapper do SDK, protocolo dos portais, relógio, nota sem fim e estilo.
  - Um arquivo só: `node --test test/tabuleiro.test.js`.
  - Um teste só: `node --test --test-name-pattern="colada" test/tabuleiro.test.js`.
  - `test/apoio/` tem o SDK falso e o relógio falso que o `poki.test.js` usa.
- `npm run servir`: servidor em http://127.0.0.1:5340/ (a curadoria fica em `/tools/curadoria.html`). Parâmetros locais:
  - `?nivel=12` e `?gato=crying`;
  - `?auto=300` (joga sozinho e passa de nível);
  - `?fixo`, `?semanuncio`, `?album`, `?todos` (álbum completo);
  - `?revelar` (resolve e mostra a reação);
  - `?lang=en` (idioma fixo, para capturas).
- `npm run arte`: processa `arte/bruto/` (ver acima). `--so=crying,maxwell` processa só esses.
- A build tem cerca de 3 MB, quase tudo JPEG e WebP, que não comprimem. A carga inicial é só o gato do nível e a pré-carga do próximo.
- `npm run sdkcheck`: banco do SDK falso (`tools/sdkcheck.html`) nos cenários normal, recusa, bloqueado, pendente e lsquebrado.
- `npm run poki`, na ordem:
  1. testes;
  2. `dist/` com verificação (`tools/empacotar.mjs`). A build copia `index.html`, `LICENCAS.txt` e o `src/` **inteiro**: o que estiver em `src/` vai para a Poki. A verificação barra `.map`, URL externa, `console.log` e mais de 5 MB em gzip;
  3. zip em `dist-poki/meme-cats-puzzle-<versao>.zip`, com o `.sha256` ao lado (usa `zip` e `unzip` do sistema);
  4. sdkcheck sobre a build;
  5. prints nos tamanhos de iframe da Poki.
- As ferramentas de Chrome chamam o binário `google-chrome`. Rode um Chrome headless por vez. No headless o rAF só roda na captura: para ver uma reação num instante exato, chame `__mc.cena.reagir(performance.now())` e capture depois de N ms.
- `window.__mc` (`J`, `cena`, `executar`, `portal`, `audio`, `relogio`, `proximo`, `dica()` e `auto(ms)`) só existe no local ou com o gancho `window.__memecatsTeste` do `sdkcheck.html`. A build dos portais tira esse gancho.
- `node tools/thumb.mjs [a b c]` gera a thumb da Poki (`tools/thumb.html`) em 1256 e 628, em `marketing/thumb/opcoes/<opcao>-<tamanho>.png`. Tem Polite, Crying e Smudge, um deles de protagonista, porque o guia da Poki pede um objeto principal e não colagem:
  - a: partida com o Polite;
  - b: três peças, com o Polite trocando com o Crying;
  - c: partida com o Crying.
  A página lê as fotos pelo manifesto, e foto que falha pinta a tela de vermelho. A conferência em tamanho de tile, sobre o `#83FFE7`, fica em `docs/prints/thumb-grade-poki.png`.

## Por que não é clone (catálogo consultado em 2026-10-01)
- **Na Poki:** a categoria Meme é dominada por brainrot (Brainrot Puzzle, Craft, Merge, Merge Rot), Skibidi e 67. Os jogos de gato (Meow Merge, Cats Drop, Find a cat, Longcat) têm outras mecânicas. Não há quebra-cabeça de gatos de meme.
- **Fora da Poki** existe "Cat Memes: Cats and Meme Puzzles!" (game-game.com): 50 imagens de IA com peças quadradas e estáticas. Os diferenciais nossos:
  - a revelação animada com a reação de cada meme, com fala e som;
  - o gato em camada separada do fundo (na arte de IA; a foto original anima inteira);
  - o álbum que vira brinquedo (tocar repete a reação);
  - a cola entre peças certas;
  - a entrada que mostra a imagem e embaralha voando.
- **Risco aberto:** checar se o nome "Meme Cats Puzzle" está livre antes de publicar.
