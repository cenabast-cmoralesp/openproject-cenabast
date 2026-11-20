# Mapa de Reconocimiento Clean-Room (`replica-recon`) — Carteras y Planificador de Equipos CENABAST

Siguiendo la metodología de `replica-skill`, este documento define de forma limpia (*clean-room*) las pantallas, flujos de usuario, componentes y modelo de datos apoyado exclusivamente en la **API REST v3 pública y oficial de OpenProject Community Edition**.

## 1. Alcance (`Scope`)

1. **Plataforma**: Aplicación Web institucional integrada en el mismo origen (`'self'`) dentro de `OpenProject_CENABAST` (`/cenabast-branding/modulos/`).
2. **Módulos objetivo**:
   - **Gestión de Carteras y Programas (`carteras.html`)**: Gobernanza ejecutiva multi-proyecto, KPIs consolidados, salud estratégica, avance ponderado y roadmap trimestral.
   - **Planificador de Equipos (`planificador.html`)**: Planificación visual semanal/quincenal de capacidad y asignación de paquetes de trabajo por profesional, con soporte Drag & Drop y creación/edición en vivo.
3. **Audiencia**: Jefaturas, PMO y equipos de proyecto de **CENABAST**.

## 2. Inventario de Pantallas (`Screens`)

| ID | Pantalla | Ruta | Propósito | Componentes Clave | Estados Soportados |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **S01** | Gestión de Carteras | `/cenabast-branding/modulos/carteras.html` | Consolidar carteras/programas y sus proyectos hijos con métricas ejecutivas en tiempo real. | Cabecera CENABAST, Tarjetas KPI, Árbol de Carteras, Matriz Ejecutiva, Roadmap Trimestral. | Cargando (skeleton), Vacío, Con datos, Filtrado sin coincidencias, Error API, No autenticado, Móvil `390px`. |
| **S02** | Modal Cartera / Asociar Proyecto | `/cenabast-branding/modulos/carteras.html#modal` | Crear nuevas Carteras o Subproyectos y vincular proyectos independientes a una cartera. | Formulario accesible, Selector de estado estratégico (`on_track`, `at_risk`, `off_track`), Selector de Cartera Padre. | Reposo, Validando, Guardando, Éxito (toast), Error de validación HAL. |
| **S03** | Planificador de Equipos | `/cenabast-branding/modulos/planificador.html` | Visualizar y distribuir paquetes de trabajo por integrante del equipo a lo largo de 5, 7 o 14 días. | Selector de Proyecto, Navegador de fechas (`Hoy`, `<`, `>`), Grilla `Integrante × Día`, Barras multi-día arrastrables, Cajón lateral de Backlog sin fecha. | Cargando, Sin integrantes, Sin tareas en rango, Con sobrecarga (>40h), Dragging activo, Móvil `390px`. |
| **S04** | Modal Crear / Editar Asignación | `/cenabast-branding/modulos/planificador.html#modal` | Crear un paquete de trabajo nuevo o editar fechas, responsable, estado y `%` de avance con bloqueo optimista (`lockVersion`). | Formulario con tipos, prioridades, estados y asignables reales del proyecto vía `/api/v3`. | Creación, Edición existente, Guardando, Conflicto `lockVersion`, Éxito. |

## 3. Flujos de Usuario (`Flows`)

- **F01 — Crear Cartera Estratégica y Asociar Proyectos**: `S01 -> Clic "+ Nueva Cartera" -> S02 ingresar nombre/estado -> POST /api/v3/projects -> Asociar proyectos existentes con PATCH /api/v3/projects/:id -> KPIs consolidados actualizados`.
- **F02 — Auditar Salud y Avance de Cartera**: `S01 -> Filtrar por estado "En riesgo" o alternar a vista "Roadmap Trimestral" -> Inspeccionar avance % y paquetes vencidos -> Abrir Gantt o Planificador del proyecto con 1 clic`.
- **F03 — Planificar Paquete del Backlog mediante Drag & Drop**: `S03 -> Abrir cajón "Backlog sin fecha" -> Arrastrar tarea sobre celda (Integrante × Día) -> PATCH /api/v3/work_packages/:id -> Barra renderizada en grilla`.
- **F04 — Crear Tarea Directamente en Celda de Integrante**: `S03 -> Clic "+" en celda de un profesional y día -> S04 formulario pre-rellenado -> POST /api/v3/projects/:id/work_packages -> Aparición inmediata en calendario`.
- **F05 — Reprogramar o Reasignar Tarea Existente**: `S03 -> Arrastrar barra a otro día/profesional (o clic en barra -> S04) -> PATCH /api/v3/work_packages/:id con lockVersion -> Recálculo instantáneo de carga horaria semanal`.

## 4. Modelo de Datos Inferido sobre API Pública (`/api/v3`)

- **Project / Portfolio**: `id`, `identifier`, `name`, `active`, `description`, `status` (`on_track` | `at_risk` | `off_track`), `_links.parent` (define jerarquía Cartera -> Programa -> Proyecto).
- **WorkPackage**: `id`, `subject`, `lockVersion`, `startDate`, `dueDate`, `date` (hitos), `percentageDone`, `estimatedTime`, `_links.{project, assignee, status, type, priority}`.
- **Principal / Assignee**: `id`, `name`, `href` obtenido desde `/api/v3/projects/:id/available_assignees`, `/api/v3/memberships` y `/api/v3/users`.
