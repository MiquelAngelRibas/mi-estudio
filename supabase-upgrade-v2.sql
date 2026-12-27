-- ============================================================================
-- Mi Estudio v2 — Upgrade Supabase (Exámenes AEF + Materiales NotebookLM + Contexto Vivo)
-- Ejecuta este script una sola vez en el SQL Editor de tu Supabase:
--   https://supabase.com/dashboard/project/ocfsazmkorifqvhtnuoo/sql/new
-- ============================================================================

-- 1. Estado por pregunta del banco oficial (Dominada / Duda / Fricción)
create table if not exists public.estudios_preguntas_estado (
    pregunta_hash text primary key,
    curso_id text not null default 'uned-aef' references public.estudios_cursos(id) on delete cascade,
    tema integer not null default 0,
    estado text not null default 'pendiente'
        check (estado in ('pendiente', 'dominada', 'duda')),
    opcion_elegida text not null default '',
    nota_friccion text not null default '',
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_estudios_preguntas_curso_tema
    on public.estudios_preguntas_estado (curso_id, tema, estado);

-- 2. Materiales NotebookLM y recursos (Audios, Infografías, Gráficos, PDFs)
create table if not exists public.estudios_recursos (
    id bigint generated always as identity primary key,
    curso_id text not null references public.estudios_cursos(id) on delete cascade,
    tema_codigo text not null default 'General',
    tipo text not null default 'audio'
        check (tipo in ('audio', 'infografia', 'grafico', 'pdf', 'enlace')),
    titulo text not null,
    url text not null,
    notas text not null default '',
    orden integer not null default 1,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_estudios_recursos_curso_tema
    on public.estudios_recursos (curso_id, tema_codigo, tipo, orden);

-- 3. Puente "Contexto en Vivo" para Antigravity (sabe qué estás viendo en pantalla)
create table if not exists public.estudios_sesion_activa (
    id text primary key default 'actual',
    curso_id text not null default '',
    fecha date,
    tema_codigo text not null default '',
    pregunta_hash text not null default '',
    pregunta_resumen text not null default '',
    updated_at timestamptz not null default timezone('utc', now())
);

-- 4. Triggers updated_at
drop trigger if exists trg_estudios_preguntas_updated_at on public.estudios_preguntas_estado;
create trigger trg_estudios_preguntas_updated_at
    before update on public.estudios_preguntas_estado
    for each row execute function public.set_estudios_updated_at();

drop trigger if exists trg_estudios_sesion_updated_at on public.estudios_sesion_activa;
create trigger trg_estudios_sesion_updated_at
    before update on public.estudios_sesion_activa
    for each row execute function public.set_estudios_updated_at();

-- 5. RLS (alineado con tus otras tablas personales)
alter table public.estudios_preguntas_estado enable row level security;
alter table public.estudios_recursos enable row level security;
alter table public.estudios_sesion_activa enable row level security;

drop policy if exists "Acceso estudios_preguntas_estado" on public.estudios_preguntas_estado;
create policy "Acceso estudios_preguntas_estado" on public.estudios_preguntas_estado for all using (true) with check (true);

drop policy if exists "Acceso estudios_recursos" on public.estudios_recursos;
create policy "Acceso estudios_recursos" on public.estudios_recursos for all using (true) with check (true);

drop policy if exists "Acceso estudios_sesion_activa" on public.estudios_sesion_activa;
create policy "Acceso estudios_sesion_activa" on public.estudios_sesion_activa for all using (true) with check (true);

-- 6. Enlaces reales de Google Drive para UNED AEF (Bigme_eReader y Banco oficial)
update public.estudios_cursos
set temario_url = 'https://drive.google.com/drive/folders/1CDJT7zm7yt3F7S_JbsaQ49BCEM7jDglX',
    temario_label = 'Carpeta Bigme / PDFs (Drive)'
where id = 'uned-aef';

-- Recursos iniciales de acceso directo para UNED AEF (idempotente)
insert into public.estudios_recursos (curso_id, tema_codigo, tipo, titulo, url, notas, orden)
select 'uned-aef', 'General', 'pdf', 'Carpeta Bigme eReader (EPUBs y PDFs A5 Anotables)', 'https://drive.google.com/drive/folders/1CDJT7zm7yt3F7S_JbsaQ49BCEM7jDglX', 'Todos los EPUBs y PDFs anotables generados para el Bigme.', 1
where not exists (select 1 from public.estudios_recursos where curso_id = 'uned-aef' and titulo like 'Carpeta Bigme eReader%');

insert into public.estudios_recursos (curso_id, tema_codigo, tipo, titulo, url, notas, orden)
select 'uned-aef', 'General', 'enlace', 'Cuaderno NotebookLM · Análisis de Estados Financieros', 'https://notebooklm.google.com/notebook/899c250f-5373-4464-ae39-c4b3f90e6c82', 'Audios, infografías y consultas sobre el manual UNED.', 2
where not exists (select 1 from public.estudios_recursos where curso_id = 'uned-aef' and titulo like 'Cuaderno NotebookLM%');
