# Ministério de Louvor

App web (abre no navegador do celular e pode ser instalado na tela inicial) para organizar o ministério de louvor da igreja: equipes, escalas e músicas.

**Abrir o app:** https://importadoronlineoficial-bit.github.io/ministerio-de-louvor/

Para instalar no celular: abra o link, toque em **Compartilhar → Adicionar à Tela de Início** (iPhone) ou no menu **⋮ → Instalar app** (Android).

## Visual

Paleta **Brasa**: grafite `#18181D`, fundo `#101014`, cartões `#1E1E25`, laranja `#FF6B35`. Ícone: onda sonora laranja com a nota musical branca no centro (`app/icon.svg`).

## Etapas

- [x] **Etapa 1** — organização, equipes, funções e membros (admin)
- [x] **Etapa 2** — escalas: eventos, escala automática, indisponibilidades, confirmação e trocas
- [x] **Etapa 3** — músicas e cifras, repertório e ordem do culto
- [ ] Banco de dados online para todos da equipe verem os mesmos dados (hoje fica salvo só no aparelho)
- [ ] Depois: check-in, avisos, relatórios

## Arquivos

- `index.html`, `app/app.js`, `app/style.css` — o app
- `manifest.webmanifest`, `sw.js` — instalação no celular e funcionamento sem internet
- `cifras/` — protótipo antigo da tela de cifras (substituído pela aba Músicas)
- `icones/` — ícones e paletas antigas
