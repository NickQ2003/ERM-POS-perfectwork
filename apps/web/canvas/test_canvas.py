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
    page.set_content((directory / 'NEXUS_Demo.html').read_text())

    def action(name):
        page.locator(f'button[data-action="{name}"]').first.click()

    def canvas(name):
        page.locator(f'button[data-cv="{name}"]').click()

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('nexus-demo-v2'))")

    def save():
        page.locator('dialog [type=submit]').click()
        expect(page.locator('dialog')).not_to_be_visible()

    page.locator('#loginForm [type=submit]').click()
    page.locator('aside [data-id=manufacturing]').click()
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

    page.locator('[name=fabSku]').select_option('DEMO-PEN-001')
    action('canvas.route')
    editor.get_by_label('Versión fijada').select_option('2')
    switch = editor.get_by_role('switch', name='2.01 · Preparar archivo')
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

    action('template.archive')
    editor.get_by_role('button', name='Cancelar').click()
    expect(page.locator('[name=template]')).to_have_value('w1')
    action('template.archive')
    save()
    expect(page.locator('[name=template] option[value=w1]')).to_have_count(0)
    action('canvas.route')
    expect(editor.get_by_label('Versión fijada')).to_be_disabled()
    expect(editor.get_by_role('switch', name='2.03 · Impresión digital')).to_be_checked()
    editor.get_by_role('button', name='Cancelar').click()
    action('template.archive')
    save()
    expect(page.get_by_role('heading', name='No hay plantillas en la biblioteca')).to_be_visible()
    page.locator('[name=fabProduct]').select_option('p1')
    action('canvas.route')
    canvas('add')
    expect(editor.locator('#cvMessage')).to_have_text('No quedan plantillas con versiones para agregar.')
    editor.get_by_role('button', name='Cancelar').click()
    assert not errors, errors
    print('PASS retirar plantillas, conservar rutas, bloquear altas nuevas y mostrar la biblioteca vacía')
    browser.close()
