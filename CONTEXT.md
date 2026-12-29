# PerfectWork y Supercupos · Continuidad de trabajo en OpenCode

Este archivo permite retomar el ERP/POS en otro dispositivo sin depender del historial del chat. `opencode.json` lo incluye como instrucción del proyecto. Abrir OpenCode en la raíz del repositorio. Si la configuración del proyecto está desactivada, pedir explícitamente «Lee CONTEXT.md y continúa desde el último punto verificado».

## 1. Cómo trabajar con el usuario

- Responde en español, directo y con la conclusión primero. El usuario se concentra en la experiencia visual y delega la comprobación técnica integral. Haz tú las pruebas que puedas ejecutar. Usa ejemplos de ventas, cupos y taller para explicar decisiones.
- Si pide implementar, lleva el cambio hasta su verificación. Si pide evaluar, documentar o planificar, entrega eso sin iniciar el despliegue ni modificar operaciones reales. «Preparado para producción» expresa el nivel de calidad exigido, no autorización para publicar.
- Evita repetir preguntas. Primero consulta el estado del repositorio, decisiones documentadas, código y pruebas. Para decisiones reversibles sigue las convenciones existentes y comunica brevemente el supuesto si cambia el resultado. No pidas al usuario localizar archivos, elegir herramientas ordinarias ni volver a explicar el negocio.
- Pregunta solo cuando la respuesta cambie una regla comercial sin decidir, implique costos, acceso privado, datos reales o una acción irreversible. Agrupa los bloqueos relacionados, propone una opción razonada y continúa con lo independiente. No inventes aprobaciones, credenciales, medidas de máquinas ni resultados.
- Trabaja directamente. Si el usuario pide delegar, su preferencia es solo ChatGPT/Luna: `openai/gpt-6-luna#medium` para implementación y `openai/gpt-6-luna#low` para revisión, si están disponibles y permitidos. Si faltan, continúa personalmente. No cambies el proveedor por tu cuenta.
- Durante el trabajo informa hallazgos, riesgos concretos o bloqueos. Al cerrar resume resultado, pruebas ejecutadas, limitaciones y siguiente paso. Distingue cambios locales, commits, publicación remota y despliegue comprobado. Evita porcentajes de avance sin medición.

## 2. Punto de relevo y orden de trabajo

**Corte de referencia: 2026-12-29.** El usuario confirmó que el MVP pasó la prueba funcional. El objetivo vigente es llevar las mejoras a producción con integridad de datos, reproducibilidad y recuperación ante cortes de red, energía, equipo o proceso. La prueba funcional valida la experiencia; no certifica operación multiusuario ni recuperación.

1. Ejecuta `git status -sb` y `git log -5 --oneline`. Revisa el diff de los archivos relevantes antes de editar. Conserva el trabajo existente incluso si no está comprometido. No cambies de rama, limpies ni restaures el árbol para que coincida con este texto.
2. En el corte original, `main` local tenía como referencia `e96beb4` (manual), `1dcd141` (permisos, diseño y consumo) y `cbc131f` (colas documentadas). Los cambios del plan y de `.gitignore` estaban en el árbol de trabajo. No presupongas que `origin/main`, Render o una copia nueva contienen todo eso. Si falta la sección «Paso a producción» en `tasks/plan.md`, comprueba la versión transferida antes de seguir el plan antiguo.
3. Para continuar producción, lee **solo la sección inicial de producción** de [tasks/plan.md](tasks/plan.md) y [tasks/todo.md](tasks/todo.md). Después del separador se conserva el rediseño histórico; sus casillas no son el estado del plan actual. Las tareas P01–P13 tienen dependencias y pruebas F01–F12. Contrasta cada una con evidencias nuevas antes de marcarla terminada.
4. Si el usuario dice «continúa» sin otra tarea activa, retoma la primera tarea pendiente con dependencias satisfechas. En este corte se completó la planificación; **P01 sigue abierta**. Empieza por inventariar lo verificable en el repo y preparar una ficha de planta con campos pendientes. Avanza en el diagnóstico de P02 (matriz de paridad) y P03 (reproducibilidad) sin dar por cerradas decisiones de P01.
5. Primer hito técnico: simular pérdida de respuesta después de confirmar una operación en PostgreSQL y recuperar su resultado desde otro puesto autorizado sin duplicar el efecto. Probar también corte antes del commit, doble envío y conflicto de contenido. No confundir una prueba de `localStorage` con este hito.

### Qué debe viajar al segundo equipo

Transferir la misma revisión del código **y** los cambios de trabajo necesarios, en particular `CONTEXT.md`, `opencode.json`, `tasks/plan.md`, `tasks/todo.md` y la protección de `.render.env` en `.gitignore`. Un clon solo recibe lo publicado. Comparar `git rev-parse HEAD`, el estado local y la presencia de los archivos en ambos equipos. Configurar localmente proveedor, herramientas y secretos por canales privados. Las sesiones, los contenedores, los datos del navegador y las bases locales no viajan con Git. No hace falta copiar la carpeta privada `CONTEXT/` para usar este documento.

## 3. Mapa del producto: dos implementaciones distintas

| Área | Dónde mirar | Qué significa |
|---|---|---|
| Demo aprobada | `apps/web/canvas/README.md`, `model.js`, `app.js`, `style.css`, `terms.js`, `build.py` | JavaScript autónomo, datos ficticios y permisos simulados. `model.js` concentra reglas, `app.js` vistas y acciones. Editar fuentes, no el HTML generado. |
| Cliente integrado | `apps/web/src/`, `apps/web/package.json`, `apps/web/nginx.conf` | React, TypeScript y Vite. Destino de la experiencia aprobada por flujo. Verificar contratos y paridad, no asumir que ya reproduce Canvas. |
| Servidor | `apps/api/app/modules/`, `apps/api/README.md`, `apps/api/docs/` | FastAPI, PostgreSQL y Alembic. Revisar `identity`, `entities`, `catalog`, `customers`, `inventory`, `orders`, `cash`, `pos`, `workflows`, `bom` y auditoría. `cash/idempotency.py` es un antecedente, no una garantía global. |
| Entornos | `compose.yaml`, `apps/web/Dockerfile`, `.github/workflows/`, `scripts/` | El Dockerfile web termina en `canvas` por defecto. Seleccionar `--target integrated` para el cliente integrado y verificar API y base aparte. Un `/healthz` web exitoso solo demuestra que responde el frontend. |
| Reglas y alcance | `docs/alcance.md`, `docs/backlog.md`, `docs/decisiones.md`, `docs/plan-rutas-fabricacion.md`, `docs/pos-por-sede.md`, `docs/roles-y-consolas.md` | Ante dudas de negocio, consultar el documento específico. `UX_UI_FUNCTIONAL_CONTEXT.md` y `docs/estado.md` son antecedentes; pueden describir una versión anterior. |
| Manual del cliente | `docs/guia-demo/Guia-PerfectWork-Supercupos.md` y PDF del mismo nombre allí y en raíz | Si cambia el recorrido demostrable, actualizar instrucciones y capturas con datos ficticios. Mantener ambas copias PDF idénticas y comprobar enlaces. |

Para «demo», «Canvas» o una corrección concreta del prototipo, trabaja en Canvas. Para «producción», «varios equipos», «datos reales» o «integrar», trabaja sobre el sistema integrado con reglas en servidor y conserva Canvas como referencia. Comprueba qué existe antes de duplicar módulos. La planificación nueva prevalece sobre cronogramas históricos; el código ejecutado determina lo que funciona hoy.

## 4. Reglas funcionales que deben sobrevivir a la integración

### Empresas, permisos y uso

- PerfectWork es minorista; Supercupos mayorista. Son empresas distintas con catálogo y variantes compartidos, oferta y precio por empresa/canal. El inventario se identifica por **titular + ubicación + SKU**. El titular previsto es una persona natural, no automáticamente la empresa vendedora. No inventar transferencias contables ni datos fiscales.
- Propietario global administra. Cajero y supervisor trabajan por sede. Las asignaciones POS son independientes de la consola; cambiar de sede exige autenticación según el contrato POS. Distinguir caja de sede y administrativa; verificar su conciliación.
- Canvas separa diez consultas y dos permisos de escritura de taller: `job:start` para planificación global y `job:pass` para operar etapas autorizadas. Las asignaciones por usuario, producto y etapa versionada restringen el trabajo. `job.assign` puede reservar una etapa concreta del lote a una persona habilitada. No basta ocultar botones: el servidor debe validar cada acción y lectura.
- Diseño visual sencillo, simétrico, blanco y gris, sin marca NEXUS visible. Conservar tarjetas, búsqueda global entre páginas, paginación, descripciones plegables, ayudas contextuales y recorridos guiados. Probar teclado, móvil y escritorio, especialmente anchos de 320 a 1440 px.

### Venta, cupos y fabricación

1. Producto con tamaño e imagen base; cada variante puede sobrescribirlos. Mantener configuración visual de rutas, etapas, recetas de materiales (BOM), máquinas y controles. Versionar y revisar cambios explícitamente. Los lotes existentes conservan su configuración.
2. Una venta POS confirmada origina demanda de producción para líneas fabricables. Cotizaciones y borradores administrativos no generan producción. Para productos por cupos, cada unidad entera vendida ocupa una posición: **un millar de tarjetas = un cupo**, no mil posiciones. No repetir diseños para llenar huecos.
3. Nunca mezclar productos distintos en una plancha, aunque compartan máquina. Variantes del mismo producto pueden compartir si coinciden empresa, titular, almacén, papel, geometría, tiraje, etapas y máquinas versionadas. Llenar la primera compatible y abrir otra para el excedente. Respetar el orden de llenado de planchas completas y aprobadas por impresora.
4. La impresora determina la plancha. Las máquinas auxiliares no duplican consumo. El cálculo compara dos orientaciones uniformes y considera ancho, alto, margen, sangrado, separación, giro, tiraje y merma. Conservar el reparto para los productos sin cola.
5. Si falta arte del cliente, indicar cuántas unidades lo requieren. Gestionar `design.submit`, `design.return` y `design.approve` por cupo; bloquear producción pendiente. La demo guarda referencias y observaciones internas. El almacenamiento privado de archivos reales, versiones y evidencia de aprobación es trabajo de integración.
6. El operario habilitado en la primera etapa inicia la plancha. La máquina queda ocupada hasta finalizar el lote en la demo. Iniciar comprueba disponibilidad; `job.verify` verifica y consume una sola vez en impresión o, sin impresora, en la primera etapa. No volver a descontar lotes anteriores. Producción deberá reservar insumos antes y convertir reserva en consumo.
7. `job.check` registra controles parciales; `job.issue` y `job.resolve` documentan incidencias y soluciones; `job.pass` aprueba. Mantener trazabilidad de responsables, relevos y controles. La aprobación final ingresa terminados y reserva por pedido y SKU. Entregar solo con todos los cupos terminados y saldo cero.

**Caso de regresión ilustrativo, no ficha técnica contractual:** Supercupos, producto `cup`, variantes `SC-MILLAR` y `SC-MILLAR-B`, papel `SC-PAPEL`, impresora `offset`. Pliego 500 × 350 mm, tarjeta 90 × 54 mm, margen 5 mm, sangrado 2 mm, separación 2 mm, merma 3 %. Capacidad 25 posiciones. Tiraje de 1.000 + 30 de merma = 1.030 pliegos; dos cupos dejan 23 huecos. No volver a calcular 87 pliegos por prorrateo ni confundir capacidad con permiso de lanzar una plancha incompleta.

## 5. Contrato de producción y decisiones abiertas

- PostgreSQL es la autoridad propuesta. Una sola fuente de escritura. Ante desconexión, bloquear nuevas confirmaciones sin servidor y mostrar estado pendiente consultable. No asumir modo de venta offline. Si se exige continuidad prolongada, decidir topología con negocio antes de implementar otra autoridad.
- Generar referencia estable antes de enviar. Persistir resultado, movimientos, auditoría y eventos en una transacción. Revalidar permisos al consultar o repetir. Misma clave y contenido: recuperar resultado; diferente contenido: conflicto. Proteger además por restricciones de negocio, bloqueos y versiones. Probar carreras reales entre usuarios.
- Una respuesta perdida no prueba fracaso. No repetir automáticamente cobros físicos o externos, despachos ni impresiones. Registrar incertidumbre, inmovilizar el intento y conciliar contador, piezas buenas, defectos, material y evidencia antes de reanudar. El vencimiento de sesión no libera por sí solo una máquina.
- Ejemplo de recuperación: último avance 400; tras un corte se cuentan 450 impresos, 440 útiles y 10 defectuosos. Para 1.000 útiles faltan 560, no 600. Si el defecto solo afecta algunas posiciones, calcular por cupo. Ver el ensayo completo en `tasks/plan.md`.
- Migraciones aditivas y reanudables, imagen anterior compatible, restauración ensayada en aislamiento. `docs/respaldo-restauracion.md` cubre desarrollo local. Réplica, copias externas, PITR, alertas, objetivos RPO/RTO y los 12 escenarios de fallo son requisitos propuestos, no servicios ya habilitados.
- P01 debe confirmar equipos y contadores, red/UPS, volumen, presupuesto, tolerancia a caída, precios personalizados, rutas mixtas, mermas, cancelaciones y planchas incompletas. Documentar el supuesto y bloquear solo la combinación no autorizada. Salario fijo y adelantos requieren aceptación o aplazamiento explícito. Tiendas completas, DIAN, nómina legal, pasarela y control directo de máquinas no se presumen incluidos.

## 6. Arranque y verificación en otro equipo

Usar rutas relativas. Verificar versiones y comandos en el checkout actual. Para demo local con Docker desde la raíz, comprobar antes que el puerto y el nombre estén disponibles; si están ocupados usar otros sin desmontar nada:

```sh
docker build --target canvas -t perfectwork-demo:local apps/web
docker run --rm -d --name perfectwork-demo-local -p 127.0.0.1:51911:8080 -e PORT=8080 perfectwork-demo:local
curl -fsS http://127.0.0.1:51911/healthz
```

Abrir `/app`, `/login` o `/pos`. Alternativa sin Docker: desde `apps/web/canvas/`, ejecutar `python3 build.py` y abrir `PerfectWork_Demo.html`. El origen del navegador importa: otro puerto o dispositivo no comparte los datos. Para pruebas usar perfil aislado y cambiar de rol en la misma pestaña. Estado `perfectwork-demo-v2` en localStorage, sesión `perfectwork-demo-profile` en sessionStorage, preferencia `perfectwork-compact`. No reiniciar la demo del usuario. Mantener migraciones aditivas (`M.upgrade`, `upgradeQueues`, `upgradeMachines`, `upgradeJobs`) y rechazo de cambios si falla el almacenamiento.

| Cambio | Verificación mínima pertinente |
|---|---|
| Dominio Canvas | Desde `apps/web/canvas/` con Node 22: `node --test test_model.js test_workshop.js test_queues.js test_stages.js`. |
| Interfaz Canvas | Generar HTML y revisar `test_browser.py` y `test_canvas.py` antes de ejecutar con Python y Playwright. Detectar Chromium local; adaptar rutas en una copia temporal si usan `/usr/bin/chromium`. Probar roles, ayudas y flujo modificado en navegador real. |
| React | Desde `apps/web/`: `npm ci`, `npm run check`, `npm run format:check`, `npm run build`. Consultar `.github/workflows/frontend.yml` para el resto. Probar con API real si se modificó integración. |
| API o persistencia | Desde `apps/api/`, usar entorno virtual y `.github/workflows/backend.yml`: `pip install -e '.[dev]'`, `ruff check .`, `ruff format --check .`, `mypy app`. Solo con PostgreSQL desechable y destino verificado: `alembic upgrade head`, `pytest -q`. |
| Documentación o entrega | Validar enlaces y rutas, `git diff --check`, revisar archivos nuevos y `git status -sb`. Para el manual, `cmp Guia-PerfectWork-Supercupos.pdf docs/guia-demo/Guia-PerfectWork-Supercupos.pdf`. |

Histórico de la demo: pasaron cuatro suites Node, 20 comprobaciones de navegador y seis escenarios del editor. No atribuir esos resultados a cambios posteriores. Render de **demo**: servicio Docker, raíz `apps/web`, Dockerfile `./Dockerfile`, contexto `.`, `PORT=8080`, salud `/healthz`. Comprobar revisión y URL antes de afirmar que está publicada. El puerto 51911 fue local; no es una URL pública.

## 7. Protección de datos y cierre del relevo

- `CONTEXT.md` es la guía portable. `CONTEXT/` es una carpeta **privada** distinta. No publicar esa carpeta, el ZIP original, secretos, archivos de entorno reales (incluidos `*.env`), volcados, credenciales, datos personales o artes de clientes. Conservar el ZIP y los datos existentes. No confiar solo en `.gitignore`; seleccionar archivos explícitos y revisar el diff preparado.
- Aislar Docker, bases, volúmenes, puertos y perfiles de prueba. Verificar destino antes de migrar o restaurar. No hacer limpiezas globales, `down -v`, reinicios de otros stacks, sobrescrituras de datos ni pruebas de fallo en la planta real. No publicar, contratar infraestructura ni desplegar sin instrucción aplicable.
- Al terminar un hito, actualizar la fila P correspondiente con evidencia, pendientes y próximo paso. Actualizar aquí el punto de relevo si cambia la prioridad o una decisión duradera. Mantener los documentos autocontenidos, sin rutas personales, transcripciones privadas ni dependencias de una carpeta temporal.
