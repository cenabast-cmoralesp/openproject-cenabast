/**
 * =============================================================================
 * CENABAST - Identidad Institucional, Eliminación de Ruido Comercial y
 * Enrutamiento Clean-Room hacia todos los Módulos Estratégicos CENABAST
 * =============================================================================
 */
(function () {
  "use strict";

  var INSTITUTION_TITLE = "CENABAST - Gestión de Proyectos";
  var INSTITUTION_SUBTITLE = "Central de Abastecimiento del S.N.S.S.";
  var LOGIN_LOGO_SRC = "/cenabast-branding/assets/logo-cenabast-login.png";
  var FAVICON_HREF = "/cenabast-branding/assets/favicon.ico";
  var APPLE_ICON_HREF = "/cenabast-branding/assets/apple-touch-icon.png";

  var CARTERAS_URL = "/cenabast-branding/modulos/carteras.html";
  var PLANIFICADOR_URL = "/cenabast-branding/modulos/planificador.html";
  var COMPARTIDOS_URL = "/cenabast-branding/modulos/compartidos.html";
  var PLANTILLAS_REUNIONES_URL = "/cenabast-branding/modulos/plantillas-reuniones.html";

  function isUserLoggedIn() {
    var meta = document.querySelector('meta[name="current_user"]');
    return Boolean(meta && meta.getAttribute("data-logged-in") === "true");
  }

  function getCurrentProjectSlug() {
    var meta = document.querySelector('meta[name="current_project"]');
    if (meta && meta.getAttribute("data-project-identifier")) {
      return meta.getAttribute("data-project-identifier");
    }
    var m = /^\/projects\/([^/?#]+)/.exec(window.location.pathname);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function buildModuleUrl(baseUrl, paramsObj) {
    var qs = [];
    Object.keys(paramsObj || {}).forEach(function (k) {
      if (paramsObj[k]) {
        qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(paramsObj[k]));
      }
    });
    return qs.length > 0 ? (baseUrl + "?" + qs.join("&")) : baseUrl;
  }

  function syncFavicons() {
    var icons = document.querySelectorAll('link[rel*="icon"]');
    for (var i = 0; i < icons.length; i++) {
      var href = icons[i].getAttribute("href") || "";
      if (href.indexOf("/cenabast-branding/") === -1) {
        if ((icons[i].getAttribute("rel") || "").indexOf("apple-touch-icon") !== -1) {
          icons[i].setAttribute("href", APPLE_ICON_HREF);
        } else {
          icons[i].setAttribute("href", FAVICON_HREF);
          icons[i].setAttribute("type", "image/x-icon");
        }
      }
    }
  }

  function enhanceHeaderLogoAndShortcuts() {
    var links = document.querySelectorAll(".op-logo--link");
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (link.getAttribute("data-cenabast-logo") !== "true") {
        link.setAttribute("title", INSTITUTION_TITLE + " — Inicio");
        link.setAttribute("aria-label", INSTITUTION_TITLE + " — Inicio");
        link.setAttribute("data-cenabast-logo", "true");
      }
    }

    if (!isUserLoggedIn()) return;

    var headerStart = document.querySelector(".op-app-header--start");
    if (!headerStart) return;

    var slug = getCurrentProjectSlug();
    var plannerHref = buildModuleUrl(PLANIFICADOR_URL, { project: slug });
    var sharedHref = buildModuleUrl(COMPARTIDOS_URL, { project: slug });
    var meetingsTplHref = buildModuleUrl(PLANTILLAS_REUNIONES_URL, { project: slug });

    var existing = document.getElementById("cenabast-header-shortcuts");
    if (existing) {
      var pl = existing.querySelector('[data-shortcut="planner"]');
      var sh = existing.querySelector('[data-shortcut="shared"]');
      var mt = existing.querySelector('[data-shortcut="meetings-tpl"]');
      if (pl) pl.setAttribute("href", plannerHref);
      if (sh) sh.setAttribute("href", sharedHref);
      if (mt) mt.setAttribute("href", meetingsTplHref);
      return;
    }

    var navBox = document.createElement("div");
    navBox.id = "cenabast-header-shortcuts";
    navBox.className = "cenabast-header-shortcuts";

    var items = [
      { label: "Carteras", href: CARTERAS_URL, key: "portfolios" },
      { label: "Planificador", href: plannerHref, key: "planner" },
      { label: "Compartidos", href: sharedHref, key: "shared" },
      { label: "Plantillas Reunión", href: meetingsTplHref, key: "meetings-tpl" }
    ];

    items.forEach(function (it) {
      var a = document.createElement("a");
      a.className = "cenabast-header-shortcut";
      a.href = it.href;
      a.setAttribute("data-shortcut", it.key);
      a.setAttribute("data-turbo", "false");
      a.textContent = it.label;
      navBox.appendChild(a);
    });

    headerStart.appendChild(navBox);
  }

  function mapTargetHref(rawHref) {
    if (!rawHref) return null;

    // 1. Carteras y creación de Carteras/Programas desde /projects
    if (rawHref === "/portfolios" || rawHref.indexOf("/portfolios?") === 0) {
      return CARTERAS_URL;
    }
    if (rawHref === "/portfolios/new" || rawHref === "/programs/new") {
      return CARTERAS_URL + "?new=1";
    }

    // 2. Planificador de Equipos
    if (rawHref.indexOf("/team_planners") !== -1) {
      var tpMatch = /\/projects\/([^/?#]+)\/team_planners/.exec(rawHref);
      var tpProj = tpMatch ? decodeURIComponent(tpMatch[1]) : getCurrentProjectSlug();
      return buildModuleUrl(PLANIFICADOR_URL, { project: tpProj });
    }

    // 3. Gestión de Recursos y Capacidad
    if (rawHref.indexOf("/resource_planners") !== -1) {
      var rpMatch = /\/projects\/([^/?#]+)\/resource_planners/.exec(rawHref);
      var rpProj = rpMatch ? decodeURIComponent(rpMatch[1]) : getCurrentProjectSlug();
      return buildModuleUrl(PLANIFICADOR_URL, { project: rpProj, mode: "resources" });
    }

    // 4. Paquetes de Trabajo: "Compartido con usuarios", "Compartido conmigo" y Notificaciones "Compartido"
    if (rawHref.indexOf("/share_upsell") !== -1) {
      var shMatch = /\/projects\/([^/?#]+)\/work_packages\/share_upsell/.exec(rawHref);
      var shProj = shMatch ? decodeURIComponent(shMatch[1]) : getCurrentProjectSlug();
      var mode = rawHref.indexOf("shared_with_me") !== -1 || rawHref.indexOf("/notifications/") !== -1
        ? "shared_with_me"
        : "shared_with_users";
      return buildModuleUrl(COMPARTIDOS_URL, { mode: mode, project: shProj });
    }

    // 5. Reuniones: "Plantillas" (/meetings/templates y /projects/:slug/meetings/templates)
    if (rawHref === "/meetings/templates" || rawHref.indexOf("/meetings/templates?") === 0 || /\/projects\/[^/?#]+\/meetings\/templates/.test(rawHref)) {
      var mtMatch = /\/projects\/([^/?#]+)\/meetings\/templates/.exec(rawHref);
      var mtProj = mtMatch ? decodeURIComponent(mtMatch[1]) : getCurrentProjectSlug();
      return buildModuleUrl(PLANTILLAS_REUNIONES_URL, { project: mtProj });
    }

    return null;
  }

  function scrubEnterpriseIconsAndBanners(scope) {
    var root = scope && scope.querySelectorAll ? scope : document;

    // Eliminar íconos de planes Enterprise en menús, submenús y cabeceras
    var badges = root.querySelectorAll(
      "svg.octicon-op-enterprise-addons, .octicon-op-enterprise-addons, .upsell-colored, .op-enterprise-banner"
    );
    for (var i = 0; i < badges.length; i++) {
      badges[i].style.display = "none";
    }

    // Eliminar bloque promocional comercial de la pantalla de inicio si aparece
    var homeBlocks = root.querySelectorAll(".widget-box");
    for (var k = 0; k < homeBlocks.length; k++) {
      if (homeBlocks[k].querySelector('a[href*="openproject.org/enterprise"], .upsale-notification')) {
        homeBlocks[k].style.display = "none";
      }
    }
  }

  function wireStrategicMenuLinks(rootNode) {
    var scope = rootNode && rootNode.querySelectorAll ? rootNode : document;
    scrubEnterpriseIconsAndBanners(scope);

    var anchors = scope.querySelectorAll("a[href]");
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = a.getAttribute("href") || "";
      var mapped = mapTargetHref(href);
      if (mapped) {
        a.setAttribute("href", mapped);
        a.setAttribute("data-turbo", "false");
        a.removeAttribute("data-turbo-stream");
      }
    }

    // Conectar botón "Compartir" dentro de la ficha de un paquete (/work_packages/:id)
    var shareBtns = scope.querySelectorAll('[data-test-selector="op-share-wp-button"], button[aria-label*="Compartir"], a[aria-label*="Compartir"]');
    for (var s = 0; s < shareBtns.length; s++) {
      var btn = shareBtns[s];
      if (btn.getAttribute("data-cenabast-share-wired") === "true") continue;
      btn.setAttribute("data-cenabast-share-wired", "true");
      btn.addEventListener("click", function (ev) {
        var wpMatch = /\/work_packages\/(\d+)/.exec(window.location.pathname) ||
                      /details\/(\d+)/.exec(window.location.pathname);
        if (wpMatch) {
          ev.preventDefault();
          ev.stopPropagation();
          window.location.href = COMPARTIDOS_URL + "?wp=" + wpMatch[1];
        }
      }, true);
    }
  }

  function redirectIfBlockedRoute() {
    var fullPath = (window.location.pathname || "") + (window.location.search || "");
    var mapped = mapTargetHref(fullPath);
    if (!mapped) return;

    var isDirectUpsellRoute =
      fullPath.indexOf("/share_upsell") !== -1 ||
      fullPath.indexOf("/meetings/templates") !== -1 ||
      fullPath === "/portfolios/new" ||
      fullPath === "/programs/new";

    var hasUpsellBanner = Boolean(
      document.querySelector('video[src*="enterprise/"]') ||
      document.querySelector(".op-enterprise-banner") ||
      document.querySelector('a[href*="/admin/enterprise_tokens"]')
    );

    if (isDirectUpsellRoute || hasUpsellBanner) {
      window.location.replace(mapped);
    }
  }

  function enhanceLoginScreen() {
    var loginForm = document.getElementById("login-form");
    if (!loginForm || loginForm.getAttribute("data-cenabast-enhanced") === "true") {
      return;
    }

    var brandBox = document.createElement("div");
    brandBox.className = "cenabast-login-brand";

    var logoImg = document.createElement("img");
    logoImg.className = "cenabast-login-brand__logo";
    logoImg.src = LOGIN_LOGO_SRC;
    logoImg.alt = "Logotipo Institucional CENABAST";
    logoImg.width = 96;
    logoImg.height = 96;
    logoImg.decoding = "async";

    var titleEl = document.createElement("p");
    titleEl.className = "cenabast-login-brand__title";
    titleEl.textContent = "CENABAST";

    var subEl = document.createElement("p");
    subEl.className = "cenabast-login-brand__subtitle";
    subEl.textContent = INSTITUTION_SUBTITLE;

    brandBox.appendChild(logoImg);
    brandBox.appendChild(titleEl);
    brandBox.appendChild(subEl);

    loginForm.insertBefore(brandBox, loginForm.firstChild);
    loginForm.setAttribute("data-cenabast-enhanced", "true");
  }

  function normalizeDocumentTitle() {
    if (document.title && document.title.indexOf("CENABAST") === -1) {
      document.title = document.title.replace(/OpenProject/gi, INSTITUTION_TITLE);
      if (document.title.indexOf("CENABAST") === -1) {
        document.title = document.title + " | " + INSTITUTION_TITLE;
      }
    }
  }

  function applyCenabastBranding() {
    redirectIfBlockedRoute();
    syncFavicons();
    enhanceHeaderLogoAndShortcuts();
    wireStrategicMenuLinks(document);
    enhanceLoginScreen();
    normalizeDocumentTitle();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyCenabastBranding);
  } else {
    applyCenabastBranding();
  }

  document.addEventListener("turbo:load", applyCenabastBranding);
  document.addEventListener("turbo:render", applyCenabastBranding);
  document.addEventListener("turbo:frame-load", function (ev) {
    wireStrategicMenuLinks(ev.target);
  });

  if (typeof MutationObserver !== "undefined") {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) {
            wireStrategicMenuLinks(added[j]);
          }
        }
      }
    });
    var startObs = function () {
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.body) startObs();
    else document.addEventListener("DOMContentLoaded", startObs);
  }
})();
