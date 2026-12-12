# Frontend — AdminGranFormato (PerfectWork / Supercupos)

El frontend Docker predeterminado es [Canvas](canvas/README.md), la demostración
autónoma suministrada para evaluar UX. No necesita inicio de sesión real y sus
datos viven en el navegador. El código React de `src/` se conserva como
alternativa conectada a la API: `WEB_TARGET=integrated docker compose up --build`
desde la raíz. Las secciones de Sprint 1 de abajo corresponden a la fundación histórica.

Consola administrativa del MVP. Este paquete implementa la **fundación frontend del Sprint 1**
(`CONTEXT/01_SPRINT_1_FUNDACION.md`): React + TypeScript sobre Vite, shell de interfaz con rutas,
pruebas y Dockerfile.

> Alcance limitado a `apps/web`. No incluye backend, base de datos ni orquestación de Docker
> Compose: esos artefactos se construyen en la raíz del monorepo.

## Qué contiene

| Ruta                                                                                                                                   | Descripción                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `/`                                                                                                                                    | Portada de la consola (pública, sin sesión).                                         |
| `/app`                                                                                                                                 | Panel dentro del shell administrativo.                                               |
| `/app/catalogo`, `/app/inventario`, `/app/ventas`, `/app/caja`, `/app/produccion`, `/app/consumo`, `/app/nomina`, `/app/configuracion` | Pantallas de módulo: **interfaz vacía** con la ruta y el contrato visual ya fijados. |
| `*`                                                                                                                                    | Página 404 con enlace de vuelta al panel.                                            |

### Sin autenticación falsa

En esta etapa **no** hay login, token, cookie de sesión ni usuario simulado. El shell `/app` es el
sitio donde el Sprint 02 (identidad y RBAC) conectará la sesión y los permisos reales
(`GET /api/v1/auth/me`), aplicando la autorización en el backend. La cabecera muestra el estado
real: _“Identidad y permisos pendientes (Sprint 02)”_.

Tampoco se incluyen datos de negocio ficticios: las pantallas de módulo no muestran cifras,
catálogos ni reglas inventadas.

## Requisitos

- Node.js `>= 22.13.0` (probado con 22.23.5)
- npm `>= 10`

## Puesta en marcha local

```bash
cd apps/web
npm install
cp .env.example .env.local   # opcional, solo variables públicas
npm run dev                  # http://localhost:5173
```

## Comandos de verificación

```bash
npm run typecheck    # tsc --noEmit (modo estricto)
npm run lint         # ESLint 10 + typescript-eslint + react-hooks
npm run format:check # Prettier
npm test             # Vitest (ejecución única)
npm run test:coverage
npm run build        # typecheck + vite build -> dist/
npm run check        # typecheck + lint + test
```

## Variables de entorno

Solo variables públicas compiladas por Vite (prefijo `VITE_`). **Nunca** incluir secretos: el
frontend es público para quien tenga la URL.

| Variable            | Por defecto        | Uso                                         |
| ------------------- | ------------------ | ------------------------------------------- |
| `VITE_APP_NAME`     | `AdminGranFormato` | Nombre visible de la consola.               |
| `VITE_API_BASE_URL` | `/api/v1`          | Ruta same-origin de la API REST versionada. |

`VITE_API_BASE_URL` solo admite rutas que comiencen con una única `/` (por ejemplo, exactamente
`/api/v1`). La configuración se valida al iniciar la aplicación; URLs absolutas, esquemas,
credenciales y rutas protocol-relative (`//...`) se rechazan. La API se llama al mismo origen del
frontend y debe exponerse mediante el proxy/reverse proxy. No se admite configurar una API cross-origin
sin aprobación explícita y un cambio de seguridad revisado.

## Docker

```bash
docker build --target integrated -t admin-gran-formato-web apps/web
docker run --rm -p 5173:5173 admin-gran-formato-web   # puerto publicado por compose.yaml
docker run --rm -p 8080:8080 admin-gran-formato-web   # puerto alternativo
```

- Imagen multi-stage: `node:22.23.5-alpine` (compilación) → `nginxinc/nginx-unprivileged:1.31.7-alpine` (runtime).
- Sirve el SPA en los puertos `5173` (el que publica `compose.yaml`) y `8080` (alternativo), con usuario sin privilegios.
- `GET /healthz` responde `ok` para el healthcheck del orquestador.
- `try_files` garantiza la navegación del lado del cliente en rutas profundas (p. ej. `/app/inventario`).
- Variable de build opcional: `--build-arg VITE_API_BASE_URL=/api/v1`; no usar URLs de red internas
  (`http://api:8000`) ni endpoints cross-origin. Configure el reverse proxy para enrutar `/api/v1`.

Ejemplo de configuración para un despliegue del frontend integrado:

```yaml
services:
  frontend:
    build:
      context: ./apps/web
      target: integrated
      args:
        VITE_API_BASE_URL: /api/v1
    ports:
      - '5173:5173'
    healthcheck:
      test: ['CMD', 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:5173/healthz']
```

## Estructura

```
apps/web
├── src
│   ├── app/           # módulos, árbol de rutas y creación del router
│   ├── config/        # configuración por entorno (env.ts)
│   ├── layouts/       # shell administrativo (AppLayout)
│   ├── pages/         # portada, panel, módulo y 404
│   ├── styles/        # tokens de diseño y estilos globales
│   └── test/          # configuración de pruebas
├── Dockerfile
├── nginx.conf
└── vite.config.ts     # Vite + Vitest
```

## Pendiente (no cubierto aquí)

- Integración real con la API (`fetch`/cliente HTTP, manejo de errores, caché).
- Guarda de sesión y permisos por recurso (Sprint 02).
- Cabeceras de seguridad y HTTPS para despliegue público.
- Pruebas end-to-end en navegador.
