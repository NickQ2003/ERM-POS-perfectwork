import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Variant = { id: string; product_id: string; sku: string; name: string; product_name: string }
type Page<T> = { data: T[]; total: number; page: number; page_size: number }
type Component = {
  variant_id: string
  quantity_per_unit: string
  unit: string
  required_quantity?: string | null
}
type Version = {
  id: string
  template_id: string
  version: number
  created_by?: string
  components: Component[]
}
type VersionPage = Page<Version>

export function BomPage() {
  const { request: authenticatedRequest } = useAuth()
  const [variants, setVariants] = useState<Variant[]>([])
  const [selectedOutput, setSelectedOutput] = useState('')
  const [components, setComponents] = useState<Component[]>([
    { variant_id: '', quantity_per_unit: '', unit: '' },
  ])
  const [versionId, setVersionId] = useState('')
  const [version, setVersion] = useState<Version | null>(null)
  const [versions, setVersions] = useState<Version[]>([])
  const [versionsPage, setVersionsPage] = useState(1)
  const [versionsPageSize, setVersionsPageSize] = useState(20)
  const [versionsTotal, setVersionsTotal] = useState(0)
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsVariant, setVersionsVariant] = useState('')
  const [calculationQuantity, setCalculationQuantity] = useState('')
  const [result, setResult] = useState<Version | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const loadVariants = useCallback(async () => {
    try {
      const products = await request<Page<{ id: string; name: string }>>(
        '/catalog/products?page=1&page_size=100',
      )
      const pages = await Promise.all(
        products.data.map(async (product) => {
          const variantsPage = await request<Page<Omit<Variant, 'product_name'>>>(
            `/catalog/products/${product.id}/variants?page=1&page_size=100`,
          )
          return variantsPage.data.map((variant) => ({ ...variant, product_name: product.name }))
        }),
      )
      setVariants(pages.flat())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las variantes.')
    } finally {
      setLoading(false)
    }
  }, [request])

  const loadVersions = useCallback(
    async (variantId: string, page = 1) => {
      setVersionsLoading(true)
      setError('')
      setVersionsVariant(variantId)
      setVersionsPage(page)
      setVersion(null)
      setResult(null)
      try {
        const query = new URLSearchParams({ page: String(page), page_size: '20' })
        const result = await request<VersionPage>(`/bom/variants/${variantId}/versions?${query}`)
        setVersions(result.data)
        setVersionsTotal(result.total)
        setVersionsPage(result.page)
        setVersionsPageSize(result.page_size)
      } catch (reason) {
        setVersions([])
        setVersionsTotal(0)
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las versiones.')
      } finally {
        setVersionsLoading(false)
      }
    },
    [request],
  )

  useEffect(() => {
    void Promise.resolve().then(loadVariants)
  }, [loadVariants])

  async function createVersion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setResult(null)
    try {
      const created = await request<Version>(`/bom/variants/${selectedOutput}/versions`, {
        method: 'POST',
        body: JSON.stringify({
          components: components.map((item) => ({
            variant_id: item.variant_id,
            quantity: item.quantity_per_unit,
            unit: item.unit,
          })),
        }),
      })
      await loadVersions(selectedOutput)
      setVersion(created)
      setVersionId(created.id)
      setMessage(`Versión ${created.version} creada`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear la versión BOM.')
    }
  }

  async function calculate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!version) return
    setError('')
    try {
      const calculated = await request<Version>(`/bom/versions/${version.id}/calculate`, {
        method: 'POST',
        body: JSON.stringify({ quantity: calculationQuantity }),
      })
      setResult(calculated)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo calcular el requerimiento.')
    }
  }

  function editComponent(index: number, field: keyof Component, value: string) {
    setComponents((current) =>
      current.map((item, position) => (position === index ? { ...item, [field]: value } : item)),
    )
  }

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Producción · Definición</p>
        <h1>Recetas BOM</h1>
        <p className="lead">
          Crea y consulta versiones inmutables desde las variantes del catálogo, y simula
          requerimientos.
        </p>
      </header>
      <p className="notice" role="note">
        El cálculo es teórico: no consulta inventario ni crea reservas o consumo. No se infiere ni
        aplica merma.
      </p>
      {error && (
        <div className="notice notice--error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              if (versionsVariant) void loadVersions(versionsVariant, versionsPage)
              else {
                setLoading(true)
                setError('')
                void loadVariants()
              }
            }}
          >
            Reintentar
          </button>
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <section className="panel">
        <h2>Crear versión de receta</h2>
        {loading ? (
          <p role="status">Cargando variantes del catálogo…</p>
        ) : variants.length === 0 ? (
          <p>No hay variantes disponibles en el catálogo.</p>
        ) : (
          <form className="identity-form" onSubmit={createVersion}>
            <label>
              Variante fabricada
              <select
                value={selectedOutput}
                onChange={(event) => setSelectedOutput(event.target.value)}
                required
              >
                <option value="">Seleccionar…</option>
                {variants.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} — {item.name} ({item.product_name})
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="bom-components">
              <legend>Componentes por unidad fabricada</legend>
              {components.map((component, index) => (
                <div className="identity-form" key={index}>
                  <label>
                    Variante componente
                    <select
                      value={component.variant_id}
                      onChange={(event) => editComponent(index, 'variant_id', event.target.value)}
                      required
                    >
                      <option value="">Seleccionar…</option>
                      {variants.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.sku} — {item.name} ({item.product_name})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Cantidad por unidad
                    <input
                      aria-label="Cantidad por unidad"
                      type="text"
                      inputMode="decimal"
                      pattern="[0-9]+([.][0-9]{1,6})?"
                      value={component.quantity_per_unit}
                      onChange={(event) =>
                        editComponent(index, 'quantity_per_unit', event.target.value)
                      }
                      required
                    />
                  </label>
                  <label>
                    Unidad
                    <input
                      aria-label="Unidad"
                      type="text"
                      pattern="[A-Za-z0-9_-]+"
                      maxLength={30}
                      value={component.unit}
                      onChange={(event) => editComponent(index, 'unit', event.target.value)}
                      required
                    />
                  </label>
                  {components.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setComponents((current) =>
                          current.filter((_, position) => position !== index),
                        )
                      }
                    >
                      Quitar componente
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setComponents((current) => [
                    ...current,
                    { variant_id: '', quantity_per_unit: '', unit: '' },
                  ])
                }
              >
                Añadir componente
              </button>
            </fieldset>
            <button className="button button--primary" type="submit">
              Crear versión BOM
            </button>
          </form>
        )}
      </section>
      <section className="panel">
        <h2>Versiones y simulación</h2>
        <div className="identity-actions">
          <label>
            Variante de receta
            <select
              aria-label="Variante de receta"
              value={versionsVariant}
              onChange={(event) => {
                setVersions([])
                setVersionsTotal(0)
                if (event.target.value) void loadVersions(event.target.value)
                else setVersionsVariant('')
              }}
            >
              <option value="">Seleccionar variante…</option>
              {variants.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku} — {item.name} ({item.product_name})
                </option>
              ))}
            </select>
          </label>
          {versionsVariant && !versionsLoading && versions.length > 0 && (
            <label>
              Versión disponible
              <select
                aria-label="Versión disponible"
                value={versionId}
                onChange={(event) => {
                  const selected = versions.find((item) => item.id === event.target.value)
                  setVersion(selected ?? null)
                  setVersionId(event.target.value)
                  setResult(null)
                }}
              >
                <option value="">Seleccionar versión…</option>
                {versions.map((item) => (
                  <option key={item.id} value={item.id}>
                    Versión {item.version}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {versionsLoading && <p role="status">Cargando versiones…</p>}
        {versionsVariant && !versionsLoading && versions.length === 0 && (
          <p>No hay versiones de receta para esta variante.</p>
        )}
        {versionsVariant && versionsTotal > 0 && (
          <div className="identity-actions">
            <p className="meta">
              {versionsTotal} versiones · Página {versionsPage}
            </p>
            <button
              type="button"
              disabled={versionsPage <= 1 || versionsLoading}
              onClick={() => void loadVersions(versionsVariant, versionsPage - 1)}
            >
              Anterior versiones
            </button>
            <button
              type="button"
              disabled={versionsPage * versionsPageSize >= versionsTotal || versionsLoading}
              onClick={() => void loadVersions(versionsVariant, versionsPage + 1)}
            >
              Siguiente versiones
            </button>
          </div>
        )}
        {version && (
          <>
            <p className="meta">
              Versión {version.version} · UUID <code>{version.id}</code> · Plantilla{' '}
              <code>{version.template_id}</code>
            </p>
            <BomComponents components={version.components} variants={variants} />
            <form className="identity-actions" onSubmit={calculate}>
              <label>
                Cantidad a producir{' '}
                <input
                  aria-label="Cantidad a producir"
                  type="text"
                  inputMode="decimal"
                  pattern="[0-9]+([.][0-9]{1,6})?"
                  value={calculationQuantity}
                  onChange={(event) => setCalculationQuantity(event.target.value)}
                  required
                />
              </label>
              <button className="button button--primary" type="submit">
                Calcular requerimientos
              </button>
            </form>
          </>
        )}
        {result && (
          <div className="bom-result" aria-live="polite">
            <h3>Requerimientos estimados</h3>
            <p className="meta">Cálculo teórico; no inventario, reservas, consumo ni merma.</p>
            <BomComponents components={result.components} variants={variants} calculated />
          </div>
        )}
      </section>
    </div>
  )
}

function BomComponents({
  components,
  variants,
  calculated = false,
}: {
  components: Component[]
  variants: Variant[]
  calculated?: boolean
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Componente</th>
            <th>Cantidad por unidad</th>
            {calculated && <th>Requerido</th>}
            <th>Unidad</th>
          </tr>
        </thead>
        <tbody>
          {components.map((component, index) => {
            const item = variants.find((variant) => variant.id === component.variant_id)
            return (
              <tr key={`${component.variant_id}-${index}`}>
                <th scope="row">{item ? `${item.sku} — ${item.name}` : component.variant_id}</th>
                <td>{component.quantity_per_unit}</td>
                {calculated && <td>{component.required_quantity ?? '—'}</td>}
                <td>{component.unit}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
