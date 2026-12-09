import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'
import './manufacturing.css'

type Template = {
  id: string
  name: string
  description: string | null
  owner_user_id: string
  created_at: string
}
type Step = { key: string; name: string; description: string; enabled_by_default: boolean }
type Transition = { from_step: string; to_step: string; rule: string }
type Version = {
  id: string
  template_id: string
  version: number
  definition: {
    steps: Array<{
      key: string
      name: string
      description?: string | null
      enabled_by_default?: boolean
    }>
    transitions: Array<{ from_step: string; to_step: string; rule: Record<string, unknown> }>
  }
  created_by: string
  created_at: string
}

const emptyStep = (): Step => ({ key: '', name: '', description: '', enabled_by_default: true })
const emptyTransition = (): Transition => ({ from_step: '', to_step: '', rule: '{}' })

export function WorkflowTemplatesPage() {
  const { user, request: authenticatedRequest } = useAuth()
  const [templates, setTemplates] = useState<Template[]>([])
  const [selected, setSelected] = useState<Template | null>(null)
  const [versions, setVersions] = useState<Version[]>([])
  const [inspected, setInspected] = useState<Version | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [steps, setSteps] = useState<Step[]>([emptyStep()])
  const [transitions, setTransitions] = useState<Transition[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const inspectedStepNames = new Map(
    inspected?.definition.steps.map(({ key, name }) => [key, name]),
  )
  const namedSteps = steps.filter((step) => step.key)

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const loadTemplates = useCallback(async () => {
    try {
      setTemplates(await request<Template[]>('/workflow-templates'))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las plantillas.')
    } finally {
      setLoading(false)
    }
  }, [request])

  useEffect(() => {
    let active = true
    void request<Template[]>('/workflow-templates')
      .then((items) => {
        if (active) setTemplates(items)
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : 'No se pudieron cargar las plantillas.',
          )
      })
    return () => {
      active = false
    }
  }, [request])

  const selectTemplate = async (template: Template) => {
    setSelected(template)
    setInspected(null)
    try {
      setVersions(await request<Version[]>(`/workflow-templates/${template.id}/versions`))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las versiones.')
    }
  }

  const createTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      const created = await request<Template>('/workflow-templates', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      })
      setName('')
      setDescription('')
      setMessage(`Plantilla «${created.name}» creada.`)
      await loadTemplates()
      await selectTemplate(created)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear la plantilla.')
    }
  }

  const createVersion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    setError('')
    setMessage('')
    let parsedTransitions: Array<{
      from_step: string
      to_step: string
      rule: Record<string, unknown>
    }>
    try {
      parsedTransitions = transitions
        .filter((item) => item.from_step || item.to_step)
        .map((item) => {
          const rule: unknown = JSON.parse(item.rule)
          if (!rule || typeof rule !== 'object' || Array.isArray(rule))
            throw new Error('Cada regla debe ser un objeto JSON.')
          return {
            from_step: item.from_step.trim(),
            to_step: item.to_step.trim(),
            rule: rule as Record<string, unknown>,
          }
        })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La regla debe ser JSON válido.')
      return
    }
    const definition = {
      steps: steps.map((step) => ({
        key: step.key.trim(),
        name: step.name.trim(),
        description: step.description.trim() || null,
        enabled_by_default: step.enabled_by_default,
      })),
      transitions: parsedTransitions,
    }
    try {
      const created = await request<Version>(`/workflow-templates/${selected.id}/versions`, {
        method: 'POST',
        body: JSON.stringify(definition),
      })
      setSteps([emptyStep()])
      setTransitions([])
      setMessage(`Versión ${created.version} creada como configuración inmutable; no está activa.`)
      await selectTemplate(selected)
      setInspected(created)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear la versión.')
    }
  }

  const inspectVersion = async (version: number) => {
    if (!selected) return
    try {
      setInspected(await request<Version>(`/workflow-templates/${selected.id}/versions/${version}`))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo consultar la versión.')
    }
  }

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Configuración · acceso propietario global</p>
        <h1>Plantillas de workflow</h1>
        <p className="lead">
          Define y consulta configuraciones versionadas. Las versiones son inmutables.
        </p>
      </header>
      <p className="notice" role="note">
        Esta pantalla solo guarda definiciones reales de configuración. No ejecuta flujos, no activa
        producción y no incluye etapas de ejemplo. La API verifica el rol de propietario global en
        cada operación.
      </p>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <section className="panel" aria-labelledby="templates-heading">
        <h2 id="templates-heading">Plantillas disponibles</h2>
        {loading ? (
          <p role="status">Cargando plantillas…</p>
        ) : templates.length === 0 ? (
          <p>No hay plantillas guardadas.</p>
        ) : (
          <ul className="workflow-list">
            {templates.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  className="workflow-list__item"
                  aria-pressed={selected?.id === template.id}
                  onClick={() => void selectTemplate(template)}
                >
                  <span>{template.name}</span>
                  <span className="meta">
                    Propietario:{' '}
                    {template.owner_user_id === user?.id ? 'tú' : template.owner_user_id}
                  </span>
                </button>
                {template.description && <p className="meta">{template.description}</p>}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            void loadTemplates()
          }}
          disabled={loading}
        >
          Actualizar lista
        </button>
      </section>

      <section className="panel" aria-labelledby="create-template-heading">
        <h2 id="create-template-heading">Crear plantilla</h2>
        <form className="identity-form" onSubmit={(event) => void createTemplate(event)}>
          <label>
            Nombre de plantilla
            <input
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Descripción (opcional)
            <textarea
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <button className="button button--primary" type="submit">
            Crear plantilla
          </button>
        </form>
      </section>

      {selected && (
        <>
          <section className="panel" aria-labelledby="versions-heading">
            <h2 id="versions-heading">Versiones · {selected.name}</h2>
            {versions.length === 0 ? (
              <p>Esta plantilla aún no tiene versiones.</p>
            ) : (
              <ul className="workflow-list">
                {versions.map((version) => (
                  <li key={version.id}>
                    <button type="button" onClick={() => void inspectVersion(version.version)}>
                      Consultar versión {version.version}
                    </button>
                    <span className="meta">
                      Creada {new Date(version.created_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {inspected && (
              <div className="workflow-definition">
                <h3>Definición de versión {inspected.version}</h3>
                <p className="meta">
                  Creada por {inspected.created_by} ·{' '}
                  {new Date(inspected.created_at).toLocaleString()}
                </p>
                <h4>Etapas</h4>
                <ol>
                  {inspected.definition.steps.map((step) => (
                    <li key={step.key}>
                      <strong>{step.name}</strong>
                      {' · '}
                      <span>
                        {step.enabled_by_default === false
                          ? 'Omitida por defecto'
                          : 'Activa por defecto'}
                      </span>
                      {step.description && <p className="meta">{step.description}</p>}
                    </li>
                  ))}
                </ol>
                <h4>Transiciones</h4>
                {inspected.definition.transitions.length ? (
                  <ul>
                    {inspected.definition.transitions.map(({ from_step, to_step }) => (
                      <li key={`${from_step}:${to_step}`}>
                        {inspectedStepNames.get(from_step) ?? from_step} →{' '}
                        {inspectedStepNames.get(to_step) ?? to_step}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No hay transiciones registradas en esta versión.</p>
                )}
                <details>
                  <summary>Ver definición técnica</summary>
                  <pre>
                    <code>{JSON.stringify(inspected.definition, null, 2)}</code>
                  </pre>
                </details>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="create-version-heading">
            <h2 id="create-version-heading">Crear versión de configuración</h2>
            <p className="meta">
              Define las etapas del proceso. Cada producto puede ajustar qué etapas usa sin cambiar
              esta plantilla.
            </p>
            <form className="identity-form" onSubmit={(event) => void createVersion(event)}>
              {steps.map((step, index) => (
                <fieldset className="identity-actions" key={index}>
                  <legend>Etapa {index + 1}</legend>
                  <label>
                    Clave de etapa {index + 1}
                    <input
                      required
                      maxLength={80}
                      pattern="[a-zA-Z0-9_-]+"
                      value={step.key}
                      onChange={(event) =>
                        setSteps((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, key: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Nombre de etapa {index + 1}
                    <input
                      required
                      maxLength={120}
                      value={step.name}
                      onChange={(event) =>
                        setSteps((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, name: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Descripción (opcional)
                    <input
                      maxLength={500}
                      value={step.description}
                      onChange={(event) =>
                        setSteps((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, description: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="route-check">
                    <input
                      type="checkbox"
                      checked={step.enabled_by_default}
                      onChange={(event) =>
                        setSteps((current) =>
                          current.map((item, i) =>
                            i === index
                              ? { ...item, enabled_by_default: event.target.checked }
                              : item,
                          ),
                        )
                      }
                    />
                    Activar esta etapa por defecto
                  </label>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSteps((current) => current.filter((_, i) => i !== index))}
                    >
                      Quitar etapa {index + 1}
                    </button>
                  )}
                </fieldset>
              ))}
              <button
                type="button"
                disabled={steps.length >= 100}
                onClick={() => setSteps((current) => [...current, emptyStep()])}
              >
                Añadir etapa
              </button>
              <h3>Transiciones configuradas</h3>
              {transitions.map((transition, index) => (
                <fieldset className="identity-actions" key={index}>
                  <legend>Transición {index + 1}</legend>
                  <label>
                    Desde
                    <select
                      required
                      value={transition.from_step}
                      onChange={(event) =>
                        setTransitions((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, from_step: event.target.value } : item,
                          ),
                        )
                      }
                    >
                      <option value="">Seleccionar etapa…</option>
                      {namedSteps.map((step, position) => (
                        <option key={position} value={step.key}>
                          {step.name || step.key}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Hacia
                    <select
                      required
                      value={transition.to_step}
                      onChange={(event) =>
                        setTransitions((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, to_step: event.target.value } : item,
                          ),
                        )
                      }
                    >
                      <option value="">Seleccionar etapa…</option>
                      {namedSteps.map((step, position) => (
                        <option key={position} value={step.key}>
                          {step.name || step.key}
                        </option>
                      ))}
                    </select>
                  </label>
                  <details>
                    <summary>Regla avanzada (opcional)</summary>
                    <label>
                      Regla (objeto JSON)
                      <textarea
                        value={transition.rule}
                        onChange={(event) =>
                          setTransitions((current) =>
                            current.map((item, i) =>
                              i === index ? { ...item, rule: event.target.value } : item,
                            ),
                          )
                        }
                        aria-describedby="rule-help"
                      />
                    </label>
                  </details>
                  <button
                    type="button"
                    onClick={() =>
                      setTransitions((current) => current.filter((_, i) => i !== index))
                    }
                  >
                    Quitar transición {index + 1}
                  </button>
                </fieldset>
              ))}
              <p id="rule-help" className="meta">
                La regla se guarda como objeto JSON; no se interpreta ni ejecuta en esta pantalla.
              </p>
              <button
                type="button"
                disabled={transitions.length >= 300}
                onClick={() => setTransitions((current) => [...current, emptyTransition()])}
              >
                Añadir transición
              </button>
              <button className="button button--primary" type="submit">
                Crear versión
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  )
}
