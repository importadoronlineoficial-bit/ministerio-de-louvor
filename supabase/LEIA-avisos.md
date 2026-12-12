# Avisos com o app fechado (parte 2) — passo a passo

A parte 1 (avisos com o app aberto, número no ícone, guia de instalação, lembrete por WhatsApp) já funciona sem nada disto.
Estes passos ligam os avisos que chegam **mesmo com o app fechado**. Tudo no plano grátis.

1. **Gerar as chaves VAPID** (um par de chaves que identifica o louvorHup para o Google/Apple entregarem os avisos).
   O Claude gera e te passa: chave pública (vai no app) e chave privada (só no Supabase, nunca no GitHub).
2. **Supabase → SQL Editor**: colar `supabase/avisos.sql` → Run (cria a tabela dos celulares).
3. **Supabase → Edge Functions → Secrets**: criar `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT` (= `mailto:` + seu e-mail) e `CRON_SECRET` (uma senha qualquer, longa).
4. **Supabase → Edge Functions → Deploy a new function → Via Editor**: nome `avisar`, colar `supabase/functions/avisar/index.ts`, desligar "Verify JWT" (a função confere o login sozinha) e Deploy.
5. (Opcional) **Lembrete automático "amanhã você serve"**: no SQL Editor, ligar as extensões `pg_cron` e `pg_net` e agendar 1x por dia (ex.: 19h de Brasília = 22h UTC):
   ```sql
   select cron.schedule('louvorhup-amanha', '0 22 * * *', $$
     select net.http_post(
       url := 'https://dakyvsgnzqlbtvpqwsst.supabase.co/functions/v1/avisar',
       headers := '{"Content-Type":"application/json","x-cron":"SUA_SENHA_CRON_SECRET"}'::jsonb,
       body := '{"modo":"diario"}'::jsonb);
   $$);
   ```
6. O Claude coloca a chave pública em `VAPID_PUBLICA` no `app/app.js` e publica uma versão nova.
   Depois cada pessoa abre o app → Perfil → Avisos no celular → liga (iPhone: só com o app na tela de início).
