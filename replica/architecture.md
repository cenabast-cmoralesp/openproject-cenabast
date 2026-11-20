# Arquitectura Clean-Room (`replica-architect`) — Módulos Estratégicos CENABAST

## 1. Decisiones de Stack Tecnológico

| Capa | Elección | Justificación |
| :--- | :--- | :--- |
| **Frontend** | HTML5 Semántico + ES2022 Vanilla JS modular (`cenabast-api.js`, `carteras.js`, `planificador.js`) | Cero dependencias externas de CDN (cumple `Content-Security-Policy: 'self'`), carga instantánea (<50 KB) y mantenimiento simple. |
| **Sistema de Diseño** | CSS Custom Properties desde `replica/design/tokens.json` (`modulos.css`) | Fidelidad 100% a la paleta oficial de 7 colores CENABAST y cumplimiento verificado WCAG 2.1 AA/AAA. |
| **Backend / Persistencia** | API REST v3 oficial de OpenProject Community (`/api/v3/*`) sobre PostgreSQL 17 | Cero tablas paralelas huérfanas: todo cambio en Carteras o Planificador escribe directamente en el modelo transaccional real de OpenProject. |
| **Autenticación y Autorización** | Sesión nativa de cookies HTTPOnly de OpenProject + cabecera `X-Requested-With: XMLHttpRequest` | Respeta el 100% del RBAC, roles y permisos por proyecto configurados en OpenProject sin evadir ningún control de seguridad. |
| **Integración en Shell** | Nginx `/cenabast-branding/modulos/` + enlaces nativos desde `cenabast-branding.js` | Navegación transparente desde la barra superior azul `#1A73BA` y desde los accesos de Carteras y Planificador de Equipos. |

## 2. Contrato de Endpoints Oficiales Consumidos (`/api/v3`)

| Método y Ruta | Uso en los Módulos CENABAST | Flujo |
| :--- | :--- | :--- |
| `GET /api/v3/users/me` | Verifica sesión activa y muestra identidad del usuario en cabecera. | Todos |
| `GET /api/v3/projects?pageSize=200` | Obtiene el árbol completo de carteras, programas y proyectos visibles. | F01, F02, F03 |
| `POST /api/v3/projects` | Crea una nueva Cartera estratégica o un nuevo Subproyecto asociado. | F01 |
| `PATCH /api/v3/projects/:id` | Vincula/desvincula proyectos a una Cartera (`_links.parent`) y actualiza su semáforo de estado (`_links.status`). | F01, F02 |
| `GET /api/v3/work_packages?pageSize=500` | Carga paquetes de trabajo para consolidar KPIs de cartera y poblar la grilla semanal del equipo. | F02, F03 |
| `GET /api/v3/projects/:id/available_assignees` | Lista los profesionales elegibles como responsables dentro del proyecto activo. | F03, F04, F05 |
| `GET /api/v3/types`, `/priorities`, `/statuses` | Carga catálogos reales en español para formularios de creación y edición. | F04, F05 |
| `POST /api/v3/projects/:id/work_packages` | Crea un paquete de trabajo asignado desde una celda del Planificador. | F04 |
| `PATCH /api/v3/work_packages/:id` | Reprograma fechas (`startDate`/`dueDate`), reasigna responsable o cambia estado/avance enviando `lockVersion`. | F03, F05 |

## 3. Puntos Críticos Resueltos (`Parts that Bite`)

- **Bloqueo Optimista (`lockVersion`)**: OpenProject rechaza con `409 Conflict` cualquier `PATCH` a un paquete de trabajo si no envía el `lockVersion` vigente; `cenabast-api.js` refresca y envía siempre el `lockVersion` exacto.
- **Diferencia entre Tareas e Hitos (`Milestone`)**: Los hitos utilizan el atributo único `date` en vez de `startDate`/`dueDate`; el serializador detecta `isMilestone` automáticamente.
- **Zonas Horarias (`YYYY-MM-DD` local)**: Las fechas ISO de calendario se parsean en componentes locales (`new Date(y, m - 1, d)`) evitando desfases de `-03:00` (`America/Santiago`) respecto a UTC.
