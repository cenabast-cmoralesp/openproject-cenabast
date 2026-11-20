/**
 * =============================================================================
 * CENABAST - Mejoras Dinámicas de Identidad Institucional para OpenProject
 * Compatible con Hotwire Turbo / Angular SPA y estrictamente respetuoso de CSP.
 * =============================================================================
 */
(function () {
  "use strict";

  var INSTITUTION_TITLE = "CENABAST - Gestión de Proyectos";
  var INSTITUTION_SUBTITLE = "Central de Abastecimiento del S.N.S.S.";
  var LOGIN_LOGO_SRC = "/cenabast-branding/assets/logo-cenabast-login.png";
  var FAVICON_HREF = "/cenabast-branding/assets/favicon.ico";
  var APPLE_ICON_HREF = "/cenabast-branding/assets/apple-touch-icon.png";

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

  function enhanceHeaderLogo() {
    var links = document.querySelectorAll(".op-logo--link");
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (link.getAttribute("data-cenabast-logo") === "true") {
        continue;
      }
      link.setAttribute("title", INSTITUTION_TITLE + " — Inicio");
      link.setAttribute("aria-label", INSTITUTION_TITLE + " — Inicio");
      link.setAttribute("data-cenabast-logo", "true");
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
    syncFavicons();
    enhanceHeaderLogo();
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
})();
