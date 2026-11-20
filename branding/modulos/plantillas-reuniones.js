/**
 * =============================================================================
 * CENABAST - Controlador Clean-Room de Plantillas de Reuniones (S06)
 * Permite gestionar plantillas reutilizables e instanciar reuniones dinámicas
 * reales con puntos de tabla precargados en cualquier proyecto de OpenProject.
 * =============================================================================
 */
(function () {
  "use strict";

  var API = window.CenabastAPI;
  var STORAGE_KEY = "cenabast_op_meeting_templates_v1";

  var BUILTIN_TEMPLATES = [
    {
      id: "builtin-comite-cartera",
      builtin: true,
      name: "Comité Ejecutivo de Cartera y Abastecimiento",
      category: "Gobernanza",
      location: "Sala Dirección CENABAST / Microsoft Teams",
      description: "Sesión ejecutiva para revisión de indicadores de cartera, riesgos críticos y decisiones estratégicas.",
      agendaItems: [
        { title: "Revisión de KPIs consolidados y avance físico de la cartera", durationMinutes: 15, notes: "Validar porcentaje de completitud y cumplimiento de hitos del periodo." },
        { title: "Análisis de proyectos en riesgo o con paquetes atrasados", durationMinutes: 15, notes: "Identificar causas raíz y medidas de mitigación." },
        { title: "Estado de procesos críticos de abastecimiento e intermediación", durationMinutes: 15, notes: "Seguimiento de compras, stock crítico y distribución red asistencial." },
        { title: "Acuerdos ejecutivos, responsables y fechas compromiso", durationMinutes: 15, notes: "Registrar compromisos vinculables a paquetes de trabajo." }
      ]
    },
    {
      id: "builtin-kickoff",
      builtin: true,
      name: "Reunión de Inicio de Proyecto (Kick-off Institucional)",
      category: "Ejecución",
      location: "Microsoft Teams / Sala de Proyectos",
      description: "Alineamiento formal de alcance, gobernanza, cronograma e interesados al iniciar una iniciativa.",
      agendaItems: [
        { title: "Contexto institucional, objetivos estratégicos y alcance", durationMinutes: 15, notes: "Definir criterios de éxito y entregables principales." },
        { title: "Gobernanza del proyecto, equipo asignado y roles", durationMinutes: 15, notes: "Confirmar jefe de proyecto, patrocinador, encargados y contrapartes." },
        { title: "Revisión de cronograma maestro, fases e hitos clave", durationMinutes: 20, notes: "Validar fechas en Diagrama de Gantt y Planificador de Equipos." },
        { title: "Riesgos iniciales, supuestos y cadencia de seguimiento", durationMinutes: 10, notes: "Acordar periodicidad de reuniones operativas." }
      ]
    },
    {
      id: "builtin-seguimiento-semanal",
      builtin: true,
      name: "Seguimiento Semanal Operativo de Equipo",
      category: "Ejecución",
      location: "Microsoft Teams",
      description: "Coordinación táctica semanal del equipo para revisar entregables, destrabar bloqueos y planificar carga.",
      agendaItems: [
        { title: "Avances y entregables cerrados en la última semana", durationMinutes: 10, notes: "Verificación rápida de paquetes terminados." },
        { title: "Paquetes en curso y levantamiento de impedimentos", durationMinutes: 20, notes: "Resolver cuellos de botella técnicos o administrativos." },
        { title: "Planificación de capacidad y asignaciones próxima semana", durationMinutes: 15, notes: "Ajustar fechas y cargas en el Planificador de Equipos." }
      ]
    },
    {
      id: "builtin-evaluacion-licitacion",
      builtin: true,
      name: "Comité Técnico de Evaluación y Bases de Licitación",
      category: "Abastecimiento",
      location: "Sala Comisión Evaluadora / Teams",
      description: "Pauta estructurada para revisión de especificaciones técnicas, aclaraciones y evaluación de ofertas.",
      agendaItems: [
        { title: "Verificación de bases técnicas y requisitos de admisibilidad", durationMinutes: 25, notes: "Chequeo normativo y técnico de especificaciones." },
        { title: "Análisis de consultas de proveedores y respuestas propuestas", durationMinutes: 25, notes: "Consolidar foro de preguntas y aclaraciones." },
        { title: "Revisión de matriz de evaluación técnica y económica", durationMinutes: 25, notes: "Ponderación según criterios definidos en bases." },
        { title: "Lectura y validación de acta de acuerdos de la comisión", durationMinutes: 15, notes: "Firma de conformidad y pasos siguientes." }
      ]
    }
  ];

  var state = {
    user: null,
    projects: [],
    preselectedProjectSlug: "",
    customTemplates: [],
    search: "",
    category: "all"
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadCustomTemplates() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function saveCustomTemplates() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.customTemplates));
    } catch (_e) {
      /* ignore storage quota errors */
    }
  }

  function getAllTemplates() {
    return state.customTemplates.concat(BUILTIN_TEMPLATES);
  }

  function totalMinutes(tpl) {
    return (tpl.agendaItems || []).reduce(function (acc, it) {
      return acc + (parseInt(it.durationMinutes, 10) || 15);
    }, 0);
  }

  function renderTemplates() {
    var all = getAllTemplates().filter(function (tpl) {
      if (state.category !== "all" && tpl.category !== state.category) return false;
      if (state.search) {
        var q = state.search.toLowerCase();
        var hay = (tpl.name + " " + (tpl.description || "") + " " +
          (tpl.agendaItems || []).map(function (i) { return i.title; }).join(" ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    document.getElementById("tpl-summary-count").textContent = all.length + " plantilla(s) disponibles";

    var viewport = document.getElementById("templates-viewport");
    if (all.length === 0) {
      viewport.innerHTML =
        '<div class="cb-empty-state"><h2 class="cb-empty-state__title">No se encontraron plantillas con ese criterio</h2>' +
        '<p>Puede crear una pauta a medida con el botón "+ Nueva Plantilla".</p></div>';
      return;
    }

    viewport.innerHTML = all.map(function (tpl) {
      var mins = totalMinutes(tpl);
      var itemsHtml = (tpl.agendaItems || []).map(function (it, idx) {
        return '<li style="margin-bottom:4px;"><strong>' + (idx + 1) + '. ' + escapeHtml(it.title) + '</strong> ' +
          '<span style="color:var(--cb-text-muted);font-size:12px;">(' + (it.durationMinutes || 15) + ' min)</span>' +
          (it.notes ? '<div style="font-size:12px;color:var(--cb-text-muted);">' + escapeHtml(it.notes) + '</div>' : '') +
          '</li>';
      }).join("");

      return (
        '<article class="cb-portfolio-card">' +
        '  <div class="cb-portfolio-card__header">' +
        '    <div class="cb-portfolio-card__title-group">' +
        '      <h2 class="cb-portfolio-card__title">' + escapeHtml(tpl.name) +
        '        <span class="cb-badge cb-badge--sky">' + escapeHtml(tpl.category || "Institucional") + '</span>' +
        '        <span class="cb-badge cb-badge--neutral">' + mins + ' min · ' + (tpl.agendaItems || []).length + ' puntos</span>' +
        '      </h2>' +
        '      <p class="cb-portfolio-card__desc">' + escapeHtml(tpl.description || "") + '</p>' +
        '    </div>' +
        '    <div class="cb-actions">' +
        '      <button type="button" class="cb-btn cb-btn--sm js-duplicate-tpl" data-tpl-id="' + escapeHtml(tpl.id) + '">Personalizar copia</button>' +
        (!tpl.builtin ? '<button type="button" class="cb-btn cb-btn--sm cb-btn--danger js-delete-tpl" data-tpl-id="' + escapeHtml(tpl.id) + '">Eliminar</button>' : '') +
        '      <button type="button" class="cb-btn cb-btn--primary js-use-tpl" data-tpl-id="' + escapeHtml(tpl.id) + '">Usar Plantilla &rarr;</button>' +
        '    </div>' +
        '  </div>' +
        '  <div style="padding:14px 24px;background:var(--cb-surface);">' +
        '    <ol style="margin:0;padding-left:18px;font-size:13.5px;">' + itemsHtml + '</ol>' +
        '  </div>' +
        '</article>'
      );
    }).join("");

    viewport.querySelectorAll(".js-use-tpl").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openUseModal(btn.getAttribute("data-tpl-id"));
      });
    });

    viewport.querySelectorAll(".js-duplicate-tpl").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var orig = getAllTemplates().find(function (t) { return t.id === btn.getAttribute("data-tpl-id"); });
        if (orig) openEditTemplateModal(orig, true);
      });
    });

    viewport.querySelectorAll(".js-delete-tpl").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-tpl-id");
        state.customTemplates = state.customTemplates.filter(function (t) { return t.id !== id; });
        saveCustomTemplates();
        renderTemplates();
        API.showToast("Plantilla personalizada eliminada.");
      });
    });
  }

  function openUseModal(tplId) {
    if (state.projects.length === 0) {
      API.showToast("Cree primero un proyecto activo para registrar la reunión.", true);
      return;
    }
    var tpl = getAllTemplates().find(function (t) { return t.id === tplId; });
    if (!tpl) return;

    document.getElementById("use-tpl-id").value = tpl.id;

    var projSel = document.getElementById("use-project");
    projSel.innerHTML = state.projects.map(function (p) {
      return '<option value="' + escapeHtml(p.identifier) + '">' + escapeHtml(p.name) + '</option>';
    }).join("");
    if (state.preselectedProjectSlug) {
      projSel.value = state.preselectedProjectSlug;
    }

    var todayIso = API.formatISODate(new Date());
    document.getElementById("use-date").value = todayIso;
    document.getElementById("use-title").value = tpl.name + " — " + todayIso;
    document.getElementById("use-location").value = tpl.location || "";

    document.getElementById("use-agenda-preview").innerHTML =
      '<ol style="margin:0;padding-left:18px;">' +
      (tpl.agendaItems || []).map(function (it) {
        return '<li><strong>' + escapeHtml(it.title) + '</strong> (' + (it.durationMinutes || 15) + ' min)</li>';
      }).join("") +
      '</ol>';

    document.getElementById("modal-use-template").hidden = false;
  }

  function closeUseModal() {
    document.getElementById("modal-use-template").hidden = true;
  }

  function handleUseSubmit(ev) {
    ev.preventDefault();
    var submitBtn = document.getElementById("btn-submit-use");
    var tplId = document.getElementById("use-tpl-id").value;
    var tpl = getAllTemplates().find(function (t) { return t.id === tplId; });
    if (!tpl) return;

    var projSlug = document.getElementById("use-project").value;
    var title = document.getElementById("use-title").value.trim();
    var startDate = document.getElementById("use-date").value;
    var startTime = document.getElementById("use-time").value || "10:00";
    var location = document.getElementById("use-location").value.trim();
    var mins = totalMinutes(tpl);
    var durationHours = Math.max(0.5, Math.round((mins / 60) * 10) / 10);

    submitBtn.disabled = true;
    submitBtn.textContent = "Creando reunión y agenda...";

    API.instantiateMeetingFromTemplate({
      projectIdentifier: projSlug,
      title: title,
      location: location,
      startDate: startDate,
      startTime: startTime,
      durationHours: durationHours,
      agendaItems: tpl.agendaItems || []
    }).then(function (created) {
      API.showToast("Reunión creada con éxito. Redirigiendo...");
      window.location.href = created.url;
    }).catch(function (err) {
      API.showToast(err.message, true);
      submitBtn.disabled = false;
      submitBtn.textContent = "Crear e Ir a la Reunión →";
    });
  }

  function appendAgendaEditorRow(item) {
    var data = item || { title: "", durationMinutes: 15, notes: "" };
    var container = document.getElementById("edit-agenda-rows");
    var row = document.createElement("div");
    row.className = "js-agenda-row";
    row.style.cssText = "display:grid;grid-template-columns:1fr 90px auto;gap:6px;padding:8px;border:1px solid var(--cb-border);border-radius:6px;background:var(--cb-surface);";
    row.innerHTML =
      '<input type="text" class="cb-input js-ag-title" required placeholder="Título del punto de tabla *" value="' + escapeHtml(data.title) + '">' +
      '<input type="number" class="cb-input js-ag-mins" min="5" max="240" step="5" value="' + (data.durationMinutes || 15) + '" title="Minutos">' +
      '<button type="button" class="cb-btn cb-btn--sm cb-btn--danger js-remove-ag-row" title="Quitar punto">&times;</button>' +
      '<input type="text" class="cb-input js-ag-notes" style="grid-column:1 / -1;" placeholder="Notas o pauta guía del punto (opcional)" value="' + escapeHtml(data.notes || "") + '">';

    row.querySelector(".js-remove-ag-row").addEventListener("click", function () {
      if (container.querySelectorAll(".js-agenda-row").length > 1) {
        container.removeChild(row);
      }
    });
    container.appendChild(row);
  }

  function openEditTemplateModal(sourceTpl, asCopy) {
    document.getElementById("form-edit-template").reset();
    var container = document.getElementById("edit-agenda-rows");
    container.innerHTML = "";

    if (sourceTpl) {
      document.getElementById("edit-tpl-id").value = asCopy ? "" : sourceTpl.id;
      document.getElementById("edit-tpl-name").value = asCopy ? (sourceTpl.name + " (Copia CENABAST)") : sourceTpl.name;
      document.getElementById("edit-tpl-cat").value = asCopy ? "Personalizada" : (sourceTpl.category || "Personalizada");
      document.getElementById("edit-tpl-desc").value = sourceTpl.description || "";
      document.getElementById("edit-tpl-location").value = sourceTpl.location || "";
      (sourceTpl.agendaItems || []).forEach(appendAgendaEditorRow);
      document.getElementById("modal-edit-tpl-title").textContent = asCopy ? "Personalizar Copia de Plantilla" : "Editar Plantilla";
    } else {
      document.getElementById("edit-tpl-id").value = "";
      appendAgendaEditorRow({ title: "Revisión de acuerdos anteriores", durationMinutes: 10, notes: "" });
      appendAgendaEditorRow({ title: "Desarrollo de temas principales", durationMinutes: 25, notes: "" });
      appendAgendaEditorRow({ title: "Compromisos y cierre", durationMinutes: 10, notes: "" });
      document.getElementById("modal-edit-tpl-title").textContent = "Nueva Plantilla de Reunión";
    }

    document.getElementById("modal-edit-template").hidden = false;
  }

  function closeEditTemplateModal() {
    document.getElementById("modal-edit-template").hidden = true;
  }

  function handleSaveTemplate(ev) {
    ev.preventDefault();
    var existingId = document.getElementById("edit-tpl-id").value;
    var name = document.getElementById("edit-tpl-name").value.trim();
    var cat = document.getElementById("edit-tpl-cat").value;
    var desc = document.getElementById("edit-tpl-desc").value.trim();
    var location = document.getElementById("edit-tpl-location").value.trim();

    var agendaItems = [];
    document.querySelectorAll("#edit-agenda-rows .js-agenda-row").forEach(function (row) {
      var t = row.querySelector(".js-ag-title").value.trim();
      var m = parseInt(row.querySelector(".js-ag-mins").value, 10) || 15;
      var n = row.querySelector(".js-ag-notes").value.trim();
      if (t) agendaItems.push({ title: t, durationMinutes: m, notes: n });
    });

    if (!name || agendaItems.length === 0) return;

    var record = {
      id: existingId || ("custom-" + Date.now()),
      builtin: false,
      name: name,
      category: cat,
      description: desc,
      location: location,
      agendaItems: agendaItems
    };

    if (existingId) {
      state.customTemplates = state.customTemplates.map(function (t) { return t.id === existingId ? record : t; });
    } else {
      state.customTemplates.unshift(record);
    }
    saveCustomTemplates();
    closeEditTemplateModal();
    renderTemplates();
    API.showToast("Plantilla guardada correctamente.");
  }

  function init() {
    state.customTemplates = loadCustomTemplates();

    var params = new URLSearchParams(window.location.search);
    var projParam = params.get("project") || "";
    if (projParam) {
      state.preselectedProjectSlug = projParam;
      document.getElementById("btn-back-meetings").href = "/projects/" + encodeURIComponent(projParam) + "/meetings";
    }

    document.getElementById("inp-tpl-search").addEventListener("input", function (ev) {
      state.search = ev.target.value.trim();
      renderTemplates();
    });
    document.getElementById("sel-tpl-category").addEventListener("change", function (ev) {
      state.category = ev.target.value;
      renderTemplates();
    });

    document.getElementById("btn-new-template").addEventListener("click", function () {
      openEditTemplateModal(null, false);
    });
    document.getElementById("btn-add-agenda-row").addEventListener("click", function () {
      appendAgendaEditorRow(null);
    });

    document.getElementById("btn-close-use-modal").addEventListener("click", closeUseModal);
    document.getElementById("btn-cancel-use-modal").addEventListener("click", closeUseModal);
    document.getElementById("form-use-template").addEventListener("submit", handleUseSubmit);

    document.getElementById("btn-close-edit-tpl").addEventListener("click", closeEditTemplateModal);
    document.getElementById("btn-cancel-edit-tpl").addEventListener("click", closeEditTemplateModal);
    document.getElementById("form-edit-template").addEventListener("submit", handleSaveTemplate);

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        closeUseModal();
        closeEditTemplateModal();
      }
    });

    renderTemplates();

    Promise.all([
      API.fetchCurrentUser(),
      API.fetchAllProjects()
    ]).then(function (res) {
      state.user = res[0];
      state.projects = res[1];
      if (state.user && state.user.name) {
        document.getElementById("cb-user-name").textContent = state.user.name;
        document.getElementById("cb-user-avatar").textContent = API.initials(state.user.name);
      }
      if (projParam) {
        var found = state.projects.find(function (p) {
          return p.identifier === projParam || String(p.id) === projParam;
        });
        if (found) state.preselectedProjectSlug = found.identifier;
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
