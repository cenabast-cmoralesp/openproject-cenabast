/**
 * =============================================================================
 * CENABAST - Cliente Oficial Clean-Room sobre OpenProject REST API v3
 * Opera exclusivamente sobre endpoints documentados de Community Edition con la
 * sesión activa del usuario y cabecera CSRF estándar XMLHttpRequest.
 * =============================================================================
 */
(function (global) {
  "use strict";

  var API_BASE = "/api/v3";

  function request(path, options) {
    var opts = options || {};
    var method = (opts.method || "GET").toUpperCase();
    var headers = {
      "Accept": "application/hal+json, application/json",
      "X-Requested-With": "XMLHttpRequest"
    };
    if (method !== "GET" && method !== "HEAD" && opts.body !== undefined) {
      headers["Content-Type"] = "application/json; charset=utf-8";
    }

    return fetch(path.indexOf("/api/") === 0 ? path : API_BASE + path, {
      method: method,
      credentials: "same-origin",
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    }).then(function (resp) {
      if (resp.status === 401) {
        var backUrl = encodeURIComponent(global.location.pathname + global.location.search);
        global.location.href = "/login?back_url=" + backUrl;
        throw new Error("Sesión no iniciada. Redirigiendo a inicio de sesión...");
      }
      if (resp.status === 204) {
        return null;
      }
      return resp.json().catch(function () {
        return {};
      }).then(function (data) {
        if (!resp.ok) {
          var msg = (data && data.message) || ("Error HTTP " + resp.status);
          if (data && data._embedded && Array.isArray(data._embedded.errors)) {
            msg = data._embedded.errors.map(function (e) { return e.message; }).join(" · ");
          }
          var err = new Error(msg);
          err.status = resp.status;
          err.payload = data;
          throw err;
        }
        return data;
      });
    });
  }

  function extractElements(collection) {
    if (!collection || !collection._embedded || !Array.isArray(collection._embedded.elements)) {
      return [];
    }
    return collection._embedded.elements;
  }

  function idFromHref(href) {
    if (!href) return null;
    var parts = String(href).split("/");
    return parts[parts.length - 1] || null;
  }

  function fetchCurrentUser() {
    return request("/users/me");
  }

  function fetchAllProjects() {
    return request("/projects?pageSize=200&sortBy=%5B%5B%22name%22%2C%22asc%22%5D%5D")
      .then(extractElements);
  }

  function ensureProjectMember(projectId, principalHref) {
    if (!projectId || !principalHref) return Promise.resolve(null);
    return request('/roles?filters=%5B%7B%22unit%22%3A%7B%22operator%22%3A%22%3D%22%2C%22values%22%3A%5B%22project%22%5D%7D%7D%5D')
      .catch(function () { return request("/roles"); })
      .then(function (rolesCol) {
        var roles = extractElements(rolesCol).filter(function (r) {
          var n = (r.name || "").toLowerCase();
          return r._type !== "GlobalRole" &&
            n.indexOf("anónimo") === -1 &&
            n.indexOf("no miembro") === -1 &&
            n.indexOf("paquetes") === -1 &&
            n.indexOf("vistas") === -1;
        });
        var chosen = roles.find(function (r) {
          var n = (r.name || "").toLowerCase();
          return n === "administrador de proyecto" || n === "miembro" || n === "member";
        }) || roles[0];
        if (!chosen || !chosen._links || !chosen._links.self) return null;
        return request("/memberships", {
          method: "POST",
          body: {
            _links: {
              project: { href: "/api/v3/projects/" + encodeURIComponent(projectId) },
              principal: { href: principalHref },
              roles: [{ href: chosen._links.self.href }]
            }
          }
        }).catch(function () { return null; });
      });
  }

  function isAssigneePermissionError(err) {
    if (!err || !err.payload) return false;
    var details = err.payload._embedded && err.payload._embedded.details;
    return Boolean(details && details.attribute === "assignee");
  }

  function createProject(payload) {
    return request("/projects", { method: "POST", body: payload }).then(function (created) {
      return fetchCurrentUser().then(function (me) {
        var meHref = me && me._links && me._links.self && me._links.self.href;
        if (created && created.id && meHref) {
          return ensureProjectMember(created.id, meHref).then(function () { return created; });
        }
        return created;
      }).catch(function () { return created; });
    });
  }

  function updateProject(projectId, payload) {
    return request("/projects/" + encodeURIComponent(projectId), {
      method: "PATCH",
      body: payload
    });
  }

  function fetchWorkPackages(projectId) {
    var endpoint = projectId
      ? "/projects/" + encodeURIComponent(projectId) + "/work_packages?pageSize=500"
      : "/work_packages?pageSize=500";
    return request(endpoint).then(extractElements);
  }

  function fetchCatalogs(projectId) {
    var typesPromise = projectId
      ? request("/projects/" + encodeURIComponent(projectId) + "/types").then(extractElements).catch(function () {
          return request("/types").then(extractElements);
        })
      : request("/types").then(extractElements);

    var prioritiesPromise = request("/priorities").then(extractElements).catch(function () { return []; });
    var statusesPromise = request("/statuses").then(extractElements).catch(function () { return []; });

    var assigneesPromise;
    if (projectId) {
      assigneesPromise = request("/projects/" + encodeURIComponent(projectId) + "/available_assignees?pageSize=200")
        .then(extractElements)
        .catch(function () { return []; });
    } else {
      assigneesPromise = request("/users?pageSize=200")
        .then(extractElements)
        .catch(function () {
          return request("/memberships?pageSize=200").then(function (col) {
            return extractElements(col).map(function (m) {
              var p = m._links && m._links.principal;
              return p ? { id: idFromHref(p.href), name: p.title, _links: { self: { href: p.href } } } : null;
            }).filter(Boolean);
          }).catch(function () { return []; });
        });
    }

    return Promise.all([typesPromise, prioritiesPromise, statusesPromise, assigneesPromise])
      .then(function (res) {
        return {
          types: res[0],
          priorities: res[1],
          statuses: res[2],
          assignees: res[3]
        };
      });
  }

  function createWorkPackage(projectId, payload) {
    var doPost = function () {
      return request("/projects/" + encodeURIComponent(projectId) + "/work_packages", {
        method: "POST",
        body: payload
      });
    };
    return doPost().catch(function (err) {
      var assHref = payload && payload._links && payload._links.assignee && payload._links.assignee.href;
      if (assHref && isAssigneePermissionError(err)) {
        return ensureProjectMember(projectId, assHref).then(doPost);
      }
      throw err;
    });
  }

  function updateWorkPackage(wpId, patchFields) {
    var applyPatch = function (lockVer) {
      var body = Object.assign({}, patchFields, { lockVersion: lockVer });
      return request("/work_packages/" + encodeURIComponent(wpId), {
        method: "PATCH",
        body: body
      });
    };

    var runOnce = function () {
      var initialLock = typeof patchFields.lockVersion === "number" ? patchFields.lockVersion : null;
      return initialLock !== null
        ? applyPatch(initialLock)
        : request("/work_packages/" + encodeURIComponent(wpId)).then(function (fresh) {
            return applyPatch(fresh.lockVersion);
          });
    };

    return runOnce().catch(function (err) {
      var assHref = patchFields && patchFields._links && patchFields._links.assignee && patchFields._links.assignee.href;
      if (assHref && isAssigneePermissionError(err)) {
        return request("/work_packages/" + encodeURIComponent(wpId)).then(function (fresh) {
          var pid = idFromHref(fresh._links && fresh._links.project && fresh._links.project.href);
          return ensureProjectMember(pid, assHref).then(function () {
            return applyPatch(fresh.lockVersion);
          });
        });
      }
      if (err && err.status === 409) {
        return request("/work_packages/" + encodeURIComponent(wpId)).then(function (fresh) {
          return applyPatch(fresh.lockVersion);
        });
      }
      throw err;
    });
  }

  /* Utilidades de fecha local sin desfase UTC y formato ISO 8601 */
  function parseLocalDate(isoStr) {
    if (!isoStr) return null;
    var parts = String(isoStr).slice(0, 10).split("-");
    if (parts.length !== 3) return null;
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function formatISODate(dateObj) {
    var y = dateObj.getFullYear();
    var m = String(dateObj.getMonth() + 1).padStart(2, "0");
    var d = String(dateObj.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function addDays(dateObj, days) {
    var copy = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  function startOfWeekMonday(dateObj) {
    var copy = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    var day = copy.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    copy.setDate(copy.getDate() + diff);
    return copy;
  }

  function parseISODurationHours(isoDur) {
    if (!isoDur) return 0;
    var daysMatch = /([0-9.]+)D/.exec(isoDur);
    var hoursMatch = /([0-9.]+)H/.exec(isoDur);
    var minsMatch = /([0-9.]+)M/.exec(isoDur);
    var total = 0;
    if (daysMatch) total += parseFloat(daysMatch[1]) * 8;
    if (hoursMatch) total += parseFloat(hoursMatch[1]);
    if (minsMatch) total += parseFloat(minsMatch[1]) / 60;
    return Math.round(total * 10) / 10;
  }

  function formatISODurationHours(hoursNum) {
    var h = parseFloat(hoursNum);
    if (isNaN(h) || h <= 0) return null;
    return "PT" + Math.round(h * 10) / 10 + "H";
  }

  function slugifyIdentifier(text) {
    var base = String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    if (!base || !/^[a-z]/.test(base)) {
      base = "cartera-" + (base || "cenabast");
    }
    return base;
  }

  function initials(name) {
    var parts = String(name || "U").trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return String(parts[0] || "U").slice(0, 2).toUpperCase();
  }

  function showToast(message, isError) {
    var stack = document.getElementById("cb-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "cb-toast-stack";
      stack.className = "cb-toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    var item = document.createElement("div");
    item.className = "cb-toast" + (isError ? " cb-toast--error" : "");
    item.textContent = message;
    stack.appendChild(item);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 4200);
  }

  function fetchWatchers(wpId) {
    return request("/work_packages/" + encodeURIComponent(wpId) + "/watchers")
      .then(extractElements)
      .catch(function () { return []; });
  }

  function addWatcher(wpId, projectId, userHref) {
    var doAdd = function () {
      return request("/work_packages/" + encodeURIComponent(wpId) + "/watchers", {
        method: "POST",
        body: { user: { href: userHref } }
      });
    };
    return ensureProjectMember(projectId, userHref).then(doAdd);
  }

  function removeWatcher(wpId, userId) {
    return request("/work_packages/" + encodeURIComponent(wpId) + "/watchers/" + encodeURIComponent(userId), {
      method: "DELETE"
    });
  }

  function addWorkPackageComment(wpId, commentText) {
    if (!commentText) return Promise.resolve(null);
    return request("/work_packages/" + encodeURIComponent(wpId) + "/activities", {
      method: "POST",
      body: { comment: { raw: commentText } }
    }).catch(function () { return null; });
  }

  function fetchShareableUsers(projectId) {
    return request("/users?pageSize=200")
      .then(extractElements)
      .catch(function () {
        if (projectId) {
          return request("/projects/" + encodeURIComponent(projectId) + "/available_assignees?pageSize=200")
            .then(extractElements)
            .catch(function () { return []; });
        }
        return request("/memberships?pageSize=200").then(function (col) {
          var seen = {};
          return extractElements(col).map(function (m) {
            var p = m._links && m._links.principal;
            if (!p || !p.href || seen[p.href]) return null;
            seen[p.href] = true;
            return { id: idFromHref(p.href), name: p.title, _links: { self: { href: p.href } } };
          }).filter(Boolean);
        }).catch(function () { return []; });
      });
  }

  function fetchRailsCsrfToken() {
    return fetch("/meetings", {
      method: "GET",
      credentials: "same-origin",
      headers: { "Accept": "text/html" }
    }).then(function (r) { return r.text(); }).then(function (html) {
      var m = /name="csrf-token"\s+content="([^"]+)"/.exec(html) ||
              /content="([^"]+)"\s+name="csrf-token"/.exec(html);
      if (!m) throw new Error("No se pudo obtener el token CSRF de sesión.");
      return m[1];
    });
  }

  function instantiateMeetingFromTemplate(opts) {
    var projectIdentifier = opts.projectIdentifier;
    return fetchRailsCsrfToken().then(function (csrfToken) {
      var form = new URLSearchParams();
      form.set("authenticity_token", csrfToken);
      form.set("meeting[title]", opts.title);
      form.set("meeting[location]", opts.location || "");
      form.set("meeting[start_date]", opts.startDate);
      form.set("meeting[start_time_hour]", opts.startTime || "10:00");
      form.set("meeting[duration]", String(opts.durationHours || 1));
      form.set("meeting[notify]", "0");

      return fetch("/projects/" + encodeURIComponent(projectIdentifier) + "/meetings", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "Accept": "text/html"
        },
        body: form.toString(),
        redirect: "follow"
      }).then(function (resp) {
        var urlMatch = /\/meetings\/(\d+)/.exec(resp.url || "");
        if (!urlMatch) {
          throw new Error("No se pudo crear la reunión en el proyecto seleccionado (verifique permisos en Reuniones).");
        }
        var meetingId = urlMatch[1];
        var meetingUrl = "/projects/" + encodeURIComponent(projectIdentifier) + "/meetings/" + meetingId;
        var items = Array.isArray(opts.agendaItems) ? opts.agendaItems : [];

        var chain = Promise.resolve();
        items.forEach(function (item) {
          chain = chain.then(function () {
            var itemForm = new URLSearchParams();
            itemForm.set("authenticity_token", csrfToken);
            itemForm.set("meeting_agenda_item[title]", item.title);
            itemForm.set("meeting_agenda_item[duration_in_minutes]", String(item.durationMinutes || 15));
            itemForm.set("meeting_agenda_item[notes]", item.notes || "");
            return fetch(meetingUrl + "/agenda_items", {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "Accept": "text/vnd.turbo-stream.html, text/html"
              },
              body: itemForm.toString()
            });
          });
        });

        return chain.then(function () {
          return { id: meetingId, url: meetingUrl };
        });
      });
    });
  }

  global.CenabastAPI = {
    request: request,
    idFromHref: idFromHref,
    ensureProjectMember: ensureProjectMember,
    fetchCurrentUser: fetchCurrentUser,
    fetchAllProjects: fetchAllProjects,
    createProject: createProject,
    updateProject: updateProject,
    fetchWorkPackages: fetchWorkPackages,
    fetchCatalogs: fetchCatalogs,
    createWorkPackage: createWorkPackage,
    updateWorkPackage: updateWorkPackage,
    fetchWatchers: fetchWatchers,
    addWatcher: addWatcher,
    removeWatcher: removeWatcher,
    addWorkPackageComment: addWorkPackageComment,
    fetchShareableUsers: fetchShareableUsers,
    instantiateMeetingFromTemplate: instantiateMeetingFromTemplate,
    parseLocalDate: parseLocalDate,
    formatISODate: formatISODate,
    addDays: addDays,
    startOfWeekMonday: startOfWeekMonday,
    parseISODurationHours: parseISODurationHours,
    formatISODurationHours: formatISODurationHours,
    slugifyIdentifier: slugifyIdentifier,
    initials: initials,
    showToast: showToast
  };
})(window);
