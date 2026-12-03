-- Sofás modulares: cada módulo (sofá 2 braços, módulo 1 braço, chaise, puff...) é um produto ligado ao sofá da linha.
-- O módulo não aparece sozinho nas listas; a página do sofá mostra os módulos para o arquiteto montar a composição.
alter table public.produtos
  add column if not exists modulo_de    uuid references public.produtos(id) on delete cascade,
  add column if not exists modulo_ordem smallint,
  -- lado do braço no modelo 3D, visto de frente (null = sem braço ou dois braços); o arquiteto espelha na montagem
  add column if not exists modulo_braco text check (modulo_braco in ('esquerda', 'direita'));

create index if not exists produtos_modulo_de_idx on public.produtos (modulo_de);
