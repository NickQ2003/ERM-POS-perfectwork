import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import './manufacturing.css'

type Variant = { id: string; sku: string; name: string }
type Template = { id: string; name: string }
type Version = { id: string; version: number }
type TemplateStep = {
  key: string
  name: string
  description?: string | null
  enabled_by_default?: boolean
}
type Step = TemplateStep & { enabled_by_default: boolean; enabled: boolean }
type WorkflowVersion = Version & { definition: { steps: TemplateStep[] } }
type Process = {
  template_id: string
  workflow_version_id: string
  name: string
  version: number
  enabled: boolean
  steps: Step[]
}
type Pipeline = { version: number; inherited: boolean; processes: Process[] }

const noProcesses: Process[] = []

function stepStatus(step: Step, processEnabled: boolean) {
  if (!processEnabled) return 'Proceso omitido'
  if (step.enabled === step.enabled_by_default)
    return step.enabled ? 'Activo por defecto' : 'Omitido por defecto'
  return step.enabled ? 'Activado manualmente' : 'Omitido manualmente'
}

export function ProductManufacturing({
  productId,
  variants,
}: {
  productId: string
  variants: Variant[]
}) {
  const { request } = useAuth()
  const [variantId, setVariantId] = useState('')
  const scopeQuery = variantId ? `?variant_id=${encodeURIComponent(variantId)}` : ''
  const path = `/catalog/products/${encodeURIComponent(productId)}/production-pipeline${scopeQuery}`
  const [saved, setSaved] = useState<Pipeline | null>()
  const [history, setHistory] = useState<Pipeline>()
  const historyRequest = useRef<AbortController | null>(null)
  const [templates, setTemplates] = useState<Template[]>([])
  const [processes, setProcesses] = useState<Process[]>(noProcesses)
  const [templateId, setTemplateId] = useState('')
  const [versions, setVersions] = useState<WorkflowVersion[]>([])
  const [versionId, setVersionId] = useState('')
  const [bom, setBom] = useState<Version | null>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [bomError, setBomError] = useState('')
  const template = templates.find((entry) => entry.id === templateId)
  const availableTemplates = templates.filter((entry) =>
    processes.every((process) => process.template_id !== entry.id),
  )
  const activeProcesses = processes.filter((process) => process.enabled)
  const dirty = processes !== (saved?.processes ?? noProcesses)
  const routeName = variantId ? 'Ruta de la variante' : 'Ruta base'
  const saveLabel = variantId ? 'Guardar ruta de la variante' : 'Guardar ruta base'

  useEffect(() => {
    const controller = new AbortController()
    void request<Pipeline | null>(path, { signal: controller.signal }).then(
      (pipeline) => {
        if (controller.signal.aborted) return
        setSaved(pipeline)
        setProcesses(pipeline?.processes ?? noProcesses)
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [path, request])

  useEffect(() => {
    const controller = new AbortController()
    void request<Template[]>('/workflow-templates', { signal: controller.signal }).then(
      (available) => {
        if (!controller.signal.aborted) setTemplates(available)
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [request])

  useEffect(() => () => historyRequest.current?.abort(), [path])

  useEffect(() => {
    if (!templateId) return
    const controller = new AbortController()
    void request<WorkflowVersion[]>(
      `/workflow-templates/${encodeURIComponent(templateId)}/versions`,
      { signal: controller.signal },
    ).then(
      (options) => {
        if (controller.signal.aborted) return
        setVersions(options)
        setVersionId(options.at(-1)?.id ?? '')
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [request, templateId])

  useEffect(() => {
    if (!variantId) return
    const controller = new AbortController()
    void request<{ data: Version[] }>(
      `/bom/variants/${encodeURIComponent(variantId)}/versions?page_size=1`,
      {
        signal: controller.signal,
      },
    ).then(
      ({ data }) => {
        if (!controller.signal.aborted) setBom(data[0] ?? null)
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setBomError(reason.message)
      },
    )
    return () => controller.abort()
  }, [request, variantId])

  function chooseScope(next: string) {
    if (dirty && !window.confirm('¿Cambiar de ruta y descartar los cambios sin guardar?')) return
    setError('')
    setBomError('')
    setBom(undefined)
    setHistory(undefined)
    setSaved(undefined)
    setProcesses(noProcesses)
    setTemplateId('')
    setVersions([])
    setVersionId('')
    setVariantId(next)
  }

  function add() {
    const version = versions.find((entry) => entry.id === versionId)
    if (!template || !version) return
    setProcesses((current) => [
      ...current,
      {
        workflow_version_id: version.id,
        template_id: template.id,
        name: template.name,
        version: version.version,
        enabled: true,
        steps: version.definition.steps.map((step) => ({
          ...step,
          enabled_by_default: step.enabled_by_default ?? true,
          enabled: step.enabled_by_default ?? true,
        })),
      },
    ])
    setTemplateId('')
    setVersions([])
    setVersionId('')
  }

  function setProcess(index: number, updated: Process) {
    setProcesses((current) => current.map((process, i) => (i === index ? updated : process)))
  }

  function move(index: number, offset: number) {
    setProcesses((current) => {
      const next = [...current]
      const existing = next[index]
      next[index] = next[index + offset]
      next[index + offset] = existing
      return next
    })
  }

  async function save() {
    if (!processes.length || saving) return
    setSaving(true)
    setError('')
    try {
      const pipeline = await request<Pipeline>(path, {
        method: 'POST',
        body: JSON.stringify({
          processes: processes.map(({ workflow_version_id, enabled, steps }) => ({
            workflow_version_id,
            enabled,
            step_overrides: Object.fromEntries(
              steps
                .filter((step) => step.enabled !== step.enabled_by_default)
                .map(({ key, enabled }) => [key, enabled]),
            ),
          })),
        }),
      })
      setSaved(pipeline)
      setProcesses(pipeline.processes)
      setHistory(undefined)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el pipeline.')
    } finally {
      setSaving(false)
    }
  }

  async function findVersion(number: string) {
    historyRequest.current?.abort()
    const controller = new AbortController()
    historyRequest.current = controller
    setHistory(undefined)
    setError('')
    if (!number) return
    try {
      const previous = await request<Pipeline>(
        `${path}${scopeQuery ? '&' : '?'}version=${encodeURIComponent(number)}`,
        { signal: controller.signal },
      )
      if (!controller.signal.aborted) setHistory(previous)
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : 'No se pudo consultar la versión.')
    }
  }

  return (
    <section className="panel manufacturing-route" aria-labelledby="catalog-manufacturing-title">
      <header>
        <h2 id="catalog-manufacturing-title">Ruta de fabricación</h2>
        <p>Reutiliza procesos y elige cuáles aplican a cada variante.</p>
      </header>
      <label className="route-scope">
        Editar ruta para
        <select
          value={variantId}
          disabled={saving}
          onChange={(event) => chooseScope(event.target.value)}
        >
          <option value="">Ruta base del producto</option>
          {variants.map((variant) => (
            <option key={variant.id} value={variant.id}>
              {variant.sku} · {variant.name}
            </option>
          ))}
        </select>
      </label>
      <p className="meta">Las variantes usan la ruta base hasta que guardas una ruta propia.</p>
      {error && <p role="alert">{error}</p>}
      {saved === undefined ? (
        !error && <p role="status">Cargando configuración…</p>
      ) : (
        <>
          <p role="status">
            {saved?.inherited
              ? `Esta variante hereda la ruta base · versión ${saved.version}`
              : saved
                ? `${routeName} · versión ${saved.version}`
                : 'Aún no hay una ruta guardada. Agrega un proceso de la biblioteca.'}
          </p>
          <section className="route-preview" aria-labelledby="route-preview-title">
            <h3 id="route-preview-title">Vista previa de la ruta</h3>
            {activeProcesses.length ? (
              <ol>
                {activeProcesses.map(({ name, workflow_version_id }) => (
                  <li key={workflow_version_id}>{name}</li>
                ))}
              </ol>
            ) : (
              <p>No hay procesos activos para esta ruta.</p>
            )}
          </section>
          <fieldset className="route-editor" disabled={saving}>
            <legend>Procesos de la ruta</legend>
            <div className="identity-actions">
              <label>
                Plantilla de proceso
                <select
                  value={templateId}
                  onChange={(event) => {
                    setTemplateId(event.target.value)
                    setVersions([])
                    setVersionId('')
                  }}
                >
                  <option value="">Seleccionar proceso…</option>
                  {availableTemplates.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Versión del proceso
                <select
                  value={versionId}
                  disabled={!versions.length}
                  onChange={(event) => setVersionId(event.target.value)}
                >
                  <option value="">Seleccionar versión…</option>
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      Versión {version.version}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={!versionId || processes.length >= 20} onClick={add}>
                Añadir proceso
              </button>
            </div>
            <ol className="route-processes">
              {processes.map((item, index) => (
                <li key={item.workflow_version_id} className="route-process">
                  <div className="route-process-header">
                    <div>
                      <h4>
                        {index + 1}. {item.name}
                      </h4>
                      <p className="meta">Plantilla · versión {item.version}</p>
                    </div>
                    <label className="route-check">
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={`Incluir proceso ${item.name}`}
                        checked={item.enabled}
                        onChange={(event) =>
                          setProcess(index, { ...item, enabled: event.target.checked })
                        }
                      />
                      <span className="route-status" data-enabled={item.enabled}>
                        {item.enabled ? 'Activo' : 'Omitido'}
                      </span>
                    </label>
                  </div>
                  {item.steps.length > 0 && (
                    <details>
                      <summary>Ver y ajustar pasos ({item.steps.length})</summary>
                      <ul className="route-steps">
                        {item.steps.map((step, stepIndex) => (
                          <li key={step.key}>
                            <label className="route-check">
                              <input
                                type="checkbox"
                                role="switch"
                                aria-label={`Incluir paso ${step.name}`}
                                checked={step.enabled}
                                disabled={!item.enabled}
                                onChange={(event) =>
                                  setProcess(index, {
                                    ...item,
                                    steps: item.steps.map((current, i) =>
                                      i === stepIndex
                                        ? { ...current, enabled: event.target.checked }
                                        : current,
                                    ),
                                  })
                                }
                              />
                              {step.name}
                            </label>
                            <p className="meta">
                              {stepStatus(step, item.enabled)}
                              {step.description && ` · ${step.description}`}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="route-actions">
                    <button
                      type="button"
                      aria-label={`Subir ${item.name}`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      aria-label={`Bajar ${item.name}`}
                      disabled={index === processes.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Bajar
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar ${item.name} de la ruta`}
                      onClick={() =>
                        setProcesses((current) => current.filter((entry) => entry !== item))
                      }
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </fieldset>
          <div className="route-actions">
            <button
              type="button"
              className="button button--primary"
              disabled={!dirty || !processes.length || saving}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : saveLabel}
            </button>
            <Link to="/app/workflows">Gestionar plantillas de proceso</Link>
          </div>
          <p className="meta">Guardar crea una versión. No inicia órdenes ni reserva materiales.</p>
          {saved && !saved.inherited && saved.version > 1 && (
            <form
              className="identity-actions"
              onSubmit={(event) => {
                event.preventDefault()
                void findVersion(String(new FormData(event.currentTarget).get('version')))
              }}
            >
              <label>
                Número de versión anterior
                <input name="version" type="number" min="1" max={saved.version - 1} required />
              </label>
              <button type="submit">Ver versión anterior</button>
            </form>
          )}
          {history && (
            <div>
              <h3>Historial · versión {history.version}</h3>
              <ol>
                {history.processes.map((item) => (
                  <li key={item.workflow_version_id}>
                    {item.name} · versión {item.version}
                    {' · '}
                    {item.enabled ? 'Activo' : 'Omitido'}
                    {item.steps.length > 0 && (
                      <ul>
                        {item.steps.map((step) => (
                          <li key={step.key}>
                            {step.name} · {item.enabled && step.enabled ? 'Activo' : 'Omitido'}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
      <section className="route-materials" aria-labelledby="route-materials-title">
        <h3 id="route-materials-title">Materiales · receta BOM</h3>
        {bomError ? (
          <p role="alert">{bomError}</p>
        ) : (
          <p role="status">
            {!variantId
              ? 'Elige una variante para consultar su receta.'
              : bom
                ? `Última receta sellada: versión ${bom.version}.`
                : bom === null
                  ? 'La variante no tiene receta.'
                  : 'Consultando receta…'}
          </p>
        )}
        <Link to="/app/bom">Gestionar recetas en BOM</Link>
      </section>
    </section>
  )
}
