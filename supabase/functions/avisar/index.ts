// louvorHup v1.0.18 — função "avisar": manda aviso (Web Push) para o celular das pessoas.
// O app chama com { org, membros: [ids], titulo, texto, url }.
// Segredos (Supabase → Edge Functions → Secrets): VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (ex.: mailto:seu-email).
// Opcional, lembrete automático "culto amanhã": chamar 1x por dia com { modo: "diario" } e o cabeçalho
// x-cron = segredo CRON_SECRET (ver passo 5 no README da pasta supabase).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function enviar(org: string, membros: string[], titulo: string, texto: string, url: string) {
  const { data: subs } = await adm.from("push_subs").select("endpoint, sub").eq("org_id", org).in("member_id", membros);
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify({ titulo, texto, url }));
      ok++;
    } catch (e) {
      // 404/410 = celular desligou os avisos ou desinstalou: apaga.
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await adm.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }
  return ok;
}

// Data de hoje + n dias no horário de Brasília (AAAA-MM-DD).
function diaBR(n: number) {
  const d = new Date(Date.now() + n * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const body = await req.json().catch(() => ({}));

  // Lembrete diário automático: quem serve amanhã recebe aviso.
  if (body.modo === "diario") {
    if (!Deno.env.get("CRON_SECRET") || req.headers.get("x-cron") !== Deno.env.get("CRON_SECRET")) return json({ erro: "proibido" }, 403);
    const amanha = diaBR(1);
    const { data: evs } = await adm.from("events").select("id, org_id, title, time, slots, published").eq("date", amanha).eq("published", true);
    let total = 0;
    for (const e of evs ?? []) {
      if (/ensaio/i.test(e.title)) continue;
      const ids = [...new Set((e.slots ?? []).map((s: { memberId?: string }) => s.memberId).filter(Boolean))] as string[];
      if (ids.length) total += await enviar(e.org_id, ids, "Amanhã você serve no louvor 🎶", `${e.title} às ${String(e.time).slice(0, 5)}. Toque para ver a escala.`, `#/escalas/${e.id}`);
    }
    return json({ enviados: total });
  }

  // Chamado pelo app: confere quem pediu.
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: u } = await adm.auth.getUser(jwt);
  if (!u?.user) return json({ erro: "faça login" }, 401);
  const { org, membros, titulo, texto, url } = body;
  if (!org || !Array.isArray(membros) || !membros.length || membros.length > 40) return json({ erro: "pedido inválido" }, 400);
  const { data: eu } = await adm.from("members").select("id").eq("org_id", org).eq("user_id", u.user.id).eq("approved", true).maybeSingle();
  if (!eu) return json({ erro: "não participa deste ministério" }, 403);
  const { data: alvos } = await adm.from("members").select("id").eq("org_id", org).in("id", membros);
  const ids = (alvos ?? []).map((m) => m.id).filter((id) => id !== eu.id);
  const ok = await enviar(org, ids, String(titulo ?? "louvorHup").slice(0, 80), String(texto ?? "").slice(0, 200), String(url ?? "#/inicio").slice(0, 100));
  return json({ enviados: ok });
});
