import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { CatalogDefinitions } from './CatalogDefinitions'
import { ProductManufacturing } from './ProductManufacturing'
import './CatalogPage.css'

type Product = {
  id: string
  name: string
  description: string | null
  product_type: 'physical' | 'raw_material' | 'sellable'
  is_active: boolean
}
type Variant = { id: string; product_id: string; sku: string; name: string }
type Company = { id: string; name: string }
type Price = {
  id: string
  company_id: string
  channel: string
  amount: string
  currency: string
  valid_from: string
  valid_to: string | null
}
type ProductPage = { data: Product[]; page: number; page_size: number; total: number }
type VariantPage = { data: Variant[]; page: number; page_size: number; total: number }
type Category = { id: string; name: string; description: string | null; is_active: boolean }
type CategoryPage = { data: Category[]; page: number; page_size: number; total: number }
type ProductMedia = { id: string; content_type: 'image/jpeg' | 'image/png'; previewUrl?: string }
type Channel = 'pos' | 'perfectwork_web' | 'supercupos_web'
type PriceCompany = 'PerfectWork' | 'Supercupos'

const channels: Channel[] = ['pos', 'perfectwork_web', 'supercupos_web']
const detailSections = ['datos', 'variantes', 'precios', 'imagenes', 'fabricacion'] as const
const priceChannels: { channel: Channel; company: PriceCompany; title: string }[] = [
  { channel: 'supercupos_web', company: 'Supercupos', title: 'Precio mayorista · Supercupos' },
  { channel: 'perfectwork_web', company: 'PerfectWork', title: 'Precio minorista · PerfectWork' },
  { channel: 'pos', company: 'PerfectWork', title: 'Precio POS · PerfectWork' },
  { channel: 'pos', company: 'Supercupos', title: 'Precio POS · Supercupos' },
]

function findPriceCompany(companies: Company[], brand: PriceCompany) {
  const matches = companies.filter(({ name }) => name === brand || name === `${brand} · Demo`)
  return matches.length === 1 ? matches[0] : undefined
}

function dateTimeWithZone(value: FormDataEntryValue | null) {
  if (!value) return null
  const date = new Date(String(value))
  return Number.isNaN(date.valueOf()) ? null : date.toISOString()
}

export function CatalogPage() {
  const { request: authenticatedRequest } = useAuth()
  const { productId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedSection = searchParams.get('seccion')
  const detailSection = detailSections.find((section) => section === requestedSection) || 'datos'
  const isProductDetail = Boolean(productId)
  const [directProduct, setDirectProduct] = useState<Product | null>(null)
  const [directProductError, setDirectProductError] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [variants, setVariants] = useState<Variant[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [selectedProduct, setSelectedProduct] = useState('')
  const [prices, setPrices] = useState<Price[]>([])
  const [selectedVariant, setSelectedVariant] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [editingProduct, setEditingProduct] = useState('')
  const [editingVariant, setEditingVariant] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [associatedCategories, setAssociatedCategories] = useState<CategoryPage>({
    data: [],
    page: 1,
    page_size: 20,
    total: 0,
  })
  const [categoryPage, setCategoryPage] = useState(1)
  const [categoryToAdd, setCategoryToAdd] = useState('')
  const [mediaProduct, setMediaProduct] = useState<Product | null>(null)
  const [media, setMedia] = useState<ProductMedia[]>([])
  const [mediaLoading, setMediaLoading] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [deletingMedia, setDeletingMedia] = useState(false)
  const mediaRequest = useRef<AbortController | null>(null)
  const mediaHeading = useRef<HTMLHeadingElement>(null)
  const mediaTrigger = useRef<HTMLButtonElement>(null)
  const mediaBusy = uploadingMedia || deletingMedia
  const currentProduct = directProduct?.id === productId ? directProduct : null
  const priceCompanies = {
    PerfectWork: findPriceCompany(companies, 'PerfectWork'),
    Supercupos: findPriceCompany(companies, 'Supercupos'),
  }

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  useEffect(() => {
    let active = true
    if (!productId)
      return () => {
        active = false
      }
    void request<Product>(`/catalog/products/${encodeURIComponent(productId)}`)
      .then(async (product) => {
        if (active) {
          setDirectProduct(product)
          setDirectProductError('')
          setSelectedProduct(product.id)
          try {
            const result = await request<CategoryPage>(
              `/catalog/products/${product.id}/categories?page=1&page_size=20`,
            )
            if (active) {
              const safeResult = {
                ...result,
                data: Array.isArray(result.data) ? result.data : [],
                page: result.page || 1,
                page_size: result.page_size || 20,
                total: result.total || 0,
              }
              setAssociatedCategories(safeResult)
              setCategoryPage(safeResult.page)
            }
          } catch (reason) {
            if (active)
              setError(
                reason instanceof Error
                  ? reason.message
                  : 'No se pudieron cargar las categorías asociadas.',
              )
          }
        }
      })
      .catch((reason) => {
        if (active) {
          setDirectProduct(null)
          setDirectProductError(
            reason instanceof Error ? reason.message : 'No se pudo cargar el producto.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [productId, request])

  const loadMedia = useCallback(
    async (productId: string) => {
      mediaRequest.current?.abort()
      const controller = new AbortController()
      mediaRequest.current = controller
      setMedia([])
      setMediaLoading(true)
      setMediaError('')
      try {
        const items = await request<ProductMedia[]>(`/catalog/products/${productId}/media`, {
          signal: controller.signal,
        })
        const withPreviews = await Promise.all(
          items.map(async (item) => {
            if (item.content_type !== 'image/jpeg' && item.content_type !== 'image/png')
              throw new Error('El catálogo devolvió un tipo de imagen no admitido.')
            const blob = await request<Blob>(
              `/catalog/products/${productId}/media/${item.id}/content`,
              { signal: controller.signal },
            )
            return { ...item, blob: new Blob([blob], { type: item.content_type }) }
          }),
        )
        if (controller.signal.aborted) return
        setMedia(
          withPreviews.map(({ blob, ...item }) => ({
            ...item,
            previewUrl: URL.createObjectURL(blob),
          })),
        )
      } catch (reason) {
        if (controller.signal.aborted) return
        setMediaError(
          reason instanceof Error ? reason.message : 'No se pudieron cargar las imágenes.',
        )
      } finally {
        if (!controller.signal.aborted) setMediaLoading(false)
      }
    },
    [request],
  )

  useEffect(() => () => mediaRequest.current?.abort(), [])

  useEffect(() => {
    if (mediaProduct) mediaHeading.current?.focus()
  }, [mediaProduct])

  useEffect(
    () => () => {
      media.forEach((item) => item.previewUrl && URL.revokeObjectURL(item.previewUrl))
    },
    [media],
  )

  async function uploadMedia(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file || !currentMediaProduct || mediaBusy || mediaLoading) return
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setMediaError('Solo se admiten imágenes JPEG o PNG.')
      event.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setMediaError('La imagen no puede superar 5 MiB.')
      event.target.value = ''
      return
    }
    setUploadingMedia(true)
    setMediaError('')
    try {
      await request<ProductMedia>(`/catalog/products/${currentMediaProduct.id}/media`, {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': file.type },
      })
      event.target.value = ''
      await loadMedia(currentMediaProduct.id)
    } catch (reason) {
      setMediaError(reason instanceof Error ? reason.message : 'No se pudo subir la imagen.')
    } finally {
      setUploadingMedia(false)
    }
  }

  async function deleteMedia(item: ProductMedia) {
    if (!currentMediaProduct || mediaBusy || !window.confirm('¿Eliminar esta imagen del producto?'))
      return
    setDeletingMedia(true)
    try {
      await request(`/catalog/products/${currentMediaProduct.id}/media/${item.id}`, {
        method: 'DELETE',
      })
      await loadMedia(currentMediaProduct.id)
    } catch (reason) {
      setMediaError(reason instanceof Error ? reason.message : 'No se pudo eliminar la imagen.')
    } finally {
      setDeletingMedia(false)
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const query = new URLSearchParams({ page: String(page), page_size: '20' })
      if (search.trim()) query.set('search', search.trim())
      const result = await request<ProductPage>(`/catalog/products?${query}`)
      setProducts(result.data)
      setTotal(result.total)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo.')
    } finally {
      setLoading(false)
    }
  }, [page, request, search])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const query = new URLSearchParams({ page: String(page), page_size: '20' })
        if (search.trim()) query.set('search', search.trim())
        const result = await request<ProductPage>(`/catalog/products?${query}`)
        if (active) {
          setProducts(result.data)
          setTotal(result.total)
          setError('')
        }
      } catch (reason) {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [page, request, search])

  useEffect(() => {
    let active = true
    void request<Company[]>('/companies')
      .then((result) => {
        if (active) setCompanies(Array.isArray(result) ? result : [])
      })
      .catch((reason) => {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las empresas.')
      })
    return () => {
      active = false
    }
  }, [request])

  useEffect(() => {
    let active = true
    if (selectedProduct) {
      const query = new URLSearchParams({ page: '1', page_size: '100' })
      void request<VariantPage>(`/catalog/products/${selectedProduct}/variants?${query}`)
        .then((result) => {
          if (active) setVariants(result.data)
        })
        .catch((reason) => {
          if (active)
            setError(
              reason instanceof Error ? reason.message : 'No se pudieron cargar las variantes.',
            )
        })
    }
    return () => {
      active = false
    }
  }, [request, selectedProduct])

  useEffect(() => {
    let active = true
    void request<CategoryPage>('/catalog/categories?page=1&page_size=100')
      .then((result) => {
        if (active) setCategories(Array.isArray(result.data) ? result.data : [])
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : 'No se pudieron cargar las categorías.',
          )
      })
    return () => {
      active = false
    }
  }, [request])

  const loadProductCategories = useCallback(
    async (productId: string, requestedPage: number) => {
      try {
        const result = await request<CategoryPage>(
          `/catalog/products/${productId}/categories?page=${requestedPage}&page_size=20`,
        )
        const safeResult = {
          ...result,
          data: Array.isArray(result.data) ? result.data : [],
          page: result.page || 1,
          page_size: result.page_size || 20,
          total: result.total || 0,
        }
        setAssociatedCategories(safeResult)
        setCategoryPage(safeResult.page)
        setError('')
      } catch (reason) {
        setError(
          reason instanceof Error
            ? reason.message
            : 'No se pudieron cargar las categorías asociadas.',
        )
      }
    },
    [request],
  )

  useEffect(() => {
    if (!directProduct || directProduct.id !== productId || detailSection !== 'imagenes') return
    const productIdToLoad = directProduct.id
    let active = true
    queueMicrotask(() => {
      if (active) void loadMedia(productIdToLoad)
    })
    return () => {
      active = false
      mediaRequest.current?.abort()
    }
  }, [detailSection, directProduct, isProductDetail, loadMedia, productId])

  useEffect(() => {
    if (detailSection === 'imagenes' && currentProduct) mediaHeading.current?.focus()
  }, [currentProduct, detailSection])

  async function associateCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedProduct || !categoryToAdd) return
    try {
      await request(`/catalog/products/${selectedProduct}/categories/${categoryToAdd}`, {
        method: 'PUT',
      })
      setMessage('Categoría asociada al producto.')
      setCategoryToAdd('')
      await loadProductCategories(selectedProduct, categoryPage)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo asociar la categoría.')
    }
  }

  async function disassociateCategory(category: Category) {
    if (
      !selectedProduct ||
      !window.confirm(`¿Quitar la categoría «${category.name}» de este producto?`)
    )
      return
    try {
      await request(`/catalog/products/${selectedProduct}/categories/${category.id}`, {
        method: 'DELETE',
      })
      setMessage('Categoría quitada del producto.')
      const nextPage =
        associatedCategories.data.length === 1 && categoryPage > 1 ? categoryPage - 1 : categoryPage
      await loadProductCategories(selectedProduct, nextPage)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo quitar la categoría.')
    }
  }

  async function submitProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const data = new FormData(formElement)
    try {
      await request<Product>('/catalog/products', {
        method: 'POST',
        body: JSON.stringify({
          name: String(data.get('name')),
          description: String(data.get('description') || '') || null,
          product_type: String(data.get('product_type')),
        }),
      })
      formElement.reset()
      setMessage('Producto creado.')
      setPage(1)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear el producto.')
    }
  }

  async function submitVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const data = new FormData(formElement)
    const productId = String(data.get('product_id'))
    try {
      await request<Variant>(`/catalog/products/${productId}/variants`, {
        method: 'POST',
        body: JSON.stringify({ sku: String(data.get('sku')), name: String(data.get('name')) }),
      })
      setSelectedProduct(productId)
      const result = await request<VariantPage>(
        `/catalog/products/${productId}/variants?page=1&page_size=100`,
      )
      setVariants(result.data)
      formElement.reset()
      setMessage('Variante creada.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear la variante.')
    }
  }

  async function loadPrices(variantId: string) {
    setSelectedVariant(variantId)
    if (!variantId) {
      setPrices([])
      return
    }
    try {
      setPrices(await request<Price[]>(`/catalog/variants/${variantId}/prices`))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los precios.')
    }
  }

  async function submitPrice(
    event: React.FormEvent<HTMLFormElement>,
    companyId: string,
    channel: Channel,
  ) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!selectedVariant) return
    const data = new FormData(formElement)
    try {
      await request(`/catalog/variants/${selectedVariant}/prices`, {
        method: 'POST',
        body: JSON.stringify({
          company_id: companyId,
          channel,
          amount: String(data.get('amount')),
          valid_from: dateTimeWithZone(data.get('valid_from')),
          valid_to: dateTimeWithZone(data.get('valid_to')),
        }),
      })
      formElement.reset()
      setMessage('Precio registrado.')
      await loadPrices(selectedVariant)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo registrar el precio.')
    }
  }

  async function submitPublication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!selectedVariant) return
    const data = new FormData(formElement)
    try {
      await request(`/catalog/variants/${selectedVariant}/publication`, {
        method: 'PUT',
        body: JSON.stringify({
          company_id: String(data.get('company_id')),
          channel: String(data.get('channel')),
          is_published: data.get('is_published') === 'true',
        }),
      })
      setMessage('Publicación actualizada.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la publicación.')
    }
  }

  async function updateProduct(event: React.FormEvent<HTMLFormElement>, product: Product) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      const updated = await request<Product>(`/catalog/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: String(data.get('name')),
          description: String(data.get('description') || '') || null,
          product_type: String(data.get('product_type')),
        }),
      })
      setEditingProduct('')
      setMessage('Producto actualizado.')
      if (productId) setDirectProduct(updated)
      else await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el producto.')
    }
  }

  async function updateVariant(event: React.FormEvent<HTMLFormElement>, variant: Variant) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      await request(`/catalog/variants/${variant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sku: String(data.get('sku')), name: String(data.get('name')) }),
      })
      setEditingVariant('')
      setMessage('Variante actualizada.')
      const result = await request<VariantPage>(
        `/catalog/products/${variant.product_id}/variants?page=1&page_size=100`,
      )
      setVariants(result.data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la variante.')
    }
  }

  async function deactivate(path: string, name: string, noun: string) {
    if (
      !window.confirm(
        `¿Desactivar ${noun} «${name}»? Se retirarán sus publicaciones; sus precios e historial se conservan.`,
      )
    )
      return
    try {
      await request(path, { method: 'DELETE' })
      setMessage(
        `${noun === 'producto' ? 'Producto' : 'Variante'} desactivado; publicaciones retiradas, precios e historial conservados.`,
      )
      if (noun === 'producto') {
        if (productId)
          setDirectProduct((product) => (product ? { ...product, is_active: false } : product))
        else await load()
      } else if (selectedProduct) {
        const result = await request<VariantPage>(
          `/catalog/products/${selectedProduct}/variants?page=1&page_size=100`,
        )
        setVariants(result.data)
        setPrices([])
        setSelectedVariant('')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `No se pudo desactivar el ${noun}.`)
    }
  }

  const variantControls = variants.map((variant) => (
    <div key={variant.id} className="identity-actions">
      <span>
        {variant.sku} — {variant.name}
      </span>
      <button
        type="button"
        onClick={() => setEditingVariant(editingVariant === variant.id ? '' : variant.id)}
      >
        Editar variante {variant.sku}
      </button>
      <button
        type="button"
        disabled={isProductDetail && !currentProduct?.is_active}
        onClick={() => void deactivate(`/catalog/variants/${variant.id}`, variant.name, 'variante')}
      >
        Desactivar variante {variant.sku}
      </button>
      {editingVariant === variant.id && (
        <form className="identity-form" onSubmit={(event) => void updateVariant(event, variant)}>
          <label>
            SKU
            <input name="sku" defaultValue={variant.sku} required />
          </label>
          <label>
            Nombre
            <input name="name" defaultValue={variant.name} required />
          </label>
          <button type="submit">Guardar variante</button>
        </form>
      )}
    </div>
  ))
  const currentMediaProduct = isProductDetail ? currentProduct : mediaProduct

  return (
    <div className="page catalog-page">
      <header className="page-header">
        <p className="eyebrow">Administración</p>
        <h1>Catálogo de productos</h1>
        <p className="lead">Productos, variantes y precios por empresa y canal.</p>
      </header>
      {!isProductDetail && <CatalogDefinitions />}
      {productId && currentProduct && (
        <section className="catalog-detail panel" aria-labelledby="catalog-detail-title">
          <p className="eyebrow">Ficha de producto</p>
          <h2 id="catalog-detail-title">{currentProduct.name}</h2>
          <p>
            {currentProduct.product_type} · {currentProduct.is_active ? 'Activo' : 'Inactivo'}
          </p>
          <nav className="catalog-sections" aria-label="Secciones de la ficha">
            {[
              ['datos', 'Datos'],
              ['variantes', 'Variantes'],
              ['precios', 'Precios y publicación'],
              ['imagenes', 'Imágenes'],
              ['fabricacion', 'Fabricación'],
            ].map(([section, label]) => (
              <Link
                key={section}
                to={`/app/catalogo/${encodeURIComponent(productId!)}?seccion=${section}`}
                aria-current={detailSection === section ? 'page' : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          <p>{currentProduct.description || 'Sin descripción.'}</p>
          <Link to="/app/catalogo">Volver al catálogo</Link>
        </section>
      )}
      {productId && !currentProduct && !directProductError && (
        <p role="status">Cargando ficha de producto…</p>
      )}
      {productId && directProductError && (
        <p className="notice notice--error" role="alert">
          No se pudo abrir esta ficha: {directProductError}
        </p>
      )}
      {productId && currentProduct && detailSection === 'fabricacion' && (
        <ProductManufacturing key={productId} productId={productId} variants={variants} />
      )}
      {error && (
        <div className="notice notice--error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!isProductDetail && (
        <section className="panel">
          <h2>Productos</h2>
          <form
            className="identity-actions"
            onSubmit={(event) => {
              event.preventDefault()
              setPage(1)
              void load()
            }}
          >
            <label>
              Buscar por nombre{' '}
              <input
                name="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <button type="submit">Buscar</button>
          </form>
          {loading ? (
            <p role="status">Cargando productos…</p>
          ) : products.length === 0 ? (
            <p>No hay productos en esta página.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Tipo</th>
                    <th>Descripción</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}>
                      <th scope="row">{product.name}</th>
                      <td>{product.product_type}</td>
                      <td>{product.description || '—'}</td>
                      <td>{product.is_active ? 'Activo' : 'Inactivo'}</td>
                      <td>
                        <Link
                          className="catalog-open"
                          to={`/app/catalogo/${encodeURIComponent(product.id)}?seccion=datos`}
                        >
                          Abrir ficha
                        </Link>{' '}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct(editingProduct === product.id ? '' : product.id)
                          }
                          aria-label={`Editar producto ${product.name}`}
                        >
                          Editar
                        </button>{' '}
                        <button
                          type="button"
                          disabled={!product.is_active}
                          onClick={() =>
                            void deactivate(
                              `/catalog/products/${product.id}`,
                              product.name,
                              'producto',
                            )
                          }
                          aria-label={`Desactivar producto ${product.name}`}
                        >
                          Desactivar
                        </button>
                        <button
                          type="button"
                          disabled={mediaBusy}
                          onClick={(event) => {
                            mediaTrigger.current = event.currentTarget
                            setMediaProduct(product)
                            setMedia([])
                            void loadMedia(product.id)
                          }}
                          aria-label={`Imágenes de ${product.name}`}
                        >
                          Imágenes
                        </button>
                        {editingProduct === product.id && (
                          <form
                            className="identity-form"
                            onSubmit={(event) => void updateProduct(event, product)}
                          >
                            <label>
                              Nombre del producto {product.name}
                              <input name="name" defaultValue={product.name} required />
                            </label>
                            <label>
                              Tipo
                              <select name="product_type" defaultValue={product.product_type}>
                                <option value="physical">physical</option>
                                <option value="raw_material">raw_material</option>
                                <option value="sellable">sellable</option>
                              </select>
                            </label>
                            <label>
                              Descripción
                              <input name="description" defaultValue={product.description || ''} />
                            </label>
                            <button type="submit">Guardar producto</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="meta">
            {total} productos · Página {page}
          </p>
          <div className="identity-actions">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page * 20 >= total}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
            </button>
          </div>
        </section>
      )}
      {((!isProductDetail && mediaProduct) ||
        (isProductDetail && currentProduct && detailSection === 'imagenes')) && (
        <section className="panel" id="catalog-images" aria-labelledby="product-media-heading">
          <h2 id="product-media-heading" tabIndex={-1} ref={mediaHeading}>
            Imágenes · {currentMediaProduct?.name}
          </h2>
          <button
            type="button"
            disabled={mediaBusy}
            onClick={() => {
              mediaRequest.current?.abort()
              if (isProductDetail) {
                setSearchParams({ seccion: 'datos' })
              } else {
                setMediaProduct(null)
                setMedia([])
                mediaTrigger.current?.focus()
              }
            }}
          >
            Cerrar imágenes
          </button>
          <label>
            Añadir imagen (JPEG o PNG, máximo 5 MiB)
            <input
              aria-label="Añadir imagen"
              type="file"
              accept="image/jpeg,image/png"
              disabled={mediaBusy || mediaLoading}
              onChange={(event) => void uploadMedia(event)}
            />
          </label>
          {uploadingMedia && <p role="status">Subiendo imagen…</p>}
          {mediaError && <p role="alert">{mediaError}</p>}
          {mediaLoading ? (
            <p role="status">Cargando imágenes…</p>
          ) : media.length === 0 ? (
            <p>Este producto todavía no tiene imágenes.</p>
          ) : (
            <ul className="media-list">
              {media.map((item, index) => (
                <li key={item.id}>
                  {item.previewUrl && (
                    <img
                      src={item.previewUrl}
                      alt={`Imagen del producto ${currentMediaProduct?.name || ''}`}
                    />
                  )}
                  <span>
                    {item.content_type === 'image/jpeg' ? 'JPEG' : 'PNG'} · {index + 1}
                  </span>
                  <button type="button" disabled={mediaBusy} onClick={() => void deleteMedia(item)}>
                    Eliminar imagen {index + 1}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {(!isProductDetail || (currentProduct && detailSection === 'datos')) && (
        <section className="panel" id="catalog-product-data">
          {isProductDetail && currentProduct && (
            <>
              <h2>Datos</h2>
              <form
                className="identity-form"
                aria-label="Datos del producto"
                onSubmit={(event) => void updateProduct(event, currentProduct)}
              >
                <label>
                  Nombre
                  <input name="name" defaultValue={currentProduct.name} required maxLength={200} />
                </label>
                <label>
                  Tipo
                  <select name="product_type" defaultValue={currentProduct.product_type}>
                    <option value="physical">Físico</option>
                    <option value="raw_material">Materia prima</option>
                    <option value="sellable">Vendible</option>
                  </select>
                </label>
                <label>
                  Descripción
                  <textarea name="description" defaultValue={currentProduct.description || ''} />
                </label>
                <button type="submit">Guardar producto</button>
                <button
                  type="button"
                  disabled={!currentProduct.is_active}
                  onClick={() =>
                    void deactivate(
                      `/catalog/products/${currentProduct.id}`,
                      currentProduct.name,
                      'producto',
                    )
                  }
                >
                  Desactivar producto
                </button>
              </form>
            </>
          )}
          <h3>Asociación de categorías</h3>
          {!isProductDetail && (
            <label>
              Producto para categorías
              <select
                value={selectedProduct}
                onChange={(event) => {
                  setAssociatedCategories({ data: [], page: 1, page_size: 20, total: 0 })
                  setCategoryPage(1)
                  setCategoryToAdd('')
                  setSelectedProduct(event.target.value)
                  if (event.target.value) void loadProductCategories(event.target.value, 1)
                }}
              >
                <option value="">Seleccionar producto…</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selectedProduct && (
            <>
              <form
                className="identity-actions"
                onSubmit={(event) => void associateCategory(event)}
              >
                <label>
                  Añadir categoría
                  <select
                    aria-label="Añadir categoría"
                    value={categoryToAdd}
                    onChange={(event) => setCategoryToAdd(event.target.value)}
                    required
                  >
                    <option value="">Seleccionar categoría…</option>
                    {categories
                      .filter(
                        (category) =>
                          category.is_active &&
                          !associatedCategories.data.some((item) => item.id === category.id),
                      )
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                </label>
                <button type="submit" disabled={!categoryToAdd}>
                  Asociar categoría
                </button>
              </form>
              {associatedCategories.data.length === 0 ? (
                <p>No hay categorías asociadas.</p>
              ) : (
                <ul>
                  {associatedCategories.data.map((category) => (
                    <li key={category.id}>
                      {category.name}{' '}
                      <button
                        type="button"
                        aria-label={`Quitar categoría ${category.name}`}
                        onClick={() => void disassociateCategory(category)}
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="meta">
                {associatedCategories.total} categorías · Página {associatedCategories.page}
              </p>
              <div className="identity-actions">
                <button
                  type="button"
                  disabled={categoryPage <= 1}
                  onClick={() => void loadProductCategories(selectedProduct, categoryPage - 1)}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={
                    categoryPage * associatedCategories.page_size >= associatedCategories.total
                  }
                  onClick={() => void loadProductCategories(selectedProduct, categoryPage + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {!isProductDetail && (
        <section className="panel" id="catalog-product-data">
          <h2>Crear producto</h2>
          <form className="identity-form" onSubmit={submitProduct}>
            <label>
              Nombre
              <input name="name" required minLength={1} maxLength={200} />
            </label>
            <label>
              Tipo
              <select name="product_type">
                <option value="physical">physical</option>
                <option value="raw_material">raw_material</option>
                <option value="sellable">sellable</option>
              </select>
            </label>
            <label>
              Descripción
              <input name="description" />
            </label>
            <button className="button button--primary" type="submit">
              Crear producto
            </button>
          </form>
        </section>
      )}
      {(!isProductDetail || (currentProduct && detailSection === 'variantes')) && (
        <section className="panel" id="catalog-variants">
          <h2>Variantes</h2>
          <form className="identity-form" aria-label="Crear variante" onSubmit={submitVariant}>
            {!isProductDetail && (
              <label>
                Producto
                <select name="product_id" required defaultValue="">
                  <option value="" disabled>
                    Seleccionar…
                  </option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isProductDetail && <input type="hidden" name="product_id" value={productId} />}
            <label>
              SKU
              <input name="sku" required minLength={1} maxLength={100} />
            </label>
            <label>
              Nombre
              <input name="name" required minLength={1} maxLength={200} />
            </label>
            <button className="button button--primary" type="submit">
              Crear variante
            </button>
          </form>
          {variantControls.length === 0 ? (
            <p className="meta">Este producto todavía no tiene variantes.</p>
          ) : (
            <div className="catalog-variant-list">{variantControls}</div>
          )}
        </section>
      )}
      {(!isProductDetail || (currentProduct && detailSection === 'precios')) && (
        <section className="panel" id="catalog-prices">
          <h2>Precios y publicación</h2>
          {!isProductDetail && (
            <label>
              Producto
              <select
                value={selectedProduct}
                onChange={(event) => {
                  setSelectedProduct(event.target.value)
                  setVariants([])
                  setSelectedVariant('')
                  setPrices([])
                }}
              >
                <option value="">Seleccionar producto…</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Variante
            <select
              value={selectedVariant}
              onChange={(event) => void loadPrices(event.target.value)}
            >
              <option value="">Seleccionar variante…</option>
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.sku} — {variant.name}
                </option>
              ))}
            </select>
          </label>
          {selectedProduct && !variants.length && (
            <p className="meta">Este producto no tiene variantes.</p>
          )}
          {!isProductDetail && variantControls}
          {selectedVariant && (
            <>
              {(!priceCompanies.PerfectWork || !priceCompanies.Supercupos) && (
                <p className="notice">
                  No se encontró una empresa única para todos los precios. Revisa PerfectWork y
                  Supercupos en Configuración.
                </p>
              )}
              {priceChannels.map(({ channel, company, title }) => {
                const linkedCompany = priceCompanies[company]
                if (!linkedCompany) return null
                return (
                  <form
                    className="identity-form"
                    key={title}
                    aria-label={title}
                    onSubmit={(event) => void submitPrice(event, linkedCompany.id, channel)}
                  >
                    <h3>{title}</h3>
                    <label>
                      Precio
                      <input name="amount" type="number" min="0" step="0.01" required />
                    </label>
                    <label>
                      Válido desde
                      <input name="valid_from" type="datetime-local" />
                    </label>
                    <label>
                      Válido hasta
                      <input name="valid_to" type="datetime-local" />
                    </label>
                    <button className="button button--primary" type="submit">
                      Registrar precio
                    </button>
                  </form>
                )
              })}
              <form className="identity-form" onSubmit={submitPublication}>
                <label>
                  Empresa
                  <select name="company_id" required defaultValue="">
                    <option value="" disabled>
                      Seleccionar empresa…
                    </option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Canal
                  <select name="channel">
                    {channels.map((channel) => (
                      <option key={channel}>{channel}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Estado
                  <select name="is_published">
                    <option value="true">Publicado</option>
                    <option value="false">No publicado</option>
                  </select>
                </label>
                <button type="submit">Guardar publicación</button>
              </form>
              <h3>Precios registrados</h3>
              {prices.length === 0 ? (
                <p>No hay precios para esta variante.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Empresa</th>
                        <th>Canal</th>
                        <th>Precio</th>
                        <th>Vigencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prices.map((price) => (
                        <tr key={price.id}>
                          <td>
                            {companies.find((company) => company.id === price.company_id)?.name ||
                              price.company_id}
                          </td>
                          <td>{price.channel}</td>
                          <td>
                            {price.amount} {price.currency}
                          </td>
                          <td>
                            {price.valid_from} — {price.valid_to || 'sin fecha de fin'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
