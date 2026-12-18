from pathlib import Path
from playwright.sync_api import sync_playwright, expect

directory = Path(__file__).parent
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 950})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.evaluate("""()=>{let m=new Map;Object.defineProperty(window,'localStorage',{value:{
        getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}})}""")
    page.set_content((directory / 'PerfectWork_Demo.html').read_text())

    def action(name, record=None):
        target = f'button[data-action="{name}"]'
        if record is not None:
            target += f'[data-id="{record}"]'
        page.locator(target).first.click()

    def canvas(name):
        page.locator(f'button[data-cv="{name}"]').click()

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('perfectwork-demo-v2'))")

    def save():
        page.locator('dialog [type=submit]').click()
        expect(page.locator('dialog')).not_to_be_visible()

    page.locator('#loginForm [type=submit]').click()
    page.locator('aside [data-id=manufacturing]').click()
    page.get_by_role('button',name='Ver todo',exact=True).click()
    page.get_by_role('button',name='Minimizar Productos y variantes').click()
    expect(page.get_by_role('table',name='Productos')).not_to_be_visible()
    page.get_by_role('button',name='Mostrar Productos y variantes').click()
    page.get_by_role('button',name='Ocultar descripciones').click()
    expect(page.locator('.panel-note').first).not_to_be_visible()
    page.get_by_role('button',name='Mostrar descripciones').click()
    expect(page.locator('.panel-note').first).to_be_visible()
    action('template.version')
    editor = page.locator('dialog')
    expect(editor.get_by_text('La versión anterior y sus conexiones se conservan.', exact=False)).to_be_visible()
    editor.get_by_label('Cantidad de variantes').nth(1).fill('6')
    editor.locator('[data-stage-group="1"] summary').click()
    editor.get_by_label('Nombre de 2.03').fill('Impresión digital')
    editor.get_by_role('button', name='Agregar etapa').click()
    editor.get_by_label('Nombre de la etapa').last.fill('Control de calidad')
    expect(editor.locator('.stage-column').nth(1)).to_contain_text('2.06 · Preparar archivo')
    expect(editor.locator('[data-stage-link]')).to_have_count(12)
    page.screenshot(path=str(directory / 'canvas-plantilla.png'))
    save()
    template = state()['templates'][0]
    assert [len(version['steps']) for version in template['versions']] == [2, 8]
    print('PASS generación y reconexión automática conservando la versión original')

    action('fab.sku', 'DEMO-PEN-001')
    route_panel = page.locator('section.panel').filter(has=page.get_by_role('heading', name='Ruta de producto', exact=True))
    library = page.locator('section.panel').filter(has=page.get_by_role('heading', name='Biblioteca de procesos', exact=True))
    review = route_panel.get_by_role('button', name='Revisar actualización a v2')
    review.click()
    expect(editor.get_by_text('Versión fijada: v2', exact=True)).to_be_visible()
    editor.get_by_role('button', name='Cancelar').click()
    expect(route_panel).to_contain_text('Plantilla v1')
    review.click()
    switch = editor.get_by_role('switch', name='2.01 · Preparar archivo')
    editor.get_by_role('button',name='Omitir todas en etapa 2').click()
    expect(editor.locator('[data-stage-link]')).to_have_count(1)
    editor.get_by_role('button',name='Activar todas en etapa 2').click()
    expect(editor.locator('[data-stage-link]')).to_have_count(12)
    switch.uncheck()
    expect(switch).not_to_be_checked()
    expect(switch).to_be_focused()
    expect(editor.locator('[data-stage-link]')).to_have_count(10)
    for index in range(2, 7):
        name = 'Impresión digital' if index == 3 else 'Preparar archivo'
        editor.get_by_role('switch', name=f'2.{index:02} · {name}').uncheck()
    expect(editor.locator('[data-stage-link]')).to_have_count(1)
    editor.get_by_role('switch', name='2.03 · Impresión digital').check()
    expect(editor.locator('[data-stage-link]')).to_have_count(2)
    page.screenshot(path=str(directory / 'canvas-ruta.png'))
    save()
    routes = state()['routes']
    sku_route = next(route for route in routes if route['sku'] == 'DEMO-PEN-001')
    base = next(route for route in routes if route['product'] == sku_route['product'] and route['sku'] is None)
    assert base['versions'][-1]['processes'][0]['version'] == 1
    process = sku_route['versions'][-1]['processes'][0]
    alternatives = template['versions'][-1]['groups'][1]['keys']
    assert process['version'] == 2
    assert [process['overrides'][key] for key in alternatives] == [False, False, True, False, False, False]
    print('PASS interruptores por SKU, reconexión y ruta base intacta')

    action('canvas.route')
    expect(editor.get_by_role('switch', name='2.03 · Impresión digital')).to_be_checked()
    expect(editor.get_by_role('switch', name='2.01 · Preparar archivo')).not_to_be_checked()
    canvas('right')
    expect(editor.locator('.cv-node').nth(1)).to_contain_text('Preparación')
    canvas('remove')
    canvas('remove')
    editor.locator('[type=submit]').click()
    expect(editor.locator('#modalError')).to_contain_text('Agrega entre 1 y 20 procesos')
    editor.get_by_role('button', name='Cancelar').click()
    print('PASS reabrir la revisión, reordenar, validar y cancelar')

    action('template.version')
    editor.get_by_role('button', name='Agregar etapa').click()
    editor.get_by_role('button', name='Cancelar').click()
    assert state()['templates'][0] == template
    print('PASS cancelar la plantilla sin guardar')

    action('template.version')
    editor.get_by_role('button', name='Agregar etapa').click()
    editor.get_by_label('Nombre de la etapa').last.fill('Revisión final')
    save()
    library.get_by_role('button', name='Revisar actualización a v3').click()
    expect(editor.get_by_role('switch', name='2.01 · Preparar archivo')).not_to_be_checked()
    expect(editor.get_by_role('switch', name='2.03 · Impresión digital')).to_be_checked()
    expect(editor.get_by_role('switch', name='4 · Revisión final')).to_be_checked()
    save()
    expect(route_panel).to_contain_text('Plantilla v3')
    expect(route_panel).to_contain_text('Revisión final')
    action('route.edit')
    process_row=editor.locator('[data-template=w1]')
    process_row.get_by_text('Elegir versión',exact=True).click()
    process_row.get_by_role('button',name='Seleccionar v2',exact=True).click()
    expect(process_row.locator(f'[data-step="{alternatives[0]}"]')).not_to_be_checked()
    expect(process_row.locator(f'[data-step="{alternatives[2]}"]')).to_be_checked()
    editor.get_by_role('button', name='Cancelar').click()
    action('fab.sku', '')
    expect(route_panel).to_contain_text('Plantilla v1')
    library.get_by_role('button', name='Revisar actualización a v3').click()
    save()
    route_panel.get_by_text('Historial de revisiones',exact=True).click()
    expect(route_panel.get_by_role('table',name='Revisiones de ruta')).to_contain_text('Preparación v3')
    action('fab.routeVersion', '1')
    expect(route_panel).to_contain_text('Estás consultando una revisión anterior')
    expect(route_panel).to_contain_text('Plantilla v1')
    action('fab.sku', 'DEMO-PEN-001')
    print('PASS revisar una versión nueva sin perder ajustes del SKU ni sobrescribir el historial')

    action('template.archive')
    editor.get_by_role('button', name='Cancelar').click()
    expect(page.locator('[data-action="fab.template"][data-id=w1]')).to_have_attribute('aria-pressed','true')
    action('template.archive')
    save()
    expect(page.locator('[data-action="fab.template"][data-id=w1]')).to_have_count(0)
    action('canvas.route')
    expect(editor.get_by_text('Versión fijada: v3',exact=True)).to_be_visible()
    expect(editor.get_by_text('Elegir versión de la plantilla',exact=True)).to_have_count(0)
    expect(editor.get_by_role('switch', name='2.03 · Impresión digital')).to_be_checked()
    editor.get_by_role('button', name='Cancelar').click()
    action('template.archive')
    save()
    expect(page.get_by_role('heading', name='No hay plantillas en la biblioteca')).to_be_visible()
    action('fab.product', 'p1')
    action('canvas.route')
    canvas('add')
    expect(editor.locator('#cvMessage')).to_have_text('No quedan plantillas con versiones para agregar.')
    editor.get_by_role('button', name='Cancelar').click()
    action('template.add')
    editor.get_by_label('Nombre').fill('Acabados')
    save()
    action('template.version')
    save()
    library.get_by_role('button', name='Agregar a esta ruta').click()
    expect(editor.locator('.cv-node')).to_contain_text('Acabados')
    editor.get_by_role('button',name='Cancelar').click()
    expect(route_panel.get_by_role('heading',name='Sin ruta')).to_be_visible()
    library.get_by_role('button', name='Agregar a esta ruta').click()
    save()
    expect(route_panel.get_by_role('heading',name='Acabados')).to_be_visible()
    action('bom.edit')
    ingredient_search=editor.get_by_label('Buscar insumo por nombre o SKU')
    ingredient_search.fill('lona')
    ingredient_search.press('Enter')
    expect(editor).to_be_visible()
    expect(editor.get_by_role('table',name='Insumos').get_by_role('row')).to_have_count(2)
    editor.locator('[data-fab-choice][data-id=DEMO-LONA-MP]').click()
    expect(editor.get_by_text('Lona para impresión · Lona estándar · DEMO-LONA-MP',exact=True)).to_be_visible()
    save()
    expect(page.locator('#bomResult')).to_contain_text('Lona para impresión')
    assert not errors, errors
    print('PASS retirar y reutilizar plantillas desde la biblioteca sin crear rutas al cancelar')
    browser.close()
