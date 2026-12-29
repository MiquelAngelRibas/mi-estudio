// Mi Estudio v2 — Planificador Cloud + Banco Oficial UNED AEF (290 preguntas) + Materiales NotebookLM

const CFG = window.ESTUDIO_CONFIG || {};
const SB_URL = (CFG.SUPABASE_URL || "").replace(/\/$/, "");
const SB_KEY = CFG.SUPABASE_ANON_KEY || "";
const BIBLIOTECA_URL = (CFG.BIBLIOTECA_URL || "https://miquelangelribas.github.io/mi-biblioteca/").replace(/\/?$/, "/");

const LOCAL_KEY = "mi_estudio_local_v2";
const MODE_KEY = "mi_estudio_mode_v1";
const STATUS_OPTIONS = ["Pendiente", "En curso", "Leído en Bigme", "Dominado"];
const AEF_THEME_NAMES = {
  1: "T01 · Marco Conceptual",
  2: "T02 · Principios Contables y Valoración",
  3: "T03 · Balance de Situación",
  4: "T04 · P&G y ECPN",
  5: "T05 · EFE Método Directo",
  6: "T06 · EFE Método Indirecto",
  7: "T07 · Memoria y Auditoría",
  8: "T08 · Análisis Vertical y Horizontal",
  9: "T09 · Liquidez y Fondo de Maniobra",
  10: "T10 · PMM y Rotaciones",
  11: "T11 · Solvencia y Apalancamiento (GAF)",
  12: "T12 · Rentabilidad, Du Pont y Punto Muerto"
};

let cloudMode = false;
let v2CloudReady = false;
let v3CloudReady = false;
let data = {
  cursos: [],
  temas: [],
  sesiones: [],
  simulacros: [],
  dias_log: [],
  preguntas_estado: {}, // { [hash]: { pregunta_hash, tema, estado, opcion_elegida, nota_friccion, respuesta_correcta, explicacion } }
  recursos: [],
  intentos_examen: []
};

let aefBank = [];
let aefFiltered = [];
let aefIndex = 0;
let aefSelectedTheme = "2"; // Tema 02 activo por defecto
let currentAttemptAnswers = {}; // { [hash]: 'A'|'B'|'C'|'D' }
let activeReviewAttemptId = null;
let matTypeFilter = "all";

let activeCourseId = "all";
let activeTab = "calendar";

const now = new Date();
let calYear = now.getFullYear();
let calMonth = now.getMonth();
let selectedIso = toIso(now);

function toIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatLongDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

function formatShortDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
}

function daysBetween(isoA, isoB) {
  return Math.round((new Date(isoB + "T00:00:00") - new Date(isoA + "T00:00:00")) / 86400000);
}

function hexToSoftBg(hex, alpha = 0.16) {
  const h = (hex || "#0071e3").replace("#", "");
  if (h.length !== 6) return `rgba(0,113,227,${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
}

// ============================================================================
// MODO VISUAL (Claro / Oscuro / Bigme E-Ink)
// ============================================================================
function setMode(mode) {
  const valid = ["light", "dark", "eink"].includes(mode) ? mode : "light";
  document.documentElement.setAttribute("data-mode", valid);
  localStorage.setItem(MODE_KEY, valid);
  document.getElementById("mLight")?.classList.toggle("active", valid === "light");
  document.getElementById("mDark")?.classList.toggle("active", valid === "dark");
  document.getElementById("mEink")?.classList.toggle("active", valid === "eink");
}

function initMode() {
  const saved = localStorage.getItem(MODE_KEY);
  if (saved) return setMode(saved);
  setMode(/bigme|boox|eink/i.test(navigator.userAgent || "") ? "eink" : "light");
}

// ============================================================================
// SUPABASE CLIENT + LOCAL CACHE
// ============================================================================
function sbHeaders(extra = {}) {
  return {
    apikey: SB_KEY,
    Authorization: `Bearer ${SB_KEY}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SB_URL}${path}`, {
    ...options,
    headers: sbHeaders(options.headers || {})
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  if (!res.ok) {
    const msg = (json && (json.message || json.error || json.hint)) || text || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json;
}

function saveLocalCache() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); } catch (_) {}
}

function loadLocalOrSeed() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.cursos) && parsed.cursos.length) {
        data = {
          cursos: parsed.cursos || [],
          temas: parsed.temas || [],
          sesiones: parsed.sesiones || [],
          simulacros: parsed.simulacros || [],
          dias_log: parsed.dias_log || [],
          preguntas_estado: parsed.preguntas_estado || {},
          recursos: parsed.recursos || [],
          intentos_examen: parsed.intentos_examen || []
        };
        return;
      }
    }
  } catch (_) {}
  const seed = JSON.parse(JSON.stringify(window.ESTUDIO_SEED));
  data = {
    ...seed,
    preguntas_estado: {},
    recursos: defaultRecursos(),
    intentos_examen: []
  };
}

function defaultRecursos() {
  return [
    {
      id: -1,
      curso_id: "uned-aef",
      tema_codigo: "General",
      tipo: "pdf",
      titulo: "Carpeta Bigme eReader (EPUBs y PDFs A5 Anotables)",
      url: "https://drive.google.com/drive/folders/1CDJT7zm7yt3F7S_JbsaQ49BCEM7jDglX",
      notas: "EPUBs y PDFs anotables de UNED AEF en Google Drive.",
      orden: 1
    },
    {
      id: -2,
      curso_id: "uned-aef",
      tema_codigo: "General",
      tipo: "enlace",
      titulo: "Cuaderno NotebookLM · Análisis de Estados Financieros",
      url: "https://notebooklm.google.com/notebook/899c250f-5373-4464-ae39-c4b3f90e6c82",
      notas: "Audios, infografías y consultas sobre el manual UNED.",
      orden: 2
    },
    {
      id: -3,
      curso_id: "mb-820",
      tema_codigo: "General",
      tipo: "enlace",
      titulo: "Cuaderno NotebookLM · MB-820 Business Central",
      url: "https://notebooklm.google.com/notebook/6c44f813-232b-4ea5-94f0-aae14ad5d6d8",
      notas: "Resúmenes de audio y guías de estudio MB-820.",
      orden: 3
    }
  ];
}

async function loadData() {
  const statusEl = document.getElementById("syncStatus");
  const banner = document.getElementById("syncBanner");
  const bannerText = document.getElementById("syncBannerText");

  try {
    const [cursos, temas, sesiones, simulacros, dias_log] = await Promise.all([
      sbFetch("/rest/v1/estudios_cursos?select=*&order=orden.asc,nombre.asc"),
      sbFetch("/rest/v1/estudios_temas?select=*&order=curso_id.asc,orden.asc"),
      sbFetch("/rest/v1/estudios_sesiones?select=*&order=curso_id.asc,orden.asc,fecha_inicio.asc"),
      sbFetch("/rest/v1/estudios_simulacros?select=*&order=fecha.desc,id.desc"),
      sbFetch("/rest/v1/estudios_dias_log?select=*&order=fecha.desc")
    ]);
    cloudMode = true;
    data.cursos = cursos?.length ? cursos : JSON.parse(JSON.stringify(window.ESTUDIO_SEED.cursos));
    data.temas = temas?.length ? temas : JSON.parse(JSON.stringify(window.ESTUDIO_SEED.temas));
    data.sesiones = sesiones?.length ? sesiones : JSON.parse(JSON.stringify(window.ESTUDIO_SEED.sesiones));
    data.simulacros = simulacros || [];
    data.dias_log = dias_log || [];

    // Intentar cargar tablas v2 (exámenes y materiales)
    try {
      const [qRows, rRows] = await Promise.all([
        sbFetch("/rest/v1/estudios_preguntas_estado?select=*&limit=2000"),
        sbFetch("/rest/v1/estudios_recursos?select=*&order=orden.asc,id.desc&limit=500")
      ]);
      v2CloudReady = true;
      data.preguntas_estado = {};
      for (const row of (qRows || [])) data.preguntas_estado[row.pregunta_hash] = row;
      data.recursos = rRows?.length ? rRows : defaultRecursos();

      // Intentar cargar tabla v3 (intentos de examen y evolución)
      try {
        const iRows = await sbFetch("/rest/v1/estudios_intentos_examen?select=*&order=fecha.desc,id.desc&limit=200");
        v3CloudReady = true;
        data.intentos_examen = iRows || [];
        banner.classList.add("hidden");
        statusEl.textContent = `Sincronizado en Supabase · ${data.cursos.length} cursos`;
      } catch (_) {
        v3CloudReady = false;
        loadV3LocalOnly();
        bannerText.innerHTML = `<strong>Actualización v3 pendiente en Supabase:</strong> ejecuta <code>supabase-upgrade-v3.sql</code> una sola vez para guardar tus intentos de examen, evolución y claves editables en la nube.`;
        banner.classList.remove("hidden");
        statusEl.textContent = `Supabase v2 activo · ${data.cursos.length} cursos`;
      }
    } catch (_) {
      v2CloudReady = false;
      v3CloudReady = false;
      loadV2LocalOnly();
      bannerText.innerHTML = `<strong>Actualización v2/v3 pendiente en Supabase:</strong> ejecuta <code>supabase-upgrade-v2.sql</code> y <code>supabase-upgrade-v3.sql</code> para sincronizar exámenes, evolución y materiales.`;
      banner.classList.remove("hidden");
      statusEl.textContent = `Supabase v1 activo · ${data.cursos.length} cursos`;
    }
    saveLocalCache();
  } catch (_) {
    cloudMode = false;
    v2CloudReady = false;
    loadLocalOrSeed();
    bannerText.innerHTML = `<strong>Modo local temporal:</strong> ejecuta <code>supabase-schema.sql</code> y <code>supabase-upgrade-v2.sql</code> en tu Supabase para sincronizar en la nube.`;
    banner.classList.remove("hidden");
    statusEl.textContent = "Modo local (pendiente SQL en Supabase)";
  }

  renderAll();
  loadAefBank();
}

function loadV2LocalOnly() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data.preguntas_estado = parsed.preguntas_estado || {};
      data.recursos = parsed.recursos?.length ? parsed.recursos : defaultRecursos();
      data.intentos_examen = parsed.intentos_examen || [];
      return;
    }
  } catch (_) {}
  data.preguntas_estado = {};
  data.recursos = defaultRecursos();
  data.intentos_examen = [];
}

function loadV3LocalOnly() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data.intentos_examen = parsed.intentos_examen || [];
      return;
    }
  } catch (_) {}
  data.intentos_examen = [];
}

function reloadFromCloud() {
  document.getElementById("syncStatus").textContent = "Reconectando con Supabase...";
  loadData();
}

async function loadAefBank() {
  const area = document.getElementById("aefQuestionArea");
  try {
    const res = await fetch("./data/aef-banco.json?v=20261227b");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    aefBank = Array.isArray(json.questions) ? json.questions : [];
    buildAefThemeSelect();
    applyAefFilters();
  } catch (err) {
    if (area) {
      area.innerHTML = `
        <div class="question-card" style="text-align:center;">
          <strong>Banco oficial pendiente de sincronizar</strong>
          <p style="font-size:13px;color:var(--text-muted);margin-top:6px;">
            Ejecuta <code>publish.ps1</code> en tu Mini PC para copiar automáticamente <code>banco_preguntas_oficiales_aef.json</code> (290 preguntas) a <code>data/aef-banco.json</code>.
          </p>
        </div>
      `;
    }
  }
}

// ============================================================================
// PUENTE "CONTEXTO EN VIVO" CON ANTIGRAVITY (estudios_sesion_activa)
// ============================================================================
async function syncLiveContextToAntigravity(payload, copyText = "") {
  if (v2CloudReady) {
    sbFetch("/rest/v1/estudios_sesion_activa?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        id: "actual",
        curso_id: payload.curso_id || "",
        fecha: payload.fecha || toIso(new Date()),
        tema_codigo: payload.tema_codigo || "",
        pregunta_hash: payload.pregunta_hash || "",
        pregunta_resumen: payload.pregunta_resumen || ""
      })
    }).catch(() => {});
  }
  if (copyText && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(copyText);
      showToast("Contexto fijado para Antigravity y copiado ✓");
      return;
    } catch (_) {}
  }
  if (copyText) showToast("Contexto fijado para Antigravity ✓");
}

// ============================================================================
// INDICADOR: "POR DÓNDE VOY vs. POR DÓNDE DEBERÍA IR"
// ============================================================================
function computePace(course) {
  const today = toIso(new Date());
  const topics = data.temas
    .filter((t) => t.curso_id === course.id)
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));

  const total = topics.length;
  const doneTopics = topics.filter((t) => t.estado === "Dominado" || t.estado === "Leído en Bigme");
  const inProgress = topics.filter((t) => t.estado === "En curso");

  const doneCount = doneTopics.length;
  const actualScore = doneCount + inProgress.length * 0.5;
  const actualPct = total ? Math.min(100, Math.round((actualScore / total) * 100)) : 0;

  const actualTopic = inProgress[inProgress.length - 1] || doneTopics[doneTopics.length - 1] || null;
  const actualLabel = actualTopic ? `${actualTopic.codigo} · ${actualTopic.estado}` : "Sin empezar";
  const actualSub = actualTopic
    ? `${actualTopic.titulo.slice(0, 44)}${actualTopic.titulo.length > 44 ? "…" : ""}`
    : `${doneCount}/${total} temas completados`;

  let expectedCount = 0;
  let expectedLabel = "Plan libre";
  let expectedSub = "";

  if (course.fecha_inicio && today < course.fecha_inicio) {
    const daysToStart = daysBetween(today, course.fecha_inicio);
    expectedLabel = `Arranca el ${formatShortDate(course.fecha_inicio)}`;
    expectedSub = `Faltan ${daysToStart} días para empezar`;
  } else if (total > 0) {
    const dated = topics.filter((t) => t.fecha_inicio && t.fecha_fin);
    const activePlanned = dated.find((t) => today >= t.fecha_inicio && today <= t.fecha_fin);
    const finishedPlanned = dated.filter((t) => today > t.fecha_fin);
    if (activePlanned) {
      expectedCount = finishedPlanned.length + 0.5;
      expectedLabel = `${activePlanned.codigo} (${formatShortDate(activePlanned.fecha_inicio)}–${formatShortDate(activePlanned.fecha_fin)})`;
      expectedSub = `${activePlanned.titulo.slice(0, 44)}${activePlanned.titulo.length > 44 ? "…" : ""}`;
    } else if (finishedPlanned.length > 0) {
      const last = finishedPlanned[finishedPlanned.length - 1];
      expectedCount = finishedPlanned.length;
      expectedLabel = finishedPlanned.length >= total ? "Fase repaso / simulacros" : `Hasta ${last.codigo}`;
      expectedSub = finishedPlanned.length >= total ? "Temario teórico cerrado" : last.titulo;
    } else {
      expectedCount = 0.5;
      expectedLabel = `${topics[0].codigo} · Inicio`;
      expectedSub = topics[0].titulo;
    }
  }

  const expectedPct = total ? Math.min(100, Math.round((expectedCount / total) * 100)) : 0;
  const diff = actualScore - expectedCount;

  let badgeText = "Al día ✓";
  let badgeClass = "ok";
  if (course.fecha_inicio && today < course.fecha_inicio) {
    badgeText = actualScore > 0 ? "Adelantado +" : "Próximamente";
    badgeClass = actualScore > 0 ? "ahead" : "upcoming";
  } else if (diff >= 0.75) {
    badgeText = `Adelantado +${Math.round(diff)} tema${Math.round(diff) === 1 ? "" : "s"}`;
    badgeClass = "ahead";
  } else if (diff <= -0.75) {
    badgeText = `Retraso ${Math.round(diff)} tema${Math.abs(Math.round(diff)) === 1 ? "" : "s"}`;
    badgeClass = "behind";
  }

  const daysToExam = course.fecha_examen ? daysBetween(today, course.fecha_examen) : null;
  return { total, doneCount, actualPct, expectedPct, actualLabel, actualSub, expectedLabel, expectedSub, badgeText, badgeClass, daysToExam };
}

// ============================================================================
// RENDERIZADO PRINCIPAL
// ============================================================================
function getVisibleCourses() {
  const active = data.cursos.filter((c) => c.activo !== false);
  return activeCourseId === "all" ? active : active.filter((c) => c.id === activeCourseId);
}

function renderAll() {
  renderCourseBar();
  renderPaceGrid();
  renderCalendar();
  renderDayCard(selectedIso);
  renderMaterials();
  renderSyllabus();
  renderExams();
  populateSelects();
}

function renderCourseBar() {
  const bar = document.getElementById("courseBar");
  const pills = [
    `<button class="course-pill ${activeCourseId === "all" ? "active" : ""}" onclick="selectCourse('all')">Todos los cursos</button>`
  ];
  for (const c of data.cursos.filter((x) => x.activo !== false)) {
    pills.push(`
      <button class="course-pill ${activeCourseId === c.id ? "active" : ""}" onclick="selectCourse('${escapeHtml(c.id)}')">
        <span class="course-dot" style="background:${escapeHtml(c.color)}"></span>
        <span>${escapeHtml(c.codigo)}</span>
      </button>
    `);
  }
  bar.innerHTML = pills.join("");
}

function selectCourse(courseId) {
  activeCourseId = courseId;
  renderAll();
}

function renderPaceGrid() {
  const grid = document.getElementById("paceGrid");
  grid.innerHTML = getVisibleCourses().map((c) => {
    const p = computePace(c);
    const examText = p.daysToExam !== null
      ? (p.daysToExam >= 0 ? `Examen en ${p.daysToExam} días (${formatShortDate(c.fecha_examen)})` : "Examen pasado")
      : (c.meta_texto || "");
    return `
      <article class="pace-card" style="border-top-color:${escapeHtml(c.color)}">
        <div class="pace-head">
          <div class="pace-title">
            <span class="course-dot" style="background:${escapeHtml(c.color)}"></span>
            <span>${escapeHtml(c.nombre)}</span>
          </div>
          <span class="pace-badge ${p.badgeClass}">${escapeHtml(p.badgeText)}</span>
        </div>
        <div class="pace-compare">
          <div class="pace-box">
            <div class="pace-box-label">Por dónde voy</div>
            <div class="pace-box-val">${escapeHtml(p.actualLabel)}</div>
            <div class="pace-box-sub">${escapeHtml(p.actualSub)}</div>
          </div>
          <div class="pace-box">
            <div class="pace-box-label">Por dónde debería ir</div>
            <div class="pace-box-val">${escapeHtml(p.expectedLabel)}</div>
            <div class="pace-box-sub">${escapeHtml(p.expectedSub)}</div>
          </div>
        </div>
        <div class="dual-bar-wrap" title="Real ${p.actualPct}% vs Planificado ${p.expectedPct}%">
          <div class="dual-bar-fill" style="width:${p.actualPct}%;background:${escapeHtml(c.color)}"></div>
          <div class="dual-bar-target" style="left:${p.expectedPct}%" title="Meta hoy: ${p.expectedPct}%"></div>
        </div>
        <div class="pace-foot">
          <span>${p.doneCount}/${p.total} temas (${p.actualPct}% real · ${p.expectedPct}% plan)</span>
          <span>${escapeHtml(examText)}</span>
        </div>
      </article>
    `;
  }).join("");
}

// ============================================================================
// CALENDARIO Y TARJETA DEL DÍA
// ============================================================================
function getSessionsForDate(iso) {
  const visibleIds = new Set(getVisibleCourses().map((c) => c.id));
  return data.sesiones.filter((s) => visibleIds.has(s.curso_id) && iso >= s.fecha_inicio && iso <= s.fecha_fin);
}

function isDayLogged(iso, courseId) {
  return data.dias_log.some((l) => l.fecha === iso && l.curso_id === courseId && l.completado);
}

function changeMonth(delta) {
  calMonth += delta;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendar();
}

function goToday() {
  const t = new Date();
  calYear = t.getFullYear();
  calMonth = t.getMonth();
  selectedIso = toIso(t);
  renderCalendar();
  renderDayCard(selectedIso);
}

function renderCalendar() {
  const monthNames = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  document.getElementById("calMonthTitle").textContent = `${monthNames[calMonth]} ${calYear}`;

  const first = new Date(calYear, calMonth, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const todayIso = toIso(new Date());

  let html = "";
  for (let i = 0; i < offset; i++) html += `<div class="day-cell empty"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(calMonth + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    const iso = `${calYear}-${mm}-${dd}`;
    const dow = (offset + d - 1) % 7;
    const sessions = getSessionsForDate(iso);
    const anyLogged = sessions.some((s) => isDayLogged(iso, s.curso_id));

    const chips = sessions.slice(0, 3).map((s) => {
      const studyDay = Array.isArray(s.dias_semana) && s.dias_semana.includes(dow);
      const bg = hexToSoftBg(s.color, studyDay ? 0.24 : 0.10);
      return `
        <div class="day-chip ${studyDay ? "study-day" : "passive"}"
             style="background:${bg};border-left-color:${escapeHtml(s.color)};color:var(--text);">
          ${studyDay ? "• " : ""}${escapeHtml(s.etiqueta)}
        </div>
      `;
    }).join("");

    html += `
      <div class="day-cell ${iso === todayIso ? "today" : ""} ${iso === selectedIso ? "selected" : ""}" onclick="selectDay('${iso}')">
        <div class="day-top">
          <span>${d}</span>
          ${anyLogged ? '<span class="day-check" title="Estudiado">✓</span>' : ""}
        </div>
        <div class="day-chips">${chips}</div>
      </div>
    `;
  }
  document.getElementById("calGrid").innerHTML = html;
}

function selectDay(iso) {
  selectedIso = iso;
  renderCalendar();
  renderDayCard(iso);
  if (window.innerWidth <= 960) {
    document.getElementById("dayCardPanel")?.scrollIntoView({
      behavior: document.documentElement.getAttribute("data-mode") === "eink" ? "auto" : "smooth",
      block: "nearest"
    });
  }
}

function openAefExamsForTopic(topicCode) {
  const num = parseInt(String(topicCode || "").replace(/\D+/g, ""), 10);
  if (num >= 1 && num <= 12) {
    aefSelectedTheme = String(num);
    const sel = document.getElementById("aefThemeFilter");
    if (sel) sel.value = aefSelectedTheme;
    applyAefFilters();
  }
  switchTab("aef-exams");
}

function renderDayCard(iso) {
  const panel = document.getElementById("dayCardPanel");
  const [y, m, d] = iso.split("-").map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
  const sessions = getSessionsForDate(iso);

  if (!sessions.length) {
    const fallbackLinks = getVisibleCourses().map((c) => {
      const shelfUrl = c.biblioteca_estanteria
        ? `${BIBLIOTECA_URL}?estanteria=${encodeURIComponent(c.biblioteca_estanteria)}`
        : BIBLIOTECA_URL;
      return `
        <div class="session-card" style="border-left-color:${escapeHtml(c.color)}">
          <div class="session-head">
            <span class="session-course-tag" style="background:${escapeHtml(c.color)}">${escapeHtml(c.codigo)}</span>
            <span class="session-phase">Acceso rápido</span>
          </div>
          <div class="quick-links">
            <a class="qlink primary" href="${escapeHtml(c.temario_url || "#")}" target="_blank" rel="noopener">${escapeHtml(c.temario_label || "Temario")} ↗</a>
            <a class="qlink" href="${escapeHtml(c.notebooklm_url || "#")}" target="_blank" rel="noopener">NotebookLM ↗</a>
            <a class="qlink" href="${escapeHtml(shelfUrl)}" target="_blank" rel="noopener">Biblioteca 3D ↗</a>
            ${c.id === "uned-aef" ? `<button class="qlink green" onclick="switchTab('aef-exams')">Exámenes AEF (290)</button>` : `<button class="qlink" onclick="switchTab('materials')">Materiales</button>`}
          </div>
        </div>
      `;
    }).join("");

    panel.innerHTML = `
      <div class="day-card-date">${escapeHtml(formatLongDate(iso))}</div>
      <div class="day-card-sub">Día libre o sin bloque asignado en el calendario.</div>
      ${fallbackLinks}
    `;
    return;
  }

  const cardsHtml = sessions.map((s) => {
    const course = data.cursos.find((c) => c.id === s.curso_id) || {};
    const isStudyDay = Array.isArray(s.dias_semana) && s.dias_semana.includes(dow);
    const logged = isDayLogged(iso, s.curso_id);

    const temarioUrl = s.recurso_url || course.temario_url || "#";
    const temarioLabel = s.recurso_label || course.temario_label || "Temario";
    const nlmUrl = course.notebooklm_url || "https://notebooklm.google.com/";
    const shelfUrl = course.biblioteca_estanteria
      ? `${BIBLIOTECA_URL}?estanteria=${encodeURIComponent(course.biblioteca_estanteria)}`
      : BIBLIOTECA_URL;

    const linkedTopics = (s.tema_ids || [])
      .map((tid) => data.temas.find((t) => t.id === tid))
      .filter(Boolean);

    const firstTopicCode = linkedTopics[0]?.codigo || "";
    const isAef = s.curso_id === "uned-aef";

    const topicsHtml = linkedTopics.length ? `
      <div class="session-topics">
        ${linkedTopics.map((t) => `
          <div class="mini-topic-row">
            <span><strong>${escapeHtml(t.codigo)}</strong> · ${escapeHtml(t.titulo)}</span>
            <select class="status-select" onchange="updateTopicStatus('${escapeHtml(t.id)}', this.value)">
              ${STATUS_OPTIONS.map((opt) => `<option value="${opt}" ${t.estado === opt ? "selected" : ""}>${opt}</option>`).join("")}
            </select>
          </div>
        `).join("")}
      </div>
    ` : "";

    return `
      <article class="session-card" style="border-left-color:${escapeHtml(s.color || course.color || "#0071e3")}">
        <div class="session-head">
          <span class="session-course-tag" style="background:${escapeHtml(course.color || "#0071e3")}">${escapeHtml(course.codigo || s.curso_id)}</span>
          <span class="session-phase">${escapeHtml(s.fase || "")} · ${isStudyDay ? "Día de estudio" : "Repaso opcional"}</span>
        </div>
        <div class="session-title">${escapeHtml(s.titulo)}</div>
        <div class="session-detail">${escapeHtml(s.detalle)}</div>

        <div class="quick-links">
          <a class="qlink primary" href="${escapeHtml(temarioUrl)}" target="_blank" rel="noopener">${escapeHtml(temarioLabel)} ↗</a>
          <a class="qlink" href="${escapeHtml(nlmUrl)}" target="_blank" rel="noopener">NotebookLM ↗</a>
          <a class="qlink" href="${escapeHtml(shelfUrl)}" target="_blank" rel="noopener">Biblioteca 3D ↗</a>
          ${isAef
            ? `<button class="qlink green" onclick="openAefExamsForTopic('${escapeHtml(firstTopicCode)}')">Exámenes ${escapeHtml(firstTopicCode || "AEF")}</button>`
            : `<button class="qlink" onclick="switchTab('materials')">Materiales</button>`}
        </div>

        ${topicsHtml}

        <div class="checkin-row">
          <span style="font-size:12px;color:var(--text-muted);">${formatShortDate(s.fecha_inicio)} – ${formatShortDate(s.fecha_fin)}</span>
          <button class="btn btn-sm ${logged ? "btn-primary" : ""}" onclick="toggleDayLogged('${iso}', '${escapeHtml(s.curso_id)}')">
            ${logged ? "Estudiado ✓" : "Marcar estudiado"}
          </button>
        </div>
      </article>
    `;
  }).join("");

  panel.innerHTML = `
    <div class="day-card-date">${escapeHtml(formatLongDate(iso))}</div>
    <div class="day-card-sub">${sessions.length} ${sessions.length === 1 ? "bloque activo" : "bloques activos"} en este día</div>
    ${cardsHtml}
  `;
}

// ============================================================================
// MÓDULO EXÁMENES OFICIALES UNED AEF (290 PREGUNTAS 1 A 1)
// ============================================================================
function buildAefThemeSelect() {
  const sel = document.getElementById("aefThemeFilter");
  if (!sel) return;
  const counts = {};
  for (const q of aefBank) counts[q.theme] = (counts[q.theme] || 0) + 1;

  const opts = [`<option value="all">Todos los temas (${aefBank.length} preguntas)</option>`];
  for (let t = 1; t <= 12; t++) {
    const cnt = counts[t] || 0;
    if (cnt > 0) {
      opts.push(`<option value="${t}" ${String(t) === aefSelectedTheme ? "selected" : ""}>${escapeHtml(AEF_THEME_NAMES[t] || `T${t}`)} (${cnt})</option>`);
    }
  }
  sel.innerHTML = opts.join("");
  sel.value = aefSelectedTheme;
}

function onAefFilterChange() {
  aefSelectedTheme = document.getElementById("aefThemeFilter")?.value || "all";
  aefIndex = 0;
  activeReviewAttemptId = null;
  document.getElementById("aefReviewArea")?.classList.add("hidden");
  applyAefFilters();
}

function applyAefFilters() {
  const stateFilter = document.getElementById("aefStateFilter")?.value || "all";
  const batchSize = document.getElementById("aefBatchSize")?.value || "all";
  const query = (document.getElementById("aefSearch")?.value || "").toLowerCase().trim();

  let list = aefBank.filter((q) => {
    if (aefSelectedTheme !== "all" && String(q.theme) !== aefSelectedTheme) return false;
    const st = data.preguntas_estado[q.hash]?.estado || "pendiente";
    if (stateFilter !== "all" && st !== stateFilter) return false;
    if (query) {
      const hay = `${q.statement} ${q.source_exam} ${Object.values(q.options || {}).join(" ")}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (batchSize !== "all") {
    const n = parseInt(batchSize, 10);
    if (!isNaN(n) && n > 0) list = list.slice(0, n);
  }

  aefFiltered = list;
  if (aefIndex >= aefFiltered.length) aefIndex = 0;
  renderAefQuestion();
  renderAefHistory();
}

function updateAttemptProgressBar() {
  const el = document.getElementById("aefAttemptProgress");
  if (!el) return;
  const answered = aefFiltered.filter((q) => !!currentAttemptAnswers[q.hash]).length;
  el.textContent = `Intento actual: ${answered} / ${aefFiltered.length} contestadas`;
}

function startNewAefAttempt() {
  currentAttemptAnswers = {};
  activeReviewAttemptId = null;
  aefIndex = 0;
  document.getElementById("aefReviewArea")?.classList.add("hidden");
  renderAefQuestion();
  showToast("Nuevo intento listo (respuestas limpiadas) ✓");
}

function renderAefQuestion() {
  const statsBar = document.getElementById("aefStatsBar");
  const area = document.getElementById("aefQuestionArea");
  if (!area) return;

  updateAttemptProgressBar();

  const scope = aefSelectedTheme === "all"
    ? aefBank
    : aefBank.filter((q) => String(q.theme) === aefSelectedTheme);
  const domCount = scope.filter((q) => data.preguntas_estado[q.hash]?.estado === "dominada").length;
  const dudaCount = scope.filter((q) => data.preguntas_estado[q.hash]?.estado === "duda").length;
  const keyedCount = scope.filter((q) => !!data.preguntas_estado[q.hash]?.respuesta_correcta).length;

  if (statsBar) {
    statsBar.innerHTML = `
      <span class="qstat">Tanda: ${aefFiltered.length} / ${scope.length}</span>
      <span class="qstat ok">Dominadas: ${domCount}</span>
      <span class="qstat warn">Dudas: ${dudaCount}</span>
      <span class="qstat">Con clave: ${keyedCount}/${scope.length}</span>
    `;
  }

  if (!aefFiltered.length) {
    area.innerHTML = `<div class="question-card" style="text-align:center;color:var(--text-muted);">No hay preguntas que coincidan con este filtro.</div>`;
    return;
  }

  const q = aefFiltered[aefIndex];
  const saved = data.preguntas_estado[q.hash] || { estado: "pendiente", opcion_elegida: "", nota_friccion: "", respuesta_correcta: "" };
  const chosen = currentAttemptAnswers[q.hash] || "";
  const opts = q.options || {};

  syncLiveContextToAntigravity({
    curso_id: "uned-aef",
    tema_codigo: `T${String(q.theme).padStart(2, "0")}`,
    pregunta_hash: q.hash,
    pregunta_resumen: `[${q.source_exam} · P${q.original_q_num}] Elegida: ${chosen || "blanco"} | Clave: ${saved.respuesta_correcta || "sin clave"} | ${q.statement.slice(0, 120)}`
  });

  area.innerHTML = `
    <article class="question-card">
      <div class="question-meta">
        <span>Pregunta <strong>${aefIndex + 1} de ${aefFiltered.length}</strong> · ${escapeHtml(AEF_THEME_NAMES[q.theme] || `Tema ${q.theme}`)}</span>
        <span>${escapeHtml(q.source_exam)} · P${escapeHtml(q.original_q_num)}</span>
      </div>

      <div class="question-statement">${escapeHtml(q.statement)}</div>

      <div class="options-list">
        ${["A", "B", "C", "D"].filter((k) => opts[k]).map((k) => `
          <button class="opt-btn ${chosen === k ? "selected" : ""}" onclick="selectAefOption('${escapeHtml(q.hash)}', ${q.theme}, '${k}')">
            <span class="opt-letter">${k}</span>
            <span>${escapeHtml(opts[k])}</span>
          </button>
        `).join("")}
      </div>

      <div class="question-actions">
        <div class="question-nav">
          <button class="btn btn-sm" onclick="moveAefQuestion(-1)" ${aefIndex === 0 ? "disabled" : ""}>‹ Anterior</button>
          <button class="btn btn-sm" onclick="moveAefQuestion(1)" ${aefIndex >= aefFiltered.length - 1 ? "disabled" : ""}>Siguiente ›</button>
          ${chosen ? `<button class="btn btn-sm" onclick="selectAefOption('${escapeHtml(q.hash)}', ${q.theme}, '${chosen}')">Dejar en blanco</button>` : ""}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <label style="font-size:12px;font-weight:750;color:var(--text-muted);">Clave:</label>
          <select class="status-select" title="Respuesta correcta oficial (editable en cualquier momento)"
                  onchange="updateCorrectKey('${escapeHtml(q.hash)}', ${q.theme}, this.value)">
            <option value="" ${!saved.respuesta_correcta ? "selected" : ""}>Sin clave</option>
            ${["A", "B", "C", "D"].map((k) => `<option value="${k}" ${saved.respuesta_correcta === k ? "selected" : ""}>Correcta: ${k}</option>`).join("")}
          </select>
          <button class="btn btn-sm ${saved.estado === "dominada" ? "btn-green" : ""}" onclick="setAefQuestionState('${escapeHtml(q.hash)}', ${q.theme}, '${saved.estado === "dominada" ? "pendiente" : "dominada"}')">
            ${saved.estado === "dominada" ? "Dominada ✓" : "Dominada"}
          </button>
          <button class="btn btn-sm ${saved.estado === "duda" ? "btn-amber" : ""}" onclick="setAefQuestionState('${escapeHtml(q.hash)}', ${q.theme}, '${saved.estado === "duda" ? "pendiente" : "duda"}')">
            ${saved.estado === "duda" ? "En Dudas !" : "Duda"}
          </button>
          <button class="btn btn-sm btn-violet" onclick="sendCurrentQuestionToAntigravity()">
            Ver con Antigravity
          </button>
        </div>
      </div>

      <div class="friction-box">
        <label class="lbl" for="aefFrictionNote">Sticky Note / Fricción personal (se guarda al salir del campo)</label>
        <input class="field-in" style="width:100%;" id="aefFrictionNote"
               value="${escapeHtml(saved.nota_friccion || "")}"
               placeholder="Ej: Ojo con el criterio de devengo / trampa del enunciado..."
               onchange="saveAefFrictionNote('${escapeHtml(q.hash)}', ${q.theme}, this.value)" />
      </div>
    </article>
  `;
}

function moveAefQuestion(delta) {
  const next = aefIndex + delta;
  if (next < 0 || next >= aefFiltered.length) return;
  aefIndex = next;
  renderAefQuestion();
}

async function upsertAefQuestionState(hash, tema, patch) {
  const cur = data.preguntas_estado[hash] || {
    pregunta_hash: hash,
    curso_id: "uned-aef",
    tema,
    estado: "pendiente",
    opcion_elegida: "",
    nota_friccion: "",
    respuesta_correcta: "",
    explicacion: ""
  };
  const updated = { ...cur, ...patch, tema };
  data.preguntas_estado[hash] = updated;
  saveLocalCache();

  if (v2CloudReady) {
    const body = v3CloudReady ? updated : {
      pregunta_hash: updated.pregunta_hash,
      curso_id: updated.curso_id,
      tema: updated.tema,
      estado: updated.estado,
      opcion_elegida: updated.opcion_elegida,
      nota_friccion: updated.nota_friccion
    };
    sbFetch("/rest/v1/estudios_preguntas_estado?on_conflict=pregunta_hash", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(body)
    }).catch(console.error);
  }
}

function selectAefOption(hash, tema, letter) {
  if (currentAttemptAnswers[hash] === letter) {
    delete currentAttemptAnswers[hash];
    upsertAefQuestionState(hash, tema, { opcion_elegida: "" });
  } else {
    currentAttemptAnswers[hash] = letter;
    upsertAefQuestionState(hash, tema, { opcion_elegida: letter });
  }
  renderAefQuestion();
}

function setAefQuestionState(hash, tema, estado) {
  upsertAefQuestionState(hash, tema, { estado });
  renderAefQuestion();
}

function saveAefFrictionNote(hash, tema, nota) {
  upsertAefQuestionState(hash, tema, { nota_friccion: nota.trim() });
  showToast("Fricción guardada ✓");
}

function scoreRespuestas(respuestas) {
  let aciertos = 0, fallos = 0, en_blanco = 0, sin_clave = 0;
  const updated = respuestas.map((r) => {
    const key = data.preguntas_estado[r.hash]?.respuesta_correcta || r.correcta || "";
    let resultado = "blank";
    if (!r.elegida) {
      en_blanco++;
      resultado = "blank";
    } else if (!key) {
      sin_clave++;
      resultado = "pending";
    } else if (r.elegida === key) {
      aciertos++;
      resultado = "ok";
    } else {
      fallos++;
      resultado = "fail";
    }
    return { ...r, correcta: key, resultado };
  });

  // Fórmula oficial UNED (4 opciones: fallo resta 1/3) sobre preguntas evaluables (total - sin_clave)
  const evaluables = updated.length - sin_clave;
  let nota_10 = null;
  if (evaluables > 0 && (aciertos + fallos) > 0) {
    nota_10 = Math.max(0, Math.round(((aciertos - fallos / 3) / evaluables) * 1000) / 100);
  } else if (evaluables > 0 && sin_clave === 0) {
    nota_10 = 0;
  }

  return { updated, aciertos, fallos, en_blanco, sin_clave, nota_10 };
}

async function updateCorrectKey(hash, tema, newKey, attemptId = null) {
  await upsertAefQuestionState(hash, tema, { respuesta_correcta: newKey });
  showToast(newKey ? `Clave oficial actualizada a ${newKey} ✓` : "Clave oficial borrada");

  // Si hay un intento abierto (o se pasó attemptId), recalcular su nota al instante
  const targetId = attemptId || activeReviewAttemptId;
  if (targetId) {
    const att = data.intentos_examen.find((a) => String(a.id) === String(targetId));
    if (att) {
      const calc = scoreRespuestas(att.respuestas || []);
      Object.assign(att, {
        respuestas: calc.updated,
        aciertos: calc.aciertos,
        fallos: calc.fallos,
        en_blanco: calc.en_blanco,
        sin_clave: calc.sin_clave,
        nota_10: calc.nota_10
      });
      saveLocalCache();
      renderAefReview(att.id);
      renderAefHistory();

      if (v3CloudReady && att.id > 0) {
        sbFetch(`/rest/v1/estudios_intentos_examen?id=eq.${att.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            respuestas: att.respuestas,
            aciertos: att.aciertos,
            fallos: att.fallos,
            en_blanco: att.en_blanco,
            sin_clave: att.sin_clave,
            nota_10: att.nota_10
          })
        }).catch(console.error);
      }
    }
  }
  renderAefQuestion();
}

async function evaluateAndSaveAefAttempt() {
  if (!aefFiltered.length) return;
  const temaNum = aefSelectedTheme === "all" ? 0 : parseInt(aefSelectedTheme, 10);
  const existingForTema = data.intentos_examen.filter((a) => Number(a.tema) === temaNum).length;

  const rawRespuestas = aefFiltered.map((q, idx) => ({
    idx: idx + 1,
    hash: q.hash,
    tema: q.theme,
    num: q.original_q_num,
    source_exam: q.source_exam,
    statement: q.statement,
    elegida: currentAttemptAnswers[q.hash] || "",
    correcta: data.preguntas_estado[q.hash]?.respuesta_correcta || ""
  }));

  const calc = scoreRespuestas(rawRespuestas);
  const themeLabel = temaNum ? `T${String(temaNum).padStart(2, "0")}` : "Global";
  const row = {
    curso_id: "uned-aef",
    tema: temaNum,
    titulo: `${themeLabel} · Intento #${existingForTema + 1} (${aefFiltered.length} preg.)`,
    fecha: new Date().toISOString(),
    total_preguntas: aefFiltered.length,
    aciertos: calc.aciertos,
    fallos: calc.fallos,
    en_blanco: calc.en_blanco,
    sin_clave: calc.sin_clave,
    nota_10: calc.nota_10,
    respuestas: calc.updated,
    notas: ""
  };

  let savedRow = { id: Date.now(), ...row };
  if (v3CloudReady) {
    try {
      const inserted = await sbFetch("/rest/v1/estudios_intentos_examen", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row)
      });
      if (Array.isArray(inserted) && inserted[0]) savedRow = inserted[0];
    } catch (err) {
      console.error("Error guardando intento:", err);
    }
  }

  data.intentos_examen.unshift(savedRow);
  saveLocalCache();
  activeReviewAttemptId = savedRow.id;
  renderAefReview(savedRow.id);
  renderAefHistory();
  showToast("Intento evaluado y guardado ✓");
}

function renderAefReview(attemptId) {
  const box = document.getElementById("aefReviewArea");
  if (!box) return;
  const att = data.intentos_examen.find((a) => String(a.id) === String(attemptId));
  if (!att) {
    box.classList.add("hidden");
    return;
  }

  activeReviewAttemptId = att.id;
  const gradeText = att.nota_10 !== null && att.nota_10 !== undefined
    ? `${Number(att.nota_10).toFixed(2)} / 10`
    : "Pendiente de claves";
  const isPass = att.nota_10 !== null && Number(att.nota_10) >= 5;
  const dtStr = new Date(att.fecha).toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

  const rowsHtml = (att.respuestas || []).map((r) => {
    const stMap = {
      ok: "✓ Acierto",
      fail: "✗ Fallo (-0,33)",
      blank: "— En blanco",
      pending: "? Sin clave todavía"
    };
    return `
      <div class="review-row ${r.resultado}">
        <div class="review-row-head">
          <span>#${r.idx} · ${escapeHtml(r.source_exam)} (P${escapeHtml(r.num)})</span>
          <span>${stMap[r.resultado] || r.resultado}</span>
        </div>
        <div class="review-row-stmt">${escapeHtml(r.statement)}</div>
        <div class="review-key-bar">
          <span>Tu respuesta: <strong>${r.elegida || "En blanco"}</strong> · Clave oficial: <strong>${r.correcta || "Sin asignar"}</strong></span>
          <div style="display:flex;align-items:center;gap:6px;">
            <label style="font-weight:700;">Corregir clave:</label>
            <select class="status-select" onchange="updateCorrectKey('${escapeHtml(r.hash)}', ${r.tema || att.tema || 0}, this.value, '${att.id}')">
              <option value="" ${!r.correcta ? "selected" : ""}>Sin clave</option>
              ${["A", "B", "C", "D"].map((k) => `<option value="${k}" ${r.correcta === k ? "selected" : ""}>${k}</option>`).join("")}
            </select>
          </div>
        </div>
      </div>
    `;
  }).join("");

  box.innerHTML = `
    <div class="review-card">
      <div class="review-score-hero">
        <div>
          <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:var(--text-muted);">${escapeHtml(att.titulo)} · ${escapeHtml(dtStr)}</div>
          <div class="review-big-grade" style="color:${att.nota_10 === null ? "var(--text)" : (isPass ? "var(--green)" : "var(--red)")};">${escapeHtml(gradeText)}</div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">
            ✓ ${att.aciertos} aciertos · ✗ ${att.fallos} fallos · — ${att.en_blanco} en blanco · ? ${att.sin_clave} sin clave
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button class="btn btn-sm btn-violet" onclick="shareAttemptWithAntigravity('${att.id}')">Compartir con Antigravity</button>
          <button class="btn btn-sm" onclick="closeAefReview()">Cerrar revisión</button>
        </div>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
        Si al revisarlo con Antigravity cambias cualquier <strong>Clave oficial</strong>, la nota de este intento se recalcula y guarda al instante.
      </div>
      ${rowsHtml}
    </div>
  `;
  box.classList.remove("hidden");
  box.scrollIntoView({ behavior: document.documentElement.getAttribute("data-mode") === "eink" ? "auto" : "smooth", block: "start" });
}

function closeAefReview() {
  activeReviewAttemptId = null;
  document.getElementById("aefReviewArea")?.classList.add("hidden");
}

function renderAefHistory() {
  const area = document.getElementById("aefHistoryArea");
  if (!area) return;
  const temaNum = aefSelectedTheme === "all" ? null : parseInt(aefSelectedTheme, 10);
  const items = (data.intentos_examen || []).filter((a) => temaNum === null || Number(a.tema) === temaNum);

  if (!items.length) {
    area.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted);">Aún no hay intentos guardados para este tema. Contesta preguntas y pulsa <strong>Evaluar y guardar intento</strong> para registrar tu evolución.</div>`;
    return;
  }

  area.innerHTML = `
    <div class="panel-head" style="margin-bottom:10px;">
      <span class="panel-title">Evolución de intentos (${items.length}) · Clic para revisar o corregir claves</span>
    </div>
    ${items.map((a) => {
      const dt = new Date(a.fecha).toLocaleDateString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
      const hasGrade = a.nota_10 !== null && a.nota_10 !== undefined;
      const gradeLabel = hasGrade ? `${Number(a.nota_10).toFixed(2)} / 10` : `${a.sin_clave} sin clave`;
      const cls = hasGrade ? (Number(a.nota_10) >= 5 ? "pass" : "fail") : "";
      return `
        <div class="history-row" onclick="renderAefReview('${a.id}')">
          <div>
            <strong>${escapeHtml(a.titulo)}</strong>
            <span style="font-size:12px;color:var(--text-muted);margin-left:8px;">${escapeHtml(dt)}</span>
            <div style="font-size:12px;color:var(--text-muted);">✓ ${a.aciertos} · ✗ ${a.fallos} · — ${a.en_blanco} · ? ${a.sin_clave}</div>
          </div>
          <span class="grade-chip ${cls}">${escapeHtml(gradeLabel)}</span>
        </div>
      `;
    }).join("")}
  `;
}

function shareAttemptWithAntigravity(attemptId) {
  const att = data.intentos_examen.find((a) => String(a.id) === String(attemptId));
  if (!att) return;
  const lines = [
    `Revisión de intento UNED AEF (${att.titulo})`,
    `Nota actual: ${att.nota_10 !== null ? Number(att.nota_10).toFixed(2) + "/10" : "Sin claves aún"} | Aciertos: ${att.aciertos} | Fallos: ${att.fallos} | Blanco: ${att.en_blanco} | Sin clave: ${att.sin_clave}`,
    ""
  ];
  for (const r of (att.respuestas || [])) {
    if (!r.elegida && r.resultado === "blank") continue;
    lines.push(`- P${r.idx} [${r.source_exam} P${r.num}] Elegida: ${r.elegida} | Clave: ${r.correcta || "?"} | Estado: ${r.resultado} | ${r.statement.slice(0, 110)}...`);
  }
  const text = lines.join("\n");
  syncLiveContextToAntigravity({
    curso_id: "uned-aef",
    tema_codigo: att.tema ? `T${String(att.tema).padStart(2, "0")}` : "Global",
    pregunta_hash: `intento-${att.id}`,
    pregunta_resumen: text.slice(0, 1500)
  }, text);
}

function sendCurrentQuestionToAntigravity() {
  const q = aefFiltered[aefIndex];
  if (!q) return;
  const saved = data.preguntas_estado[q.hash] || {};
  const chosen = currentAttemptAnswers[q.hash] || saved.opcion_elegida || "ninguna todavía";
  const prompt = `Vamos a resolver en modo socrático (uned-aef-tutor) esta pregunta oficial de UNED AEF que tengo abierta en mi-estudio:\n- Tema: T${String(q.theme).padStart(2, "0")}\n- Examen: ${q.source_exam} (P${q.original_q_num})\n- Mi opción marcada: ${chosen}\n- Clave actual: ${saved.respuesta_correcta || "sin asignar"}\n- Enunciado: ${q.statement}`;
  syncLiveContextToAntigravity({
    curso_id: "uned-aef",
    tema_codigo: `T${String(q.theme).padStart(2, "0")}`,
    pregunta_hash: q.hash,
    pregunta_resumen: `[${q.source_exam} · P${q.original_q_num}] Elegida: ${chosen} | ${q.statement.slice(0, 140)}`
  }, prompt);
}

// ============================================================================
// MÓDULO MATERIALES NOTEBOOKLM (AUDIOS, INFOGRAFÍAS, GRÁFICOS, PDFs)
// ============================================================================
function extractDriveId(url) {
  const m = String(url || "").match(/\/file\/d\/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? (m[1] || m[2]) : null;
}

function setMatType(type) {
  matTypeFilter = type;
  document.querySelectorAll("[data-mtype]").forEach((b) => b.classList.toggle("active", b.dataset.mtype === type));
  renderMaterials();
}

function renderMaterials() {
  const grid = document.getElementById("materialsGrid");
  if (!grid) return;

  const visibleIds = new Set(getVisibleCourses().map((c) => c.id));
  const list = (data.recursos || []).filter((r) => {
    if (!visibleIds.has(r.curso_id)) return false;
    if (matTypeFilter !== "all" && r.tipo !== matTypeFilter) return false;
    return true;
  });

  if (!list.length) {
    grid.innerHTML = `<div class="mat-card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">
      No hay materiales todavía en este filtro. Pulsa <strong>+ Añadir material</strong> para enlazar audios, infografías, gráficos o PDFs descargados de NotebookLM en tu Google Drive.
    </div>`;
    return;
  }

  const typeLabels = { audio: "Audio", infografia: "Infografía", grafico: "Gráfico", pdf: "PDF / EPUB", enlace: "Enlace" };

  grid.innerHTML = list.map((r) => {
    const c = data.cursos.find((x) => x.id === r.curso_id) || {};
    const driveId = extractDriveId(r.url);
    let previewHtml = "";

    if (r.tipo === "audio") {
      if (/\.(m4a|mp3|wav|ogg)(\?|$)/i.test(r.url)) {
        previewHtml = `<div class="mat-preview"><audio controls preload="none" src="${escapeHtml(r.url)}"></audio></div>`;
      } else if (driveId) {
        previewHtml = `<div class="mat-preview"><iframe src="https://drive.google.com/file/d/${driveId}/preview" style="width:100%;height:68px;border:0;border-radius:8px;" allow="autoplay"></iframe></div>`;
      }
    } else if (r.tipo === "infografia" || r.tipo === "grafico") {
      const imgUrl = driveId
        ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`
        : (/\.(png|jpg|jpeg|webp|gif|svg)(\?|$)/i.test(r.url) ? r.url : "");
      if (imgUrl) {
        previewHtml = `<div class="mat-preview"><a href="${escapeHtml(r.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(r.titulo)}" loading="lazy" /></a></div>`;
      }
    }

    return `
      <article class="mat-card">
        <div class="mat-head">
          <span class="session-course-tag" style="background:${escapeHtml(c.color || "#0071e3")}">${escapeHtml(c.codigo || r.curso_id)} · ${escapeHtml(r.tema_codigo || "General")}</span>
          <span class="mat-type">${escapeHtml(typeLabels[r.tipo] || r.tipo)}</span>
        </div>
        <div class="mat-title">${escapeHtml(r.titulo)}</div>
        ${r.notas ? `<div class="mat-notes">${escapeHtml(r.notas)}</div>` : ""}
        ${previewHtml}
        <div class="mat-foot">
          <a class="btn btn-sm btn-primary" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Abrir / Descargar ↗</a>
          ${r.id > 0 ? `<button class="btn btn-sm" onclick="deleteMaterial(${r.id})">Borrar</button>` : ""}
        </div>
      </article>
    `;
  }).join("");
}

function openMaterialModal() {
  populateSelects();
  if (activeCourseId !== "all") document.getElementById("mCourse").value = activeCourseId;
  document.getElementById("materialModal").classList.remove("hidden");
}
function closeMaterialModal() {
  document.getElementById("materialModal").classList.add("hidden");
}

async function saveMaterialForm(ev) {
  ev.preventDefault();
  const row = {
    curso_id: document.getElementById("mCourse").value,
    tipo: document.getElementById("mType").value,
    tema_codigo: document.getElementById("mTema").value.trim() || "General",
    orden: parseInt(document.getElementById("mOrder").value, 10) || 1,
    titulo: document.getElementById("mTitle").value.trim(),
    url: document.getElementById("mUrl").value.trim(),
    notas: document.getElementById("mNotes").value.trim()
  };
  if (!row.titulo || !row.url) return;

  if (v2CloudReady) {
    try {
      const inserted = await sbFetch("/rest/v1/estudios_recursos", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row)
      });
      if (Array.isArray(inserted) && inserted[0]) data.recursos.unshift(inserted[0]);
      else data.recursos.unshift({ id: Date.now(), ...row });
    } catch (_) {
      data.recursos.unshift({ id: Date.now(), ...row });
    }
  } else {
    data.recursos.unshift({ id: Date.now(), ...row });
  }

  saveLocalCache();
  closeMaterialModal();
  document.getElementById("mTitle").value = "";
  document.getElementById("mUrl").value = "";
  document.getElementById("mNotes").value = "";
  renderMaterials();
  showToast("Material añadido ✓");
}

async function deleteMaterial(id) {
  if (!confirm("¿Borrar este material?")) return;
  data.recursos = data.recursos.filter((r) => r.id !== id);
  saveLocalCache();
  renderMaterials();
  if (v2CloudReady && id > 0) {
    sbFetch(`/rest/v1/estudios_recursos?id=eq.${id}`, { method: "DELETE" }).catch(console.error);
  }
}

// ============================================================================
// TEMARIO Y BLOQUES
// ============================================================================
function renderSyllabus() {
  const container = document.getElementById("syllabusList");
  let html = "";

  for (const c of getVisibleCourses()) {
    const topics = data.temas
      .filter((t) => t.curso_id === c.id)
      .sort((a, b) => (a.orden || 0) - (b.orden || 0));

    if (!topics.length) {
      html += `<div class="block-card"><div class="block-head"><div class="block-name">${escapeHtml(c.nombre)} · Sin temas aún</div></div></div>`;
      continue;
    }

    const blocksMap = new Map();
    for (const t of topics) {
      const key = `${t.bloque_codigo || "G"}::${t.bloque_nombre || "General"}`;
      if (!blocksMap.has(key)) {
        blocksMap.set(key, { name: t.bloque_nombre || "General", color: t.bloque_color || c.color, weight: t.peso_examen || "", items: [] });
      }
      blocksMap.get(key).items.push(t);
    }

    html += `<h3 style="margin:12px 0 8px;font-size:15px;display:flex;align-items:center;gap:8px;">
      <span class="course-dot" style="background:${escapeHtml(c.color)}"></span>
      ${escapeHtml(c.nombre)}
    </h3>`;

    for (const [, blk] of blocksMap) {
      const done = blk.items.filter((t) => t.estado === "Dominado" || t.estado === "Leído en Bigme").length;
      html += `
        <div class="block-card">
          <div class="block-head">
            <div class="block-title-wrap">
              <span class="block-bar" style="background:${escapeHtml(blk.color)}"></span>
              <div>
                <div class="block-name">${escapeHtml(blk.name)}</div>
                <div class="block-meta">${blk.weight ? `Peso: ${escapeHtml(blk.weight)} · ` : ""}${done}/${blk.items.length} avanzados</div>
              </div>
            </div>
          </div>
          <div class="topics-list">
            ${blk.items.map((t) => `
              <div class="topic-row">
                <div class="topic-main">
                  <div class="topic-title">${escapeHtml(t.codigo)} · ${escapeHtml(t.titulo)}</div>
                  ${t.subtitulo ? `<div class="topic-sub">${escapeHtml(t.subtitulo)}</div>` : ""}
                  <div class="topic-dates">
                    ${t.fecha_inicio && t.fecha_fin ? `Plan: ${formatShortDate(t.fecha_inicio)} – ${formatShortDate(t.fecha_fin)}` : ""}
                    ${t.recurso_url ? ` · <a href="${escapeHtml(t.recurso_url)}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700;">${escapeHtml(t.recurso_label || "Abrir temario")} ↗</a>` : ""}
                  </div>
                </div>
                <div class="topic-actions">
                  ${c.id === "uned-aef" ? `<button class="btn btn-sm btn-green" onclick="openAefExamsForTopic('${escapeHtml(t.codigo)}')">Exámenes</button>` : ""}
                  <button class="pill-epub ${t.tiene_epub ? "has" : ""}" onclick="toggleEpub('${escapeHtml(t.id)}')">
                    ${t.tiene_epub ? "EPUB ✓" : "Sin EPUB"}
                  </button>
                  <select class="status-select" onchange="updateTopicStatus('${escapeHtml(t.id)}', this.value)">
                    ${STATUS_OPTIONS.map((opt) => `<option value="${opt}" ${t.estado === opt ? "selected" : ""}>${opt}</option>`).join("")}
                  </select>
                  <button class="btn btn-sm" onclick="openTopicModal('${escapeHtml(t.id)}')">Editar</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }
  }

  container.innerHTML = html;
}

// ============================================================================
// SIMULACROS Y TESTS
// ============================================================================
function renderExams() {
  const list = document.getElementById("examsList");
  const visibleIds = new Set(getVisibleCourses().map((c) => c.id));
  const items = data.simulacros
    .filter((e) => visibleIds.has(e.curso_id))
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));

  if (!items.length) {
    list.innerHTML = `<div style="font-size:13px;color:var(--text-muted);padding:10px 0;">Todavía no hay simulacros registrados para este filtro.</div>`;
    return;
  }

  list.innerHTML = items.map((e) => {
    const c = data.cursos.find((x) => x.id === e.curso_id) || {};
    const max = Number(e.escala_max || c.escala_examen || 100);
    const val = Number(e.puntuacion || 0);
    const passThreshold = Number(c.nota_aprobado || (max === 10 ? 5 : 80));
    const scoreStr = max === 100 ? `${val}%` : `${val} / ${max}`;
    return `
      <div class="exam-row">
        <div>
          <span class="session-course-tag" style="background:${escapeHtml(c.color || "#0071e3")};margin-right:6px;">${escapeHtml(c.codigo || e.curso_id)}</span>
          <strong>${escapeHtml(e.nombre)}</strong>
          <span style="color:var(--text-muted);font-size:12px;margin-left:6px;">${escapeHtml(e.fecha)}</span>
          ${e.notas ? `<div style="font-size:12px;color:var(--text-muted);margin-top:3px;">${escapeHtml(e.notas)}</div>` : ""}
        </div>
        <span class="score-pill ${val >= passThreshold ? "pass" : ""}">${escapeHtml(scoreStr)}</span>
      </div>
    `;
  }).join("");
}

function populateSelects() {
  const opts = data.cursos.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.codigo)} · ${escapeHtml(c.nombre)}</option>`).join("");
  ["exCourse", "tCourse", "mCourse"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
  const exDate = document.getElementById("exDate");
  if (exDate && !exDate.value) exDate.value = toIso(new Date());
}

// ============================================================================
// MUTACIONES BÁSICAS (Temas, Días, Simulacros, Cursos)
// ============================================================================
async function updateTopicStatus(topicId, newStatus) {
  const t = data.temas.find((x) => x.id === topicId);
  if (!t) return;
  t.estado = newStatus;
  saveLocalCache();
  renderPaceGrid();
  renderDayCard(selectedIso);
  renderSyllabus();
  if (cloudMode) {
    sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(topicId)}`, {
      method: "PATCH",
      body: JSON.stringify({ estado: newStatus })
    }).catch(console.error);
  }
}

async function toggleEpub(topicId) {
  const t = data.temas.find((x) => x.id === topicId);
  if (!t) return;
  t.tiene_epub = !t.tiene_epub;
  saveLocalCache();
  renderSyllabus();
  if (cloudMode) {
    sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(topicId)}`, {
      method: "PATCH",
      body: JSON.stringify({ tiene_epub: t.tiene_epub })
    }).catch(console.error);
  }
}

async function toggleDayLogged(iso, courseId) {
  const idx = data.dias_log.findIndex((l) => l.fecha === iso && l.curso_id === courseId);
  const newVal = idx >= 0 ? !data.dias_log[idx].completado : true;
  if (idx >= 0) data.dias_log[idx].completado = newVal;
  else data.dias_log.push({ fecha: iso, curso_id: courseId, completado: true, minutos: 60, nota: "" });

  saveLocalCache();
  renderCalendar();
  renderDayCard(iso);

  if (cloudMode) {
    sbFetch("/rest/v1/estudios_dias_log?on_conflict=fecha,curso_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ fecha: iso, curso_id: courseId, completado: newVal, minutos: 60 })
    }).catch(console.error);
  }
}

async function addExam(ev) {
  ev.preventDefault();
  const curso_id = document.getElementById("exCourse").value;
  const fecha = document.getElementById("exDate").value;
  const nombre = document.getElementById("exName").value.trim();
  const puntuacion = parseFloat(document.getElementById("exScore").value);
  if (!curso_id || !fecha || !nombre || isNaN(puntuacion)) return;

  const c = data.cursos.find((x) => x.id === curso_id) || {};
  const row = { curso_id, fecha, nombre, puntuacion, escala_max: Number(c.escala_examen || 100), notas: "" };

  if (cloudMode) {
    try {
      const inserted = await sbFetch("/rest/v1/estudios_simulacros", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row)
      });
      data.simulacros.unshift(Array.isArray(inserted) && inserted[0] ? inserted[0] : { id: Date.now(), ...row });
    } catch (_) {
      data.simulacros.unshift({ id: Date.now(), ...row });
    }
  } else {
    data.simulacros.unshift({ id: Date.now(), ...row });
  }

  saveLocalCache();
  document.getElementById("exName").value = "";
  document.getElementById("exScore").value = "";
  renderExams();
  showToast("Simulacro guardado ✓");
}

function openCourseModal() {
  document.getElementById("cStart").value = toIso(new Date());
  document.getElementById("courseModal").classList.remove("hidden");
}
function closeCourseModal() { document.getElementById("courseModal").classList.add("hidden"); }

async function saveNewCourse(ev) {
  ev.preventDefault();
  const codigo = document.getElementById("cCode").value.trim();
  const nombre = document.getElementById("cName").value.trim();
  const color = document.getElementById("cColor").value || "#7c3aed";
  const fecha_inicio = document.getElementById("cStart").value || toIso(new Date());
  const fecha_examen = document.getElementById("cExam").value || null;
  const temario_url = document.getElementById("cTemario").value.trim();
  const notebooklm_url = document.getElementById("cNlm").value.trim();
  const biblioteca_estanteria = document.getElementById("cShelf").value.trim() || codigo;
  const slug = codigo.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `curso-${Date.now()}`;

  const course = {
    id: slug, codigo, nombre, descripcion: "", color, fecha_inicio, fecha_examen,
    meta_texto: "", escala_examen: 100, nota_aprobado: 70, notebooklm_url,
    biblioteca_estanteria, temario_url, temario_label: "Temario", activo: true, orden: data.cursos.length + 1
  };
  data.cursos.push(course);
  saveLocalCache();
  closeCourseModal();
  activeCourseId = course.id;
  renderAll();
  if (cloudMode) {
    sbFetch("/rest/v1/estudios_cursos", { method: "POST", body: JSON.stringify(course) }).catch(console.error);
  }
}

function openTopicModal(topicId = null) {
  populateSelects();
  const titleEl = document.getElementById("topicModalTitle");
  if (topicId) {
    const t = data.temas.find((x) => x.id === topicId);
    if (!t) return;
    titleEl.textContent = `Editar ${t.codigo}`;
    document.getElementById("tId").value = t.id;
    document.getElementById("tCourse").value = t.curso_id;
    document.getElementById("tCode").value = t.codigo;
    document.getElementById("tTitle").value = t.titulo;
    document.getElementById("tBlock").value = t.bloque_nombre || "";
    document.getElementById("tStart").value = t.fecha_inicio || "";
    document.getElementById("tEnd").value = t.fecha_fin || "";
    document.getElementById("tUrl").value = t.recurso_url || "";
    document.getElementById("tNotes").value = t.notas || "";
  } else {
    titleEl.textContent = "Añadir nuevo tema";
    document.getElementById("tId").value = "";
    if (activeCourseId !== "all") document.getElementById("tCourse").value = activeCourseId;
    ["tCode", "tTitle", "tStart", "tEnd", "tUrl", "tNotes"].forEach((id) => (document.getElementById(id).value = ""));
    document.getElementById("tBlock").value = "Bloque 1";
  }
  document.getElementById("topicModal").classList.remove("hidden");
}
function closeTopicModal() { document.getElementById("topicModal").classList.add("hidden"); }

async function saveTopicForm(ev) {
  ev.preventDefault();
  const existingId = document.getElementById("tId").value.trim();
  const curso_id = document.getElementById("tCourse").value;
  const codigo = document.getElementById("tCode").value.trim();
  const titulo = document.getElementById("tTitle").value.trim();
  const bloque_nombre = document.getElementById("tBlock").value.trim() || "General";
  const fecha_inicio = document.getElementById("tStart").value || null;
  const fecha_fin = document.getElementById("tEnd").value || null;
  const recurso_url = document.getElementById("tUrl").value.trim();
  const notas = document.getElementById("tNotes").value.trim();

  if (existingId) {
    const t = data.temas.find((x) => x.id === existingId);
    if (t) {
      Object.assign(t, { curso_id, codigo, titulo, bloque_nombre, fecha_inicio, fecha_fin, recurso_url, notas });
      if (cloudMode) {
        sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(existingId)}`, {
          method: "PATCH",
          body: JSON.stringify({ curso_id, codigo, titulo, bloque_nombre, fecha_inicio, fecha_fin, recurso_url, notas })
        }).catch(console.error);
      }
    }
  } else {
    const course = data.cursos.find((c) => c.id === curso_id) || {};
    const count = data.temas.filter((t) => t.curso_id === curso_id).length;
    const newTopic = {
      id: `${curso_id}-${codigo.toLowerCase().replace(/[^a-z0-9]+/g, "")}-${Date.now().toString().slice(-4)}`,
      curso_id, bloque_codigo: "B" + (count + 1), bloque_nombre, bloque_color: course.color || "#0071e3",
      peso_examen: "", orden: count + 1, codigo, titulo, subtitulo: "", estado: "Pendiente",
      tiene_epub: false, fecha_inicio, fecha_fin, recurso_url, recurso_label: "Temario", notas
    };
    data.temas.push(newTopic);
    if (cloudMode) {
      sbFetch("/rest/v1/estudios_temas", { method: "POST", body: JSON.stringify(newTopic) }).catch(console.error);
    }
  }

  saveLocalCache();
  closeTopicModal();
  renderAll();
}

// ============================================================================
// PESTAÑAS Y ARRANQUE
// ============================================================================
function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${tab}`)?.classList.remove("hidden");
  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

initMode();
loadData();
