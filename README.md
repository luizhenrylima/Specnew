# Specifica

Visualizador 3D de produtos para arquitetos: troca de acabamentos, medidas reais e downloads técnicos (DWG, Lumion, SketchUp...). Cada produto tem um link (`/p/<slug>`) que as lojas colam nos catálogos.

Cada loja tem um link próprio (`/<codigo>`, ex.: `/acervo-x7k2m9qd`) que mostra só as marcas dela: `/<codigo>/p/<slug>` abre o produto e permite combinar com outros itens dessas marcas. Produto de outra marca não abre no link da loja. Cadastro na tela `/admin` ou em `web/scripts/lojas.mjs`. O link `/p/<slug>`, sem loja, mostra só o produto.

A tela `/admin` usa o login do Supabase: crie o usuário em Authentication > Users (com Auto Confirm User) e libere com `node scripts/admin.mjs autorizar <e-mail> --gravar`, dentro de `web/`.

- `web/` — app Next.js (deploy na Vercel, Root Directory = `web`)
- `supabase/migrations/` — estrutura do banco e buckets do Storage

## Rodar localmente
```bash
cd web
npx vercel link
npx vercel env pull .env.local
npm run dev
```
