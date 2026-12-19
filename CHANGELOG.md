# Versões do louvorHup

A cada mudança pedida, uma versão nova entra no topo desta lista (e em `VERSOES` no `app/app.js`, que aparece no app em Perfil → ver novidades).

## 1.5.1 — 19/12/2026 · Seletor de tom no cadastro e cifras separadas
- `sheetSong`: o `<select>` de Tom original virou o mesmo seletor da janela de tom (`tom-box`, −1/2 tom, +1/2 tom, grade `TONS`/`TONS_M` e ↺ Restaurar), dentro do formulário, com abas Maior/Menor. Abre sozinho em Nova música; em Editar abre ao tocar no tom. O valor continua em `#so-k` (input escondido), então o salvar não mudou.
- Restaurar volta ao tom que a música tinha ao abrir o formulário.
- Cifra original e simplificada independentes: a aba Simplificada mostra só `chordsSimple` e a Original só `chords` (na música, na tela cheia, no capotraste e na impressão). Acabou a simplificada gerada da original e a original caindo na simplificada; a aba vazia mostra "A versão … ainda não foi cadastrada". Impressão em modo só letra continua usando a versão que existir.
- Cache `ml-v1.5.1`.

## 1.5.0 — 19/12/2026 · Endereço app.louvorhup.workers.dev
- Worker principal renomeado para `app` (`wrangler.jsonc`): o app fica em https://app.louvorhup.workers.dev. og:url/og:image de `index.html` e `evento.html` e o README apontam para o endereço novo.
- Endereço antigo (Worker `ministerio-de-louvor`) passa a publicar só `antigo/worker.js` (`npx wrangler deploy -c antigo/wrangler.jsonc`): mostra o aviso "O louvorHup mudou de endereço" com botão para o app novo e o passo a passo de instalar de novo; `/e/...` e `evento.html` redirecionam (301) para o endereço novo; `sw.js` antigo vira um service worker que apaga as cópias, se desliga e recarrega a tela (o `ml-v1.5.0` faz o app instalado mostrar "Nova versão disponível").
- `antigo/` entra no `.assetsignore` (não é servido pelo app novo).

## 1.4.1 — 17/12/2026 · Endereço novo
- Subdomínio da conta Cloudflare trocado de `importadoronlineoficial` para `louvorhup`: o app agora é https://ministerio-de-louvor.louvorhup.workers.dev
- Atualizado o endereço completo em og:url/og:image/twitter:image de `index.html` e `evento.html`, e no README. O resto do app usa `location.origin`.

## 1.4.0 — 17/12/2026 · Instalar no celular e aviso de nova versão
- Instalar (PWA, sem Play Store/App Store): cartão "Instale o louvorHup no celular" no Início (some se já estiver instalado; "Agora não" esconde por 14 dias), item "Instalar o app" no menu ⋮ e guia passo a passo com abas Android/iPhone (`sheetInstalar`). No Chrome/Android, "Instalar agora" abre o convite oficial (`beforeinstallprompt`).
- Manifest: `id`, ícones separados `any`/`maskable` (logo original), atalhos Escalas e Repertório.
- Aviso de versão nova: o app lê `sw.js` do site (sem cache) e compara `ml-vX.Y.Z` com `VERSAO`. Se a do site for maior, mostra a faixa "Nova versão disponível — Atualizar" no topo. Confere 3 s depois de abrir, ao voltar para o app e a cada 10 min.
- Atualizar: apaga a cópia antiga dos arquivos (`ml-v*`; as músicas guardadas em `ml-audios` ficam), pede ao service worker para se atualizar e recarrega (no máximo 5 s, nunca fica preso). O service worker não guarda mais `sw.js` na cópia.
- Depois de atualizar: faixa "Atualizado para a versão X" com botão Novidades. Em Perfil: "procurar atualização".
- Regra: a cada versão, o número em `sw.js` (CACHE) precisa ser igual ao topo de `VERSOES`, senão o aviso não aparece.

## 1.3.1 — 17/12/2026 · Link curto do evento
- Link do evento passa de `evento.html?o=<org>&e=<evento>` para `/e/<org>/<evento>` (os dois códigos têm 8 letras).
- Novo arquivo `_redirects` (Workers static assets): `/e/:o/:e` → `/evento.html?o=:o&e=:e` (302). Links antigos continuam valendo.
- `evento.html` usa o link curto em Compartilhar e no arquivo da agenda (.ics).
- `sw.js` não intercepta `/e/` (deixa o redirecionamento com o site); cache `ml-v1.3.1`.

## 1.3.0 — 17/12/2026 · Menu lateral e logo no Início
- Barra de baixo: o ícone da casinha do Início virou a logo do app (`.nav-logo`; segue a foto que o admin escolher em Perfil → Foto do aplicativo).
- Topo do Início: botão ⋮ abre o menu lateral (gaveta à esquerda). O escudo 🛡 do Painel saiu do topo.
- Itens: Início, Escalas, Repertório, Mensagens (em breve), Ministério (submenu: Visão geral = Painel do admin, só admin; Avisos = pendências; Indisponibilidades = suas datas; Panorama de escalas = calendário do mês no Início; Aniversariantes e Metrônomo em breve) e Configurações (Perfil).
- Nada muda no banco. Fecha com ✕, tocando fora, com Esc ou ao trocar de tela.

## 1.2.1 — 16/12/2026 · Foto do app ao compartilhar o link
- Etiquetas Open Graph e Twitter em `index.html` e `evento.html` (título, descrição, URL e imagem com endereço completo do site oficial).
- Imagem nova `app/compartilhar.jpg` (1200×630, ~40 KB): logo original (marca-fiel) sobre o fundo azul-petróleo do app, com o nome louvorHup. Sem mudar a logo nem a paleta.
- Observação: o WhatsApp guarda a pré-visualização antiga por um tempo; para ver a nova logo na hora, mandar o link com `?v=2` no final.

## 1.2.0 — 16/12/2026 · Convidados, banda convidada e banner
- Convidados por evento (nome, função, telefone, observação) e banda convidada (nome, cidade, contato, combinados). Ficam em `orgs.settings.convidados[idDoEvento]`, fora de `events.slots`: não contam no rodízio, não precisam de login, não recebem avisos.
- Aparecem no evento (cartões Convidados e Banda convidada) e no texto "Avisar no WhatsApp".
- Banner do evento: campo no formulário Novo/Editar evento; imagem reduzida a 1280 px (JPEG) e enviada ao bucket público `banners/<org>/` (precisa de `supabase/banners.sql`). Aparece no topo do evento.
- Página pública `evento.html?o=<org>&e=<evento>`: lê `banners/<org>/<evento>.json` (sem login) e mostra banner, data, horário, convite, equipe (só se publicada; pode esconder) e banda. Botões: agenda (.ics) e compartilhar. O app atualiza o arquivo quando o admin mexe num evento que já tem link.
- Só admin (ações em `ADMIN_ACOES`; o banco também só deixa admin enviar ao bucket).

## 1.1.0 — 16/12/2026 · Design System 2.0
- Só aparência: funções, regras, banco (Supabase) e fluxos iguais. Paleta da logo mantida (#0C83A1, #DCF827, #061D25); logo e ícones da barra de baixo iguais à 1.0.4.
- Fundo com luz ambiente (degradê em malha das cores da logo + grão sutil), superfícies em vidro escuro sem borda, sombras suaves.
- Cardless: listas de pessoas/músicas/escalas e a busca ficam soltas no fundo; linhas internas (pessoas no culto, painel, versões, funções) viraram linhas com separador fino em vez de caixinhas.
- Tipografia Geist (texto) e Geist Mono (cifras), guardadas em `app/fonts` (funcionam sem internet). Títulos 30–36 px com hierarquia clara; rótulos em cinza, não mais em limão.
- Regra de cor: limão sólido = ação principal; limão suave (`--a-tint`) = selecionado/você; status com bolinha.
- Campos com anel de foco, botões com toque elástico, janelas sobem com alça, entrada suave ao trocar de tela (só quando muda a tela), respeita "reduzir movimento".
- PC: menu lateral em vidro, telas de detalhe com largura de leitura (880 px).
- Tudo numa camada no fim do `app/style.css` ("Design System 2.0"); `app.js` só ganhou a classe de animação de entrada e duas classes (`sub-acao`, `busca`).

## 1.0.25 — 12/12/2026
- Lista de Músicas/Harpa no visual do modo "☑ Escolher": número pequeno + quadrado com o tom em limão + nome; embaixo cantor · ▶ vídeo / ♪ MP3 · última vez tocada.
- Mantidos + do repertório, ▶ ouvir, 🖨 e ›. Modo Escolher sem mudança.

## 1.0.24 — 12/12/2026
- Animação de abertura: logo com pulso e ondas de som, nome "louvorHup" em verde-limão embaixo (~1 s).
- Só uma vez por abertura do app (sessionStorage `ml.abertura`), some com um toque, respeita "reduzir movimento", menor/mais rápida no PC.
- Fica toda no `index.html` (CSS e script pequenos); o app carrega por trás ao mesmo tempo, sem atraso. Funciona sem internet (usa `app/icon.svg` do cache).

## 1.0.23 — 12/12/2026
- Músicas: botão "+" discreto ao lado do ▶ (só líder/admin) abre os próximos cultos; tocar no culto põe/tira a música do repertório (ordem do culto). Vira "✓" quando já está no culto escolhido (ou no próximo).
- ☑ Escolher: botão "+ Culto" põe todas as marcadas de uma vez.
- Aviso quando a música foi tocada há menos de 30 dias (usa o histórico "última vez tocada").
- Ordem do culto: botão ⇄ em cada música troca por outra no mesmo lugar, mantendo a orientação; o tom volta ao original da nova música.
- Sem mudança no banco (Supabase).

## 1.0.22 — 12/12/2026
- Fila (Ouvir todas, Aleatório, repertório do culto, Início): música sem link é pulada sozinha com o aviso "Pulei <nome>: sem link".
- Também pula vídeo do YouTube indisponível e MP3 que não carrega; sem internet pula as que não estão no celular.
- ⏮/⏭ pulam as sem link; última sem link termina com "Fim da lista".
- Se o celular bloquear o início automático do vídeo seguinte, o app tenta dar play e mostra "Toque no vídeo para tocar".

## 1.0.21 — 12/12/2026
- ▶ Ouvir todas também nas Músicas do culto do Início.
- ⬇ Guardar no celular: MP3 baixado fica no aparelho (Cache Storage `ml-audios`) e toca sem internet (por música, repertório do culto ou lista toda).
- ✓ no celular nas listas; sem internet o player toca só as guardadas.
- Perfil: músicas guardadas, espaço usado, Apagar.
- YouTube não pode ser guardado (só MP3).
- sw.js não apaga mais o cache de músicas ao atualizar o app.

## 1.0.20 — 12/12/2026
- ▶ Ouvir todas na tela Músicas: toca a lista inteira em sequência (respeita aba, busca e classificação).
- 🔀 Aleatório: mesma lista em ordem misturada.
- ▶ Ouvir o repertório na tela do culto.
- Player com "3 de 14", ⏮ anterior e ⏭ próxima; passa sozinho para a próxima ao terminar (MP3 e YouTube).
- Músicas sem MP3/YouTube ficam de fora da fila.

## 1.0.19 — 12/12/2026
- Botão ▶ mais discreto nas listas (pequeno, sem círculo, cor do texto; verde só na que está tocando).
- Botão Ouvir dentro da música mais suave.
- O ▶ só aparece em músicas com MP3 ou link do YouTube.

## 1.0.18 — 12/12/2026
- **Avisos no celular**: o app avisa quando a pessoa é escalada, quando pedem para ela substituir, sobre trocas (pedido/aprovação), pendências do líder/admin e no dia antes do culto.
- Por enquanto o aviso aparece quando o app está aberto ou é aberto (ele confere a cada minuto e ao voltar para a tela). Com o app fechado ainda depende do WhatsApp.
- Número de pendências no ícone do app (celulares que permitem).
- Perfil → **Avisos no celular**: interruptor, botão "Testar aviso" e passo a passo para colocar o app na tela de início (iPhone: Safari → Compartilhar → Adicionar à Tela de Início; Android: Chrome → Instalar app).
- Líder/admin: **Lembrar quem não confirmou** dentro da escala publicada (WhatsApp de cada pessoa ou um só para o grupo).
- Tocar no aviso abre o app direto na tela certa.
- Base para avisos com o app fechado (Web Push): `sw.js` recebe avisos, `supabase/avisos.sql` (tabela dos celulares) e `supabase/functions/avisar` (envio). Só liga quando a chave `VAPID_PUBLICA` for preenchida em `app/app.js`.

## 1.0.17 — 12/12/2026
- Botão ▶ para ouvir a música ali mesmo: lista de Músicas e da Harpa, músicas do culto (Início), ordem do culto e Modo culto de oração.
- Dentro da música: botão ▶ Ouvir ao lado do Tom; o som continua enquanto você lê a cifra.
- Player pequeno em cima da barra de baixo (pausar, barra para avançar, fechar). Uma música por vez.
- Com MP3 toca o MP3; sem MP3, abre o vídeo do YouTube num quadrinho.
- Líder e administrador enviam/trocam/removem o MP3 na aba Áudio (até 15 MB, bucket privado `audios`) ou colam um link de MP3.
- Inclui as versões 1.0.10 e 1.0.14 juntas com a 1.0.15.

## 1.0.16 — 12/12/2026
- Nova tela **Relatórios** (só líder e administrador): Perfil → Relatórios, ou Painel do admin → Resumo/Escalas.
- **Relatório do culto**: o app já preenche quem estava escalado e as músicas da ordem do culto; o líder desmarca quem faltou e as músicas que não foram, dá uma nota (Ótimo / Bom / Regular / Precisa melhorar) e escreve "O que foi bem" e "Sugestões / o que mudar".
- Sugestões prontas para tocar (tom alto, atraso, som, retorno, faltou ensaio...).
- "O app notou": avisos automáticos (quem não confirmou, trocas, função sem ninguém, sem ensaio, música repetida em menos de 30 dias, música sem tom).
- Lista dos cultos com busca por mês; enviar o relatório no WhatsApp; aviso "Fazer relatório" nas pendências.
- **Quem serviu**: quantas vezes cada pessoa serviu no mês ou no ano (só escalas publicadas de cultos que já aconteceram; quem disse "não posso" ou faltou não conta).
- Dados ficam nas configurações do ministério (`settings.relatorios`), sem tabela nova. Para o líder (não admin) salvar, o `supabase/lider.sql` agora também libera `relatorios`.

## 1.0.15 — 12/12/2026
- Novo papel de **Líder**, entre Membro e Administrador.
- O administrador escolhe quem é líder em Equipe (toca no membro → marca "Líder").
- Líder pode: montar o repertório/ordem do culto, cadastrar/editar/apagar músicas, aprovar ou recusar trocas.
- Líder não pode: mexer na equipe ou nas contas, criar/apagar/publicar escalas, entrar no Painel do admin.
- Selo LÍDER ao lado do nome em Equipe e no Perfil.
- Banco: precisa rodar uma vez `supabase/lider.sql` no Supabase (SQL Editor). Antes disso o líder age como membro comum (nada quebra).

## 1.0.14 — 12/12/2026
- Novo Modo culto de oração (botão 🙏 no Início e na tela Músicas): para quando os cânticos são escolhidos na hora, sem escala
- Busca grande por nome ou pelo número do hino da Harpa; cada resultado mostra o tom e quando foi tocada pela última vez
- Toque na música e a cifra abre na hora; ela entra sozinha na lista Tocadas hoje (o + marca sem abrir)
- Botão Guardar no histórico do dia: registra as músicas tocadas na data escolhida (ex.: domingo 13/12)
- Os cultos publicados que já passaram também entram no histórico sozinhos
- Na lista de Músicas, na cifra e ao montar o repertório aparece Última vez tocada, com aviso quando foi há menos de 3 semanas

## 1.0.13 — 12/12/2026
- Administrador toca na linha ENSAIO da Escala do dia (ou em "+ Marcar" / "✎ Editar") e abre uma janelinha no próprio Início.
- Janelinha com nome, data, horário e local/observação, botões Salvar e Remover ensaio.
- Ensaio marcado já aparece para todos os membros (antes ficava como rascunho).
- Local/observação aparece embaixo da data do ensaio.
- No cartão do próximo culto, o admin também toca em "Ensaio" para mudar.
- No dia do ensaio (calendário e lista de escalas), nome e horário do ensaio mudam com um toque, igual ao culto.
- Inclui a 1.0.11 (tocar no nome/horário do culto para mudar).

## 1.0.12 — 12/12/2026
- Início mais simples para os membros: cartão grande "Seu próximo culto" com data, hora e "Você toca: <função>".
- Botões grandes Confirmar e Não posso, e "⇄ Pedir troca" logo abaixo.
- "Músicas do culto" logo depois do cartão; calendário e escala do dia no fim.
- "Convidar a equipe" só para o administrador.
- Interruptor "Letra grande" em Perfil (textos maiores neste aparelho).
- Link da escala no WhatsApp abre direto no culto (#/escalas/<id>), com o botão Confirmar.
- Visão do administrador sem mudanças.

## 1.0.11 — 12/12/2026
- Administrador toca no NOME ou no HORÁRIO do culto (no Início, na lista de escalas e na tela do culto) e muda na hora
- Ao mudar o horário, dá para mudar também os próximos cultos do mesmo dia da semana e guardar como horário padrão desse dia
- Criar cultos do mês usa o horário padrão de cada dia (ex.: domingo 19:00, quarta 19:30)
- Ao mudar o nome, sugestões prontas (Culto de oração, Santa ceia...) e opção de mudar os próximos eventos com o mesmo nome

## 1.0.10 — 12/12/2026
- Novo pedido "Confirme sua disponibilidade" (só o administrador): escolhe o período (de hoje até o fim do mês, ou o mês que vem) e o app abre o WhatsApp com a mensagem pronta e o link
- Cada membro abre o link e vê o calendário do período: toca nos dias em que PODE servir (os dias de culto têm um pontinho) e envia
- Cartão "Confirme sua disponibilidade" no Início e nas pendências (🔔) para quem ainda não respondeu
- Painel → Escalas → Disponibilidade: quantos já responderam, quem falta, botão Lembrar (WhatsApp da pessoa) ou lembrete no grupo citando só quem falta
- O administrador pode marcar os dias por alguém que respondeu pelo WhatsApp
- Resumo por dia de culto: quantos podem e quem não pode
- A escala automática e o substituto da troca passam a respeitar a disponibilidade: dentro do período, dia não marcado conta como "não posso"

## 1.0.9 — 12/12/2026
- Pedir troca / Não posso agora sugere o substituto na hora: alguém com a mesma função, livre na data e que serviu menos nas escalas publicadas
- Botão para avisar o substituto pelo WhatsApp, com a mensagem pronta e o link do app
- O substituto responde no app (Aceito substituir / Não posso). Se ele não puder, o app já sugere a próxima pessoa
- A troca só vale depois que o líder (administrador) aprova: ao aprovar, o substituto entra na escala já confirmado
- O líder também pode marcar que o substituto aceitou pelo WhatsApp, escolher outra pessoa ou recusar o pedido
- Cartão Trocas no Início e nas pendências (🔔) para quem pediu, para o substituto e para o líder; tela Trocas com tudo em andamento
- Administrador pode tocar em Achar substituto em qualquer pessoa da escala

## 1.0.8 — 12/12/2026
- Escala automática mais justa: conta só as escalas PUBLICADAS para ver quem serviu menos (rascunhos não contam mais)
- Ao criar os cultos do mês com escala automática, o rodízio também divide entre os cultos novos do mês

## 1.0.7 — 10/12/2026
- Painel do admin organizado em seções: Resumo, Escalas, Pessoas, Repertório, Ministério e Sistema
- Resumo mostra o que precisa de atenção (pedidos, rascunhos, trocas, confirmações) ou "Tudo em dia"
- Escalas: lista dos próximos cultos com rascunho, quem falta confirmar e trocas
- Pessoas: aprovar ou recusar pedidos direto no painel e ver quem é administrador
- Repertório: quantas músicas estão sem cifra ou sem vídeo
- Tudo que altera o app (escalas, ensaios, cultos, músicas, membros, foto, dados) fica bloqueado para quem não é administrador
- Nova equipe já nasce como Grupo 1, Grupo 2, Grupo 3... e os grupos aparecem em botões pequenos na tela Equipe
- Acompanhamento dos membros (Painel → Acompanhamento): gráficos de quantas escalas cada um participou, quantas confirmou, recusou ou pediu troca, e as funções que exerceu, com filtro por período

## 1.0.6 — 09/12/2026
- Logo nova do louvorHup em todo o app: ícone do celular, aba do navegador e janela "Instale o app"

## 1.0.5 — 09/12/2026
- Versão responsiva: o app se ajusta ao celular, tablet e computador
- No computador, o menu fica na lateral esquerda e o Início mostra o calendário e a escala do dia lado a lado
- No tablet e no computador, listas de músicas e equipe aparecem em duas colunas e as janelas abrem no meio da tela

## 1.0.4 — 09/12/2026
- Início no estilo do novo print: ícones nos detalhes do culto, ensaio do culto, aviso de confirmação
- Calendário com Mês, Semana e Lista
- Escala do dia mostra o ensaio e quem está numa habilidade extra
- Orientação para a equipe em cada música do culto (aparece como "com orientação")

## 1.0.3 — 09/12/2026
- Barra de baixo com os mesmos ícones e cores, agora todos do mesmo tamanho e alinhados

## 1.0.2 — 09/12/2026
- Acordes para: Violão e guitarra, Teclado, Ukulele, Cavaco e Viola caipira
- Escolher onde os acordes aparecem: no início, no fim ou fixos no topo

## 1.0.1 — 09/12/2026
- Tocar no tom da música abre a janela de tom: meio tom para baixo ou para cima, escolher o tom direto e restaurar o original

## 1.0.0 — 09/12/2026
- Painel do administrador (🛡 no Início e no Perfil): pedidos, escalas, membros, equipes, músicas, dados do ministério, foto do app e cópia de segurança num lugar só
- Histórico de versões dentro do app

## 0.9.9 — 09/12/2026
- Layout no estilo do 2º vídeo: Confirmar presença e Pedir troca na escala do dia, dias indisponíveis no calendário, músicas do culto com categoria e tom
- Música: "Música 1 de N", abas Cifra/Áudio/Vídeo, Tom e Capotraste, tela cheia com rolagem automática
- Equipe: busca, ordem alfabética ou por função, filtro por equipe
- Perfil: colocar foto, escolher ícone e função principal

## 0.9.8 — 09/12/2026
- Novo Início: próximo culto, calendário Mês/Semana, escala do dia e sino de pendências
- Cor própria para cada membro (o admin pode trocar)
- Novo Meu perfil com foto/avatar, nome e funções com interruptor

## 0.9.7 — 09/12/2026
- Abas Músicas e Harpa Cristã
- Selecionar todas para imprimir

## 0.9.6 — 09/12/2026
- Escolher várias músicas e enviar pelo WhatsApp com playlist do YouTube

## 0.9.5 — 09/12/2026
- Botão de imprimir em cada música da lista

## 0.9.4 — 09/12/2026
- Músicas numeradas
- Imprimir cifras: música, culto ou caderno com índice

## 0.9.3 — 08/12/2026
- Confirmação de presença não some quando o admin edita a escala
- Nome louvorHup nas mensagens

## 0.9.2 — 08/12/2026
- Nome do app: louvorHup

## 0.9.1 — 08/12/2026
- Cores da logo do Marcelo
- Admin troca a foto do aplicativo

## 0.9.0 — 08/12/2026
- Cifras: simplificada e original separadas
- Desenho do acorde ao tocar

## 0.8.0 — 07/12/2026
- Banco online: toda a equipe vê as mesmas informações
- Login por nome e senha

## 0.5.0 — 07/12/2026
- Site oficial na Cloudflare (workers.dev)
- Escala: trocar a função da pessoa com botões

## 0.4.0 — 07/12/2026
- Instrumentista que também canta: mesma pessoa em duas funções

## 0.3.0 — 07/12/2026
- Escalas, músicas e ordem do culto

## 0.1.0 — 07/12/2026
- Começo do app novo: organização, equipes, funções e membros
