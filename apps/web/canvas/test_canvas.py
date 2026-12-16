from pathlib import Path
from playwright.sync_api import sync_playwright, expect
pdir=Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']); page=b.new_page(viewport={'width':1440,'height':950}); page.set_default_timeout(3500); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate('''()=>{let m=new Map;Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}})}''');page.set_content((pdir/'NEXUS_Demo.html').read_text())
 def act(a):page.locator(f'button[data-action="{a}"]').first.click()
 def cv(a):page.locator(f'button[data-cv="{a}"]').click()
 def state():return page.evaluate("JSON.parse(localStorage.getItem('nexus-demo-v2'))")
 def save():page.locator('dialog [type=submit]').click();expect(page.locator('dialog')).not_to_be_visible()
 page.locator('#loginForm [type=submit]').click()
 page.locator('aside [data-id=manufacturing]').click();act('template.version');expect(page.locator('.cv-node').first).to_be_visible();before=page.locator('.cv-node').count();cv('add');page.locator('[data-cv-field=name]').fill('Control de calidad');page.locator('[data-cv-field=name]').press('Tab');expect(page.locator('.cv-node').last).to_contain_text('Control de calidad');print('PASS agregar y editar etapa')
 cv('connect');page.locator('.cv-node').first.click();expect(page.locator('#cvMessage')).to_have_text('Transición agregada.');print('PASS conexión interactiva')
 node=page.locator('.cv-node').last;box=node.bounding_box();page.mouse.move(box['x']+50,box['y']+35);page.mouse.down();page.mouse.move(box['x']+80,box['y']+105,steps=8);page.mouse.up();assert node.bounding_box()['y']>box['y']+30;print('PASS arrastrar nodo')
 cv('minus');expect(page.locator('#cvZoom')).to_have_text('90%');cv('plus');page.screenshot(path=str(pdir/'canvas-plantilla.png'));save();st=state();w=st['templates'][0];assert len(w['versions'][-1]['steps'])==before+1 and len(w['versions'][-2]['steps'])==before;print('PASS zoom y versión inmutable')
 page.locator('[name=fabSku]').select_option('DEMO-PEN-001');act('canvas.route');expect(page.locator('.cv-node').first).to_be_visible();first=page.locator('.cv-node').first.get_attribute('data-node');page.locator('.cv-node').first.click();page.locator('[data-cv-field=enabled]').uncheck();cv('right');assert page.locator('.cv-node').nth(1).get_attribute('data-node')==first;page.screenshot(path=str(pdir/'canvas-ruta.png'));save();st=state();r=next(r for r in st['routes'] if r['sku']=='DEMO-PEN-001');assert r['versions'][-1]['processes'][1]['template']==first and not r['versions'][-1]['processes'][1]['enabled'];base=next(r for r in st['routes'] if r['product']==r['product'] and r['sku'] is None);assert base['versions'][-1]['processes'][0]['template']==first;print('PASS ruta SKU independiente, orden y omisión')
 act('canvas.route');cv('remove');cv('remove');page.locator('dialog [type=submit]').click();expect(page.locator('#modalError')).to_contain_text('Agrega entre 1 y 20 procesos');page.locator('dialog [data-close]').first.click();print('PASS validación de ruta vacía')
 act('template.version');cv('add');page.locator('dialog [data-close]').first.click();assert len(state()['templates'][0]['versions'])==len(w['versions']);print('PASS cancelar sin guardar')
 assert not errors, errors;print('PASS sin errores JavaScript');b.close()
