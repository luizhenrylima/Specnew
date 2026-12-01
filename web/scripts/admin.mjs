// Quem pode abrir a tela /admin. O usuário e a senha são criados no painel do Supabase (Authentication > Users > Add user);
// aqui só se libera ou tira o acesso. Sem --gravar só mostra o que faria. Rodar dentro de web/.
//
//   node scripts/admin.mjs                        lista os usuários e quem tem acesso
//   node scripts/admin.mjs autorizar <e-mail>     libera a tela /admin
//   node scripts/admin.mjs remover <e-mail>       tira o acesso na hora
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const args = process.argv.slice(2), gravar = args.includes("--gravar");
const [acao = "listar", email] = args.filter((a) => !a.startsWith("--"));
const falha = (msg) => { console.error("ERRO: " + msg); process.exit(1); };

const usuarios = [];
for (let page = 1; ; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
  if (error) falha(error.message);
  usuarios.push(...data.users);
  if (data.users.length < 200) break;
}

if (acao === "listar") {
  if (!usuarios.length) console.log("Nenhum usuário no Supabase.");
  for (const u of usuarios) console.log(`${u.app_metadata?.specifica_admin === true ? "[acesso] " : "[sem acesso] "}${u.email}${u.email_confirmed_at ? "" : " (e-mail não confirmado)"}`);
} else if (acao === "autorizar" || acao === "remover") {
  if (!email) falha("diga o e-mail");
  const u = usuarios.find((x) => x.email?.toLowerCase() === email.toLowerCase()) ?? falha(`não há usuário com o e-mail ${email}`);
  if (acao === "autorizar" && !u.email_confirmed_at) falha("o e-mail ainda não foi confirmado: crie o usuário com Auto Confirm User marcado");
  if (gravar) {
    const { error } = await sb.auth.admin.updateUserById(u.id, { app_metadata: { specifica_admin: acao === "autorizar" } });
    if (error) falha(error.message);
  }
  console.log(`${u.email}: ${acao === "autorizar" ? "pode abrir" : "não abre mais"} a tela /admin`);
  if (!gravar) console.log("(simulação: nada foi gravado; repita com --gravar)");
} else falha(`ação desconhecida: ${acao}`);
