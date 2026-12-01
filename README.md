# Specifica

Visualizador 3D de produtos para arquitetos: troca de acabamentos, medidas reais e downloads técnicos (DWG, Lumion, SketchUp...). Cada produto tem um link (`/p/<slug>`) que as lojas colam nos catálogos.

Cada loja tem um link próprio (`/<codigo>`, ex.: `/acervo-x7k2m9qd`) que mostra só as marcas dela: `/<codigo>/p/<slug>` abre o produto e permite combinar com outros itens dessas marcas. Produto de outra marca não abre no link da loja. Cadastro em `web/scripts/lojas.mjs`. O link `/p/<slug>`, sem loja, mostra só o produto.

- `web/` — app Next.js (deploy na Vercel, Root Directory = `web`)
- `supabase/migrations/` — estrutura do banco e buckets do Storage

## Rodar localmente
```bash
cd web
npx vercel link
npx vercel env pull .env.local
npm run dev
```
