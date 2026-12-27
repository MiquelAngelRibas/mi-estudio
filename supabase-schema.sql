-- ============================================================================
-- Mi Estudio (PWA Cloud: Android + Bigme E-Ink) — Esquema Supabase + Seed
-- Ejecuta este script una sola vez en el SQL Editor de tu Supabase:
--   https://supabase.com/dashboard/project/ocfsazmkorifqvhtnuoo/sql/new
-- ============================================================================

-- 1. Cursos (UNED AEF, MB-820 y futuros cursos)
create table if not exists public.estudios_cursos (
    id text primary key,
    codigo text not null,
    nombre text not null,
    descripcion text not null default '',
    color text not null default '#0071e3',
    fecha_inicio date,
    fecha_examen date,
    meta_texto text not null default '',
    escala_examen numeric(5,2) not null default 100,
    nota_aprobado numeric(5,2) not null default 80,
    notebooklm_url text not null default '',
    biblioteca_estanteria text not null default '',
    temario_url text not null default '',
    temario_label text not null default 'Temario',
    activo boolean not null default true,
    orden integer not null default 1,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

-- 2. Temas por curso (base para "Por dónde voy vs. Por dónde debería ir")
create table if not exists public.estudios_temas (
    id text primary key,
    curso_id text not null references public.estudios_cursos(id) on delete cascade,
    bloque_codigo text not null default '',
    bloque_nombre text not null default '',
    bloque_color text not null default '#60a5fa',
    peso_examen text not null default '',
    orden integer not null default 1,
    codigo text not null,
    titulo text not null,
    subtitulo text not null default '',
    estado text not null default 'Pendiente'
        check (estado in ('Pendiente', 'En curso', 'Leído en Bigme', 'Dominado')),
    tiene_epub boolean not null default false,
    fecha_inicio date,
    fecha_fin date,
    recurso_url text not null default '',
    recurso_label text not null default '',
    notas text not null default '',
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_estudios_temas_curso_orden
    on public.estudios_temas (curso_id, orden);
create index if not exists idx_estudios_temas_fechas
    on public.estudios_temas (curso_id, fecha_inicio, fecha_fin);

-- 3. Bloques de calendario / planificación (rangos de fechas y días de estudio)
create table if not exists public.estudios_sesiones (
    id text primary key,
    curso_id text not null references public.estudios_cursos(id) on delete cascade,
    fecha_inicio date not null,
    fecha_fin date not null,
    bloque_codigo text not null default '',
    color text not null default '#60a5fa',
    etiqueta text not null,
    titulo text not null,
    detalle text not null default '',
    fase text not null default '',
    dias_semana integer[] not null default '{0,1,2,3,4}', -- 0=Lunes .. 6=Domingo
    tema_ids text[] not null default '{}',
    recurso_url text not null default '',
    recurso_label text not null default '',
    orden integer not null default 1
);

create index if not exists idx_estudios_sesiones_curso_fechas
    on public.estudios_sesiones (curso_id, fecha_inicio, fecha_fin);

-- 4. Simulacros y tests oficiales
create table if not exists public.estudios_simulacros (
    id bigint generated always as identity primary key,
    curso_id text not null references public.estudios_cursos(id) on delete cascade,
    fecha date not null default current_date,
    nombre text not null,
    puntuacion numeric(6,2) not null,
    escala_max numeric(6,2) not null default 100,
    notas text not null default '',
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_estudios_simulacros_curso_fecha
    on public.estudios_simulacros (curso_id, fecha desc);

-- 5. Registro diario rápido (check-in de sesión estudiada)
create table if not exists public.estudios_dias_log (
    fecha date not null,
    curso_id text not null references public.estudios_cursos(id) on delete cascade,
    completado boolean not null default true,
    minutos integer not null default 60,
    nota text not null default '',
    updated_at timestamptz not null default timezone('utc', now()),
    primary key (fecha, curso_id)
);

-- 6. Trigger updated_at
create or replace function public.set_estudios_updated_at()
returns trigger as $$
begin
    new.updated_at = timezone('utc', now());
    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_estudios_cursos_updated_at on public.estudios_cursos;
create trigger trg_estudios_cursos_updated_at
    before update on public.estudios_cursos
    for each row execute function public.set_estudios_updated_at();

drop trigger if exists trg_estudios_temas_updated_at on public.estudios_temas;
create trigger trg_estudios_temas_updated_at
    before update on public.estudios_temas
    for each row execute function public.set_estudios_updated_at();

drop trigger if exists trg_estudios_dias_log_updated_at on public.estudios_dias_log;
create trigger trg_estudios_dias_log_updated_at
    before update on public.estudios_dias_log
    for each row execute function public.set_estudios_updated_at();

-- 7. RLS (alineado con tus otras apps personales en este proyecto)
alter table public.estudios_cursos enable row level security;
alter table public.estudios_temas enable row level security;
alter table public.estudios_sesiones enable row level security;
alter table public.estudios_simulacros enable row level security;
alter table public.estudios_dias_log enable row level security;

drop policy if exists "Acceso estudios_cursos" on public.estudios_cursos;
create policy "Acceso estudios_cursos" on public.estudios_cursos for all using (true) with check (true);

drop policy if exists "Acceso estudios_temas" on public.estudios_temas;
create policy "Acceso estudios_temas" on public.estudios_temas for all using (true) with check (true);

drop policy if exists "Acceso estudios_sesiones" on public.estudios_sesiones;
create policy "Acceso estudios_sesiones" on public.estudios_sesiones for all using (true) with check (true);

drop policy if exists "Acceso estudios_simulacros" on public.estudios_simulacros;
create policy "Acceso estudios_simulacros" on public.estudios_simulacros for all using (true) with check (true);

drop policy if exists "Acceso estudios_dias_log" on public.estudios_dias_log;
create policy "Acceso estudios_dias_log" on public.estudios_dias_log for all using (true) with check (true);

-- ============================================================================
-- SEED INICIAL IDEMPOTENTE: UNED AEF + MB-820 (actualización oficial 20/11/2026)
-- ============================================================================

insert into public.estudios_cursos
  (id, codigo, nombre, descripcion, color, fecha_inicio, fecha_examen, meta_texto, escala_examen, nota_aprobado, notebooklm_url, biblioteca_estanteria, temario_url, temario_label, activo, orden)
values
  (
    'uned-aef',
    'AEF',
    'UNED · Análisis de Estados Financieros',
    'Convocatoria Mayo 2027 · 12 temas · L-X-V 06:00, V 16:00-18:00, S 09:00-11:00 (7 h/sem)',
    '#16a34a',
    '2026-12-14',
    '2027-05-27',
    'Aprobado ≥ 5,0 · Objetivo ≥ 7,5',
    10,
    5,
    'https://notebooklm.google.com/notebook/899c250f-5373-4464-ae39-c4b3f90e6c82',
    'UNED AEF',
    'https://drive.google.com/drive/search?q=AEF%20UNED',
    'Temario PDF (Drive)',
    true,
    1
  ),
  (
    'mb-820',
    'MB-820',
    'Microsoft MB-820 · Business Central Developer',
    'Guía oficial actualizada 20/11/2026 (sin XMLports, Test/Telemetría y Copilot/Agentes en AL)',
    '#0071e3',
    '2027-01-04',
    '2027-07-18',
    'Aprobado 700/1000 · Meta simulacros ≥ 80%',
    100,
    80,
    'https://notebooklm.google.com/notebook/6c44f813-232b-4ea5-94f0-aae14ad5d6d8',
    'MB-820',
    'https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/mb-820',
    'Guía Oficial Microsoft Learn',
    true,
    2
  )
on conflict (id) do nothing;

-- Temas UNED AEF (12 temas)
insert into public.estudios_temas
  (id, curso_id, bloque_codigo, bloque_nombre, bloque_color, peso_examen, orden, codigo, titulo, subtitulo, estado, tiene_epub, fecha_inicio, fecha_fin, recurso_url, recurso_label)
values
  ('aef-t01', 'uned-aef', 'B1', 'Bloque 1 · Fundamentos y EEFF Básicos', '#16a34a', 'Base', 1, 'T01', 'Información Financiera y Marco Conceptual', 'Superado (7,33/10) · Repaso ligero de Oportunidad y Reconocimiento', 'Dominado', true, '2026-12-01', '2026-12-13', 'https://drive.google.com/drive/search?q=AEF%20Tema%2001', 'PDF / Apuntes T01'),
  ('aef-t02', 'uned-aef', 'B1', 'Bloque 1 · Fundamentos y EEFF Básicos', '#16a34a', 'Base', 2, 'T02', 'Principios Contables y Criterios de Valoración', '6 principios contables, Cuadro 2.2, Devengo, FIFO/VNR y TIE', 'En curso', true, '2026-12-14', '2026-12-20', 'https://drive.google.com/drive/search?q=AEF%20Tema%2002', 'PDF / Apuntes T02'),
  ('aef-t03', 'uned-aef', 'B1', 'Bloque 1 · Fundamentos y EEFF Básicos', '#16a34a', 'Alto', 3, 'T03', 'El Balance de Situación', 'Masas patrimoniales, Corriente vs No Corriente, autocartera y provisiones', 'Pendiente', false, '2026-12-21', '2027-01-03', 'https://drive.google.com/drive/search?q=AEF%20Tema%2003', 'PDF / Apuntes T03'),
  ('aef-t04', 'uned-aef', 'B1', 'Bloque 1 · Fundamentos y EEFF Básicos', '#16a34a', 'Alto', 4, 'T04', 'Cuenta de Pérdidas y Ganancias y ECPN', 'Cascada de márgenes, consumo existencias, subvenciones, EIGR y ETCPN', 'Pendiente', false, '2027-01-04', '2027-01-17', 'https://drive.google.com/drive/search?q=AEF%20Tema%2004', 'PDF / Apuntes T04'),
  ('aef-t05', 'uned-aef', 'B2', 'Bloque 2 · Flujos, Auditoría y Técnicas', '#0d9488', 'Medio', 5, 'T05', 'Estado de Flujos de Efectivo (Método Directo)', 'Actividades de explotación, inversión y financiación; cobros y pagos', 'Pendiente', false, '2027-01-18', '2027-01-24', 'https://drive.google.com/drive/search?q=AEF%20Tema%2005', 'PDF / Apuntes T05'),
  ('aef-t06', 'uned-aef', 'B2', 'Bloque 2 · Flujos, Auditoría y Técnicas', '#0d9488', 'Alto', 6, 'T06', 'Estado de Flujos de Efectivo (Método Indirecto)', 'Conciliación del resultado antes de impuestos y Regla del Espejo', 'Pendiente', false, '2027-01-25', '2027-02-07', 'https://drive.google.com/drive/search?q=AEF%20Tema%2006', 'PDF / Apuntes T06'),
  ('aef-t07', 'uned-aef', 'B2', 'Bloque 2 · Flujos, Auditoría y Técnicas', '#0d9488', 'Medio', 7, 'T07', 'La Memoria y el Informe de Auditoría', 'Contenido de la Memoria y las 4 opiniones de auditoría', 'Pendiente', false, '2027-02-08', '2027-02-14', 'https://drive.google.com/drive/search?q=AEF%20Tema%2007', 'PDF / Apuntes T07'),
  ('aef-t08', 'uned-aef', 'B2', 'Bloque 2 · Flujos, Auditoría y Técnicas', '#0d9488', 'Medio', 8, 'T08', 'Técnicas de Análisis (Vertical y Horizontal)', 'Porcentajes verticales, números índices y tasas de variación', 'Pendiente', false, '2027-02-15', '2027-02-28', 'https://drive.google.com/drive/search?q=AEF%20Tema%2008', 'PDF / Apuntes T08'),
  ('aef-t09', 'uned-aef', 'B3', 'Bloque 3 · Liquidez, Solvencia y Rentabilidad', '#059669', 'Alto', 9, 'T09', 'Análisis de Liquidez y Fondo de Maniobra', 'Fondo de Maniobra, Capital Corriente Necesario, Liquidez y Acid Test', 'Pendiente', false, '2027-03-01', '2027-03-14', 'https://drive.google.com/drive/search?q=AEF%20Tema%2009', 'PDF / Apuntes T09'),
  ('aef-t10', 'uned-aef', 'B3', 'Bloque 3 · Liquidez, Solvencia y Rentabilidad', '#059669', 'Alto', 10, 'T10', 'Período Medio de Maduración (PMM) y Rotaciones', 'Rotaciones almacén, fabricación, venta, cobro y pago; PMMe y PMMf', 'Pendiente', false, '2027-03-15', '2027-03-21', 'https://drive.google.com/drive/search?q=AEF%20Tema%2010', 'PDF / Apuntes T10'),
  ('aef-t11', 'uned-aef', 'B3', 'Bloque 3 · Liquidez, Solvencia y Rentabilidad', '#059669', 'Alto', 11, 'T11', 'Solvencia a Largo Plazo y Apalancamiento (GAF)', 'Ratios de garantía, firmeza, endeudamiento y apalancamiento financiero', 'Pendiente', false, '2027-03-22', '2027-03-28', 'https://drive.google.com/drive/search?q=AEF%20Tema%2011', 'PDF / Apuntes T11'),
  ('aef-t12', 'uned-aef', 'B3', 'Bloque 3 · Liquidez, Solvencia y Rentabilidad', '#059669', 'Muy alto', 12, 'T12', 'Rentabilidad, Du Pont, Punto Muerto y Ratios Bursátiles', 'ROA, ROE, descomposición Du Pont, umbral de rentabilidad, BPA y PER', 'Pendiente', false, '2027-03-29', '2027-04-11', 'https://drive.google.com/drive/search?q=AEF%20Tema%2012', 'PDF / Apuntes T12')
on conflict (id) do nothing;

-- Temas MB-820 (actualización oficial 20/11/2026: 6 bloques, 13 temas)
insert into public.estudios_temas
  (id, curso_id, bloque_codigo, bloque_nombre, bloque_color, peso_examen, orden, codigo, titulo, subtitulo, estado, tiene_epub, fecha_inicio, fecha_fin, recurso_url, recurso_label)
values
  ('mb820-t01', 'mb-820', 'B1', '1. Design Business Central solutions', '#eab308', '5–10%', 1, 'T01', 'Arquitectura BC, SaaS vs On-Prem, Apps y Marketplace', 'Ciclo de vida, Base vs System App, tipos de apps (connect/add-on/library/dependency)', 'En curso', true, '2027-01-04', '2027-01-17', 'https://learn.microsoft.com/en-us/training/paths/develop-solutions-business-central/', 'Microsoft Learn · B1'),
  ('mb820-t02', 'mb-820', 'B2', '2. Install, develop, and deploy', '#ec4899', '10–15%', 2, 'T02', 'Entornos, Namespaces, Workspaces y Debug (Snapshot/Attach)', 'app.json, dependencias cross-app, code analysis, multilenguaje y despliegue', 'En curso', true, '2027-01-18', '2027-01-31', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-get-started', 'Microsoft Learn · B2'),
  ('mb820-t03', 'mb-820', 'B3', '3. Develop objects by using AL', '#3b82f6', '30–35%', 3, 'T03', 'Tables, Pages, Enums, Role Centers y Control Add-ins', 'Extensiones de tablas y páginas, claves, FlowFields, acciones y layouts', 'Pendiente', false, '2027-02-01', '2027-02-10', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-tables-overview', 'Microsoft Learn · Tables/Pages'),
  ('mb820-t04', 'mb-820', 'B3', '3. Develop objects by using AL', '#3b82f6', '30–35%', 4, 'T04', 'Codeunits, Eventos, Interfaces, Install/Upgrade y Scheduled Tasks', 'Publisher/Subscriber, interfaces AL, upgrade codeunits y tareas programadas', 'Pendiente', false, '2027-02-11', '2027-02-21', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-codeunit-object', 'Microsoft Learn · Codeunits'),
  ('mb820-t05', 'mb-820', 'B3', '3. Develop objects by using AL', '#3b82f6', '30–35%', 5, 'T05', 'Reports, Report Extensions y Queries (sin XMLports)', 'Layouts, document/processing-only reports, request page, joins y Query → Report', 'Pendiente', false, '2027-02-22', '2027-03-03', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-reports', 'Microsoft Learn · Reports/Queries'),
  ('mb820-t06', 'mb-820', 'B3', '3. Develop objects by using AL', '#3b82f6', '30–35%', 6, 'T06', 'Permission Sets, Entitlements e Inherent Permissions', 'Crear/extender permisos, override entitlements y troubleshooting', 'Pendiente', false, '2027-03-04', '2027-03-14', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-permissionset-object', 'Microsoft Learn · Permisos'),
  ('mb820-t07', 'mb-820', 'B4', '4. Develop user experiences & logic (AL)', '#22c55e', '15–20%', 7, 'T07', 'UI, Onboarding (Assisted Setup) y Estándares/Patrones', 'Profiles, views, user assistance model, data process, document y master data patterns', 'Pendiente', false, '2027-03-15', '2027-03-24', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-designing-ui', 'Microsoft Learn · UI & Patrones'),
  ('mb820-t08', 'mb-820', 'B4', '4. Develop user experiences & logic (AL)', '#22c55e', '15–20%', 8, 'T08', 'Programación AL, Datos, Archivos, Errores y Access Modifiers', 'Procedimientos, tipos, manipulación de datos, manejo de errores y access modifiers', 'Pendiente', false, '2027-03-25', '2027-04-04', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-programming-in-al', 'Microsoft Learn · AL Logic'),
  ('mb820-t09', 'mb-820', 'B5', '5. Test and monitor AL code', '#a855f7', '10–15%', 9, 'T09', 'Test Toolkit, Pruebas Semiautomatizadas y Test Codeunits', 'Instalar y ejecutar Test Toolkit, escribir test codeunits y procedures (prioridad alta)', 'Pendiente', false, '2027-04-05', '2027-04-14', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-testing-application', 'Microsoft Learn · Testing'),
  ('mb820-t10', 'mb-820', 'B5', '5. Test and monitor AL code', '#a855f7', '10–15%', 10, 'T10', 'Telemetría, Application Insights (KQL) y Custom Events', 'Configurar, monitorizar y analizar telemetría + crear custom telemetry events', 'Pendiente', false, '2027-04-15', '2027-04-25', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/telemetry-overview', 'Microsoft Learn · Telemetría'),
  ('mb820-t11', 'mb-820', 'B6', '6. Integrate BC with other applications', '#f97316', '15–20%', 11, 'T11', 'Servicios REST Externos (HTTP Classes y JSON)', 'HttpClient/HttpRequestMessage, GET/POST a REST externos, crear y parsear JSON', 'Pendiente', false, '2027-04-26', '2027-05-02', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-restapi-overview', 'Microsoft Learn · REST/JSON'),
  ('mb820-t12', 'mb-820', 'B6', '6. Integrate BC with other applications', '#f97316', '15–20%', 12, 'T12', 'APIs en AL, OData Actions, Read Scale-Out e Isolated Storage', 'Desarrollar API pages, bound/unbound actions, rendimiento y datos sensibles', 'Pendiente', false, '2027-05-03', '2027-05-09', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/api-overview', 'Microsoft Learn · APIs'),
  ('mb820-t13', 'mb-820', 'B6', '6. Integrate BC with other applications', '#f97316', '15–20%', 13, 'T13', 'NUEVO · Copilot y Agentes en AL', 'Build Copilot capability, Copilot user experiences y Create agents en Business Central', 'Pendiente', false, '2027-05-10', '2027-05-16', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/ai/ai-overview', 'Microsoft Learn · Copilot & Agents')
on conflict (id) do nothing;

-- Sesiones de calendario UNED AEF (L=0, X=2, V=4, S=5)
insert into public.estudios_sesiones
  (id, curso_id, fecha_inicio, fecha_fin, bloque_codigo, color, etiqueta, titulo, detalle, fase, dias_semana, tema_ids, recurso_url, recurso_label, orden)
values
  ('aef-s01', 'uned-aef', '2026-12-14', '2026-12-20', 'B1', '#16a34a', 'AEF T02', 'T02 · Principios Contables y Valoración', 'Cerrar T02 con preguntas oficiales UNED en modo socrático + repaso exprés T01.', 'Bloque 1', '{0,2,4,5}', '{aef-t02}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2002', 'Temario T02 (Drive)', 1),
  ('aef-s02', 'uned-aef', '2026-12-21', '2027-01-03', 'B1', '#16a34a', 'AEF T03', 'T03 · El Balance de Situación (Navidad)', '2 semanas holgadas: masas patrimoniales, autocartera, provisiones + 4 exámenes temáticos.', 'Bloque 1', '{0,2,4,5}', '{aef-t03}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2003', 'Temario T03 (Drive)', 2),
  ('aef-s03', 'uned-aef', '2027-01-04', '2027-01-17', 'B1', '#16a34a', 'AEF T04', 'T04 · Cuenta de P&G y ECPN', 'Cascada de márgenes, existencias, subvenciones, EIGR/ETCPN + cierre Bloque 1.', 'Bloque 1', '{0,2,4,5}', '{aef-t04}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2004', 'Temario T04 (Drive)', 3),
  ('aef-s04', 'uned-aef', '2027-01-18', '2027-01-24', 'B2', '#0d9488', 'AEF T05', 'T05 · Estado de Flujos (Método Directo)', 'Actividades explotación, inversión y financiación + exámenes temáticos 1 y 2.', 'Bloque 2', '{0,2,4,5}', '{aef-t05}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2005', 'Temario T05 (Drive)', 4),
  ('aef-s05', 'uned-aef', '2027-01-25', '2027-02-07', 'B2', '#0d9488', 'AEF T06', 'T06 · Estado de Flujos (Método Indirecto)', 'Conciliación resultado antes de impuestos y Regla del Espejo (+ / -).', 'Bloque 2', '{0,2,4,5}', '{aef-t06}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2006', 'Temario T06 (Drive)', 5),
  ('aef-s06', 'uned-aef', '2027-02-08', '2027-02-14', 'B2', '#0d9488', 'AEF T07', 'T07 · Memoria e Informe de Auditoría', 'Contenido de la Memoria y las 4 opiniones de auditoría + examen temático.', 'Bloque 2', '{0,2,4,5}', '{aef-t07}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2007', 'Temario T07 (Drive)', 6),
  ('aef-s07', 'uned-aef', '2027-02-15', '2027-02-28', 'B2', '#0d9488', 'AEF T08', 'T08 · Análisis Vertical y Horizontal', 'Porcentajes verticales, números índices, tasas de variación + cierre Bloque 2.', 'Bloque 2', '{0,2,4,5}', '{aef-t08}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2008', 'Temario T08 (Drive)', 7),
  ('aef-s08', 'uned-aef', '2027-03-01', '2027-03-14', 'B3', '#059669', 'AEF T09', 'T09 · Liquidez y Fondo de Maniobra', 'FM, Capital Corriente Necesario, Liquidez general, Acid Test y Disponibilidad.', 'Bloque 3', '{0,2,4,5}', '{aef-t09}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2009', 'Temario T09 (Drive)', 8),
  ('aef-s09', 'uned-aef', '2027-03-15', '2027-03-21', 'B3', '#059669', 'AEF T10', 'T10 · PMM y Rotaciones', 'Rotaciones almacén/fabricación/venta/cobro/pago; PMMe y PMMf.', 'Bloque 3', '{0,2,4,5}', '{aef-t10}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2010', 'Temario T10 (Drive)', 9),
  ('aef-s10', 'uned-aef', '2027-03-22', '2027-03-28', 'B3', '#059669', 'AEF T11', 'T11 · Solvencia y Apalancamiento (GAF)', 'Ratios de garantía, firmeza, endeudamiento y GAF.', 'Bloque 3', '{0,2,4,5}', '{aef-t11}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2011', 'Temario T11 (Drive)', 10),
  ('aef-s11', 'uned-aef', '2027-03-29', '2027-04-11', 'B3', '#059669', 'AEF T12', 'T12 · Rentabilidad, Du Pont y Punto Muerto', 'ROA, ROE, Du Pont, umbral de rentabilidad, BPA, PER + cierre de los 12 temas.', 'Bloque 3', '{0,2,4,5}', '{aef-t12}', 'https://drive.google.com/drive/search?q=AEF%20Tema%2012', 'Temario T12 (Drive)', 11),
  ('aef-s12', 'uned-aef', '2027-04-12', '2027-04-25', 'COL', '#65a30d', 'AEF Colchón', 'Consolidación y Colchón Anti-Imprevistos', 'Absorber retrasos + repaso integral en Bigme, Sticky Notes y trampas UNED.', 'Consolidación', '{0,2,4,5}', '{}', 'https://drive.google.com/drive/search?q=AEF%20UNED', 'Carpeta AEF (Drive)', 12),
  ('aef-s13', 'uned-aef', '2027-04-26', '2027-05-27', 'EX', '#dc2626', 'AEF Simulacros', 'Simulacros Oficiales UNED + Examen (~27 May)', '8 exámenes completos cronometrados (2/sem) + repaso ligero de fórmulas 24–26 May.', 'Simulacros', '{0,1,2,3,4,5}', '{}', 'https://drive.google.com/drive/search?q=AEF%20Examenes', 'Exámenes UNED (Drive)', 13)
on conflict (id) do nothing;

-- Sesiones de calendario MB-820 (M=1, J=3 en Fase 1; L..V=0..4 en Fase 2)
insert into public.estudios_sesiones
  (id, curso_id, fecha_inicio, fecha_fin, bloque_codigo, color, etiqueta, titulo, detalle, fase, dias_semana, tema_ids, recurso_url, recurso_label, orden)
values
  ('mb-s01', 'mb-820', '2027-01-04', '2027-01-17', 'B1', '#eab308', 'MB B1', 'B1 · Design BC Solutions (5–10%)', 'T01 · Arquitectura BC, SaaS vs On-Prem, Base vs System App y Microsoft Marketplace (EPUB Semana 01).', 'Fase 1 · Ligera', '{1,3}', '{mb820-t01}', 'https://learn.microsoft.com/en-us/training/paths/develop-solutions-business-central/', 'Microsoft Learn · B1', 1),
  ('mb-s02', 'mb-820', '2027-01-18', '2027-01-31', 'B2', '#ec4899', 'MB B2', 'B2 · Install, Develop & Deploy (10–15%)', 'T02 · Entornos, workspaces, namespaces, cross-app dependencies y debug attach/snapshot (EPUB Semana 02).', 'Fase 1 · Ligera', '{1,3}', '{mb820-t02}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-get-started', 'Microsoft Learn · B2', 2),
  ('mb-s03', 'mb-820', '2027-02-01', '2027-02-21', 'B3', '#3b82f6', 'MB B3a', 'B3a · Tables, Pages, Control Add-ins y Codeunits', 'T03–T04 · Tables/Pages/Enums/Role Centers/Control Add-ins + Codeunits, Eventos, Interfaces y Scheduled Tasks.', 'Fase 1 · Ligera', '{1,3}', '{mb820-t03,mb820-t04}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-tables-overview', 'Microsoft Learn · AL Objects', 3),
  ('mb-s04', 'mb-820', '2027-02-22', '2027-03-14', 'B3', '#3b82f6', 'MB B3b', 'B3b · Reports, Queries (sin XMLports) y Permisos', 'T05–T06 · Reports, Report Extensions, Queries (Query→Report) + Permission Sets, Entitlements e Inherent Permissions.', 'Fase 1 · Ligera', '{1,3}', '{mb820-t05,mb820-t06}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-reports', 'Microsoft Learn · Reports/Permisos', 4),
  ('mb-s05', 'mb-820', '2027-03-15', '2027-04-04', 'B4', '#22c55e', 'MB B4', 'B4 · UI/Onboarding, Patrones y Lógica AL (15–20%)', 'T07–T08 · Profiles, Views, Assisted Setup, patrones de documentos/datos maestros y programación AL + access modifiers.', 'Fase 1 · Ligera', '{1,3}', '{mb820-t07,mb820-t08}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-programming-in-al', 'Microsoft Learn · AL Logic', 5),
  ('mb-s06', 'mb-820', '2027-04-05', '2027-04-25', 'B5', '#a855f7', 'MB B5', 'B5 · Test Toolkit y Telemetría (10–15% · Prioridad)', 'T09–T10 · Test Toolkit, Test Codeunits + configurar/analizar telemetría (KQL) y custom telemetry events.', 'Fase 1 · Ligera', '{1,3}', '{mb820-t09,mb820-t10}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-testing-application', 'Microsoft Learn · Testing & Telemetry', 6),
  ('mb-s07', 'mb-820', '2027-04-26', '2027-05-16', 'B6', '#f97316', 'MB B6 AI', 'B6 · REST, APIs y Copilot/Agentes en AL (15–20% ↑)', 'T11–T13 · HTTP/JSON, API Pages, OData actions, Read Scale-Out, Isolated Storage + Copilot capability, UX y Agentes en AL.', 'Fase 1 · Ligera', '{1,3}', '{mb820-t11,mb820-t12,mb820-t13}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/ai/ai-overview', 'Microsoft Learn · APIs & Copilot', 7),
  ('mb-s08', 'mb-820', '2027-05-17', '2027-05-27', 'EX', '#94a3b8', 'Pausa AEF', 'Pausa MB-820 · Recta Final UNED AEF', 'Prioridad 100 % al examen de UNED AEF (~27 mayo).', 'Pausa AEF', '{}', '{}', 'https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/mb-820', 'Guía Oficial MB-820', 8),
  ('mb-s09', 'mb-820', '2027-05-28', '2027-06-13', 'B5', '#a855f7', 'Sprint B5+B6', 'Fase 2 Intensiva · Labs Test, Telemetría, APIs y Copilot', 'Laboratorios prácticos en Sandbox: Test Toolkit, KQL/Telemetría, APIs y Copilot/Agentes en AL.', 'Fase 2 · Intensiva', '{0,1,2,3,4}', '{mb820-t09,mb820-t10,mb820-t11,mb820-t12,mb820-t13}', 'https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/ai/ai-overview', 'Microsoft Learn · Labs B5/B6', 9),
  ('mb-s10', 'mb-820', '2027-06-14', '2027-06-27', 'B3', '#3b82f6', 'Sprint B3+B4', 'Fase 2 Intensiva · Casos Prácticos AL Objects y Patrones', 'Repaso intensivo de AL Objects, permisos, patrones y puntos débiles detectados.', 'Fase 2 · Intensiva', '{0,1,2,3,4}', '{mb820-t03,mb820-t04,mb820-t05,mb820-t06,mb820-t07,mb820-t08}', 'https://learn.microsoft.com/en-us/credentials/certifications/exams/mb-820/', 'Microsoft Learn · MB-820', 10),
  ('mb-s11', 'mb-820', '2027-06-28', '2027-07-18', 'EX', '#dc2626', 'MB Simulacros', 'Simulacros Oficiales (AI Skills Navigator) y Examen', 'Simulacros completos (meta ≥ 80 %) y reserva del examen oficial MB-820.', 'Simulacros', '{0,1,2,3,4}', '{}', 'https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/mb-820', 'Practice Assessment · Learn', 11)
on conflict (id) do nothing;

-- Simulacros iniciales (solo si no existen todavía para ese curso)
insert into public.estudios_simulacros (curso_id, fecha, nombre, puntuacion, escala_max, notas)
select 'uned-aef', '2026-09-26', 'T01: Marco Conceptual y Fuentes (10 Preguntas Oficiales UNED)', 7.33, 10, '8 aciertos, 2 fallos (Oportunidad y Criterios de Reconocimiento).'
where not exists (select 1 from public.estudios_simulacros where curso_id = 'uned-aef' and fecha = '2026-09-26');

insert into public.estudios_simulacros (curso_id, fecha, nombre, puntuacion, escala_max, notas)
select 'mb-820', '2026-11-01', 'Evaluación de práctica oficial Microsoft (Diagnóstico 21/50)', 42, 100, 'B1 20%, B2 29%, B3 61%, B4 33%, B5 0%, B6 67%.'
where not exists (select 1 from public.estudios_simulacros where curso_id = 'mb-820' and fecha = '2026-11-01');
