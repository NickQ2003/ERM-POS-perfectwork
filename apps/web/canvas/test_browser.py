from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys
HTML=Path(__file__).with_name('PerfectWork_Demo.html')
if not HTML.exists(): HTML=Path(__file__).parent.parent/'PerfectWork_Demo.html'
html=HTML.read_text(); results=[]; errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']); page=b.new_page(viewport={'width':1440,'height':950}); page.set_default_timeout(4000);page.on('pageerror',lambda e:errors.append(str(e)))
 # Browser sandbox forbids navigation; execute exact HTML in an isolated document with storage adapter.
 page.evaluate('''()=>{let m=new Map;Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}})}''');page.set_content(html)
 def button(a,id=None,where=None):
  selector=f'button[data-action="{a}"]'+(f'[data-id="{id}"]' if id is not None else '')
  return (where or page).locator(selector).first
 def click(a,id=None,where=None):button(a,id,where).click()
 def nav(p):click('nav',p, page.locator('aside'));expect(page.locator('h1')).to_be_visible()
 def fill(n,v):page.locator(f'dialog [name="{n}"]').fill(str(v))
 def choose(n,v):page.locator(f'dialog [name="{n}"]').select_option(v)
 def submit():page.locator('dialog [type=submit]').click();expect(page.locator('dialog')).not_to_be_visible()
 def login(u,site=''):
   click('login',where=page.locator('.top'));choose('loginUser',u);choose('loginSite',site);submit()
 def state():return page.evaluate("JSON.parse(localStorage.getItem('perfectwork-demo-v2'))")
 def test(n,fn):
  try:fn();results.append(('PASS',n));print('PASS',n,flush=True)
  except Exception as e:results.append(('FAIL',n));print('FAIL',n,str(e)[:900],flush=True);page.screenshot(path=str(HTML.parent/'browser-failure.png'));raise
 expect(page.get_by_role('heading',name='Elige tu perfil de demo')).to_be_visible()
 page.locator('[data-login-preset][data-user="u0"][data-site=""]').click()
 expect(page.locator('[name=loginUser]')).to_have_value('u0')
 page.locator('#loginForm [type=submit]').click()
 def t1():
  expect(page.locator('h1')).to_have_text('Centro de operaciones');assert page.locator('aside .nav').count()==10
  page.locator('#context').select_option('sc');expect(page.locator('.eyebrow').first).to_have_text('Supercupos');nav('orders');expect(page.locator('main table')).to_contain_text('Supercupos');expect(page.locator('main table')).not_to_contain_text('PerfectWork');page.locator('#context').select_option('*')
 test('Consola y cambio de empresa filtran pedidos',t1)
 def t2():
  nav('catalog');page.locator('#filter').fill('tarjetas');expect(page.locator('main table tbody tr')).to_have_count(1);click('product','p1');expect(page.locator('main table:visible')).to_contain_text('PerfectWork');expect(page.locator('main table:visible')).to_contain_text('Supercupos');click('tab','Existencias');expect(page.locator('main table:visible')).to_contain_text('Almacén central');expect(page.locator('main table:visible')).to_contain_text('Almacén auxiliar');click('tab','Oferta comercial');page.screenshot(path=str(HTML.parent/'perfectwork-catalog.png'),full_page=True)
 test('Catálogo, búsqueda, SKU y oferta multicanal',t2)
 def product_context():
  expect(page.locator('h1')).to_have_text('Tarjetas de presentación')
  context=page.locator('.variant-context')
  help_sku=context.get_by_role('button',name='¿Qué es SKU?',exact=True)
  help_sku.hover()
  expect(page.get_by_role('tooltip')).to_contain_text('inventario')
  help_sku.press('Escape')
  expect(page.get_by_role('tooltip')).not_to_be_visible()
  context.locator('summary').click()
  context.get_by_role('searchbox').fill('brillante')
  context.locator('tbody tr:visible').click()
  expect(context).to_contain_text('DEMO-TAR-002')
  expect(page.locator('[data-action=tab][data-id=Existencias]')).to_contain_text('35 disponibles')
  click('tab','Existencias')
  page.locator('main tr').filter(has_text='Almacén auxiliar').get_by_role('button',name='Ver Kardex').click()
  expect(page.locator('[data-area=ledger]')).to_be_visible()
  expect(page.locator('[name=stockLoc]')).to_have_value('l2')
  expect(page.locator('[name=stockSku]')).to_have_value('DEMO-TAR-002')
  page.locator('[name=stockLoc]').select_option('l1')
  nav('catalog');click('product','p1');click('tab','Existencias')
  page.locator('main tr').filter(has_text='Almacén central').get_by_role('button',name='Ver Kardex').click()
  nav('catalog');click('product','p2');click('tab','Fabricación')
  page.get_by_role('button',name='Configurar materiales').click()
  expect(page.locator('[data-area=materials]')).to_be_visible()
  expect(page.locator('.route-bar')).to_contain_text('DEMO-PEN-001')
 test('Ficha contextual, ayuda, variante y enlaces al origen correcto',product_context)
 def t3():
  nav('catalog');click('product.add');fill('name','Producto prueba');fill('desc','Descripción demo');submit();click('variant.add');fill('sku','QA-001');fill('name','Variante QA');submit();expect(page.locator('main table:visible')).to_contain_text('QA-001');click('tab','Oferta comercial');click('publication','pw|pos');expect(page.locator('main table:visible')).to_contain_text('Sin precio');click('price.history','pw|pos');fill('amount','1500');submit();expect(page.locator('main table:visible')).to_contain_text('Precio válido')
 test('Alta producto, variante, publicación y vigencia',t3)
 def t4():
  nav('customers');click('customer.add');fill('name','Cliente QA');submit();expect(page.locator('main table')).to_contain_text('Cliente QA')
  nav('orders');click('adminDraft');choose('company','pw');choose('channel','pos')
  for field,query in [('customer','Cliente QA'),('lineSku','QA-001')]:
   picker=page.locator(f'dialog [data-record="{field}"]')
   picker.locator('summary').click()
   picker.get_by_role('searchbox').fill(query)
   picker.locator('tbody tr:visible').click()
   expect(picker.locator('summary')).to_contain_text(query)
  fill('lineQty',2);submit()
  assert state()['orders'][-1]['customer']==state()['customers'][-1]['id']
  assert state()['orders'][-1]['items'][0]['sku']=='QA-001'
 test('Cliente y borrador administrativo',t4)
 def t5():
  nav('inventory');click('reserve');fill('qty',3);fill('ref','QA reserva');submit();expect(page.locator('main')).to_contain_text('QA reserva');rid=state()['reservations'][-1]['id'];page.locator('[data-pane=holds]').click();click('release',rid);submit();expect(page.locator('main')).to_contain_text('Liberada');page.locator('[data-pane=operations]').click();click('movement');fill('qty',5);fill('reason','QA recepción');submit();assert next(x for x in state()['balances'] if x['sku']=='DEMO-TAR-001' and x['loc']=='l1')['physical']==105
 test('Inventario: reserva, liberación y Kardex',t5)
 def t6():
   nav('manufacturing')
   click('help')
   guide=page.locator('.work .walkthrough')
   expect(guide).to_contain_text('1 de 4')
   guide.get_by_role('button',name='Siguiente').click()
   expect(page.get_by_role('table',name='Plantillas')).to_be_visible()
   expect(page.get_by_role('table',name='Productos')).not_to_be_visible()
   guide.get_by_role('button',name='Anterior').click()
   guide.get_by_role('button',name='Cerrar guía').click()
   product_search=page.get_by_label('Buscar producto por nombre o SKU')
   product_search.fill('pendon')
   expect(page.get_by_role('table',name='Productos').get_by_role('row')).to_have_count(2)
   click('fab.product','p2')
   page.get_by_label('Buscar variante por nombre o SKU').fill('DEMO-PEN-001')
   click('fab.sku','DEMO-PEN-001')
   expect(page.locator('main')).to_contain_text('Hereda ruta base')
   page.locator('[data-pane=library]').click()
   template_search=page.get_by_label('Buscar plantilla por nombre')
   template_search.fill('no existe')
   expect(page.get_by_role('table',name='Plantillas').get_by_role('cell',name='No hay coincidencias.',exact=True)).to_be_visible()
   template_search.fill('preparacion')
   expect(page.get_by_role('table',name='Plantillas').get_by_role('row')).to_have_count(2)
   click('fab.template','w1')
   page.locator('[data-pane=route]').click()
   expect(page.locator('.route-bar')).to_contain_text('DEMO-PEN-001')
   click('route.edit');page.locator('dialog .routeEdit').first.locator('[name=enabled]').uncheck();submit()
   expect(page.locator('main')).to_contain_text('Ruta propia')
   page.locator('[data-pane=materials]').click()
   page.locator('[name=bomQty]').fill('3');expect(page.locator('#bomResult')).to_contain_text('3,3')
   page.screenshot(path=str(HTML.parent/'perfectwork-manufacturing.png'),full_page=True)
 test('Fabricación: revisión por SKU y cálculo BOM',t6)
 def t7():
   nav('adminCash');click('adminCash.open','pw');fill('amount',50000);submit();expect(page.locator('main')).to_contain_text('Abierta');login('u3');assert page.locator('aside .nav').count()==2;nav('adminCash');expect(page.locator('main')).to_contain_text('PerfectWork');expect(page.locator('main table').first).not_to_contain_text('Supercupos');assert page.locator('main button[data-action="adminCash.close"]').count()==0
   expect(page.get_by_role('columnheader',name='Acción',exact=True)).to_have_count(0)
 test('Caja administrativa y lector limitado',t7)
 def t8():
  login('u4');nav('identity');expect(page.locator('main')).to_contain_text('Cuentas');assert page.locator('main button[data-action="user.add"]').count()==0;click('identityTab','roles');expect(page.locator('main')).to_contain_text('Roles delegados');assert page.locator('main button[data-action="role.add"]').count()==0
 test('Lector identidad sin escrituras',t8)
 def t9():
  login('u1','s1');assert page.locator('aside .nav').count()==4;nav('posCash');click('posCash.open');fill('amount',50000);submit();nav('sale');click('cart.add','DEMO-TAR-001');click('cart.add','DEMO-TAR-001');click('pos.quote');expect(page.locator('main')).to_contain_text('Cotización revisada');page.screenshot(path=str(HTML.parent/'perfectwork-pos.png'),full_page=True);click('pos.confirm');expect(page.locator('h1')).to_have_text('Pedidos de sede');o=next(x for x in state()['orders'] if x['site']=='s1');assert o['total']==2500000;assert o['status']=='confirmed';assert state()['reservations'][-1]['qty']==2
 test('POS: caja, carrito, cotizar y confirmar',t9)
 def t10():
  o=next(x for x in state()['orders'] if x['site']=='s1');oid=o['id'];click('posOrder',oid);fill('amount',25001);page.locator('dialog [type=submit]').click();expect(page.locator('#modalError')).to_contain_text('no superar el saldo');fill('amount',10000);submit();click('posOrder',oid);fill('amount',15000);submit();click('posOrder',oid);expect(page.locator('dialog')).to_contain_text('Saldo cero');submit();expect(page.locator('main')).to_contain_text('Entregado');nav('posCash');click('posCash.close');expect(page.locator('dialog [name=amount]')).to_have_value('75000');submit();assert state()['posCash'][-1]['difference']==0
 test('POS: sobrepago, abonos, entrega, cierre',t10)
 def t11():
   click('login',where=page.locator('.top'))
   page.locator('dialog [data-login-preset][data-user="u2"][data-site="s2"]').click()
   expect(page.locator('dialog [name=loginSite]')).to_have_value('s2')
   submit()
   expect(page.locator('.sidebar')).not_to_contain_text('Fabricación')
   expect(page.locator('main button[data-action=reset]')).to_have_count(0)
   nav('posOrders');expect(page.locator('main')).not_to_contain_text('POS-');nav('sale');expect(page.locator('main')).to_contain_text('103 disp.');assert 'Supercupos' in page.locator('.top').inner_text();login('u0');nav('inventory');assert state()['balances'][0]['physical']==103;expect(page.locator('main')).to_contain_text('Consumida')
 test('Aislamiento sede y stock compartido',t11)
 def t12():
   nav('companies');page.locator('[data-pane=places]').click();click('location.add');fill('name','Ubicación QA');submit();expect(page.locator('main')).to_contain_text('Ubicación QA');nav('identity');click('identityTab','assignments');click('assignment.set');choose('user','u1');choose('site','s2');choose('profile','supervisor');submit();expect(page.locator('main')).to_contain_text('Supervisor');login('u1','s2');expect(page.locator('.sidebarfoot')).to_contain_text('Supervisor POS');login('u0');nav('identity');click('identityTab','assignments');click('assignment.revoke','u1|s2');submit();click('login',where=page.locator('.top'));choose('loginUser','u1');assert page.locator('dialog [name=loginSite] option[value=s2]').count()==0
   expect(page.locator('dialog [data-login-preset][data-user="u1"][data-site="s2"]')).to_have_count(0)
   page.locator('dialog [data-close]').first.click()
 test('Alta ubicación, asignación y revocación POS',t12)
 def extra1():
   nav('manufacturing');page.locator('[data-pane=library]').click();click('template.add');fill('name','Almanaques');submit();click('template.version')
   editor=page.locator('dialog')
   expect(editor.locator('.stage-column')).to_have_count(1)
   editor.get_by_label('Nombre de la etapa').first.fill('Preparar diseño')
   editor.get_by_role('button',name='Agregar etapa').click()
   editor.get_by_label('Nombre de la etapa').last.fill('Impresión')
   editor.get_by_label('Cantidad de variantes').last.fill('6')
   expect(editor.locator('.stage-column').last).to_contain_text('2.06 · Impresión')
   expect(editor.locator('[data-stage-link]')).to_have_count(6)
   submit()
   version=next(t for t in state()['templates'] if t['name']=='Almanaques')['versions'][0]
   assert [len(g['keys']) for g in version['groups']]==[1,6]
   assert version['links']==[[version['steps'][0]['key'],s['key']] for s in version['steps'][1:]]
   expect(page.locator('main')).to_contain_text('Preparar diseño → Impresión (6 variantes)')
   page.locator('[data-pane=materials]').click()
   click('bom.edit');submit();expect(page.get_by_text('Versiones de la receta · v2',exact=True)).to_be_visible()
 test('Primera versión visual de una plantilla y nueva BOM sellada',extra1)
 def extra2():
  nav('identity');click('identityTab','roles');click('role.add')
  editor=page.locator('dialog')
  fill('name','Control QA')
  editor.get_by_role('button',name='Operaciones',exact=True).click()
  preview=editor.locator('.access-preview')
  expect(preview).to_contain_text('Inventario')
  expect(preview).to_contain_text('Fabricación')
  editor.get_by_role('searchbox').fill('caja')
  editor.get_by_role('checkbox',name='Caja administrativa',exact=True).check()
  editor.get_by_role('checkbox',name='Supercupos',exact=True).check()
  expect(preview).to_contain_text('Supercupos')
  submit()
  rid=state()['roles'][-1]['id']
  click('role.update',rid)
  expect(editor.get_by_role('checkbox',name='Supercupos',exact=True)).to_be_checked()
  editor.get_by_role('button',name='Cancelar').click()
  click('identityTab','users');click('user.add');fill('name','Cuenta QA');fill('email','qa@demo.local')
  editor.locator('[data-record=role] summary').click()
  editor.get_by_role('searchbox').fill('control qa')
  editor.get_by_role('button',name='Seleccionar Control QA',exact=True).click()
  expect(editor.locator('.access-preview')).to_contain_text('Supercupos')
  submit();uid=state()['users'][-1]['id'];login(uid)
  nav('adminCash');expect(page.locator('main table').first).to_contain_text('Supercupos')
  expect(page.locator('main table').first).not_to_contain_text('PerfectWork')
  assert page.locator('main button[data-action="adminCash.open"]').count()==0
  nav('inventory');expect(page.locator('main')).to_contain_text('DEMO-TAR-001')
  expect(page.locator('[data-action=movement]')).to_have_count(0)
  nav('manufacturing');expect(page.locator('[data-action="canvas.route"]')).to_have_count(0)
  expect(page.locator('aside [data-id=identity]')).to_have_count(0)
  login('u0')
  nav('identity');click('identityTab','roles');click('role.copy',rid)
  fill('name','Solo pedidos QA')
  editor.get_by_role('button',name='Sin permisos',exact=True).click()
  editor.get_by_role('checkbox',name='Pedidos administrativos',exact=True).check()
  expect(editor.locator('[type=submit]')).to_be_disabled()
  editor.get_by_role('checkbox',name='PerfectWork',exact=True).check()
  submit()
  copy=state()['roles'][-1]
  assert copy['id']!=rid and copy['grants']==[{'perm':'orders:read','company':'pw'}]
  click('role.assign',copy['id'])
  editor.locator('[data-record=recipient] summary').click()
  editor.get_by_role('searchbox').fill('Cuenta QA')
  editor.get_by_role('button',name='Seleccionar Cuenta QA',exact=True).click()
  expect(editor.locator('[data-previous-role]')).to_contain_text('Control QA')
  submit();login(uid);nav('orders')
  expect(page.locator('main table')).to_contain_text('PerfectWork')
  expect(page.locator('main table')).not_to_contain_text('Supercupos')
  expect(page.locator('aside [data-id=inventory]')).to_have_count(0)
  login('u0')
 test('Crear rol y cuenta, aplicar permisos de lectura',extra2)
 def extra3():
  login('u2','s2');nav('posCash');click('posCash.open');fill('amount',0);submit();nav('sale');click('cart.add','DEMO-TAR-001');click('cart.add','DEMO-TAR-002');page.locator('[data-cartqty=DEMO-TAR-001]').fill('3');click('pos.quote');expect(page.locator('main')).to_contain_text('Cotización revisada');click('pos.confirm');o=next(x for x in state()['orders'] if x['site']=='s2');assert o['total']==4200000 and len(o['items'])==2;login('u0')
 test('POS multirenglón y cambio directo de cantidad',extra3)
 def t13():
   nav('audit');expect(page.locator('main')).to_contain_text('Pedido entregado')
   rows=page.locator('main tbody tr:visible')
   expect(rows).to_have_count(6)
   first=rows.first.inner_text()
   page.locator('main .pager [data-turn="1"]').click()
   expect(page.locator('main .pager')).to_contain_text('7–12')
   page.locator('main .pager [data-turn="-1"]').click()
   assert rows.first.inner_text()==first
   search=page.get_by_role('searchbox',name='Buscar en Actividad local de la demo')
   search.fill('pedido entregado')
   expect(rows.first).to_contain_text('Pedido entregado')
   expect(page.locator('main .pager')).not_to_be_visible()
   search.fill('sin coincidencias xyz')
   expect(rows).to_have_count(0)
   search.clear()
   expect(rows).to_have_count(6)
   page.set_viewport_size({'width':390,'height':844});expect(page.locator('.mobile').first).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
   click('menu',where=page.locator('.top'));nav('manufacturing')
   expect(page.get_by_role('table',name='Productos')).to_be_visible()
   assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
   click('menu',where=page.locator('.top'));nav('home');expect(page.locator('h1')).to_have_text('Centro de operaciones');assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.screenshot(path=str(HTML.parent/'perfectwork-mobile.png'),full_page=True)
 test('Auditoría y navegación móvil 390 px',t13)
 assert not errors,errors
 print('PASS Sin errores JavaScript no capturados',flush=True);results.append(('PASS','Sin errores JavaScript no capturados'))
 b.close()
print(f'RESULTADO {len(results)} aprobadas, 0 fallidas')
