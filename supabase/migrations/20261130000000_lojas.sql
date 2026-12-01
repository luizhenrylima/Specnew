-- Lojas: cada loja tem um link próprio (/<codigo>) e só enxerga as marcas com que trabalha.
-- O código faz parte do endereço e não pode ser adivinhado (nome + 8 caracteres sorteados). Trocar o código derruba o link antigo.
create table if not exists public.lojas (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  codigo        text not null unique
                check (codigo ~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-z0-9]{8}$'),   -- ex.: acervo-x7k2m9qd
  todas_marcas  boolean not null default false,   -- só para a própria Specifica: vê tudo e acessa a revisão
  ativa         boolean not null default true,    -- false = o link da loja para de abrir
  criado_em     timestamptz not null default now()
);

-- Marcas que cada loja vende.
create table if not exists public.loja_marcas (
  loja_id   uuid not null references public.lojas(id) on delete cascade,
  marca_id  uuid not null references public.marcas(id) on delete cascade,
  primary key (loja_id, marca_id)
);

-- RLS ligada e nenhuma política: só o servidor (service role) lê e grava. Do navegador ninguém lista lojas nem códigos.
alter table public.lojas       enable row level security;
alter table public.loja_marcas enable row level security;
