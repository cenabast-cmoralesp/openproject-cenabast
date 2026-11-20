/**
 * =============================================================================
 * CENABAST - Controlador Clean-Room de Gestión de Carteras Estratégicas (S01/S02)
 * Consolida carteras, programas, subproyectos y métricas de paquetes en vivo.
 * =============================================================================
 */
(function () {
  "use strict";

  var API = window.CenabastAPI;

  var STATUS_META = {
    on_track: { label: "En plazo", badge: "cb-badge--success" },
    at_risk: { label: "En riesgo", badge: "cb-badge--warning" },
    off_track: { label: "Con retraso", badge: "cb-badge--danger" },
    not_started: { label: "Sin iniciar", badge: "cb-badge--sky" },
    finished: { label: "Finalizado", badge: "cb-badge--neutral" },
    discontinued: { label: "Suspendido", badge: "cb-badge--neutral" }
  };

  var state = {
    user: null,
    projects: [],
    workPackages: [],
    viewMode: "hierarchy",
    search: "",
    statusFilter: "all",
    identifierTouched: false
  };

  function getStatusCode(project) {
    var href = project && project._links && project._links.status && project._links.status.href;
    if (!href) return "not_started";
    return API.idFromHref(href) || "not_started";
  }

  function getParentId(project) {
    var href = project && project._links && project._links.parent && project._links.parent.href;
    return href ? String(API.idFromHref(href)) : null;
  }

  function isWorkPackageClosed(wp) {
    var stTitle = ((wp._links && wp._links.status && wp._links.status.title) || "").toLowerCase();
    return stTitle.indexOf("cerrad") !== -1 || stTitle.indexOf("rechazad") !== -1 || stTitle.indexOf("closed") !== -1;
  }

  function computeMetricsByProject() {
    var todayIso = API.formatISODate(new Date());
    var byProj = {};

    state.projects.forEach(function (p) {
      byProj[String(p.id)] = {
        totalWp: 0,
        closedWp: 0,
        overdueWp: 0,
        sumProgress: 0,
        hours: 0,
        minDate: null,
        maxDate: null
      };
    });

    state.workPackages.forEach(function (wp) {
      var pHref = wp._links && wp._links.project && wp._links.project.href;
      var pid = pHref ? String(API.idFromHref(pHref)) : null;
      if (!pid || !byProj[pid]) return;

      var m = byProj[pid];
      m.totalWp += 1;

      var closed = isWorkPackageClosed(wp);
      if (closed) m.closedWp += 1;

      var pct = typeof wp.percentageDone === "number"
        ? wp.percentageDone
        : (closed ? 100 : 0);
      m.sumProgress += pct;

      m.hours += API.parseISODurationHours(wp.estimatedTime);

      var start = wp.startDate || wp.date || wp.dueDate;
      var due = wp.dueDate || wp.date || wp.startDate;
      if (due && !closed && due < todayIso) {
        m.overdueWp += 1;
      }
      if (start && (!m.minDate || start < m.minDate)) m.minDate = start;
      if (due && (!m.maxDate || due > m.maxDate)) m.maxDate = due;
    });

    Object.keys(byProj).forEach(function (pid) {
      var m = byProj[pid];
      m.avgProgress = m.totalWp > 0 ? Math.round(m.sumProgress / m.totalWp) : 0;
      m.hours = Math.round(m.hours * 10) / 10;
    });

    return byProj;
  }

  function aggregateMetrics(projectList, metricsMap) {
    var agg = { totalWp: 0, closedWp: 0, overdueWp: 0, weightedSum: 0, hours: 0, minDate: null, maxDate: null };
    projectList.forEach(function (p) {
      var m = metricsMap[String(p.id)];
      if (!m) return;
      agg.totalWp += m.totalWp;
      agg.closedWp += m.closedWp;
      agg.overdueWp += m.overdueWp;
      agg.weightedSum += m.avgProgress * m.totalWp;
      agg.hours += m.hours;
      if (m.minDate && (!agg.minDate || m.minDate < agg.minDate)) agg.minDate = m.minDate;
      if (m.maxDate && (!agg.maxDate || m.maxDate > agg.maxDate)) agg.maxDate = m.maxDate;
    });
    agg.avgProgress = agg.totalWp > 0 ? Math.round(agg.weightedSum / agg.totalWp) : 0;
    agg.hours = Math.round(agg.hours * 10) / 10;
    return agg;
  }

  function classifyPortfolios() {
    var byId = {};
    var childrenMap = {};

    state.projects.forEach(function (p) {
      byId[String(p.id)] = p;
      childrenMap[String(p.id)] = [];
    });

    var roots = [];
    state.projects.forEach(function (p) {
      var parentId = getParentId(p);
      if (parentId && byId[parentId]) {
        childrenMap[parentId].push(p);
      } else {
        roots.push(p);
      }
    });

    var portfolios = [];
    var standalone = [];

    roots.forEach(function (r) {
      var kids = childrenMap[String(r.id)] || [];
      var nameLower = (r.name || "").toLowerCase();
      var idLower = (r.identifier || "").toLowerCase();
      var looksLikePortfolio =
        kids.length > 0 ||
        nameLower.indexOf("cartera") !== -1 ||
        nameLower.indexOf("portafolio") !== -1 ||
        nameLower.indexOf("programa") !== -1 ||
        idLower.indexOf("cartera") !== -1;

      if (looksLikePortfolio) {
        portfolios.push({ root: r, children: kids });
      } else {
        standalone.push(r);
      }
    });

    return { portfolios: portfolios, standalone: standalone, childrenMap: childrenMap };
  }

  function matchesFilter(project) {
    if (state.statusFilter !== "all" && getStatusCode(project) !== state.statusFilter) {
      return false;
    }
    if (state.search) {
      var q = state.search.toLowerCase();
      var hay = [
        project.name || "",
        project.identifier || "",
        (project.description && project.description.raw) || ""
      ].join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    }
    return true;
  }

  function renderKPIs(structure, metricsMap) {
    var allAgg = aggregateMetrics(state.projects, metricsMap);
    var activeCount = state.projects.filter(function (p) { return p.active !== false; }).length;
    var atRiskProjects = state.projects.filter(function (p) {
      var st = getStatusCode(p);
      return st === "at_risk" || st === "off_track";
    }).length;

    document.getElementById("kpi-portfolios-count").textContent = String(structure.portfolios.length);
    document.getElementById("kpi-portfolios-meta").textContent =
      structure.standalone.length + " proyecto(s) independientes asignables";

    document.getElementById("kpi-projects-count").textContent = String(activeCount);
    document.getElementById("kpi-projects-meta").textContent =
      atRiskProjects > 0 ? (atRiskProjects + " en atención o retraso") : "100% operativos en plataforma";

    document.getElementById("kpi-avg-progress").textContent = allAgg.avgProgress + "%";
    document.getElementById("kpi-wp-summary").textContent =
      allAgg.closedWp + " cerrados de " + allAgg.totalWp + " paquetes (" + allAgg.hours + " h est.)";

    document.getElementById("kpi-overdue-count").textContent = String(allAgg.overdueWp);
    var overdueCard = document.getElementById("kpi-overdue-card");
    if (allAgg.overdueWp > 0) {
      overdueCard.classList.add("cb-kpi-card--alert");
      document.getElementById("kpi-overdue-meta").textContent = "Requieren reprogramación prioritaria";
    } else {
      overdueCard.classList.remove("cb-kpi-card--alert");
      document.getElementById("kpi-overdue-meta").textContent = "Sin paquetes vencidos pendientes";
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderStatusBadge(statusCode) {
    var meta = STATUS_META[statusCode] || STATUS_META.not_started;
    return '<span class="cb-badge ' + meta.badge + '">' + escapeHtml(meta.label) + "</span>";
  }

  function renderHierarchyView(structure, metricsMap) {
    var html = '<div class="cb-portfolio-list">';
    var renderedAny = false;

    structure.portfolios.forEach(function (pf) {
      var visibleKids = pf.children.filter(matchesFilter);
      var showRoot = matchesFilter(pf.root) || visibleKids.length > 0;
      if (!showRoot) return;
      renderedAny = true;

      var scopeProjects = [pf.root].concat(pf.children);
      var agg = aggregateMetrics(scopeProjects, metricsMap);
      var stCode = getStatusCode(pf.root);
      var isRisk = stCode === "off_track" || agg.overdueWp > 0;
      var desc = (pf.root.description && pf.root.description.raw) || "Cartera institucional de seguimiento y gobernanza de proyectos CENABAST.";

      html += '<article class="cb-portfolio-card' + (isRisk ? ' cb-portfolio-card--risk' : '') + '">';
      html += '  <div class="cb-portfolio-card__header">';
      html += '    <div class="cb-portfolio-card__title-group">';
      html += '      <h2 class="cb-portfolio-card__title">' + escapeHtml(pf.root.name) + ' ' + renderStatusBadge(stCode) + '</h2>';
      html += '      <p class="cb-portfolio-card__desc">' + escapeHtml(desc) + '</p>';
      html += '    </div>';
      html += '    <div class="cb-portfolio-card__stats">';
      html += '      <div class="cb-stat-mini"><div class="cb-stat-mini__val">' + pf.children.length + '</div><div class="cb-stat-mini__lbl">Proyectos hijos</div></div>';
      html += '      <div class="cb-stat-mini"><div class="cb-stat-mini__val">' + agg.closedWp + ' / ' + agg.totalWp + '</div><div class="cb-stat-mini__lbl">Paquetes cerrados</div></div>';
      html += '      <div class="cb-stat-mini"><div class="cb-stat-mini__val">' + agg.overdueWp + '</div><div class="cb-stat-mini__lbl">Vencidos</div></div>';
      html += '      <div style="min-width:140px;">';
      html += '        <div class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + agg.avgProgress + '%"></div></div><span class="cb-progress__label">' + agg.avgProgress + '%</span></div>';
      html += '      </div>';
      html += '      <div class="cb-actions">';
      html += '        <button type="button" class="cb-btn cb-btn--sm js-add-subproject" data-parent-id="' + pf.root.id + '">+ Subproyecto</button>';
      html += '        <a class="cb-btn cb-btn--sm" href="/projects/' + encodeURIComponent(pf.root.identifier) + '/work_packages">Ver en OpenProject</a>';
      html += '      </div>';
      html += '    </div>';
      html += '  </div>';

      if (pf.children.length > 0) {
        html += '  <div class="cb-subprojects-grid">';
        (visibleKids.length > 0 ? visibleKids : pf.children).forEach(function (child) {
          var cm = metricsMap[String(child.id)] || { avgProgress: 0, totalWp: 0, closedWp: 0, overdueWp: 0 };
          var cStatus = getStatusCode(child);
          html += '<div class="cb-project-tile">';
          html += '  <div>';
          html += '    <div class="cb-project-tile__top">';
          html += '      <a class="cb-project-tile__name" href="/projects/' + encodeURIComponent(child.identifier) + '">' + escapeHtml(child.name) + '</a>';
          html +=        renderStatusBadge(cStatus);
          html += '    </div>';
          html += '    <div style="margin-top:10px;" class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + cm.avgProgress + '%"></div></div><span class="cb-progress__label">' + cm.avgProgress + '%</span></div>';
          html += '  </div>';
          html += '  <div class="cb-project-tile__footer">';
          html += '    <span>' + cm.totalWp + ' paquetes (' + cm.overdueWp + ' atrasados)</span>';
          html += '    <div class="cb-actions">';
          html += '      <a class="cb-btn cb-btn--sm" href="/projects/' + encodeURIComponent(child.identifier) + '/gantt">Gantt</a>';
          html += '      <a class="cb-btn cb-btn--sm cb-btn--primary" href="/cenabast-branding/modulos/planificador.html?project=' + encodeURIComponent(child.id) + '">Equipo</a>';
          html += '    </div>';
          html += '  </div>';
          html += '</div>';
        });
        html += '  </div>';
      } else {
        html += '  <div style="padding:14px 20px;background:var(--cb-surface);font-size:13.5px;color:var(--cb-text-muted);">Esta cartera aún no tiene subproyectos vinculados. Use "+ Subproyecto" o vincule un proyecto independiente abajo.</div>';
      }
      html += '</article>';
    });

    var visibleStandalone = structure.standalone.filter(matchesFilter);
    if (visibleStandalone.length > 0) {
      renderedAny = true;
      html += '<article class="cb-portfolio-card" style="border-left-color:var(--cb-sky);">';
      html += '  <div class="cb-portfolio-card__header">';
      html += '    <div class="cb-portfolio-card__title-group">';
      html += '      <h2 class="cb-portfolio-card__title">Proyectos Independientes <span class="cb-badge cb-badge--sky">' + visibleStandalone.length + ' sin cartera asignada</span></h2>';
      html += '      <p class="cb-portfolio-card__desc">Proyectos activos en OpenProject que puede agrupar en una Cartera Estratégica existente o nueva.</p>';
      html += '    </div>';
      html += '  </div>';
      html += '  <div class="cb-subprojects-grid">';
      visibleStandalone.forEach(function (proj) {
        var pm = metricsMap[String(proj.id)] || { avgProgress: 0, totalWp: 0, overdueWp: 0 };
        html += '<div class="cb-project-tile">';
        html += '  <div>';
        html += '    <div class="cb-project-tile__top">';
        html += '      <a class="cb-project-tile__name" href="/projects/' + encodeURIComponent(proj.identifier) + '">' + escapeHtml(proj.name) + '</a>';
        html +=        renderStatusBadge(getStatusCode(proj));
        html += '    </div>';
        html += '    <div style="margin-top:10px;" class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + pm.avgProgress + '%"></div></div><span class="cb-progress__label">' + pm.avgProgress + '%</span></div>';
        html += '  </div>';
        html += '  <div class="cb-project-tile__footer">';
        if (structure.portfolios.length > 0) {
          html += '    <select class="cb-select js-assign-portfolio" data-project-id="' + proj.id + '" style="height:30px;font-size:12px;max-width:165px;" aria-label="Vincular a cartera">';
          html += '      <option value="">Mover a Cartera...</option>';
          structure.portfolios.forEach(function (pf) {
            html += '      <option value="' + pf.root.id + '">' + escapeHtml(pf.root.name) + '</option>';
          });
          html += '    </select>';
        } else {
          html += '    <span>' + pm.totalWp + ' paquetes</span>';
        }
        html += '    <div class="cb-actions">';
        html += '      <a class="cb-btn cb-btn--sm" href="/projects/' + encodeURIComponent(proj.identifier) + '/gantt">Gantt</a>';
        html += '      <a class="cb-btn cb-btn--sm cb-btn--primary" href="/cenabast-branding/modulos/planificador.html?project=' + encodeURIComponent(proj.id) + '">Equipo</a>';
        html += '    </div>';
        html += '  </div>';
        html += '</div>';
      });
      html += '  </div>';
      html += '</article>';
    }

    html += '</div>';

    if (!renderedAny) {
      return (
        '<div class="cb-empty-state">' +
        '  <h2 class="cb-empty-state__title">No hay carteras o proyectos que coincidan con el filtro</h2>' +
        '  <p>Cree su primera Cartera Estratégica haciendo clic en "+ Nueva Cartera / Proyecto" o limpie los criterios de búsqueda.</p>' +
        '</div>'
      );
    }
    return html;
  }

  function renderMatrixView(metricsMap) {
    var rows = state.projects.filter(matchesFilter);
    if (rows.length === 0) {
      return '<div class="cb-empty-state"><h2 class="cb-empty-state__title">Sin registros para mostrar en la Matriz Ejecutiva</h2></div>';
    }

    var html = '<div class="cb-table-wrap"><table class="cb-table">';
    html += '<thead><tr><th>Proyecto / Cartera</th><th>Cartera Padre</th><th>Salud Estratégica</th><th>Paquetes (Cerrados/Total)</th><th>Atrasados</th><th>Esfuerzo Est.</th><th>Avance</th><th>Acciones</th></tr></thead><tbody>';

    rows.forEach(function (p) {
      var m = metricsMap[String(p.id)] || { totalWp: 0, closedWp: 0, overdueWp: 0, hours: 0, avgProgress: 0 };
      var parentTitle = (p._links && p._links.parent && p._links.parent.title) || "— (Raíz / Cartera)";
      var stCode = getStatusCode(p);

      html += '<tr>';
      html += '  <td><a class="cb-project-tile__name" href="/projects/' + encodeURIComponent(p.identifier) + '">' + escapeHtml(p.name) + '</a><div style="font-size:11.5px;color:var(--cb-text-muted);font-family:var(--cb-font-mono);">' + escapeHtml(p.identifier) + '</div></td>';
      html += '  <td>' + escapeHtml(parentTitle) + '</td>';
      html += '  <td>';
      html += '    <select class="cb-select js-change-status" data-project-id="' + p.id + '" style="height:30px;font-size:12.5px;" aria-label="Cambiar salud estratégica">';
      Object.keys(STATUS_META).forEach(function (code) {
        html += '<option value="' + code + '"' + (code === stCode ? ' selected' : '') + '>' + escapeHtml(STATUS_META[code].label) + '</option>';
      });
      html += '    </select>';
      html += '  </td>';
      html += '  <td><strong>' + m.closedWp + '</strong> / ' + m.totalWp + '</td>';
      html += '  <td>' + (m.overdueWp > 0 ? '<span class="cb-badge cb-badge--danger">' + m.overdueWp + ' vencidos</span>' : '<span class="cb-badge cb-badge--success">0</span>') + '</td>';
      html += '  <td>' + m.hours + ' h</td>';
      html += '  <td style="min-width:140px;"><div class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + m.avgProgress + '%"></div></div><span class="cb-progress__label">' + m.avgProgress + '%</span></div></td>';
      html += '  <td><div class="cb-actions"><a class="cb-btn cb-btn--sm" href="/projects/' + encodeURIComponent(p.identifier) + '/gantt">Gantt</a><a class="cb-btn cb-btn--sm cb-btn--primary" href="/cenabast-branding/modulos/planificador.html?project=' + encodeURIComponent(p.id) + '">Planificador</a></div></td>';
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    return html;
  }

  function renderRoadmapView(metricsMap) {
    var rows = state.projects.filter(matchesFilter);
    if (rows.length === 0) {
      return '<div class="cb-empty-state"><h2 class="cb-empty-state__title">Sin proyectos para graficar en el Roadmap</h2></div>';
    }

    var today = new Date();
    var windowStart = API.addDays(today, -45);
    var windowEnd = API.addDays(today, 135);
    var totalMs = windowEnd.getTime() - windowStart.getTime();
    var todayPct = Math.max(0, Math.min(100, ((today.getTime() - windowStart.getTime()) / totalMs) * 100));

    var html = '<div class="cb-table-wrap"><table class="cb-table">';
    html += '<thead><tr><th>Iniciativa / Proyecto</th><th>Ventana Planificada</th><th>Avance</th><th style="width:45%;">Línea de Tiempo (6 Meses · Línea Roja = Hoy)</th></tr></thead><tbody>';

    rows.forEach(function (p) {
      var m = metricsMap[String(p.id)] || { minDate: null, maxDate: null, avgProgress: 0, overdueWp: 0 };
      var dStart = m.minDate ? API.parseLocalDate(m.minDate) : API.addDays(today, -7);
      var dEnd = m.maxDate ? API.parseLocalDate(m.maxDate) : API.addDays(today, 30);
      if (dEnd < dStart) dEnd = dStart;

      var leftPct = Math.max(0, Math.min(96, ((dStart.getTime() - windowStart.getTime()) / totalMs) * 100));
      var rightPct = Math.max(leftPct + 3, Math.min(100, ((dEnd.getTime() - windowStart.getTime()) / totalMs) * 100));
      var widthPct = rightPct - leftPct;
      var isRisk = getStatusCode(p) === "off_track" || m.overdueWp > 0;

      html += '<tr>';
      html += '  <td><strong>' + escapeHtml(p.name) + '</strong></td>';
      html += '  <td style="font-size:12.5px;color:var(--cb-text-muted);">' + (m.minDate ? escapeHtml(m.minDate + " → " + m.maxDate) : "Sin fechas en paquetes") + '</td>';
      html += '  <td><strong>' + m.avgProgress + '%</strong></td>';
      html += '  <td><div class="cb-roadmap-track"><div class="cb-roadmap-today" style="left:' + todayPct.toFixed(1) + '%" title="Hoy"></div>';
      if (m.minDate) {
        html += '<div class="cb-roadmap-bar' + (isRisk ? ' cb-roadmap-bar--risk' : '') + '" style="left:' + leftPct.toFixed(1) + '%;width:' + widthPct.toFixed(1) + '%" title="' + escapeHtml(p.name + ' (' + m.avgProgress + '%)') + '"></div>';
      }
      html += '  </div></td>';
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    return html;
  }

  function renderAll() {
    var metricsMap = computeMetricsByProject();
    var structure = classifyPortfolios();
    renderKPIs(structure, metricsMap);

    var viewport = document.getElementById("portfolios-viewport");
    if (state.viewMode === "matrix") {
      viewport.innerHTML = renderMatrixView(metricsMap);
    } else if (state.viewMode === "roadmap") {
      viewport.innerHTML = renderRoadmapView(metricsMap);
    } else {
      viewport.innerHTML = renderHierarchyView(structure, metricsMap);
    }
    bindDynamicEvents();
  }

  function bindDynamicEvents() {
    document.querySelectorAll(".js-add-subproject").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openModal("subproject", btn.getAttribute("data-parent-id"));
      });
    });

    document.querySelectorAll(".js-assign-portfolio").forEach(function (sel) {
      sel.addEventListener("change", function () {
        var portfolioId = sel.value;
        var projId = sel.getAttribute("data-project-id");
        if (!portfolioId || !projId) return;
        sel.disabled = true;
        API.updateProject(projId, {
          _links: { parent: { href: "/api/v3/projects/" + portfolioId } }
        }).then(function () {
          API.showToast("Proyecto vinculado exitosamente a la cartera.");
          return loadAllData();
        }).catch(function (err) {
          sel.disabled = false;
          API.showToast("No se pudo vincular el proyecto: " + err.message, true);
        });
      });
    });

    document.querySelectorAll(".js-change-status").forEach(function (sel) {
      sel.addEventListener("change", function () {
        var projId = sel.getAttribute("data-project-id");
        var newStatus = sel.value;
        API.updateProject(projId, {
          _links: { status: { href: "/api/v3/project_statuses/" + newStatus } }
        }).then(function () {
          API.showToast("Salud estratégica actualizada.");
          return loadAllData();
        }).catch(function (err) {
          API.showToast("Error al actualizar estado: " + err.message, true);
        });
      });
    });
  }

  function openModal(kind, preselectedParentId) {
    var structure = classifyPortfolios();
    var modal = document.getElementById("modal-portfolio");
    var kindSel = document.getElementById("pf-kind");
    var parentWrap = document.getElementById("field-parent-wrap");
    var parentSel = document.getElementById("pf-parent");
    var childrenWrap = document.getElementById("field-children-wrap");
    var checklist = document.getElementById("pf-children-checklist");

    document.getElementById("form-portfolio").reset();
    state.identifierTouched = false;

    parentSel.innerHTML = state.projects.map(function (p) {
      return '<option value="' + p.id + '">' + escapeHtml(p.name) + '</option>';
    }).join("");

    checklist.innerHTML = structure.standalone.length > 0
      ? structure.standalone.map(function (p) {
          return '<label style="display:flex;align-items:center;gap:8px;font-weight:500;font-size:13px;"><input type="checkbox" name="child_project" value="' + p.id + '"> ' + escapeHtml(p.name) + '</label>';
        }).join("")
      : '<span style="font-size:12.5px;color:var(--cb-text-muted);">No hay proyectos independientes pendientes de agrupar.</span>';

    kindSel.value = kind || "portfolio";
    if (preselectedParentId) {
      parentSel.value = String(preselectedParentId);
    }

    var syncKindUI = function () {
      var isSub = kindSel.value === "subproject";
      parentWrap.hidden = !isSub;
      childrenWrap.hidden = isSub;
      document.getElementById("modal-portfolio-title").textContent =
        isSub ? "Nuevo Subproyecto dentro de Cartera" : "Nueva Cartera Estratégica CENABAST";
      document.getElementById("btn-submit-portfolio").textContent =
        isSub ? "Crear Subproyecto" : "Crear Cartera";
    };
    kindSel.onchange = syncKindUI;
    syncKindUI();

    modal.hidden = false;
    document.getElementById("pf-name").focus();
  }

  function closeModal() {
    document.getElementById("modal-portfolio").hidden = true;
  }

  function handleCreatePortfolio(ev) {
    ev.preventDefault();
    var submitBtn = document.getElementById("btn-submit-portfolio");
    var kind = document.getElementById("pf-kind").value;
    var name = document.getElementById("pf-name").value.trim();
    var identifier = document.getElementById("pf-identifier").value.trim();
    var status = document.getElementById("pf-status").value;
    var desc = document.getElementById("pf-desc").value.trim();

    if (!name || !identifier) return;

    var payload = {
      name: kind === "portfolio" && name.toLowerCase().indexOf("cartera") === -1 && name.toLowerCase().indexOf("programa") === -1
        ? "Cartera: " + name
        : name,
      identifier: identifier,
      active: true,
      public: false,
      description: { raw: desc },
      _links: {
        status: { href: "/api/v3/project_statuses/" + status }
      }
    };

    if (kind === "subproject") {
      var parentId = document.getElementById("pf-parent").value;
      if (parentId) {
        payload._links.parent = { href: "/api/v3/projects/" + parentId };
      }
    }

    var selectedChildren = [];
    if (kind === "portfolio") {
      document.querySelectorAll('input[name="child_project"]:checked').forEach(function (chk) {
        selectedChildren.push(chk.value);
      });
    }

    submitBtn.disabled = true;
    API.createProject(payload).then(function (created) {
      if (selectedChildren.length === 0) return created;
      return Promise.all(selectedChildren.map(function (childId) {
        return API.updateProject(childId, {
          _links: { parent: { href: "/api/v3/projects/" + created.id } }
        });
      }));
    }).then(function () {
      closeModal();
      API.showToast("Registro creado exitosamente en OpenProject.");
      return loadAllData();
    }).catch(function (err) {
      API.showToast("Error al guardar: " + err.message, true);
    }).finally(function () {
      submitBtn.disabled = false;
    });
  }

  function loadAllData() {
    return Promise.all([
      API.fetchCurrentUser(),
      API.fetchAllProjects(),
      API.fetchWorkPackages(null)
    ]).then(function (res) {
      state.user = res[0];
      state.projects = res[1];
      state.workPackages = res[2];

      if (state.user && state.user.name) {
        document.getElementById("cb-user-name").textContent = state.user.name;
        document.getElementById("cb-user-avatar").textContent = API.initials(state.user.name);
      }
      renderAll();
    }).catch(function (err) {
      var viewport = document.getElementById("portfolios-viewport");
      viewport.innerHTML =
        '<div class="cb-empty-state"><h2 class="cb-empty-state__title">No se pudo cargar la información de carteras</h2><p>' +
        escapeHtml(err.message) + '</p></div>';
    });
  }

  function init() {
    document.getElementById("btn-new-portfolio").addEventListener("click", function () {
      openModal("portfolio", null);
    });
    document.getElementById("btn-refresh-portfolios").addEventListener("click", function () {
      loadAllData().then(function () { API.showToast("Datos sincronizados con OpenProject."); });
    });
    document.getElementById("btn-close-modal").addEventListener("click", closeModal);
    document.getElementById("btn-cancel-modal").addEventListener("click", closeModal);
    document.getElementById("form-portfolio").addEventListener("submit", handleCreatePortfolio);

    document.getElementById("pf-identifier").addEventListener("input", function () {
      state.identifierTouched = true;
    });
    document.getElementById("pf-name").addEventListener("input", function (ev) {
      if (!state.identifierTouched) {
        document.getElementById("pf-identifier").value = API.slugifyIdentifier(ev.target.value);
      }
    });

    document.getElementById("filter-search").addEventListener("input", function (ev) {
      state.search = ev.target.value.trim();
      renderAll();
    });
    document.getElementById("filter-status").addEventListener("change", function (ev) {
      state.statusFilter = ev.target.value;
      renderAll();
    });

    document.querySelectorAll(".cb-segmented__btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".cb-segmented__btn").forEach(function (b) {
          b.classList.remove("cb-segmented__btn--active");
          b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("cb-segmented__btn--active");
        btn.setAttribute("aria-selected", "true");
        state.viewMode = btn.getAttribute("data-view");
        renderAll();
      });
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeModal();
    });

    loadAllData().then(function () {
      var params = new URLSearchParams(window.location.search);
      if (params.get("new") === "1") {
        openModal("portfolio", null);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
