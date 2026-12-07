# Ministério de Louvor

App web (abre no navegador do celular e pode ser instalado na tela inicial) para organizar o ministério de louvor da igreja: equipes, escalas e músicas.

**Abrir o app:** https://ministerio-de-louvor.importadoronlineoficial.workers.dev

Para instalar no celular: abra o link, toque em **Compartilhar → Adicionar à Tela de Início** (iPhone) ou no menu **⋮ → Instalar app** (Android).

## Visual

Paleta **Brasa**: grafite `#18181D`, fundo `#101014`, cartões `#1E1E25`, laranja `#FF6B35`. Ícone: onda sonora laranja com a nota musical branca no centro (`app/icon.svg`).

## Etapas

- [x] **Etapa 1** — organização, equipes, funções e membros (admin)
- [x] **Etapa 2** — escalas: eventos, escala automática, indisponibilidades, confirmação e trocas
- [x] **Etapa 3** — músicas e cifras, repertório e ordem do culto
- [x] **Banco online** (Supabase) com login por nome e senha (sem e-mail). Quem cria conta pede para entrar e o admin aprova. Toda a equipe vê os mesmos dados; cópia no aparelho para abrir sem internet
- [ ] Repertório geral com filtros, MP3 e links de áudio (tabela `songs` e bucket `audios` já prontos)
- [ ] Depois: check-in, avisos, relatórios

## Banco de dados (Supabase)

Projeto `ministerio-de-louvor` (região São Paulo, plano grátis). Tabelas: `orgs`, `members`, `teams`, `events`, `songs`, todas com RLS:
só membros logados da organização leem; só o administrador altera (membro comum altera só o próprio cadastro e confirma presença pela função `set_my_status`).
Funções: `import_org` (cria/importa a organização), `join_org` (entrar com código; se o admin já cadastrou o e-mail, liga a esse cadastro).
Storage: bucket privado `audios` (MP3 até 15 MB, pasta = id da organização).

## Arquivos

- `index.html`, `app/app.js`, `app/style.css` — o app
- `app/supabase.js` — biblioteca supabase-js 2.120.0 (MIT), guardada no repo para funcionar offline
- `manifest.webmanifest`, `sw.js` — instalação no celular e funcionamento sem internet
- `cifras/` — protótipo antigo da tela de cifras (substituído pela aba Músicas)
- `icones/` — ícones e paletas antigas
