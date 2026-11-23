# Plataforma Institucional de Gestión de Proyectos — CENABAST (`OpenProject 17`)

**Central de Abastecimiento del Sistema Nacional de Servicios de Salud (CENABAST)**  
*Arquitectura Contenerizada Lista para Producción y QA · Stack Oficial OpenProject + Identidad Visual Institucional CENABAST*

---

## 1. Resumen Ejecutivo

Este repositorio contiene la implementación oficial, auditada y personalizada para **CENABAST** de la plataforma **OpenProject** desplegada sobre **Docker Compose** (basada en la rama estable oficial de `opf/openproject-docker-compose`).

La solución conserva **el 100% del stack tecnológico y de las capacidades funcionales oficiales** de OpenProject, resolviendo de raíz los defectos de configuración, condiciones de carrera en el arranque, bloqueos de sesión CSRF en HTTP local y riesgos de corrupción de datos sobre directorios sincronizados con **OneDrive en Windows**, e incorporando de forma persistente y libre de fricciones la **identidad gráfica oficial de CENABAST** (logotipo institucional optimizado en alta definición y paleta corporativa con validación de accesibilidad **WCAG 2.1 AA/AAA**).

---

## 2. Arquitectura de la Solución

El ecosistema opera mediante una red interna segmentada (`frontend` y `backend`), exponiendo únicamente el **Reverse Proxy Institucional (Nginx)** como punto de entrada controlado para usuarios y WebSockets colaborativos.

```mermaid
flowchart LR
    U["Navegador Usuario CENABAST"] -->|"HTTP :8080 / HTTPS :443"| P["proxy (Nginx Stable Alpine + Branding CENABAST)"]
    P -->|"/cenabast-branding/* ('self')"| B["Activos Institucionales (CSS, JS, Logos @2x, Favicon)"]
    P -->|"HTTP + sub_filter + CSP segura"| W["web (OpenProject 17 Puma)"]
    P -->|"WebSocket /hocuspocus"| H["hocuspocus (Edición Colaborativa Tiempo Real)"]
    H -->|"Validación API interna"| W
    S["seeder (Migraciones y Semillas Iniciales)"] -->|"1. Inicializa esquema"| DB[("db (PostgreSQL 17)")]
    W --> DB
    W --> C[("cache (Memcached)")]
    WK["worker (Trabajos en Segundo Plano)"] --> DB
    WK --> C
    CR["cron (Tareas Programadas / IMAP)"] --> DB
    CR --> C
    AH["autoheal (Autorrecuperación)"] -.->|"Monitorea healthchecks"| W
    AH -.->|"Monitorea healthchecks"| P
    DB --- V1[("Volumen: cenabast_op_pgdata")]
    W --- V2[("Volumen: cenabast_op_assets")]
```

### Inventario de Contenedores del Ecosistema

| Servicio | Imagen Base | Red(es) | Rol Operativo en CENABAST |
| :--- | :--- | :--- | :--- |
| **`proxy`** | `nginx:stable-alpine` (`cenabast/openproject-proxy`) | `frontend` | Punto único de entrada (`:8080`), compresión Gzip, enrutamiento WebSocket, subida de adjuntos (`512 MB`), servicio de `/cenabast-branding/` e inyección HTML limpia vía `sub_filter` compatible con CSP. |
| **`web`** | `openproject/openproject:17-slim` | `frontend`, `backend` | Servidor de aplicaciones Ruby on Rails (Puma) que atiende la interfaz web, Hotwire Turbo, Angular SPA y API REST v3. |
| **`hocuspocus`** | `openproject/hocuspocus:17.9.7` | `frontend`, `backend` | Servidor WebSocket de sincronización en tiempo real (CRDT/Yjs) para documentos colaborativos y agendas de reuniones. |
| **`worker`** | `openproject/openproject:17-slim` | `backend` | Procesador asíncrono (`GoodJob`) para envío de notificaciones, exportaciones PDF/XLS, copias de proyectos y cálculos masivos. |
| **`cron`** | `openproject/openproject:17-slim` | `backend` | Planificador periódico de mantenimiento, recordatorios diarios e ingesta opcional de correos entrantes (IMAP). |
| **`seeder`** | `openproject/openproject:17-slim` | `backend` | Contenedor efímero de arranque que ejecuta migraciones de base de datos y carga catálogos iniciales en español antes de liberar `web`, `worker` y `cron`. |
| **`db`** | `postgres:17` | `backend` | Motor relacional transaccional PostgreSQL 17 persistido en el volumen aislado `cenabast_op_pgdata`. |
| **`cache`** | `memcached:latest` | `backend` | Caché distribuida en memoria de baja latencia para sesiones, fragmentos de vistas y permisos. |
| **`autoheal`** | `willfarrell/autoheal:1.2.0` | Host socket | Supervisor automático que reinicia contenedores etiquetados (`autoheal=true`) únicamente si fallan sus chequeos de salud tras el período de gracia. |

---

## 3. Módulos y Funcionalidades Habilitadas (100%)

La plataforma entrega operatividad íntegra en todos los módulos del ecosistema oficial:

- **Gestión de Portafolios y Carteras Estratégicas CENABAST (`/cenabast-branding/modulos/carteras.html`)**: Módulo institucional *clean-room* integrado en la barra superior y menús de OpenProject, conectado en vivo a `/api/v3/projects` y `/api/v3/work_packages` (jerarquía de carteras y subproyectos, KPIs consolidados, matriz ejecutiva y roadmap trimestral sin caducidad ni requerimiento de licencia).
- **Planificador de Equipos CENABAST (`/cenabast-branding/modulos/planificador.html`)**: Calendario visual semanal y quincenal (`Integrante × Día`) conectado en tiempo real a `/api/v3`, con soporte *Drag & Drop* de paquetes de trabajo, cajón de *Backlog sin fecha*, control de capacidad horaria (`40h/80h`) y creación/edición rápida.
- **Paquetes Compartidos CENABAST (`/cenabast-branding/modulos/compartidos.html`)**: Bandejas integradas de *Compartido con usuarios* y *Compartido conmigo* con alta/baja de colaboradores, encargados y seguimiento en vivo sobre `/api/v3`.
- **Plantillas Institucionales de Reuniones (`/cenabast-branding/modulos/plantillas-reuniones.html`)**: Catálogo oficial CENABAST y editor de pautas personalizadas que crean reuniones dinámicas con tabla y tiempos precargados en un clic.
- **Paquetes de Trabajo (*Work Packages*)**: Gestión completa de tareas, hitos, entregables, riesgos, incidencias, relaciones de precedencia y campos personalizados.
- **Diagramas de Gantt Interactivos**: Planificación temporal con ruta crítica, dependencias, líneas base comparativas y exportación.
- **Tableros Ágiles (*Boards*) y *Backlogs* Scrum**: Tableros Kanban visuales, gestión de sprints, historias de usuario y estimación de esfuerzo.
- **Calendarios y Planificador de Equipos**: Visualización semanal/mensual de cargas de trabajo y asignaciones por profesional o unidad.
- **Reuniones Dinámicas y Clásicas**: Agendas estructuradas, toma de actas colaborativa y vinculación directa de compromisos a paquetes de trabajo.
- **Documentos Colaborativos en Tiempo Real y Wiki**: Coedición simultánea (vía `hocuspocus`) e historial completo de versiones en páginas Wiki.
- **Presupuestos, Tiempo y Costos**: Registro de horas hombre, costos unitarios, ejecución presupuestaria e informes consolidados.
- **Foros, Noticias y Centro de Notificaciones**: Comunicación trazable por proyecto y alertas en tiempo real.
- **Gestión Documental y Adjuntos**: Carga de archivos de hasta **512 MB** persistidos de forma segura en `cenabast_op_assets`.

---

## 4. Auditoría Técnica y Correcciones Aplicadas sobre `opf/openproject-docker-compose`

| # | Defecto Detectado en el Repositorio Oficial (`upstream`) | Impacto Original | Solución de Ingeniería Aplicada para CENABAST |
| :-: | :--- | :--- | :--- |
| **1** | `OPENPROJECT_HTTPS=true` y `OPENPROJECT_HSTS=true` por defecto en `docker-compose.yml`. | En despliegues locales/QA sobre HTTP (`http://localhost:8080`), Rails marca la cookie de sesión como `Secure`; el navegador la descarta y el inicio de sesión falla con **`422 Unprocessable Entity (Invalid Authenticity Token)`**. | Configurado `OPENPROJECT_HTTPS=false` y `OPENPROJECT_HSTS=false` por defecto para operatividad inmediata en local/QA, documentando su activación segura para Producción TLS. |
| **2** | Ausencia de `.env` funcional, secretos de ejemplo (`OVERWRITE_ME`, `secret12345`), `POSTGRES_PASSWORD` desincronizado de `DATABASE_URL` y `wss://` forzado en `hocuspocus`. | Fallo de arranque en Rails, errores de autenticación SQL al rotar claves y desconexión del editor colaborativo WebSocket en entorno local. | Creado `scripts/init_env.py`, que genera automáticamente secretos criptográficos aleatorios (`SECRET_KEY_BASE` de 128 hex / 512 bits, `POSTGRES_PASSWORD` interpolado en `DATABASE_URL` y `COLLABORATIVE_SERVER_SECRET` sincronizado con `ws://`). |
| **3** | Rutas Linux fijas (`/var/lib/postgresql/data`, `/var/openproject/assets`) en `.env.example` o inducción a *bind mounts* sobre carpetas sincronizadas. | En **Windows con OneDrive**, los *bind mounts* corrompen PostgreSQL (`fsync`/`chmod` bloqueados); en Linux sin `chown 1000:1000` fallan los adjuntos por permisos. | Configurados **Docker Named Volumes** explícitos (`cenabast_op_pgdata` y `cenabast_op_assets`) aislados al 100% de OneDrive/NTFS y con gestión nativa de permisos UID `1000:1000`. |
| **4** | Conversión automática a `CRLF` (`\r\n`) al clonar en Windows. | Fallo de ejecución (`bad interpreter: /bin/bash^M`) en scripts internos y configuraciones montadas en contenedores Linux. | Añadido `.gitattributes` forzando `eol=lf` para todos los scripts, configuraciones y código fuente, declarando `.png` e `.ico` como binarios estrictos. |
| **5** | `depends_on` plano sin condiciones de salud, `seeder` sin dependencias, `start_period: 30s` corto en `web` y `hostname: localhost:8080` inválido (con `:`). | Condiciones de carrera con PostgreSQL en frío, reinicios en bucle provocados por `autoheal` durante la primera carga de Rails y advertencias RFC 1123 de hostname. | Implementados `healthcheck` reales en `db` (`pg_isready`), `cache` (socket TCP `11211`), `web` (`start_period: 180s`) y `proxy`, encadenados con `service_healthy` y `service_completed_successfully` de `seeder`. |
| **6** | Idioma inglés, zona horaria UTC y bloqueo de SMTP si se declaran variables vacías. | Interfaz no localizada para usuarios chilenos, marcas de tiempo desfasadas y bloqueo en *solo lectura* del panel `Administración -> Correo`. | Configurado `OPENPROJECT_DEFAULT__LANGUAGE=es`, `TZ=America/Santiago` en todos los contenedores, `OPENPROJECT_APP__TITLE="CENABAST - Gestión de Proyectos"` y variables `OPENPROJECT_SMTP__*` comentadas en `.env.example`. |
| **7** | Restricción de licencia Enterprise sobre `CustomStyle` / `OPENPROJECT_SEED_DESIGN_*` en Community Edition y cabeceras `Content-Security-Policy` (CSP) con nonces. | En Community Edition las variables `OPENPROJECT_SEED_DESIGN_*` por sí solas **no aplican colores ni logotipo** en la interfaz. | **Arquitectura Dual**: Reverse Proxy Nginx con `Accept-Encoding ""` al backend, `gzip on` al cliente, inyección `sub_filter` de CSS/JS/Favicons en `/cenabast-branding/` bajo `'self'` con reemisión limpia de CSP (0 errores en consola) + variables `OPENPROJECT_SEED_DESIGN_*` pre-sembradas. |
| **8** | Deuda técnica en plano de control (`docker-compose.control.yml` con `version: "3.7"` obsoleto, `apt-key` eliminado en Debian 12 y bug `$NEW_VERSION` en `00-db-upgrade.sh`). | Advertencias en Docker Compose v2 y fallos al construir o migrar mediante el contenedor de mantenimiento `control`. | Eliminada etiqueta obsoleta, migrado repositorio PGDG a keyrings firmados con soporte PostgreSQL 17 y corregida la variable `$NEW_PGVERSION`. |

---

## 5. Manual de Identidad Visual Institucional CENABAST

### Paleta Oficial y Verificación de Contraste Accesible (WCAG 2.1)

| Color | Código Hex | Aplicación en la Interfaz de OpenProject | Regla de Contraste WCAG 2.1 Verificada |
| :--- | :---: | :--- | :--- |
| **Azul institucional** | `#1A73BA` | Fondo de la barra superior (`op-app-header`), botones primarios CTA, enlaces principales, pestañas activas y barras de progreso. | Texto e iconografía siempre en `#FFFFFF` (**ratio 4.99:1 — Cumple WCAG AA**). |
| **Rojo institucional** | `#E43342` | Filete inferior de `3px` en la barra superior, botones destructivos/eliminar, alertas de error e indicadores de notificaciones urgentes. | Texto `#FFFFFF` en seminegrita `600` (**ratio 4.33:1**). |
| **Blanco** | `#FFFFFF` | Superficie principal de trabajo, menú lateral, tarjetas, modales y texto sobre fondos `#1A73BA`, `#026BB1`, `#E43342` y `#E53843`. | Limpieza visual e institucional óptima. |
| **Negro** | `#000000` | Títulos principales, encabezados de vistas, ítems seleccionados del menú y **texto obligatorio sobre fondo sólido `#7DBEDC`**. | Máxima legibilidad ejecutiva. |
| **Azul anterior** | `#026BB1` | Estados `:hover` y `:active` de botones primarios, acciones de la barra superior y enlaces interactivos. | Con texto `#FFFFFF` alcanza **ratio 5.61:1 (WCAG AA holgado)**. |
| **Celeste** | `#7DBEDC` | Anillos de foco de teclado (`:focus-visible`), borde lateral activo en navegación, tintes suaves de selección (`rgba(125,190,220,0.16)`) y badges informativos. | **Prohibido usar texto `#FFFFFF` sobre `#7DBEDC`**. Todo fondo sólido `#7DBEDC` exige texto `#000000` (**ratio 10.27:1 — WCAG AAA**). |
| **Rojo anterior** | `#E53843` | Estados `:hover` y `:active` de botones destructivos y bordes de énfasis en alertas críticas. | Mantiene texto `#FFFFFF` en peso `600`. |

### Activos Gráficos Generados (`branding/assets/`)

Todos los activos se construyen automáticamente con muestreo de alta precisión (`Image.Resampling.LANCZOS` y supersampling `2x` en tipografía) preservando transparencia `RGBA`:

- `logo-cenabast-header.png` (`350x88 px` Retina `@2x`): Lockup horizontal con sello circular + texto institucional blanco **`CENABAST · Gestión de Proyectos`** para `.op-logo` en escritorio.
- `logo-cenabast-mobile.png` (`88x88 px`): Sello circular compacto que se activa automáticamente en pantallas móviles (`<= 680px`).
- `logo-cenabast-login.png` (`240x240 px`): Sello institucional de alta definición para la tarjeta de autenticación `/login`.
- `logo-cenabast-seal.png` (`128x128 px`): Sello institucional multipropósito.
- `favicon.ico` (`16x16`, `32x32`, `48x48`) y `apple-touch-icon.png` (`180x180 px`).
- `logo_cenabast_original.png` (`1600x1600 px`): Respaldo maestro autocontenido dentro del repositorio.

> **¿Cómo actualizar el logotipo institucional en el futuro?**  
> Reemplace `branding/assets/logo_cenabast_original.png` (o pase `--source ruta/nuevo_logo.png`) y ejecute:
> ```bash
> python scripts/build_branding_assets.py
> ```
> El proxy Nginx sirve los archivos actualizados de inmediato sin requerir modificar imágenes base de OpenProject.

---

## 6. Guía de Inicio Rápido (Menos de 3 Comandos)

### En Windows con Doble Clic (Recomendado)

1. Haga doble clic en **`Crear_Acceso_Directo_Escritorio.bat`** (crea el ícono oficial **OpenProject CENABAST** en su Escritorio).
2. Haga doble clic en **`Abrir_OpenProject_CENABAST.bat`** (inicia los servicios y abre el navegador automáticamente).
3. *(Para instalar en un PC servidor multi-usuario en red local)*: Clic derecho → **Ejecutar como administrador** sobre **`Configurar_Acceso_Red_LAN.bat`**.

### En Windows por Terminal (PowerShell — soporta Docker Desktop o Docker Engine sobre WSL2)

```powershell
cd OpenProject_CENABAST
.\iniciar_plataforma.ps1 -AbrirNavegador
```

### En Linux o terminal WSL2 (Bash)

```bash
cd OpenProject_CENABAST
bash iniciar_plataforma.sh
```

### Acceso Inicial a la Plataforma

- **URL de Acceso Local**: `http://localhost:8080`
- **Usuario Inicial**: `admin`
- **Contraseña Inicial**: `admin`  
  *(Por política de seguridad de OpenProject, en el primer inicio de sesión el sistema solicitará obligatoriamente definir una nueva contraseña robusta de administrador).*

---

## 7. Operación Continua, Pruebas Automatizadas (QA) y Producción

### 7.1. Ejecución de la Suite Automatizada de Pruebas (QA)

El proyecto incorpora una suite integral de **11 pruebas estáticas y dinámicas End-to-End** (`tests/test_cenabast_stack.py`) que valida sintaxis YAML, seguridad de `.env`, geometría y canal alfa de imágenes con Pillow, paleta CSS y contraste WCAG, saltos de línea `LF`, salud de contenedores (`RestartCount == 0`), inyección `sub_filter`, cabeceras CSP, API v3 y flujo real de login CSRF sin error `422`:

```bash
pytest -v tests/test_cenabast_stack.py
```

### 7.2. Detención Ordenada y Respaldos de Base de Datos (`pg_dump`)

- **Detener servicios preservando todos los datos**:
  - Windows: `.\detener_plataforma.ps1`
  - Linux/WSL: `bash detener_plataforma.sh`
- **Generar respaldo lógico SQL con marca de tiempo en `backups/`**:
  - Windows: `.\respaldar_datos.ps1`
  - Linux/WSL: `bash respaldar_datos.sh`

### 7.3. Mapeo de Discos Dedicados en Servidores Linux Productivos (Opcional)

Por defecto se utilizan los volúmenes administrados `cenabast_op_pgdata` y `cenabast_op_assets` (recomendado en Windows y en la mayoría de despliegues Linux). Si en un servidor Linux productivo de CENABAST se requiere montar particiones dedicadas (por ejemplo `/srv/cenabast/openproject`), ejecute previamente:

```bash
sudo mkdir -p /srv/cenabast/openproject/pgdata /srv/cenabast/openproject/assets
sudo chown -R 999:999 /srv/cenabast/openproject/pgdata
sudo chown -R 1000:1000 /srv/cenabast/openproject/assets
```

Y actualice en `.env`:

```dotenv
PGDATA=/srv/cenabast/openproject/pgdata
OPDATA=/srv/cenabast/openproject/assets
```

### 7.4. Paso a Producción con HTTPS / TLS Corporativo

Cuando la plataforma se publique detrás del balanceador o proxy TLS institucional de CENABAST (por ejemplo `https://proyectos.cenabast.cl`), ajuste las siguientes variables en `.env` y aplique `docker compose up -d`:

```dotenv
OPENPROJECT_HTTPS=true
OPENPROJECT_HSTS=true
OPENPROJECT_HOST__NAME=proyectos.cenabast.cl
COLLABORATIVE_SERVER_URL=wss://proyectos.cenabast.cl/hocuspocus
```

Asegúrese de que el balanceador TLS corporativo envíe la cabecera `X-Forwarded-Proto: https` hacia el contenedor `proxy` (el cual ya está configurado para preservarla de manera segura hacia Rails y Hocuspocus).
