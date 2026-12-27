// Mi Estudio — Planificador Cloud (Supabase + GitHub Pages + Modo Android / Bigme E-Ink)

const CFG = window.ESTUDIO_CONFIG || {};
const SB_URL = (CFG.SUPABASE_URL || "").replace(/\/$/, "");
const SB_KEY = CFG.SUPABASE_ANON_KEY || "";
const BIBLIOTECA_URL = (CFG.BIBLIOTECA_URL || "https://miquelangelribas.github.io/mi-biblioteca/").replace(/\/?$/, "/");

const LOCAL_KEY = "mi_estudio_local_v1";
const MODE_KEY = "mi_estudio_mode_v1";
const STATUS_OPTIONS = ["Pendiente", "En curso", "Leído en Bigme", "Dominado"];

let cloudMode = false;
let data = { cursos: [], temas: [], sesiones: [], simulacros: [], dias_log: [] };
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
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function formatShortDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
}

function daysBetween(isoA, isoB) {
  const a = new Date(isoA + "T00:00:00");
  const b = new Date(isoB + "T00:00:00");
  return Math.round((b - a) / 86400000);
}

function hexToSoftBg(hex, alpha = 0.16) {
  const h = (hex || "#0071e3").replace("#", "");
  if (h.length !== 6) return `rgba(0,113,227,${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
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
  if (saved) {
    setMode(saved);
    return;
  }
  const ua = navigator.userAgent || "";
  if (/bigme|boox|eink/i.test(ua)) setMode("eink");
  else setMode("light");
}

// ============================================================================
// SUPABASE CLIENT + LOCAL FALLBACK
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
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  } catch (_) {}
}

function loadLocalOrSeed() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.cursos) && parsed.cursos.length) {
        data = parsed;
        return;
      }
    }
  } catch (_) {}
  data = JSON.parse(JSON.stringify(window.ESTUDIO_SEED));
}

async function loadData() {
  const statusEl = document.getElementById("syncStatus");
  const banner = document.getElementById("syncBanner");
  try {
    const [cursos, temas, sesiones, simulacros, dias_log] = await Promise.all([
      sbFetch("/rest/v1/estudios_cursos?select=*&order=orden.asc,nombre.asc"),
      sbFetch("/rest/v1/estudios_temas?select=*&order=curso_id.asc,orden.asc"),
      sbFetch("/rest/v1/estudios_sesiones?select=*&order=curso_id.asc,orden.asc,fecha_inicio.asc"),
      sbFetch("/rest/v1/estudios_simulacros?select=*&order=fecha.desc,id.desc"),
      sbFetch("/rest/v1/estudios_dias_log?select=*&order=fecha.desc")
    ]);
    cloudMode = true;
    data = {
      cursos: cursos || [],
      temas: temas || [],
      sesiones: sesiones || [],
      simulacros: simulacros || [],
      dias_log: dias_log || []
    };
    if (!data.cursos.length) {
      // Si las tablas están vacías, usar semilla en memoria
      data = JSON.parse(JSON.stringify(window.ESTUDIO_SEED));
    }
    saveLocalCache();
    banner.classList.add("hidden");
    statusEl.textContent = `Sincronizado en Supabase · ${data.cursos.length} cursos`;
  } catch (err) {
    cloudMode = false;
    loadLocalOrSeed();
    banner.classList.remove("hidden");
    statusEl.textContent = "Modo local (ejecuta supabase-schema.sql para nube)";
  }
  renderAll();
}

function reloadFromCloud() {
  document.getElementById("syncStatus").textContent = "Reconectando con Supabase...";
  loadData();
}

// ============================================================================
// CÁLCULO: "POR DÓNDE VOY vs. POR DÓNDE DEBERÍA IR"
// ============================================================================
function computePace(course) {
  const today = toIso(new Date());
  const topics = data.temas
    .filter((t) => t.curso_id === course.id)
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));

  const total = topics.length;
  const doneTopics = topics.filter((t) => t.estado === "Dominado" || t.estado === "Leído en Bigme");
  const inProgress = topics.filter((t) => t.estado === "En curso");

  // Por dónde voy (progreso real)
  const doneCount = doneTopics.length;
  const actualScore = doneCount + inProgress.length * 0.5;
  const actualPct = total ? Math.min(100, Math.round((actualScore / total) * 100)) : 0;

  let actualTopic = inProgress[inProgress.length - 1] || doneTopics[doneTopics.length - 1] || null;
  let actualLabel = actualTopic
    ? `${actualTopic.codigo} · ${actualTopic.estado}`
    : "Sin empezar";
  let actualSub = actualTopic
    ? `${actualTopic.titulo.slice(0, 42)}${actualTopic.titulo.length > 42 ? "…" : ""}`
    : `${doneCount}/${total} temas completados`;

  // Por dónde debería ir hoy (progreso planificado)
  let expectedCount = 0;
  let expectedTopic = null;
  let expectedLabel = "Plan libre";
  let expectedSub = "";

  if (course.fecha_inicio && today < course.fecha_inicio) {
    const daysToStart = daysBetween(today, course.fecha_inicio);
    expectedCount = 0;
    expectedLabel = `Arranca el ${formatShortDate(course.fecha_inicio)}`;
    expectedSub = `Faltan ${daysToStart} días para empezar`;
  } else if (total > 0) {
    const dated = topics.filter((t) => t.fecha_inicio && t.fecha_fin);
    const activePlanned = dated.find((t) => today >= t.fecha_inicio && today <= t.fecha_fin);
    const finishedPlanned = dated.filter((t) => today > t.fecha_fin);
    if (activePlanned) {
      expectedTopic = activePlanned;
      expectedCount = finishedPlanned.length + 0.5;
      expectedLabel = `${activePlanned.codigo} (${formatShortDate(activePlanned.fecha_inicio)}–${formatShortDate(activePlanned.fecha_fin)})`;
      expectedSub = `${activePlanned.titulo.slice(0, 42)}${activePlanned.titulo.length > 42 ? "…" : ""}`;
    } else if (finishedPlanned.length > 0) {
      expectedTopic = finishedPlanned[finishedPlanned.length - 1];
      expectedCount = finishedPlanned.length;
      expectedLabel = finishedPlanned.length >= total ? "Fase repaso / simulacros" : `Hasta ${expectedTopic.codigo}`;
      expectedSub = finishedPlanned.length >= total ? "Temario teórico cerrado" : expectedTopic.titulo;
    } else {
      expectedTopic = topics[0];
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
    if (actualScore > 0) {
      badgeText = "Adelantado +";
      badgeClass = "ahead";
    } else {
      badgeText = "Próximamente";
      badgeClass = "upcoming";
    }
  } else if (diff >= 0.75) {
    badgeText = `Adelantado +${Math.round(diff)} tema${Math.round(diff) === 1 ? "" : "s"}`;
    badgeClass = "ahead";
  } else if (diff <= -0.75) {
    badgeText = `Retraso ${Math.round(diff)} tema${Math.abs(Math.round(diff)) === 1 ? "" : "s"}`;
    badgeClass = "behind";
  }

  const daysToExam = course.fecha_examen ? daysBetween(today, course.fecha_examen) : null;

  return {
    total,
    doneCount,
    actualPct,
    expectedPct,
    actualLabel,
    actualSub,
    expectedLabel,
    expectedSub,
    badgeText,
    badgeClass,
    daysToExam
  };
}

// ============================================================================
// RENDERIZADO PRINCIPAL
// ============================================================================
function getVisibleCourses() {
  const active = data.cursos.filter((c) => c.activo !== false);
  if (activeCourseId === "all") return active;
  return active.filter((c) => c.id === activeCourseId);
}

function renderAll() {
  renderCourseBar();
  renderPaceGrid();
  renderCalendar();
  renderDayCard(selectedIso);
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
  const courses = getVisibleCourses();
  grid.innerHTML = courses.map((c) => {
    const p = computePace(c);
    const examText = p.daysToExam !== null
      ? (p.daysToExam >= 0 ? `Examen en ${p.daysToExam} días (${formatShortDate(c.fecha_examen)})` : "Examen pasado")
      : (c.meta_texto || "");
    return `
      <article class="pace-card">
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
  return data.sesiones.filter(
    (s) => visibleIds.has(s.curso_id) && iso >= s.fecha_inicio && iso <= s.fecha_fin
  );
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
  const offset = (first.getDay() + 6) % 7; // Lunes = 0
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const todayIso = toIso(new Date());

  let html = "";
  for (let i = 0; i < offset; i++) {
    html += `<div class="day-cell empty"></div>`;
  }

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
      <div class="day-cell ${iso === todayIso ? "today" : ""} ${iso === selectedIso ? "selected" : ""}"
           onclick="selectDay('${iso}')">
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
    const card = document.getElementById("dayCardPanel");
    if (card) card.scrollIntoView({ behavior: document.documentElement.getAttribute("data-mode") === "eink" ? "auto" : "smooth", block: "nearest" });
  }
}

function renderDayCard(iso) {
  const panel = document.getElementById("dayCardPanel");
  const [y, m, d] = iso.split("-").map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
  const sessions = getSessionsForDate(iso);

  if (!sessions.length) {
    const courses = getVisibleCourses();
    const fallbackLinks = courses.map((c) => {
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
// TEMARIO Y BLOQUES
// ============================================================================
function renderSyllabus() {
  const container = document.getElementById("syllabusList");
  const courses = getVisibleCourses();
  let html = "";

  for (const c of courses) {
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
        blocksMap.set(key, {
          name: t.bloque_nombre || "General",
          color: t.bloque_color || c.color,
          weight: t.peso_examen || "",
          items: []
        });
      }
      blocksMap.get(key).items.push(t);
    }

    html += `<h3 style="margin:10px 0 8px;font-size:15px;display:flex;align-items:center;gap:8px;">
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
                  <button class="pill-epub ${t.tiene_epub ? "has" : ""}" onclick="toggleEpub('${escapeHtml(t.id)}')" title="Marcar si el EPUB ya está en Bigme">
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
    const isPass = val >= passThreshold;
    const scoreStr = max === 100 ? `${val}%` : `${val} / ${max}`;
    return `
      <div class="exam-row">
        <div>
          <span class="session-course-tag" style="background:${escapeHtml(c.color || "#0071e3")};margin-right:6px;">${escapeHtml(c.codigo || e.curso_id)}</span>
          <strong>${escapeHtml(e.nombre)}</strong>
          <span style="color:var(--text-muted);font-size:12px;margin-left:6px;">${escapeHtml(e.fecha)}</span>
          ${e.notas ? `<div style="font-size:12px;color:var(--text-muted);margin-top:3px;">${escapeHtml(e.notas)}</div>` : ""}
        </div>
        <span class="score-pill ${isPass ? "pass" : ""}">${escapeHtml(scoreStr)}</span>
      </div>
    `;
  }).join("");
}

function populateSelects() {
  const opts = data.cursos.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.codigo)} · ${escapeHtml(c.nombre)}</option>`).join("");
  const exSel = document.getElementById("exCourse");
  const tSel = document.getElementById("tCourse");
  if (exSel) exSel.innerHTML = opts;
  if (tSel) tSel.innerHTML = opts;
  const exDate = document.getElementById("exDate");
  if (exDate && !exDate.value) exDate.value = toIso(new Date());
}

// ============================================================================
// MUTACIONES (Supabase + Local Cache)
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
    try {
      await sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(topicId)}`, {
        method: "PATCH",
        body: JSON.stringify({ estado: newStatus })
      });
    } catch (err) {
      console.error("Error guardando estado:", err);
    }
  }
}

async function toggleEpub(topicId) {
  const t = data.temas.find((x) => x.id === topicId);
  if (!t) return;
  t.tiene_epub = !t.tiene_epub;
  saveLocalCache();
  renderSyllabus();

  if (cloudMode) {
    try {
      await sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(topicId)}`, {
        method: "PATCH",
        body: JSON.stringify({ tiene_epub: t.tiene_epub })
      });
    } catch (err) {
      console.error("Error guardando EPUB:", err);
    }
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
    try {
      await sbFetch("/rest/v1/estudios_dias_log?on_conflict=fecha,curso_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ fecha: iso, curso_id: courseId, completado: newVal, minutos: 60 })
      });
    } catch (err) {
      console.error("Error guardando día estudiado:", err);
    }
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
  const row = {
    curso_id,
    fecha,
    nombre,
    puntuacion,
    escala_max: Number(c.escala_examen || 100),
    notas: ""
  };

  if (cloudMode) {
    try {
      const inserted = await sbFetch("/rest/v1/estudios_simulacros", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row)
      });
      if (Array.isArray(inserted) && inserted[0]) data.simulacros.unshift(inserted[0]);
      else data.simulacros.unshift({ id: Date.now(), ...row });
    } catch (err) {
      data.simulacros.unshift({ id: Date.now(), ...row });
    }
  } else {
    data.simulacros.unshift({ id: Date.now(), ...row });
  }

  saveLocalCache();
  document.getElementById("exName").value = "";
  document.getElementById("exScore").value = "";
  renderExams();
}

// ============================================================================
// MODALES: NUEVO CURSO / EDITAR TEMA
// ============================================================================
function openCourseModal() {
  document.getElementById("cStart").value = toIso(new Date());
  document.getElementById("courseModal").classList.remove("hidden");
}
function closeCourseModal() {
  document.getElementById("courseModal").classList.add("hidden");
}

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
    id: slug,
    codigo,
    nombre,
    descripcion: "",
    color,
    fecha_inicio,
    fecha_examen,
    meta_texto: "",
    escala_examen: 100,
    nota_aprobado: 70,
    notebooklm_url,
    biblioteca_estanteria,
    temario_url,
    temario_label: "Temario",
    activo: true,
    orden: data.cursos.length + 1
  };

  data.cursos.push(course);
  saveLocalCache();
  closeCourseModal();
  activeCourseId = course.id;
  renderAll();

  if (cloudMode) {
    try {
      await sbFetch("/rest/v1/estudios_cursos", {
        method: "POST",
        body: JSON.stringify(course)
      });
    } catch (err) {
      console.error("Error guardando curso:", err);
    }
  }
}

function openTopicModal(topicId = null) {
  populateSelects();
  const modal = document.getElementById("topicModal");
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
    document.getElementById("tCode").value = "";
    document.getElementById("tTitle").value = "";
    document.getElementById("tBlock").value = "Bloque 1";
    document.getElementById("tStart").value = "";
    document.getElementById("tEnd").value = "";
    document.getElementById("tUrl").value = "";
    document.getElementById("tNotes").value = "";
  }
  modal.classList.remove("hidden");
}

function closeTopicModal() {
  document.getElementById("topicModal").classList.add("hidden");
}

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
        await sbFetch(`/rest/v1/estudios_temas?id=eq.${encodeURIComponent(existingId)}`, {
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
      curso_id,
      bloque_codigo: "B" + (count + 1),
      bloque_nombre,
      bloque_color: course.color || "#0071e3",
      peso_examen: "",
      orden: count + 1,
      codigo,
      titulo,
      subtitulo: "",
      estado: "Pendiente",
      tiene_epub: false,
      fecha_inicio,
      fecha_fin,
      recurso_url,
      recurso_label: "Temario",
      notas
    };
    data.temas.push(newTopic);
    if (cloudMode) {
      await sbFetch("/rest/v1/estudios_temas", {
        method: "POST",
        body: JSON.stringify(newTopic)
      }).catch(console.error);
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
