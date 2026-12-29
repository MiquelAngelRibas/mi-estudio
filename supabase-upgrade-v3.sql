-- ============================================================================
-- Mi Estudio v3 — Claves de respuesta editables + Historial y Evolución de Intentos
-- Ejecuta este script una sola vez en el SQL Editor de tu Supabase:
--   https://supabase.com/dashboard/project/ocfsazmkorifqvhtnuoo/sql/new
-- ============================================================================

-- 1. Añadir respuesta correcta editable y explicación a cada pregunta
alter table public.estudios_preguntas_estado
    add column if not exists respuesta_correcta text not null default ''
        check (respuesta_correcta in ('', 'A', 'B', 'C', 'D')),
    add column if not exists explicacion text not null default '';

-- 2. Tabla de intentos completos de examen (para ver evolución real por tema)
create table if not exists public.estudios_intentos_examen (
    id bigint generated always as identity primary key,
    curso_id text not null default 'uned-aef' references public.estudios_cursos(id) on delete cascade,
    tema integer not null default 0,
    titulo text not null,
    fecha timestamptz not null default timezone('utc', now()),
    total_preguntas integer not null default 0,
    aciertos integer not null default 0,
    fallos integer not null default 0,
    en_blanco integer not null default 0,
    sin_clave integer not null default 0,
    nota_10 numeric(5,2),
    respuestas jsonb not null default '[]'::jsonb,
    notas text not null default ''
);

create index if not exists idx_estudios_intentos_curso_tema_fecha
    on public.estudios_intentos_examen (curso_id, tema, fecha desc);

-- 3. RLS
alter table public.estudios_intentos_examen enable row level security;

drop policy if exists "Acceso estudios_intentos_examen" on public.estudios_intentos_examen;
create policy "Acceso estudios_intentos_examen" on public.estudios_intentos_examen
    for all using (true) with check (true);
