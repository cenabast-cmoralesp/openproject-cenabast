/**
 * =============================================================================
 * CENABAST - Controlador Clean-Room de Paquetes Compartidos (S05)
 * Cubre las bandejas "Compartido con usuarios" y "Compartido conmigo" sobre /api/v3.
 * =============================================================================
 */
(function () {
  "use strict";

  var API = window.CenabastAPI;

  var state = {
    user: null,
    projects: [],
    users: [],
    workPackages: [],
    watchersByWp: {},
    mode: "shared_with_users",
    projectFilter: "",
    search: ""
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isClosed(wp) {
    var st = ((wp._links && wp._links.status && wp._links.status.title) || "").toLowerCase();
    return st.indexOf("cerrad") !== -1 || st.indexOf("rechazad") !== -1 || st.indexOf("closed") !== -1;
  }

  function buildParticipantsForWp(wp) {
    var people = [];
    var seen = {};
    var addPerson = function (href, name, relation, removableWatcherId) {
      if (!href || seen[href + ":" + relation]) return;
      seen[href + ":" + relation] = true;
      people.push({
        href: href,
        id: API.idFromHref(href),
        name: name || "Usuario",
        relation: relation,
        removableWatcherId: removableWatcherId || null
      });
    };

    var resp = wp._links && wp._links.responsible;
    if (resp && resp.href) addPerson(resp.href, resp.title, "Encargado", null);

    var ass = wp._links && wp._links.assignee;
    if (ass && ass.href) addPerson(ass.href, ass.title, "Asignado", null);

    var watchers = state.watchersByWp[String(wp.id)] || [];
    watchers.forEach(function (w) {
      var wHref = w._links && w._links.self && w._links.self.href;
      if (wHref) addPerson(wHref, w.name || w.title, "Colaborador", w.id || API.idFromHref(wHref));
    });

    return people;
  }

  function isSharedWithUsers(wp) {
    var authorHref = wp._links && wp._links.author && wp._links.author.href;
    var watchers = state.watchersByWp[String(wp.id)] || [];
    if (watchers.length > 0) {
      var nonAuthorWatchers = watchers.filter(function (w) {
        return (w._links && w._links.self && w._links.self.href) !== authorHref;
      });
      if (nonAuthorWatchers.length > 0 || watchers.length >= 1) return true;
    }
    var respHref = wp._links && wp._links.responsible && wp._links.responsible.href;
    var assHref = wp._links && wp._links.assignee && wp._links.assignee.href;
    if (respHref && respHref !== authorHref) return true;
    if (assHref && assHref !== authorHref) return true;
    return false;
  }

  function isSharedWithMe(wp) {
    if (!state.user || !state.user._links || !state.user._links.self) return false;
    var meHref = state.user._links.self.href;
    var respHref = wp._links && wp._links.responsible && wp._links.responsible.href;
    var assHref = wp._links && wp._links.assignee && wp._links.assignee.href;
    if (respHref === meHref || assHref === meHref) return true;

    var watchers = state.watchersByWp[String(wp.id)] || [];
    for (var i = 0; i < watchers.length; i++) {
      var wHref = watchers[i]._links && watchers[i]._links.self && watchers[i]._links.self.href;
      if (wHref === meHref) return true;
    }
    return false;
  }

  function matchesFilters(wp) {
    if (state.projectFilter) {
      var pHref = wp._links && wp._links.project && wp._links.project.href;
      if (String(API.idFromHref(pHref)) !== String(state.projectFilter)) return false;
    }
    if (state.search) {
      var q = state.search.toLowerCase();
      var parts = buildParticipantsForWp(wp).map(function (p) { return p.name; }).join(" ");
      var hay = ("#" + wp.id + " " + (wp.subject || "") + " " + parts).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  function renderKPIs() {
    var sharedUsersList = state.workPackages.filter(isSharedWithUsers);
    var sharedMeList = state.workPackages.filter(isSharedWithMe);
    var activeShared = sharedUsersList.filter(function (wp) { return !isClosed(wp); });

    document.getElementById("kpi-shared-users").textContent = String(sharedUsersList.length);
    document.getElementById("kpi-shared-me").textContent = String(sharedMeList.length);
    document.getElementById("kpi-shared-open").textContent = String(activeShared.length);
    document.getElementById("kpi-shared-people").textContent = String(state.users.length);
  }

  function renderTable() {
    renderKPIs();

    var titleEl = document.getElementById("shared-page-title");
    titleEl.textContent = state.mode === "shared_with_me"
      ? "Paquetes de Trabajo — Compartido Conmigo"
      : "Paquetes de Trabajo — Compartido con Usuarios";

    var baseList = state.mode === "shared_with_me"
      ? state.workPackages.filter(isSharedWithMe)
      : state.workPackages.filter(isSharedWithUsers);

    var filtered = baseList.filter(matchesFilters);
    var viewport = document.getElementById("shared-viewport");

    if (filtered.length === 0) {
      viewport.innerHTML =
        '<div class="cb-empty-state">' +
        '  <h2 class="cb-empty-state__title">' +
        (state.mode === "shared_with_me"
          ? "Aún no tienes paquetes compartidos contigo con este filtro"
          : "No hay paquetes compartidos con otros usuarios todavía") +
        '  </h2>' +
        '  <p>Haz clic en <strong>"+ Compartir Paquete con Usuario"</strong> arriba a la derecha para compartir cualquier paquete de trabajo con integrantes de CENABAST.</p>' +
        '</div>';
      return;
    }

    var html = '<div class="cb-table-wrap"><table class="cb-table">';
    html += '<thead><tr><th>ID</th><th>Asunto</th><th>Proyecto</th><th>Tipo / Estado</th><th>Usuarios Vinculados</th><th>Avance</th><th>Acciones</th></tr></thead><tbody>';

    filtered.forEach(function (wp) {
      var projTitle = (wp._links && wp._links.project && wp._links.project.title) || "—";
      var typeTitle = (wp._links && wp._links.type && wp._links.type.title) || "Tarea";
      var statusTitle = (wp._links && wp._links.status && wp._links.status.title) || "Abierto";
      var pct = typeof wp.percentageDone === "number" ? wp.percentageDone : 0;
      var people = buildParticipantsForWp(wp);

      html += '<tr>';
      html += '  <td style="font-family:var(--cb-font-mono);font-weight:700;">#' + wp.id + '</td>';
      html += '  <td><a class="cb-project-tile__name" href="/work_packages/' + wp.id + '">' + escapeHtml(wp.subject) + '</a></td>';
      html += '  <td>' + escapeHtml(projTitle) + '</td>';
      html += '  <td><span class="cb-badge cb-badge--neutral">' + escapeHtml(typeTitle) + '</span> <span class="cb-badge ' + (isClosed(wp) ? 'cb-badge--neutral' : 'cb-badge--sky') + '">' + escapeHtml(statusTitle) + '</span></td>';
      html += '  <td><div style="display:flex;flex-wrap:wrap;gap:6px;">';
      people.forEach(function (person) {
        html += '<span class="cb-badge cb-badge--sky" title="' + escapeHtml(person.relation) + '">' +
                escapeHtml(person.name) + ' <small>(' + escapeHtml(person.relation) + ')</small></span>';
      });
      html += '  </div></td>';
      html += '  <td style="min-width:120px;"><div class="cb-progress"><div class="cb-progress__track"><div class="cb-progress__bar" style="width:' + pct + '%"></div></div><span class="cb-progress__label">' + pct + '%</span></div></td>';
      html += '  <td><div class="cb-actions">' +
              '    <button type="button" class="cb-btn cb-btn--sm js-manage-wp-share" data-wp-id="' + wp.id + '">Gestionar acceso</button>' +
              '    <a class="cb-btn cb-btn--sm cb-btn--primary" href="/work_packages/' + wp.id + '">Abrir</a>' +
              '  </div></td>';
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    viewport.innerHTML = html;

    viewport.querySelectorAll(".js-manage-wp-share").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openShareModal(btn.getAttribute("data-wp-id"));
      });
    });
  }

  function renderCurrentWatchersInModal(wpId) {
    var wrap = document.getElementById("sh-current-watchers-wrap");
    var box = document.getElementById("sh-current-watchers");
    var watchers = state.watchersByWp[String(wpId)] || [];
    if (watchers.length === 0) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    box.innerHTML = watchers.map(function (w) {
      var uid = w.id || API.idFromHref(w._links && w._links.self && w._links.self.href);
      return '<span class="cb-badge cb-badge--sky" style="gap:6px;">' +
        escapeHtml(w.name || w.title || "Usuario") +
        ' <button type="button" class="js-remove-watcher" data-wp-id="' + wpId + '" data-uid="' + uid + '" style="border:0;background:transparent;font-weight:700;cursor:pointer;color:#000000;" title="Revocar seguimiento">&times;</button></span>';
    }).join("");

    box.querySelectorAll(".js-remove-watcher").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var wid = btn.getAttribute("data-wp-id");
        var uid = btn.getAttribute("data-uid");
        API.removeWatcher(wid, uid).then(function () {
          API.showToast("Colaborador desvinculado del paquete #" + wid + ".");
          return API.fetchWatchers(wid);
        }).then(function (fresh) {
          state.watchersByWp[String(wid)] = fresh;
          renderCurrentWatchersInModal(wid);
          renderTable();
        }).catch(function (err) {
          API.showToast("No se pudo desvincular: " + err.message, true);
        });
      });
    });
  }

  function openShareModal(preselectedWpId) {
    if (state.workPackages.length === 0) {
      API.showToast("No existen paquetes de trabajo aún para compartir.", true);
      return;
    }

    var wpSel = document.getElementById("sh-wp");
    wpSel.innerHTML = state.workPackages.map(function (wp) {
      var pName = (wp._links && wp._links.project && wp._links.project.title) || "";
      return '<option value="' + wp.id + '">#' + wp.id + ' — ' + escapeHtml(wp.subject) + (pName ? ' (' + escapeHtml(pName) + ')' : '') + '</option>';
    }).join("");
    if (preselectedWpId) wpSel.value = String(preselectedWpId);

    var userSel = document.getElementById("sh-user");
    userSel.innerHTML = state.users.map(function (u) {
      var href = (u._links && u._links.self && u._links.self.href) || ("/api/v3/users/" + u.id);
      return '<option value="' + escapeHtml(href) + '">' + escapeHtml(u.name || u.title || ("Usuario #" + u.id)) + '</option>';
    }).join("");

    document.getElementById("sh-note").value = "";
    renderCurrentWatchersInModal(wpSel.value);

    wpSel.onchange = function () {
      renderCurrentWatchersInModal(wpSel.value);
    };

    document.getElementById("modal-share").hidden = false;
  }

  function closeShareModal() {
    document.getElementById("modal-share").hidden = true;
  }

  function handleShareSubmit(ev) {
    ev.preventDefault();
    var submitBtn = document.getElementById("btn-submit-share");
    var wpId = document.getElementById("sh-wp").value;
    var userHref = document.getElementById("sh-user").value;
    var roleMode = document.getElementById("sh-role-mode").value;
    var note = document.getElementById("sh-note").value.trim();

    var wp = state.workPackages.find(function (x) { return String(x.id) === String(wpId); });
    if (!wp || !userHref) return;

    var projHref = wp._links && wp._links.project && wp._links.project.href;
    var projId = API.idFromHref(projHref);

    submitBtn.disabled = true;
    API.addWatcher(wpId, projId, userHref).then(function () {
      if (roleMode === "responsible") {
        return API.updateWorkPackage(wpId, { _links: { responsible: { href: userHref } } });
      }
      if (roleMode === "assignee") {
        return API.updateWorkPackage(wpId, { _links: { assignee: { href: userHref } } });
      }
      return null;
    }).then(function () {
      if (note) {
        return API.addWorkPackageComment(wpId, note);
      }
      return null;
    }).then(function () {
      closeShareModal();
      API.showToast("Paquete #" + wpId + " compartido correctamente.");
      return loadAllData();
    }).catch(function (err) {
      API.showToast("Error al compartir paquete: " + err.message, true);
    }).finally(function () {
      submitBtn.disabled = false;
    });
  }

  function syncModeTabs() {
    document.querySelectorAll(".cb-segmented__btn[data-mode]").forEach(function (btn) {
      var active = btn.getAttribute("data-mode") === state.mode;
      if (active) {
        btn.classList.add("cb-segmented__btn--active");
        btn.setAttribute("aria-selected", "true");
      } else {
        btn.classList.remove("cb-segmented__btn--active");
        btn.setAttribute("aria-selected", "false");
      }
    });
  }

  function loadAllData() {
    return Promise.all([
      API.fetchCurrentUser(),
      API.fetchAllProjects(),
      API.fetchWorkPackages(null),
      API.fetchShareableUsers(null)
    ]).then(function (res) {
      state.user = res[0];
      state.projects = res[1];
      state.workPackages = res[2];

      var userList = res[3] || [];
      if (state.user && state.user._links && state.user._links.self) {
        var meHref = state.user._links.self.href;
        var hasMe = userList.some(function (u) {
          return u._links && u._links.self && u._links.self.href === meHref;
        });
        if (!hasMe) userList.unshift(state.user);
      }
      state.users = userList;

      if (state.user && state.user.name) {
        document.getElementById("cb-user-name").textContent = state.user.name;
        document.getElementById("cb-user-avatar").textContent = API.initials(state.user.name);
      }

      var projSel = document.getElementById("sel-shared-project");
      var prevVal = state.projectFilter;
      projSel.innerHTML = '<option value="">Todos los proyectos (' + state.projects.length + ')</option>' +
        state.projects.map(function (p) {
          return '<option value="' + p.id + '">' + escapeHtml(p.name) + '</option>';
        }).join("");

      var params = new URLSearchParams(window.location.search);
      var projParam = params.get("project");
      if (projParam && !prevVal) {
        var found = state.projects.find(function (p) {
          return String(p.id) === projParam || p.identifier === projParam;
        });
        if (found) {
          state.projectFilter = String(found.id);
          document.getElementById("btn-back-wp").href = "/projects/" + encodeURIComponent(found.identifier) + "/work_packages";
        }
      }
      projSel.value = state.projectFilter;

      // Cargar observadores de los primeros 60 paquetes activos en paralelo ligero
      var sample = state.workPackages.slice(0, 60);
      return Promise.all(sample.map(function (wp) {
        return API.fetchWatchers(wp.id).then(function (list) {
          state.watchersByWp[String(wp.id)] = list;
        });
      }));
    }).then(function () {
      renderTable();
    }).catch(function (err) {
      document.getElementById("shared-viewport").innerHTML =
        '<div class="cb-empty-state"><h2 class="cb-empty-state__title">No se pudo cargar Paquetes Compartidos</h2><p>' +
        escapeHtml(err.message) + '</p></div>';
    });
  }

  function init() {
    var params = new URLSearchParams(window.location.search);
    var rawMode = params.get("mode") || params.get("name") || "shared_with_users";
    state.mode = rawMode === "shared_with_me" ? "shared_with_me" : "shared_with_users";
    syncModeTabs();

    document.querySelectorAll(".cb-segmented__btn[data-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mode = btn.getAttribute("data-mode");
        var url = new URL(window.location.href);
        url.searchParams.set("mode", state.mode);
        window.history.replaceState({}, "", url.toString());
        syncModeTabs();
        renderTable();
      });
    });

    document.getElementById("sel-shared-project").addEventListener("change", function (ev) {
      state.projectFilter = ev.target.value;
      renderTable();
    });

    document.getElementById("inp-shared-search").addEventListener("input", function (ev) {
      state.search = ev.target.value.trim();
      renderTable();
    });

    document.getElementById("btn-refresh-shared").addEventListener("click", function () {
      loadAllData().then(function () { API.showToast("Bandeja de compartidos sincronizada."); });
    });

    document.getElementById("btn-open-share-modal").addEventListener("click", function () {
      openShareModal(null);
    });
    document.getElementById("btn-close-share-modal").addEventListener("click", closeShareModal);
    document.getElementById("btn-cancel-share-modal").addEventListener("click", closeShareModal);
    document.getElementById("form-share").addEventListener("submit", handleShareSubmit);

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeShareModal();
    });

    loadAllData().then(function () {
      var wpParam = params.get("wp");
      if (wpParam) {
        openShareModal(wpParam);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
