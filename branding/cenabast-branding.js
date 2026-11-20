/**
 * =============================================================================
 * CENABAST - Mejoras Dinámicas de Identidad Institucional y Enrutamiento Clean-Room
 * Conecta los módulos propios de Carteras y Planificador de Equipos (sobre /api/v3)
 * en la navegación superior y menús de OpenProject respetando CSP y permisos.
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

  function getPlannerHrefForContext(explicitSlug) {
    var slug = explicitSlug || getCurrentProjectSlug();
    return slug ? (PLANIFICADOR_URL + "?project=" + encodeURIComponent(slug)) : PLANIFICADOR_URL;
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

    var existing = document.getElementById("cenabast-header-shortcuts");
    var plannerHref = getPlannerHrefForContext();
    if (existing) {
      var plLink = existing.querySelector('[data-shortcut="planner"]');
      if (plLink) plLink.setAttribute("href", plannerHref);
      return;
    }

    var navBox = document.createElement("div");
    navBox.id = "cenabast-header-shortcuts";
    navBox.className = "cenabast-header-shortcuts";

    var carterasBtn = document.createElement("a");
    carterasBtn.className = "cenabast-header-shortcut";
    carterasBtn.href = CARTERAS_URL;
    carterasBtn.setAttribute("data-turbo", "false");
    carterasBtn.textContent = "Carteras";

    var plannerBtn = document.createElement("a");
    plannerBtn.className = "cenabast-header-shortcut";
    plannerBtn.href = plannerHref;
    plannerBtn.setAttribute("data-shortcut", "planner");
    plannerBtn.setAttribute("data-turbo", "false");
    plannerBtn.textContent = "Planificador de Equipos";

    navBox.appendChild(carterasBtn);
    navBox.appendChild(plannerBtn);
    headerStart.appendChild(navBox);
  }

  function wireStrategicMenuLinks(rootNode) {
    var scope = rootNode || document;
    if (!scope.querySelectorAll) return;

    var anchors = scope.querySelectorAll("a[href]");
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = a.getAttribute("href") || "";

      if (href === "/portfolios" || href.indexOf("/portfolios?") === 0) {
        a.setAttribute("href", CARTERAS_URL);
        a.setAttribute("data-turbo", "false");
        hideUpsellBadgeInside(a);
      } else if (href.indexOf("/team_planners") !== -1) {
        var projMatch = /\/projects\/([^/?#]+)\/team_planners/.exec(href);
        var targetUrl = getPlannerHrefForContext(projMatch ? decodeURIComponent(projMatch[1]) : "");
        a.setAttribute("href", targetUrl);
        a.setAttribute("data-turbo", "false");
        hideUpsellBadgeInside(a);
      }
    }
  }

  function hideUpsellBadgeInside(anchor) {
    var icons = anchor.querySelectorAll('[class*="enterprise"], svg.octicon-Dependabot, .octicon-sparkle-fill');
    for (var i = 0; i < icons.length; i++) {
      icons[i].style.display = "none";
    }
  }

  function redirectIfBlockedUpsellRoute() {
    var path = window.location.pathname || "";
    var isPortfoliosRoute = path === "/portfolios" || path.indexOf("/portfolios/") === 0;
    var isTeamPlannerRoute = path.indexOf("/team_planners") !== -1;

    if (!isPortfoliosRoute && !isTeamPlannerRoute) return;

    var hasUpsellGuard = Boolean(
      document.querySelector('video[src*="enterprise/"]') ||
      document.querySelector('[class*="enterprise-banner"]') ||
      document.querySelector('[data-test-selector*="enterprise"]') ||
      document.querySelector('a[href*="/admin/enterprise_tokens"]')
    );

    if (hasUpsellGuard) {
      if (isPortfoliosRoute) {
        window.location.replace(CARTERAS_URL);
      } else {
        window.location.replace(getPlannerHrefForContext());
      }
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
    redirectIfBlockedUpsellRoute();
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
