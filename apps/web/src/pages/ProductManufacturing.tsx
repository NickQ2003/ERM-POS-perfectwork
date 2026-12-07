import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'

type Variant = { id: string; sku: string; name: string }
type Template = { id: string; name: string }
type Version = { id: string; version: number }
type Process = { template_id: string; workflow_version_id: string; name: string; version: number }
type Pipeline = { version: number; processes: Process[] }

export function ProductManufacturing({
  productId,
  variants,
}: {
  productId: string
  variants: Variant[]
}) {
  const { request } = useAuth()
  const path = `/catalog/products/${encodeURIComponent(productId)}/production-pipeline`
  const [saved, setSaved] = useState<Pipeline | null>()
  const [history, setHistory] = useState<Pipeline>()
  const [templates, setTemplates] = useState<Template[]>([])
  const [processes, setProcesses] = useState<Process[]>([])
  const [templateId, setTemplateId] = useState('')
  const [versions, setVersions] = useState<Version[]>([])
  const [versionId, setVersionId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [bom, setBom] = useState<Version | null>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const template = templates.find((entry) => entry.id === templateId)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      request<Pipeline | null>(path, { signal: controller.signal }),
      request<Template[]>('/workflow-templates', { signal: controller.signal }),
    ]).then(
      ([pipeline, available]) => {
        if (controller.signal.aborted) return
        setSaved(pipeline)
        setProcesses(pipeline?.processes ?? [])
        setTemplates(available)
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [path, request])

  useEffect(() => {
    if (!templateId) return
    const controller = new AbortController()
    void request<Version[]>(`/workflow-templates/${encodeURIComponent(templateId)}/versions`, {
      signal: controller.signal,
    }).then(
      (options) => {
        if (!controller.signal.aborted) setVersions(options)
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
        if (!controller.signal.aborted) setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [request, variantId])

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
      },
    ])
    setVersionId('')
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
          workflow_version_ids: processes.map((item) => item.workflow_version_id),
        }),
      })
      setSaved(pipeline)
      setHistory(undefined)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el pipeline.')
    } finally {
      setSaving(false)
    }
  }

  async function findVersion(number: string) {
    setHistory(undefined)
    setError('')
    if (!number) return
    try {
      setHistory(await request<Pipeline>(`${path}?version=${encodeURIComponent(number)}`))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo consultar la versión.')
    }
  }

  return (
    <section className="panel" aria-labelledby="catalog-manufacturing-title">
      <h2 id="catalog-manufacturing-title">Fabricación</h2>
      <p>
        Configura el orden de los procesos para este producto. Cada versión conserva sus pasos y
        transiciones.
      </p>
      <p>Guardar esta configuración no crea órdenes ni reserva materiales.</p>
      {error && <p role="alert">{error}</p>}
      {saved === undefined ? (
        <p role="status">Cargando configuración…</p>
      ) : (
        <>
          <p role="status">
            {saved
              ? `Pipeline guardado · versión ${saved.version}`
              : 'Aún no hay un pipeline para este producto.'}
          </p>
          <fieldset disabled={saving}>
            <legend>Procesos del producto</legend>
            <div className="identity-actions">
              <label>
                Proceso universal
                <select
                  value={templateId}
                  onChange={(event) => {
                    setTemplateId(event.target.value)
                    setVersions([])
                    setVersionId('')
                  }}
                >
                  <option value="">Seleccionar proceso…</option>
                  {templates.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Versión del proceso
                <select value={versionId} onChange={(event) => setVersionId(event.target.value)}>
                  <option value="">Seleccionar versión…</option>
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      Versión {version.version}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={
                  !versionId ||
                  processes.length === 20 ||
                  processes.some((item) => item.template_id === templateId)
                }
                onClick={add}
              >
                Añadir proceso
              </button>
            </div>
            <ol>
              {processes.map((item, index) => (
                <li key={item.workflow_version_id} className="identity-actions">
                  <span>
                    {index + 1}. {item.name} · versión {item.version}
                  </span>
                  <button type="button" disabled={index === 0} onClick={() => move(index, -1)}>
                    Subir
                  </button>
                  <button
                    type="button"
                    disabled={index === processes.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    Bajar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setProcesses((current) => current.filter((entry) => entry !== item))
                    }
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ol>
          </fieldset>
          <div className="identity-actions">
            <button
              type="button"
              className="button button--primary"
              disabled={!processes.length || saving}
              onClick={() => void save()}
            >
              Guardar nueva versión
            </button>
            <Link to="/app/workflows">Configurar pasos y transiciones</Link>
          </div>
          {saved && saved.version > 1 && (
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
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
      <h3>Receta BOM por variante</h3>
      <label>
        <span id="manufacturing-variant-label">Variante para la receta</span>
        <select
          aria-labelledby="manufacturing-variant-label"
          value={variantId}
          onChange={(event) => {
            setVariantId(event.target.value)
            setBom(undefined)
          }}
        >
          <option value="">Seleccionar variante…</option>
          {variants.map((variant) => (
            <option key={variant.id} value={variant.id}>
              {variant.sku} · {variant.name}
            </option>
          ))}
        </select>
      </label>
      {variantId && (
        <p role="status">
          {bom
            ? `Última receta sellada: versión ${bom.version}.`
            : bom === null
              ? 'La variante no tiene receta.'
              : 'Consultando receta…'}
        </p>
      )}
      <Link to="/app/bom">Gestionar recetas en BOM</Link>
    </section>
  )
}
