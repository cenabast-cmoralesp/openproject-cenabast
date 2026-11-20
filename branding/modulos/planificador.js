/**
 * =============================================================================
 * CENABAST - Controlador Clean-Room del Planificador de Equipos (S03 / S04)
 * Grilla interactiva Integrante x Día, Drag & Drop y sincronización /api/v3.
 * =============================================================================
 */
(function () {
  "use strict";

  var API = window.CenabastAPI;
  var DOW_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  var state = {
    user: null,
    projects: [],
    selectedProjectId: "",
    workPackages: [],
    catalogs: { types: [], priorities: [], statuses: [], assignees: [] },
    anchorMonday: API.startOfWeekMonday(new Date()),
    daysCount: 7,
    plannerMode: "calendar",
    showBacklog: true,
    draggedWpId: null
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isMilestoneType(typeHref) {
    var tid = API.idFromHref(typeHref);
    for (var i = 0; i < state.catalogs.types.length; i++) {
      var t = state.catalogs.types[i];
      if (String(t.id) === String(tid)) {
        return Boolean(t.isMilestone);
      }
    }
    return false;
  }

  function isClosedStatus(wp) {
    var stHref = wp._links && wp._links.status && wp._links.status.href;
    var sid = API.idFromHref(stHref);
    for (var i = 0; i < state.catalogs.statuses.length; i++) {
      if (String(state.catalogs.statuses[i].id) === String(sid)) {
        return Boolean(state.catalogs.statuses[i].isClosed);
      }
    }
    var title = ((wp._links && wp._links.status && wp._links.status.title) || "").toLowerCase();
    return title.indexOf("cerrad") !== -1 || title.indexOf("rechazad") !== -1;
  }

  function isHighPriority(wp) {
    var title = ((wp._links && wp._links.priority && wp._links.priority.title) || "").toLowerCase();
    return title.indexOf("alta") !== -1 || title.indexOf("inmediata") !== -1 || title.indexOf("high") !== -1 || title.indexOf("immediate") !== -1;
  }

  function getWindowDays() {
    var list = [];
    var total = state.daysCount;
    for (var i = 0; i < total; i++) {
      list.push(API.addDays(state.anchorMonday, i));
    }
    return list;
  }

  function collectMembers() {
    var map = {};

    if (state.user && state.user._links && state.user._links.self) {
      var meHref = state.user._links.self.href;
      map[meHref] = { href: meHref, name: state.user.name || "Usuario Actual", role: "Sesión activa" };
    }

    state.catalogs.assignees.forEach(function (a) {
      var href = a._links && a._links.self && a._links.self.href;
      if (!href) return;
      map[href] = {
        href: href,
        name: a.name || a.title || ("Integrante #" + a.id),
        role: a._type === "Group" ? "Grupo" : "Integrante habilitado"
      };
    });

    state.workPackages.forEach(function (wp) {
      var ass = wp._links && wp._links.assignee;
      if (ass && ass.href && !map[ass.href]) {
        map[ass.href] = { href: ass.href, name: ass.title || "Asignado", role: "Con paquetes activos" };
      }
    });

    var sorted = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return a.name.localeCompare(b.name, "es");
    });

    sorted.push({
      href: "__UNASSIGNED__",
      name: "Sin asignar (Pendientes)",
      role: "Arrastre a un profesional para asignar"
    });

    return sorted;
  }

  function updatePeriodHeader(days) {
    var first = days[0];
    var last = days[days.length - 1];
    var fmt = function (d) {
      return d.getDate() + " " + MONTH_SHORT[d.getMonth()] + " " + d.getFullYear();
    };
    document.getElementById("period-label").textContent = fmt(first) + " — " + fmt(last);
  }

  function renderBacklog() {
    var unscheduled = state.workPackages.filter(function (wp) {
      return !wp.startDate && !wp.dueDate && !wp.date && !isClosedStatus(wp);
    });

    document.getElementById("backlog-count").textContent = String(unscheduled.length);
    document.getElementById("backlog-badge").textContent = String(unscheduled.length);

    var container = document.getElementById("backlog-list");
    if (unscheduled.length === 0) {
      container.innerHTML = '<div style="padding:18px 8px;text-align:center;font-size:12.5px;color:var(--cb-text-muted);">Todos los paquetes abiertos cuentan con fechas asignadas.</div>';
      return;
    }

    container.innerHTML = unscheduled.map(function (wp) {
      var projTitle = (wp._links && wp._links.project && wp._links.project.title) || "";
      var typeTitle = (wp._links && wp._links.type && wp._links.type.title) || "Tarea";
      return (
        '<div class="cb-backlog-item" draggable="true" data-wp-id="' + wp.id + '">' +
        '  <div class="cb-backlog-item__id">#' + wp.id + ' · ' + escapeHtml(typeTitle) + (projTitle ? ' · ' + escapeHtml(projTitle) : '') + '</div>' +
        '  <div class="cb-backlog-item__title">' + escapeHtml(wp.subject) + '</div>' +
        '</div>'
      );
    }).join("");

    container.querySelectorAll(".cb-backlog-item").forEach(function (el) {
      var wpId = el.getAttribute("data-wp-id");
      el.addEventListener("dragstart", function (ev) {
        state.draggedWpId = wpId;
        ev.dataTransfer.setData("text/plain", wpId);
        ev.dataTransfer.effectAllowed = "move";
      });
      el.addEventListener("click", function () {
        openEditModal(wpId);
      });
    });
  }

  function renderResourceManagementView() {
    var days = getWindowDays();
    updatePeriodHeader(days);
    var winStartIso = API.formatISODate(days[0]);
    var winEndIso = API.formatISODate(days[days.length - 1]);
    var capacityHours = state.daysCount === 14 ? 80 : 40;
    var members = collectMembers();

    var html = '<div class="cb-table-wrap" style="border:0;box-shadow:none;"><table class="cb-table">';
    html += '<thead><tr><th>Profesional / Recurso</th><th>Paquetes en Periodo</th><th>Proyectos Asociados</th><th>Horas Asignadas</th><th>Disponibilidad</th><th>Ocupación Semanal</th><th>Estado Carga</th></tr></thead><tbody>';

    members.forEach(function (member) {
      var assignedWps = state.workPackages.filter(function (wp) {
        var assHref = (wp._links && wp._links.assignee && wp._links.assignee.href) || "__UNASSIGNED__";
        if (assHref !== member.href) return false;
        if (isClosedStatus(wp)) return false;
        var s = wp.startDate || wp.date || wp.dueDate;
        var e = wp.dueDate || wp.date || wp.startDate;
        if (!s || !e) return true;
        return !(e < winStartIso || s > winEndIso);
      });

      var hours = 0;
      var projSet = {};
      assignedWps.forEach(function (wp) {
        var h = API.parseISODurationHours(wp.estimatedTime);
        hours += h > 0 ? h : 4;
        var pName = wp._links && wp._links.project && wp._links.project.title;
        if (pName) projSet[pName] = true;
      });
      hours = Math.round(hours * 10) / 10;
      var freeHours = Math.max(0, Math.round((capacityHours - hours) * 10) / 10);
      var utilPct = member.href === "__UNASSIGNED__" ? 0 : Math.min(100, Math.round((hours / capacityHours) * 100));
      var overloaded = member.href !== "__UNASSIGNED__" && hours > capacityHours;

      var statusBadge = member.href === "__UNASSIGNED__"
        ? '<span class="cb-badge cb-badge--warning">Por asignar</span>'
        : (overloaded
            ? '<span class="cb-badge cb-badge--danger">Sobrecarga (' + Math.round((hours / capacityHours) * 100) + '%)</span>'
            : (hours === 0
                ? '<span class="cb-badge cb-badge--sky">100% Disponible</span>'
                : '<span class="cb-badge cb-badge--success">Carga Óptima</span>'));

      html += '<tr>';
      html += '  <td><strong>' + escapeHtml(member.name) + '</strong><div style="font-size:12px;color:var(--cb-text-muted);">' + escapeHtml(member.role) + '</div></td>';
      html += '  <td><strong>' + assignedWps.length + '</strong> paquete(s)</td>';
      html += '  <td style="font-size:12.5px;">' + (Object.keys(projSet).join(", ") || "—") + '</td>';
      html += '  <td><strong>' + hours + ' h</strong></td>';
      html += '  <td>' + (member.href === "__UNASSIGNED__" ? "—" : (freeHours + " h libres de " + capacityHours + " h")) + '</td>';
      html += '  <td style="min-width:140px;"><div class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + utilPct + '%;' + (overloaded ? 'background:var(--cb-danger);' : '') + '"></div></div><span class="cb-progress__label">' + (member.href === "__UNASSIGNED__" ? "—" : (utilPct + "%")) + '</span></div></td>';
      html += '  <td>' + statusBadge + '</td>';
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    document.getElementById("schedule-viewport").innerHTML = html;
  }

  function renderMainPlannerView() {
    if (state.plannerMode === "resources") {
      renderResourceManagementView();
    } else {
      renderScheduleGrid();
    }
  }

  function packIntervalsIntoTracks(items) {
    var sorted = items.slice().sort(function (a, b) {
      if (a.startIdx !== b.startIdx) return a.startIdx - b.startIdx;
      return (b.endIdx - b.startIdx) - (a.endIdx - a.startIdx);
    });
    var trackEnds = [];
    sorted.forEach(function (item) {
      var placed = false;
      for (var t = 0; t < trackEnds.length; t++) {
        if (item.startIdx > trackEnds[t]) {
          item.track = t + 1;
          trackEnds[t] = item.endIdx;
          placed = true;
          break;
        }
      }
      if (!placed) {
        trackEnds.push(item.endIdx);
        item.track = trackEnds.length;
      }
    });
    return { items: sorted, trackCount: Math.max(1, trackEnds.length) };
  }

  function renderScheduleGrid() {
    var days = getWindowDays();
    updatePeriodHeader(days);

    var winStartIso = API.formatISODate(days[0]);
    var winEndIso = API.formatISODate(days[days.length - 1]);
    var todayIso = API.formatISODate(new Date());
    var members = collectMembers();

    var minColPx = state.daysCount > 7 ? 78 : 115;
    var daysGridTemplate = "repeat(" + days.length + ", minmax(" + minColPx + "px, 1fr))";
    var outerGridTemplate = "230px minmax(" + (days.length * minColPx) + "px, 1fr)";

    var html = '';
    html += '<div class="cb-schedule-header" style="grid-template-columns:' + outerGridTemplate + ';">';
    html += '  <div class="cb-schedule-member-col-head">Integrante / Capacidad</div>';
    html += '  <div style="display:grid;grid-template-columns:' + daysGridTemplate + ';">';
    days.forEach(function (d) {
      var iso = API.formatISODate(d);
      var isToday = iso === todayIso;
      html += '<div class="cb-schedule-day-head' + (isToday ? ' cb-schedule-day-head--today' : '') + '">';
      html += '  <div class="cb-schedule-day-head__dow">' + DOW_SHORT[d.getDay()] + '</div>';
      html += '  <div class="cb-schedule-day-head__num">' + d.getDate() + ' ' + MONTH_SHORT[d.getMonth()] + '</div>';
      html += '</div>';
    });
    html += '  </div>';
    html += '</div>';

    members.forEach(function (member) {
      var laneWps = [];
      var weeklyHours = 0;

      state.workPackages.forEach(function (wp) {
        var assHref = (wp._links && wp._links.assignee && wp._links.assignee.href) || "__UNASSIGNED__";
        if (assHref !== member.href) return;

        var rawStart = wp.startDate || wp.date || wp.dueDate;
        var rawEnd = wp.dueDate || wp.date || wp.startDate;
        if (!rawStart || !rawEnd) return;
        if (rawEnd < winStartIso || rawStart > winEndIso) return;

        var clampedStart = rawStart < winStartIso ? winStartIso : rawStart;
        var clampedEnd = rawEnd > winEndIso ? winEndIso : rawEnd;

        var startIdx = 0;
        var endIdx = days.length - 1;
        for (var i = 0; i < days.length; i++) {
          var dIso = API.formatISODate(days[i]);
          if (dIso === clampedStart) startIdx = i;
          if (dIso === clampedEnd) endIdx = i;
        }
        if (endIdx < startIdx) endIdx = startIdx;

        var estH = API.parseISODurationHours(wp.estimatedTime);
        weeklyHours += estH > 0 ? estH : 4;

        laneWps.push({
          wp: wp,
          startIdx: startIdx,
          endIdx: endIdx
        });
      });

      var packed = packIntervalsIntoTracks(laneWps);
      var capacityLimit = state.daysCount === 14 ? 80 : 40;
      var overloaded = member.href !== "__UNASSIGNED__" && weeklyHours > capacityLimit;
      var badgeCls = member.href === "__UNASSIGNED__"
        ? "cb-badge--neutral"
        : (overloaded ? "cb-badge--danger" : (laneWps.length > 0 ? "cb-badge--sky" : "cb-badge--neutral"));

      html += '<div class="cb-member-lane" style="grid-template-columns:' + outerGridTemplate + ';">';
      html += '  <div class="cb-member-info">';
      html += '    <div class="cb-member-info__top">';
      html += '      <div class="cb-avatar">' + escapeHtml(member.href === "__UNASSIGNED__" ? "?" : API.initials(member.name)) + '</div>';
      html += '      <div>';
      html += '        <div class="cb-member-info__name">' + escapeHtml(member.name) + '</div>';
      html += '        <div class="cb-member-info__role">' + escapeHtml(member.role) + '</div>';
      html += '      </div>';
      html += '    </div>';
      html += '    <div><span class="cb-badge ' + badgeCls + '">' + laneWps.length + ' paq. · ' + Math.round(weeklyHours) + 'h' + (member.href !== "__UNASSIGNED__" ? ' / ' + capacityLimit + 'h' : '') + '</span></div>';
      html += '  </div>';

      var totalRows = packed.trackCount + 1;
      html += '  <div class="cb-member-timeline" style="grid-template-columns:' + daysGridTemplate + ';">';

      days.forEach(function (d, colIdx) {
        var iso = API.formatISODate(d);
        var isToday = iso === todayIso;
        var isWeekend = d.getDay() === 0 || d.getDay() === 6;
        html += '<div class="cb-day-dropzone' +
          (isToday ? ' cb-day-dropzone--today' : '') +
          (isWeekend ? ' cb-day-dropzone--weekend' : '') +
          '" style="grid-column:' + (colIdx + 1) + ';grid-row:1 / span ' + totalRows + ';" ' +
          'data-assignee="' + escapeHtml(member.href) + '" data-date="' + iso + '">' +
          '<button type="button" class="cb-day-add-btn" title="Planificar paquete en ' + iso + '" data-assignee="' + escapeHtml(member.href) + '" data-date="' + iso + '">+</button>' +
          '</div>';
      });

      packed.items.forEach(function (entry) {
        var wp = entry.wp;
        var cls = "cb-wp-bar";
        if (isClosedStatus(wp)) {
          cls += " cb-wp-bar--closed";
        } else if (isHighPriority(wp)) {
          cls += " cb-wp-bar--high";
        }
        var pct = typeof wp.percentageDone === "number" ? wp.percentageDone + "%" : "";
        html += '<div class="' + cls + '" draggable="true" data-wp-id="' + wp.id + '" ' +
          'style="grid-column:' + (entry.startIdx + 1) + ' / ' + (entry.endIdx + 2) + ';grid-row:' + entry.track + ';z-index:3;" ' +
          'title="#' + wp.id + ' ' + escapeHtml(wp.subject) + '">' +
          '<span class="cb-wp-bar__title">#' + wp.id + ' ' + escapeHtml(wp.subject) + '</span>' +
          '<span class="cb-wp-bar__meta">' + escapeHtml(pct) + '</span>' +
          '</div>';
      });

      html += '  </div>';
      html += '</div>';
    });

    var viewport = document.getElementById("schedule-viewport");
    viewport.innerHTML = html;
    bindGridEvents();
  }

  function bindGridEvents() {
    var viewport = document.getElementById("schedule-viewport");

    viewport.querySelectorAll(".cb-wp-bar").forEach(function (bar) {
      var wpId = bar.getAttribute("data-wp-id");
      bar.addEventListener("dragstart", function (ev) {
        state.draggedWpId = wpId;
        ev.dataTransfer.setData("text/plain", wpId);
        ev.dataTransfer.effectAllowed = "move";
      });
      bar.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openEditModal(wpId);
      });
    });

    viewport.querySelectorAll(".cb-day-add-btn").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openCreateModal(btn.getAttribute("data-assignee"), btn.getAttribute("data-date"));
      });
    });

    viewport.querySelectorAll(".cb-day-dropzone").forEach(function (zone) {
      zone.addEventListener("dragover", function (ev) {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
        zone.classList.add("cb-day-dropzone--dragover");
      });
      zone.addEventListener("dragleave", function () {
        zone.classList.remove("cb-day-dropzone--dragover");
      });
      zone.addEventListener("drop", function (ev) {
        ev.preventDefault();
        zone.classList.remove("cb-day-dropzone--dragover");
        var wpId = ev.dataTransfer.getData("text/plain") || state.draggedWpId;
        if (!wpId) return;
        handleDropWorkPackage(
          wpId,
          zone.getAttribute("data-assignee"),
          zone.getAttribute("data-date")
        );
      });
    });
  }

  function handleDropWorkPackage(wpId, targetAssigneeHref, targetDateIso) {
    var wp = null;
    for (var i = 0; i < state.workPackages.length; i++) {
      if (String(state.workPackages[i].id) === String(wpId)) {
        wp = state.workPackages[i];
        break;
      }
    }
    if (!wp) return;

    var typeHref = wp._links && wp._links.type && wp._links.type.href;
    var milestone = isMilestoneType(typeHref) || (Boolean(wp.date) && !wp.startDate && !wp.dueDate);

    var patch = {
      lockVersion: wp.lockVersion,
      _links: {
        assignee: {
          href: targetAssigneeHref === "__UNASSIGNED__" ? null : targetAssigneeHref
        }
      }
    };

    if (milestone) {
      patch.date = targetDateIso;
    } else {
      var durationDays = 0;
      if (wp.startDate && wp.dueDate) {
        var d0 = API.parseLocalDate(wp.startDate);
        var d1 = API.parseLocalDate(wp.dueDate);
        if (d0 && d1 && d1 >= d0) {
          durationDays = Math.round((d1.getTime() - d0.getTime()) / 86400000);
        }
      }
      var newStart = API.parseLocalDate(targetDateIso);
      var newEnd = API.addDays(newStart, durationDays);
      patch.startDate = targetDateIso;
      patch.dueDate = API.formatISODate(newEnd);
    }

    API.updateWorkPackage(wp.id, patch).then(function () {
      API.showToast("Paquete #" + wp.id + " reprogramado para el " + targetDateIso + ".");
      return refreshScheduleData();
    }).catch(function (err) {
      API.showToast("No se pudo reprogramar #" + wp.id + ": " + err.message, true);
    });
  }

  function populateModalSelects(activeProjectId) {
    var projSel = document.getElementById("wp-project");
    projSel.innerHTML = state.projects.map(function (p) {
      return '<option value="' + p.id + '">' + escapeHtml(p.name) + '</option>';
    }).join("");
    if (activeProjectId) projSel.value = String(activeProjectId);

    var typeSel = document.getElementById("wp-type");
    typeSel.innerHTML = state.catalogs.types.map(function (t) {
      return '<option value="' + escapeHtml(t._links.self.href) + '">' + escapeHtml(t.name) + '</option>';
    }).join("");

    var prioSel = document.getElementById("wp-priority");
    prioSel.innerHTML = state.catalogs.priorities.map(function (pr) {
      return '<option value="' + escapeHtml(pr._links.self.href) + '">' + escapeHtml(pr.name) + '</option>';
    }).join("");
    state.catalogs.priorities.forEach(function (pr) {
      if ((pr.name || "").toLowerCase().indexOf("normal") !== -1) {
        prioSel.value = pr._links.self.href;
      }
    });

    var statusSel = document.getElementById("wp-status");
    statusSel.innerHTML = state.catalogs.statuses.map(function (s) {
      return '<option value="' + escapeHtml(s._links.self.href) + '">' + escapeHtml(s.name) + '</option>';
    }).join("");

    var members = collectMembers();
    var assSel = document.getElementById("wp-assignee");
    assSel.innerHTML = '<option value="">— Sin asignar —</option>' +
      members.filter(function (m) { return m.href !== "__UNASSIGNED__"; }).map(function (m) {
        return '<option value="' + escapeHtml(m.href) + '">' + escapeHtml(m.name) + '</option>';
      }).join("");
  }

  function syncDueFieldVisibility() {
    var typeHref = document.getElementById("wp-type").value;
    var milestone = isMilestoneType(typeHref);
    document.getElementById("wp-due-field").hidden = milestone;
    document.getElementById("wp-due").required = !milestone;
  }

  function openCreateModal(assigneeHref, dateIso) {
    if (state.projects.length === 0) {
      API.showToast("Cree primero un proyecto o cartera en OpenProject.", true);
      return;
    }
    var defaultProj = state.selectedProjectId || String(state.projects[0].id);
    populateModalSelects(defaultProj);

    document.getElementById("wp-id").value = "";
    document.getElementById("wp-lock-version").value = "";
    document.getElementById("wp-subject").value = "";
    document.getElementById("wp-project-field").hidden = false;

    var startIso = dateIso || API.formatISODate(new Date());
    var endIso = API.formatISODate(API.addDays(API.parseLocalDate(startIso), 2));
    document.getElementById("wp-start").value = startIso;
    document.getElementById("wp-due").value = endIso;
    document.getElementById("wp-hours").value = "8";
    document.getElementById("wp-progress").value = "0";
    document.getElementById("wp-progress-val").textContent = "0";

    if (assigneeHref && assigneeHref !== "__UNASSIGNED__") {
      document.getElementById("wp-assignee").value = assigneeHref;
    }

    document.getElementById("modal-wp-title").textContent = "Planificar Nuevo Paquete de Trabajo";
    document.getElementById("wp-open-native").hidden = true;
    syncDueFieldVisibility();

    document.getElementById("modal-wp").hidden = false;
    document.getElementById("wp-subject").focus();
  }

  function openEditModal(wpId) {
    var wp = null;
    for (var i = 0; i < state.workPackages.length; i++) {
      if (String(state.workPackages[i].id) === String(wpId)) {
        wp = state.workPackages[i];
        break;
      }
    }
    if (!wp) return;

    var projHref = wp._links && wp._links.project && wp._links.project.href;
    var projId = API.idFromHref(projHref);
    populateModalSelects(projId);

    document.getElementById("wp-id").value = String(wp.id);
    document.getElementById("wp-lock-version").value = String(wp.lockVersion);
    document.getElementById("wp-subject").value = wp.subject || "";
    document.getElementById("wp-project-field").hidden = true;

    if (wp._links && wp._links.type) document.getElementById("wp-type").value = wp._links.type.href;
    if (wp._links && wp._links.priority) document.getElementById("wp-priority").value = wp._links.priority.href;
    if (wp._links && wp._links.status) document.getElementById("wp-status").value = wp._links.status.href;
    document.getElementById("wp-assignee").value = (wp._links && wp._links.assignee && wp._links.assignee.href) || "";

    var startIso = wp.startDate || wp.date || API.formatISODate(new Date());
    var dueIso = wp.dueDate || wp.date || startIso;
    document.getElementById("wp-start").value = startIso;
    document.getElementById("wp-due").value = dueIso;

    var estH = API.parseISODurationHours(wp.estimatedTime);
    document.getElementById("wp-hours").value = estH > 0 ? String(estH) : "";

    var pct = typeof wp.percentageDone === "number" ? wp.percentageDone : 0;
    document.getElementById("wp-progress").value = String(pct);
    document.getElementById("wp-progress-val").textContent = String(pct);

    document.getElementById("modal-wp-title").textContent = "Editar Paquete #" + wp.id;
    var nativeLink = document.getElementById("wp-open-native");
    nativeLink.href = "/work_packages/" + wp.id;
    nativeLink.hidden = false;
    syncDueFieldVisibility();

    document.getElementById("modal-wp").hidden = false;
  }

  function closeWpModal() {
    document.getElementById("modal-wp").hidden = true;
  }

  function handleSaveWorkPackage(ev) {
    ev.preventDefault();
    var submitBtn = document.getElementById("btn-submit-wp");
    var wpId = document.getElementById("wp-id").value;
    var subject = document.getElementById("wp-subject").value.trim();
    var projectId = document.getElementById("wp-project").value;
    var typeHref = document.getElementById("wp-type").value;
    var prioHref = document.getElementById("wp-priority").value;
    var statusHref = document.getElementById("wp-status").value;
    var assigneeHref = document.getElementById("wp-assignee").value;
    var startIso = document.getElementById("wp-start").value;
    var dueIso = document.getElementById("wp-due").value || startIso;
    var hoursVal = document.getElementById("wp-hours").value;
    var pctVal = parseInt(document.getElementById("wp-progress").value, 10) || 0;

    if (!subject || !startIso) return;
    if (!isMilestoneType(typeHref) && dueIso < startIso) {
      API.showToast("La fecha de término no puede ser anterior a la fecha de inicio.", true);
      return;
    }

    var body = {
      subject: subject,
      percentageDone: pctVal,
      _links: {
        type: { href: typeHref },
        priority: { href: prioHref },
        status: { href: statusHref },
        assignee: { href: assigneeHref || null }
      }
    };

    var isoDur = API.formatISODurationHours(hoursVal);
    if (isoDur) body.estimatedTime = isoDur;

    if (isMilestoneType(typeHref)) {
      body.date = startIso;
    } else {
      body.startDate = startIso;
      body.dueDate = dueIso;
    }

    submitBtn.disabled = true;
    var op = wpId
      ? API.updateWorkPackage(wpId, Object.assign({ lockVersion: parseInt(document.getElementById("wp-lock-version").value, 10) }, body))
      : API.createWorkPackage(projectId, body);

    op.then(function () {
      closeWpModal();
      API.showToast(wpId ? "Paquete actualizado correctamente." : "Paquete creado y asignado en OpenProject.");
      return refreshScheduleData();
    }).catch(function (err) {
      API.showToast("No se pudo guardar: " + err.message, true);
    }).finally(function () {
      submitBtn.disabled = false;
    });
  }

  function refreshScheduleData() {
    var pid = state.selectedProjectId || null;
    return Promise.all([
      API.fetchWorkPackages(pid),
      API.fetchCatalogs(pid)
    ]).then(function (res) {
      state.workPackages = res[0];
      state.catalogs = res[1];
      renderBacklog();
      renderMainPlannerView();
    });
  }

  function resolveInitialProjectParam(projects) {
    var params = new URLSearchParams(window.location.search);
    var raw = params.get("project");
    if (!raw) return "";
    for (var i = 0; i < projects.length; i++) {
      if (String(projects[i].id) === raw || projects[i].identifier === raw) {
        return String(projects[i].id);
      }
    }
    return "";
  }

  function init() {
    document.getElementById("btn-toggle-backlog").addEventListener("click", function () {
      state.showBacklog = !state.showBacklog;
      document.getElementById("backlog-panel").hidden = !state.showBacklog;
      var layout = document.getElementById("planner-layout");
      if (state.showBacklog) {
        layout.classList.add("cb-planner-layout--with-backlog");
      } else {
        layout.classList.remove("cb-planner-layout--with-backlog");
      }
    });

    document.getElementById("btn-new-wp").addEventListener("click", function () {
      openCreateModal(null, API.formatISODate(new Date()));
    });

    document.getElementById("btn-prev-period").addEventListener("click", function () {
      state.anchorMonday = API.addDays(state.anchorMonday, -(state.daysCount === 14 ? 14 : 7));
      renderMainPlannerView();
    });
    document.getElementById("btn-next-period").addEventListener("click", function () {
      state.anchorMonday = API.addDays(state.anchorMonday, state.daysCount === 14 ? 14 : 7);
      renderMainPlannerView();
    });
    document.getElementById("btn-today").addEventListener("click", function () {
      state.anchorMonday = API.startOfWeekMonday(new Date());
      renderMainPlannerView();
    });

    var urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("mode") === "resources") {
      state.plannerMode = "resources";
    }
    document.querySelectorAll(".cb-segmented__btn[data-planner-mode]").forEach(function (btn) {
      if (btn.getAttribute("data-planner-mode") === state.plannerMode) {
        btn.classList.add("cb-segmented__btn--active");
      } else {
        btn.classList.remove("cb-segmented__btn--active");
      }
      btn.addEventListener("click", function () {
        document.querySelectorAll(".cb-segmented__btn[data-planner-mode]").forEach(function (b) {
          b.classList.remove("cb-segmented__btn--active");
        });
        btn.classList.add("cb-segmented__btn--active");
        state.plannerMode = btn.getAttribute("data-planner-mode");
        renderMainPlannerView();
      });
    });

    document.querySelectorAll(".cb-segmented__btn[data-days]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".cb-segmented__btn[data-days]").forEach(function (b) {
          b.classList.remove("cb-segmented__btn--active");
        });
        btn.classList.add("cb-segmented__btn--active");
        state.daysCount = parseInt(btn.getAttribute("data-days"), 10) || 7;
        renderMainPlannerView();
      });
    });

    document.getElementById("sel-project").addEventListener("change", function (ev) {
      state.selectedProjectId = ev.target.value;
      var url = new URL(window.location.href);
      if (state.selectedProjectId) {
        url.searchParams.set("project", state.selectedProjectId);
      } else {
        url.searchParams.delete("project");
      }
      window.history.replaceState({}, "", url.toString());
      refreshScheduleData();
    });

    document.getElementById("wp-type").addEventListener("change", syncDueFieldVisibility);
    document.getElementById("wp-progress").addEventListener("input", function (ev) {
      document.getElementById("wp-progress-val").textContent = ev.target.value;
    });

    document.getElementById("btn-close-wp-modal").addEventListener("click", closeWpModal);
    document.getElementById("btn-cancel-wp-modal").addEventListener("click", closeWpModal);
    document.getElementById("form-wp").addEventListener("submit", handleSaveWorkPackage);

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeWpModal();
    });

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

      var selProj = document.getElementById("sel-project");
      selProj.innerHTML = '<option value="">Todos los proyectos activos (' + state.projects.length + ')</option>' +
        state.projects.map(function (p) {
          return '<option value="' + p.id + '">' + escapeHtml(p.name) + '</option>';
        }).join("");

      state.selectedProjectId = resolveInitialProjectParam(state.projects);
      selProj.value = state.selectedProjectId;

      return refreshScheduleData();
    }).catch(function (err) {
      document.getElementById("schedule-viewport").innerHTML =
        '<div style="padding:24px;"><div class="cb-empty-state"><h2 class="cb-empty-state__title">Error al inicializar el Planificador</h2><p>' +
        escapeHtml(err.message) + '</p></div></div>';
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
