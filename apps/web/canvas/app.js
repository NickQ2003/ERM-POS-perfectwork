(()=>{
'use strict';
function restore(storage,key,legacy){
 const current=storage.getItem(key);
 if(current!==null)return current;
 const saved=storage.getItem(legacy);
 if(saved!==null){
  JSON.parse(saved);
  try{storage.setItem(key,saved);storage.removeItem(legacy)}catch{}
 }
 return saved
}
const notes={
 'Productos y variantes':'Elige el producto y después la ruta base o un SKU. La base se comparte con las variantes sin ruta propia.',
 'Biblioteca de procesos':'Una plantilla define las etapas. Crear una versión no modifica las rutas guardadas.',
 'Ruta de producto':'El orden indica cómo se fabrica. Revisa las actualizaciones antes de guardar una nueva revisión.',
 'Receta BOM':'La receta indica cuánto material necesitas por unidad. Cambiar la cantidad solo recalcula el total.',
 'Productos compartidos':'Abre un producto para editar variantes, precios y canales de venta.',
 'Directorio global':'Los datos del cliente se comparten entre ambas empresas.',
 'Borradores de consola':'Guardar un borrador no reserva existencias ni genera cobros.',
 'Ámbito de inventario':'Los saldos corresponden al titular, la ubicación y el producto elegidos.',
 'Kardex':'Cada entrada o salida modifica el saldo físico. Las reservas se muestran por separado.',
 'Reservas':'Al liberar una reserva aumenta el disponible sin cambiar el físico.',
 'Caja por empresa':'La apertura y el cierre se registran por empresa, por separado de las cajas de sede.',
 'Confirmados':'El abono reduce el saldo. La entrega descuenta las existencias reservadas.',
 'Asignaciones de acceso POS':'El perfil asignado determina las tareas disponibles en cada sede.',
 'Roles delegados':'Los permisos del rol se aplican a las cuentas que lo tienen asignado.',
 'Actividad local de la demo':'Los cambios más recientes aparecen primero.'
};
const folded=new Set();
const workspaces={
 manufacturing:[
  ['product','Producto','Producto y variante','Productos y variantes','Busca un producto y elige la ruta base para compartirla o un SKU para personalizarlo.'],
  ['library','Procesos','Plantillas y versiones','Biblioteca de procesos','Elige una plantilla y revisa sus etapas. Usa «Agregar a esta ruta» para probarla antes de guardar.'],
  ['route','Ruta','Orden y etapas','Ruta de producto','Abre el canvas para ordenar los procesos. Activa las variantes necesarias y guarda una revisión.'],
  ['materials','Materiales','Receta y cantidades','Receta BOM','Verifica el SKU de la receta. Escribe la cantidad a fabricar para calcular los insumos sin descontar existencias.']
 ],
 companies:[
  ['business','Empresas','Modelo y canales','Empresas','Identifica la empresa que vende. Cada empresa define su propia oferta y precios.'],
  ['owners','Titulares','Propiedad del stock','Titulares','El titular es el dueño de las existencias. Puede abastecer varias sedes.'],
  ['places','Ubicaciones','Almacenes físicos','Ubicaciones','Registra dónde se guarda el producto. Dos ubicaciones pueden tener saldos distintos.'],
  ['sites','Sedes POS','Empresa y origen','Sedes POS','Vincula cada sede a una empresa, un titular y una ubicación. Comprueba el origen antes de vender.']
 ],
 inventory:[
  ['operations','Operaciones','Entradas y salidas','Acciones de inventario','Comprueba arriba el titular, la ubicación y el SKU. Registra un movimiento solo si cambió el saldo físico.'],
  ['holds','Reservas','Unidades apartadas','Reservas','Consulta el origen y el estado. Liberar una reserva manual devuelve unidades al disponible.'],
  ['ledger','Kardex','Movimientos físicos','Kardex','Lee del movimiento más reciente al más antiguo. El signo indica entrada o salida y la última columna muestra el saldo.']
 ],
 adminCash:[
  ['current','Estado actual','Caja por empresa','Caja por empresa','Revisa el estado y el fondo de cada empresa. Esta caja es independiente de la caja de cada sede.'],
  ['history','Historial','Aperturas y cierres','Historial','Compara las fechas y los importes declarados. Una fecha de cierre vacía indica que la caja sigue abierta.']
 ],
 posOrders:[
  ['drafts','Borradores','Retomar una venta','Borradores','Abre el borrador para continuar la venta. Todavía puedes cambiar las cantidades antes de cotizar.'],
  ['confirmed','Confirmados','Abonos y entregas','Confirmados','Abre un pedido y revisa el saldo. Registra los abonos y entrega cuando el saldo llegue a cero.']
 ]
};
let pane='',guideStep=null;
function workspacePages(){
 return (workspaces[page]||[]).filter(item=>root.querySelector(`[data-area="${item[0]}"]`))
}
function showPane(id){
 pane=id;
 for(const area of root.querySelectorAll('[data-area]'))area.hidden=id!=='all'&&area.dataset.area!==id;
 for(const button of root.querySelectorAll('[data-pane]'))button.setAttribute('aria-pressed',button.dataset.pane===id);
}
function setupWorkspace(){
 const pages=workspacePages();
 if(!pages.length)return;
 const first=root.querySelector('[data-area]');
 first.insertAdjacentHTML('beforebegin',`<nav class="area-nav" aria-label="Secciones de ${labels[page]}">
  <div class="area-cards">${pages.map(([id,title,hint],i)=>`<button type="button" data-pane="${id}">
   <span class="area-index">0${i+1}</span><span>${title}<small class="panel-note">${hint}</small></span></button>`).join('')}</div>
  <button type="button" class="small" data-pane="all">Ver todo</button></nav>`);
 showPane(pane==='all'||pages.some(([id])=>id===pane)?pane:pages[0][0])
}
function guideItems(host){
 if(host.querySelector('[data-profile-picker]'))return [
  ['Elige un perfil','Pulsa una tarjeta. La cuenta y el espacio se completan automáticamente.','.profile-grid'],
  ['Comprueba el acceso','Revisa la sede y los permisos antes de ingresar.','.profile-fields'],
  ['Entra a la demo','Ingresa con el perfil elegido. Puedes cambiarlo desde la barra superior.','[type=submit]']
 ];
 if(host===dialog){
  if(dialog.querySelector('[data-record=recipient]'))return [
   ['Busca la cuenta','Elige una cuenta activa. El propietario global no se puede modificar.','[data-record=recipient]'],
   ['Comprueba el cambio','Revisa qué rol se reemplaza y qué permisos tendrá la cuenta. Las asignaciones POS se conservan.','.access-preview']
  ];
  if(dialog.querySelector('.role-builder'))return [
   ['Nombra la función','Elige un nombre fácil de reconocer. Puedes empezar con un ejemplo y ajustar sus permisos.','.role-start'],
   ['Elige los permisos','Activa las tarjetas necesarias. Para caja y pedidos marca una o varias empresas, o todas las actuales y futuras.','.role-options'],
   ['Verifica el alcance','Comprueba la vista previa antes de guardar. Los cambios afectan a las cuentas que usan este rol.','.access-preview']
  ];
  if(dialog.querySelector('[data-record=role]'))return [
   ['Busca un rol','Abre la lista y busca el nombre del rol. Elegir otro sustituye el anterior.','[data-record=role]'],
   ['Comprueba el acceso','Revisa las consultas y empresas antes de guardar. El acceso al punto de venta se asigna aparte.','.access-preview']
  ];
  if(dialog.querySelector('#cvStage')&&!dialog.querySelector('.cv-node'))return [
   ['Empieza la ruta','Pulsa Agregar proceso y elige una plantilla con versión guardada. Después podrás activar sus etapas.','[data-cv=add]']
  ];
  if(dialog.querySelector('#cvStage'))return [
   ['Añade procesos','Busca una plantilla con versión guardada. Cada proceso se agrega una vez.','[data-cv=add]'],
   ['Ordena la ruta','Elige una tarjeta y arrástrala o usa Antes y Después en el panel de edición.','.cv-workspace'],
   ['Elige las variantes','Usa Ninguna y enciende solo las opciones necesarias. Comprueba las flechas antes de guardar.','#cvProcessStages'],
   ['Guarda la revisión','Comprueba el producto y el SKU del título. Cancelar descarta este borrador.','[type=submit]']
  ];
  if(dialog.querySelector('#stageGroupRows'))return [
   ['Define las etapas','Escribe un nombre y el número de variantes por etapa. Puedes asignar nombres individuales.','#stageGroupRows'],
   ['Amplía la secuencia','Agrega etapas en el orden de fabricación. Usa Subir y Bajar para reordenar.','[data-stage-add]'],
   ['Comprueba las conexiones','Las flechas se generan solas. Guardar crea una versión sin sustituir las rutas existentes.','#stageTemplateGraph']
  ];
  const submit=dialog.querySelector('[type=submit]').textContent;
  return [
   ['Revisa los datos',dialog.querySelector('#bomRows')?'Abre cada insumo, busca por SKU y define la cantidad y la unidad para fabricar una pieza.':
    dialog.querySelector('#lines')?'Elige el SKU y la cantidad de cada línea. Guardar el borrador no reserva inventario.':
    dialog.querySelector('.routeEdit')?'Marca los procesos incluidos, asigna su posición y revisa la versión de cada plantilla.':
    'Comprueba los datos y los avisos antes de continuar. Puedes cancelar para volver sin aplicar cambios.','.modalbody'],
   ['Finaliza la operación',`Pulsa «${submit}» cuando termines. Si hay un error, revisa el aviso del formulario.`,'[type=submit]']
  ]
 }
 if(page==='settings')return [
  ['Producto y tamaño','Busca una variante. Define el tamaño base del producto o un tamaño propio para ese SKU.','[data-record="setupSku"]'],
  ['Equipos del taller','Registra el formato máximo de la prensa, sus márgenes, la separación y la merma. Las máquinas auxiliares no calculan papel.','[data-equipment]'],
  ['Etapas y plancha','Asigna equipos a las etapas activas y elige el papel. Comprueba la distribución antes de iniciar un lote.','[data-stations]']
 ];
 if(page==='workshop')return [
  ['Localiza el cupo','Busca por referencia, lote o variante. Abre el lote para consultar la plancha, las etapas y los responsables.','.work .panel'],
  ['Control de producción','Las ventas llenan las planchas compatibles. El operario inicia la primera plancha llena de cada máquina. La aprobación final reserva lo producido para cada pedido.','.work .panel-content']
 ];
 if(!owner()&&!site()&&!['home','identity','adminCash'].includes(page))return [
  ['Consulta autorizada',accessText(page),'.work .panel'],
  ['Revisa los registros','Consulta los datos de la tabla. Las listas largas permiten buscar en todas las páginas.','.work .panel-content']
 ];
 const areas=workspacePages();
 if(areas.length)return areas.map(([id,title,,,text])=>[title,text,`[data-area="${id}"]`,id]);
 const first='.work .panel',list='.work .panel-content';
 const guides={
  home:[
   ['Elige una tarea',site()?'Empieza por la caja del turno o retoma un pedido de esta sede.':owner()?'Usa los accesos directos para abrir el catálogo, el inventario o las rutas.':'Abre una consulta disponible para tu perfil.',first],
   ['Cambia de espacio','Usa Cambiar perfil para elegir otra cuenta o sede. Comprueba el perfil antes de trabajar.','.top [data-action=login]']
  ],
  catalog:detail?[
   ['Producto compartido','El nombre y la descripción son comunes. Cada variante puede reemplazar la imagen general y configurar su plancha.','.product-head'],
   ['Elige una variante',sku?'Selecciona una presentación por nombre o código. Revisa su SKU antes de cambiar precios o configurar la fabricación.':'Agrega la primera presentación y asígnale un código único para identificarla.','.variant-context'],
   ...(sku?[['Consulta los detalles','Las tres tarjetas muestran las ofertas publicadas, las unidades disponibles y la ruta de la variante. Pulsa una para ver el detalle.','.variant-cards']]:[])
  ]:[
   ['Busca antes de crear','Escribe parte del nombre o del SKU para localizar un producto.','#filter'],
   ['Abre la ficha','Selecciona el nombre para revisar variantes y precios. Si no existe, usa Nuevo producto.',first]
  ],
  customers:[['Localiza al cliente','Busca por nombre para evitar duplicados. El directorio es compartido.','#filter'],['Revisa su estado','Edita sus datos o crea un cliente. Darlo de baja conserva los pedidos anteriores.',first]],
  orders:[['Identifica el pedido','Comprueba la empresa, el canal y el cliente antes de abrir un borrador.',list],['Prepara las líneas','Elige cliente, productos y cantidades. El borrador no cobra ni aparta unidades.','[data-action=adminDraft]']],
  identity:[['Consulta el acceso',owner()?'Separa las cuentas, los permisos de consola y las asignaciones por sede.':'Solo aparecen las consultas autorizadas para tu perfil.','.tabs, .work .panel'],['Revisa la selección',identityTab==='roles'?'Compara los permisos y su alcance por empresa.':identityTab==='assignments'?'Comprueba el usuario, la sede y el perfil POS.':'Revisa el rol y el estado de cada cuenta.',list]],
  audit:[['Localiza el cambio','Los eventos más recientes aparecen primero. Lee la acción y su efecto.',first],['Comprueba el origen','Cruza fecha, responsable y sede para identificar quién hizo el cambio.',list]],
  sale:[['Busca artículos','Busca por nombre o SKU y comprueba precio y disponibilidad.','#filter'],['Prepara el pedido','Agrega artículos y ajusta las cantidades antes de cotizar.','.posgrid .panel:last-child'],['Confirma y reserva','Con caja abierta, revisa el total y confirma. El stock físico se descuenta al entregar.','.stepper']],
  posCash:[['Revisa el turno','Comprueba el estado, el fondo inicial y los abonos de esta sede.','.work .grid'],['Gestiona la caja','Al abrir registra el fondo. Al cerrar compara el efectivo contado con el esperado.',first]]
 };
 return guides[page]||[]
}
function showGuide(host,index,focus=false){
 const trigger=host.querySelector('[data-guide-start], [data-action=help]');
 host.querySelector('.walkthrough')?.remove();
 host.querySelector('.guided')?.classList.remove('guided');
 const steps=guideItems(host);
 if(index!==null)index=Math.min(index,steps.length-1);
 if(host===root)guideStep=index;
 trigger.setAttribute('aria-expanded',String(index!==null));
 if(index===null){if(focus)trigger.focus();return}
 const [title,text,selector,id]=steps[index];
 if(id)showPane(id);
 const target=host.querySelector(selector);
 const foldedButton=target?.closest('.panel')?.querySelector('.fold[aria-expanded=false]');
 if(focus)foldedButton?.click();
 target?.classList.add('guided');
 const anchor=host===dialog?host.querySelector('.modalhead'):host.querySelector('.pagehead, #login-title');
 anchor.insertAdjacentHTML('afterend',`<section class="walkthrough" aria-label="Guía interactiva" data-index="${index}">
  <div aria-live="polite" tabindex="-1"><small>Paso ${index+1} de ${steps.length}</small><strong>${esc(title)}</strong><p>${esc(text)}</p></div>
  <div class="actions">
   ${target?'<button type="button" class="small" data-walk="locate">Ver aquí</button>':''}
   <button type="button" class="small" data-walk="prev" ${index?'':'disabled'}>Anterior</button>
   <button type="button" class="small primary" data-walk="next">${index===steps.length-1?'Finalizar':'Siguiente'}</button>
   <button type="button" class="small" data-walk="close" aria-label="Cerrar guía">×</button>
  </div></section>`);
 if(focus){
  const prompt=host.querySelector('.walkthrough [tabindex]');
  prompt.focus({preventScroll:true});
  if(host===root)prompt.parentElement.scrollIntoView({block:'nearest'})
 }
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-pane],[data-walk],[data-guide-start]');
 if(!button)return;
 const host=button.closest('dialog')||root;
 if(button.dataset.pane){
  const id=button.dataset.pane;
  if(guideStep!==null)showGuide(root,id==='all'?null:workspacePages().findIndex(area=>area[0]===id));
  showPane(id);
  return
 }
 const current=host.querySelector('.walkthrough');
 if(!current){showGuide(host,0,true);return}
 const action=button.dataset.walk;
 if(action==='locate'){
  const target=host.querySelector('.guided');
  target?.closest('.panel')?.querySelector('.fold[aria-expanded=false]')?.click();
  if(!target)return;
  if(!target.matches('input,button,select,[tabindex]'))target.tabIndex=-1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:target.offsetHeight>innerHeight/2?'start':'center'});
  return
 }
 const next=Number(current.dataset.index)+(action==='prev'?-1:1);
 showGuide(host,!action||action==='close'||next>=guideItems(host).length?null:next,true)
});
let hideNotes=false;
try{hideNotes=localStorage.getItem('perfectwork-compact')==='1'}catch{}
function panel(title,body,actions=''){
 const note=notes[title.split(' · ')[0]];
 const key=page+':'+title,closed=folded.has(key);
 const area=workspaces[page]?.find(item=>item[3]===title.split(' · ')[0]);
 return `<section class="panel" ${area?`data-area="${area[0]}"`:''}><div class="panelhead">
  <div><div class="term-line"><h2>${title}</h2>${terms.button(title.split(' · ')[0])}</div>${note?`<small class="panel-note">${note}</small>`:''}</div>
  <div class="actions">${actions}<button type="button" class="fold" data-fold="${esc(key)}" aria-expanded="${!closed}" aria-label="${closed?'Mostrar':'Minimizar'} ${title}">⌃</button></div>
 </div><div class="panel-content" ${closed?'hidden':''}>${body}</div></section>`
}
const perPage=6;
function paginate(list,requested){
 const table=list.querySelector('table');
 const rows=table?[...table.tBodies[0].rows].filter(row=>!row.hasAttribute('data-fab-empty')):[...list.children];
 const search=list.closest('.fab-picker')?.querySelector('[data-fab-search]')||list.previousElementSibling?.querySelector('[data-list-search]');
 const query=searchText(search?.value||'');
 const matches=rows.filter(row=>!query||searchText(row.dataset.searchValue??row.textContent).includes(query));
 const selected=matches.findIndex(row=>row.classList.contains('selected-row'));
 const last=Math.max(0,Math.ceil(matches.length/perPage)-1);
 const current=Math.max(0,Math.min(last,requested??Math.floor(selected/perPage)));
 const start=current*perPage,end=Math.min(start+perPage,matches.length);
 const visible=new Set(matches.slice(start,end));
 rows.forEach(row=>{row.hidden=!visible.has(row)});
 const emptyRow=list.querySelector('[data-fab-empty]');
 if(emptyRow)emptyRow.hidden=matches.length>0;
 if(search?.hasAttribute('data-list-search')){
  search.nextElementSibling.textContent=matches.length?`${matches.length} de ${rows.length}`:'Sin coincidencias';
 }
 let pager=list.nextElementSibling;
 if(!pager?.classList.contains('pager')){
  if(!last)return;
  list.insertAdjacentHTML('afterend',`<div class="pager">
   <span role="status"></span><button type="button" class="small" data-turn="-1" aria-label="Página anterior">← Anterior</button>
   <button type="button" class="small" data-turn="1" aria-label="Página siguiente">Siguiente →</button></div>`);
  pager=list.nextElementSibling
 }
 pager.hidden=!last;
 pager.dataset.current=current;
 pager.querySelector('span').textContent=`${start+1}–${end} de ${matches.length}`;
 pager.querySelector('[data-turn="-1"]').disabled=!current;
 pager.querySelector('[data-turn="1"]').disabled=current===last;
 list.scrollTop=0
}
function prepareLists(host){
 for(const list of host.querySelectorAll('.tablewrap:not([data-list]), .grid:has(> .producttile):not([data-list])')){
  list.dataset.list='';
  const table=list.querySelector('table');
  if(table){
   const headers=[...table.tHead.rows[0].cells].map(cell=>cell.textContent);
   for(const header of table.tHead.rows[0].cells)header.insertAdjacentHTML('beforeend',terms.button(header.textContent));
   for(const row of table.tBodies[0].rows){
    if(row.hasAttribute('data-fab-empty'))continue;
    [...row.cells].forEach((cell,i)=>{
     cell.dataset.label=headers[i];
     const help=terms.button(headers[i]);
     if(i&&help)cell.insertAdjacentHTML('afterbegin',`<span class="mobile-term">${help}</span>`)
    })
   }
   if(table.tBodies[0].rows.length>perPage&&!list.closest('.fab-picker')&&!list.closest('.panel')?.querySelector('#filter')){
    const title=list.closest('.panel')?.querySelector('h2')?.textContent||headers[0];
    list.insertAdjacentHTML('beforebegin',`<div class="list-tools">
     <input type="search" data-list-search aria-label="Buscar en ${esc(title)}" placeholder="Buscar en esta lista">
     <small role="status"></small></div>`)
   }
  }
  paginate(list)
 }
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-turn]');
 if(!button)return;
 const pager=button.closest('.pager'),list=pager.previousElementSibling;
 paginate(list,Number(pager.dataset.current)+Number(button.dataset.turn));
 if(button.disabled)pager.querySelector('button:enabled')?.focus({preventScroll:true});
 if(list.getBoundingClientRect().top<90)list.scrollIntoView({block:'start'})
});
function displayNotes(){
 document.body.classList.toggle('compact',hideNotes);
 root.querySelector('[data-notes]').textContent=hideNotes?'Mostrar descripciones':'Ocultar descripciones'
}
document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(!button)return;
 if(button.hasAttribute('data-notes')){
  hideNotes=!hideNotes;
  displayNotes();
  try{localStorage.setItem('perfectwork-compact',hideNotes?'1':'0')}catch{}
 }
 if(button.hasAttribute('data-fold')){
  const section=button.closest('.panel'),content=section.querySelector(':scope > .panel-content');
  content.hidden=!content.hidden;
  if(content.hidden)folded.add(button.dataset.fold);
  else folded.delete(button.dataset.fold);
  button.setAttribute('aria-expanded',String(!content.hidden));
  button.setAttribute('aria-label',(content.hidden?'Mostrar ':'Minimizar ')+section.querySelector('h2').textContent)
 }
});
const M=PerfectWorkModel,$=s=>document.querySelector(s),root=$('#app'),dialog=$('#modal');let S;try{S=JSON.parse(restore(localStorage,'perfectwork-demo-v2','nexus-demo-v2'))||M.initial()}catch{S=M.initial()}
 M.upgrade(S);
 const entryMode=location.pathname==='/pos'?'pos':location.pathname==='/login'?'console':'all';
 const sessionKey='perfectwork-demo-profile';
 let session=null;
 if(entryMode==='all'){
  try{session=JSON.parse(restore(sessionStorage,sessionKey,'nexus-demo-profile'))}catch{}
 }
 let context='*',page='home',detail=null,sku=null,tab='Datos',filter='',stockScope={owner:'t1',loc:'l1',sku:'DEMO-TAR-001'},fabrication={product:'p2',sku:'',template:'w1',routeVersion:'',bomVersion:''},identityTab='users',cart=[],draftId=null,quotation=null,notice=null,menuOpen=false,modalHandler=null;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const fmt=n=>Number(n).toLocaleString('es-CO',{maximumFractionDigits:6}),money=n=>n==null?'—':(n/100).toLocaleString('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:2,minimumFractionDigits:0}),date=d=>d?new Date(d).toLocaleString('es-CO',{dateStyle:'short',timeStyle:'short'}):'—';
const by=(xs,id)=>xs.find(x=>x.id===id), cname=id=>by(S.companies,id)?.name||id, vname=sku=>{let v=M.variant(S,sku);return v.product.name+' · '+v.name}, channelName=ch=>ch==='pos'?'POS':'Web',channel=c=>c==='pw'?'perfectwork_web':c==='sc'?'supercupos_web':'web',types={sellable:'Vendible',raw_material:'Materia prima',physical:'Físico'};
const labels={workshop:'Producción',home:'Centro de operaciones',catalog:'Catálogo',customers:'Clientes',orders:'Pedidos administrativos',inventory:'Inventario',manufacturing:'Fabricación',adminCash:'Caja administrativa',companies:'Empresas y sedes',identity:'Usuarios y roles',audit:'Auditoría',sale:'Nueva venta',posOrders:'Pedidos de sede',posCash:'Caja POS'};
const icons={workshop:'M3 21V3H7V13L14 8V13L21 8V21Z M7 17h1m4 0h1m4 0h1',home:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',catalog:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',customers:'M4 21v-3a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v3M12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8',orders:'M4 5h16v16H4zM8 3h8v5H8zM8 12h8m-8 4h8',inventory:'M3 12h8v9H3zm10 0h8v9h-8zM8 3h8v7H8z',manufacturing:'M3 3h7v7H3zm11 11h7v7h-7zM6 10v8h8',adminCash:'M3 6h18v14H3zM21 11h-6v5h6',companies:'M3 10l3-6h12l3 6M4 10h16v10H4zm6 10v-6h4v6',identity:'M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6zM8 12l3 3 5-6',audit:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l4 2',sale:'M3 4h3l3 11h10l3-8H7M10 20h.1M18 20h.1',posOrders:'M4 4h16v16H4zM8 9h8m-8 5h8',posCash:'M3 6h18v14H3zM21 11h-6v5h6',menu:'M3 6h18M3 12h18M3 18h18',plus:'M12 4v16M4 12h16',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 6 6',arrow:'M5 12h14m-6-6 6 6-6 6'};const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]||icons.catalog}"/></svg>`;
const actor=()=>M.actor(S,session),can=(p,c)=>M.permit(actor(),p,c),owner=()=>actor().owner,site=()=>actor().site,allowed=()=>M.visible(S,session),companies=()=>S.companies.filter(c=>context==='*'||c.id===context),cashCompanies=()=>S.companies.filter(c=>can('cash:read',c.id)&&(context==='*'||context===c.id));
const btn=(t,a,id='',cls='',disabled=false)=>`<button type="button" class="${cls}" data-action="${a}" data-id="${esc(id)}" ${disabled?'disabled':''}>${t}</button>`,link=(t,a,id='')=>btn(t,a,id,'link'),tag=(t,c='')=>`<span class="badge ${c}">${esc(t)}</span>`,table=(heads,rows)=>rows.length?`<div class="tablewrap"><table><thead><tr>${heads.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('Sin registros','Aún no hay elementos en este contexto.'),empty=(title,msg)=>`<div class="empty">${icon('catalog')}<h3>${title}</h3><p>${msg}</p></div>`,metric=(t,v,sub,i)=>`<div class="card"><div class="row"><span class="muted term-line">${t}${terms.button(t)}</span><span class="metricicon">${icon(i)}</span></div><div class="metric">${v}</div><small>${sub}</small></div>`,grid=c=>`<div class="grid">${c}</div>`,info=t=>`<div class="notice info">${t}</div>`,warn=t=>`<div class="notice">${t}</div>`;
const options=(xs,v)=>xs.map(([id,n])=>`<option value="${esc(id)}" ${String(id)===String(v)?'selected':''}>${esc(n)}</option>`).join(''),opts=xs=>xs.map(x=>[x.id,x.name]),vopts=()=>M.variants(S).map(v=>[v.sku,v.product.name+' · '+v.name+' · '+v.sku]);
let controlId=0;
function labeledControl(label,control){
 const id='control-'+(++controlId);
 return `<div class="field"><div class="term-line"><label for="${id}">${label}</label>${terms.button(label)}</div>${control(id)}</div>`
}
const field=(label,name,value='',type='text',required=true,extra='')=>labeledControl(label,id=>
 `<input id="${id}" name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}>`);
const sel=(label,name,xs,v)=>labeledControl(label,id=>`<select id="${id}" name="${name}">${options(xs,v)}</select>`);
const area=(label,name,value='')=>`<label class="field full"><span>${label}</span><textarea name="${name}" rows="3">${esc(value)}</textarea></label>`,check=(label,name,value)=>`<label class="checkline"><input type="checkbox" name="${name}" ${value?'checked':''}>${esc(label)}</label>`,form=h=>`<div class="form">${h}</div>`;
function commit(a,d={},message='Cambios guardados.'){
 const out=M.apply(S,session,a,d);
 try{localStorage.setItem('perfectwork-demo-v2',JSON.stringify(out.state))}
 catch{throw Error('No se pudo guardar. Revisa el espacio del navegador o reduce las imágenes.')}
 S=out.state;notice={text:message};return out.result
}
function modal(title,html,fn,submit='Guardar'){dialog.innerHTML=`<form id="modalForm"><div class="modalhead"><h2>${title}</h2><button type="button" class="small" data-guide-start aria-expanded="false">Guía</button><button type="button" data-close aria-label="Cerrar">×</button></div><div class="modalbody"><div id="modalError" role="alert"></div>${html}</div><div class="modalfoot"><button type="button" data-close>Cancelar</button><button type="submit" class="primary">${submit}</button></div></form>`;modalHandler=fn;dialog.showModal()}
function edit(title,html,action,transform=d=>d,msg){modal(title,form(html),d=>commit(action,transform(d),msg))}
function confirm(title,desc,action,data){modal(title,`<p>${desc}</p>`,()=>commit(action,data),'Confirmar')}
function go(p,section=''){if(!allowed().includes(p))return;page=p;pane=section;guideStep=null;detail=null;filter='';notice=null;menuOpen=false;render();window.scrollTo(0,0)}
function showProduct(id,s=null,t='Oferta comercial'){
 const variants=by(S.products,id).variants;
 page='catalog';detail=id;guideStep=null;
 sku=s||variants.find(v=>v.active)?.sku||variants[0]?.sku||null;
 tab=sku?t:'Datos';
 render();window.scrollTo(0,0)
}
function scopeKeys(){return stockScope}const status=o=>o.delivered?tag('Entregado'):o.status==='draft'?tag('Borrador','neutral'):tag('Confirmado');const paid=o=>(o.payments||[]).reduce((n,p)=>n+p.amount,0);const balance=o=>o.total-paid(o);
 function taskCard(title,description,page){return `<button type="button" class="task-card" data-action="nav" data-id="${page}"><span class="profile-icon">${icon(page)}</span><span><strong>${title}</strong><small>${description}</small></span>${icon('arrow')}</button>`}
 function dashboard(){let a=actor();if(a.site){
  const cash=M.openCash(S,a.site.id),orders=S.orders.filter(order=>order.site===a.site.id),supervisor=a.profile==='supervisor';
  const next=!cash?['Abrir caja','Declara el fondo para confirmar ventas y recibir abonos.','posCash']:supervisor?['Revisar caja de la sede','Consulta los abonos del turno y el efectivo esperado.','posCash']:['Preparar una venta','Busca artículos, revisa cantidades y cotiza el pedido.','sale'];
  return panel('Siguiente paso',`<div class="task-grid">${taskCard(...next)}${taskCard('Retomar pedidos','Continúa un borrador, registra un abono o entrega un pedido.','posOrders')}${supervisor||!cash?taskCard('Preparar pedido','Consulta los productos disponibles en esta sede.','sale'):taskCard('Ver caja del turno','Revisa la apertura, los abonos y el efectivo esperado.','posCash')}</div>`)
   +grid(metric('Caja de turno',cash?'Abierta':'Cerrada',a.site.name,'posCash')+metric('Borradores',orders.filter(o=>o.status==='draft').length,'Sin confirmar','orders')+metric('Listos para entregar',orders.filter(o=>o.status==='confirmed'&&!o.delivered&&balance(o)===0&&!awaitingProduction(o)).length,'Pagados y disponibles','catalog'))
   +panel('Pedidos recientes',orders.length?posOrderRows(orders.slice(-5).reverse()):empty('Aún no hay pedidos','Los pedidos de esta sede aparecerán aquí.'));
 }
 if(!a.owner)return panel(allowed().includes('workshop')?'Tareas disponibles':'Consultas disponibles',`<div class="task-grid">${allowed().filter(key=>key!=='home').map(key=>taskCard(labels[key],accessText(key),key)).join('')}</div>${allowed().length===1?empty('Sin módulos asignados','Solicita acceso al administrador.'):''}`);
let cs=companies(),os=S.orders.filter(o=>!o.site&&cs.some(c=>c.id===o.company)),vs=M.variants(S).filter(v=>v.active&&v.product.active),issues=vs.filter(v=>v.product.type==='sellable'&&S.offers.some(o=>o.sku===v.sku&&cs.some(c=>c.id===o.company)&&o.published&&(M.currentPrices(o).length!==1||M.currentPrices(o)[0].amount<=0)));
 return panel('¿Qué quieres hacer?',`<div class="task-grid">${taskCard('Gestionar productos','Crea productos, variantes y precios.','catalog')}${taskCard('Revisar inventario','Consulta existencias o registra movimientos.','inventory')}${taskCard('Configurar fabricación','Diseña etapas y rutas o calcula materiales.','manufacturing')}${taskCard('Producción','Inicia lotes, revisa planchas y valida etapas.','workshop')}</div>`)
  +grid(metric('Empresas en contexto',cs.length,'Según el selector superior','companies')+metric('Pedidos en borrador',os.length,'Sin reserva ni cobro','orders')+metric('SKU activos',vs.length,'Catálogo compartido','catalog')+metric('Precios a revisar',issues.length,'En ofertas publicadas','audit'))
  +panel('Precios que requieren atención',issues.length?issues.map(v=>`<div class="item row"><div><b>${esc(v.product.name)}</b><small> · ${esc(v.sku)}</small></div>${btn('Revisar oferta','product.sku',v.sku,'small')}</div>`).join(''):info('No hay conflictos de precios en las ofertas publicadas del contexto.'))
 }
function offerStatus(o){let ps=M.currentPrices(o);return !o?.published?tag('No publicado','neutral'):ps.length!==1?tag(ps.length?'Precios solapados':'Sin precio','warn'):ps[0].amount<=0?tag('Precio cero','warn'):tag('Precio válido')}
function productHeader(p){
 const categories=p.categoryIds.map(id=>by(S.categories,id)?.name).filter(Boolean);
 return `<header class="pagehead product-head">
  ${link('← Volver al catálogo','backCatalog')}
  <div class="row"><div class="product-title">
   <span class="productglyph">${icon('catalog')}</span>
   <div><div class="term-line"><span class="eyebrow">Producto compartido</span>${terms.button('Producto')}</div>
   <h1>${esc(p.name)}</h1></div>
  </div>${p.active?btn('Editar producto','product.edit',p.id):''}</div>
  <p>${esc(p.desc||'Sin descripción')}</p>
  <div class="row"><div class="tagrow">${tag(p.active?'Activo':'Dado de baja')}${tag(types[p.type],'neutral')}${categories.map(name=>tag(name,'neutral')).join('')}</div>
  <nav aria-label="Datos del producto" class="product-actions">
   ${[['Datos','Datos generales'],['Variantes',`Variantes (${p.variants.length})`],['Imágenes',`Imágenes (${p.images.length})`]].map(([id,title])=>`<button type="button" class="small" data-action="tab" data-id="${id}" aria-pressed="${tab===id}">${title}</button>`).join('')}
  </nav></div>
 </header>`
}
function productSheet(p){
 const v=p.variants.find(item=>item.sku===sku);
 const route=v?M.route(S,p.id,v.sku):null;
 const recipe=S.boms.find(b=>b.sku===sku)?.versions.at(-1);
 const balances=v?S.owners.flatMap(owner=>S.locations.map(loc=>({
  owner,loc,...M.balance(S,{owner:owner.id,loc:loc.id,sku})
 }))):[];
 const offers=v?companies().flatMap(company=>[channel(company.id),'pos'].map(ch=>{
  const offer=M.offer(S,sku,company.id,ch);
  return {company,ch,offer,prices:M.currentPrices(offer)}
 })):[];
 const published=offers.filter(o=>o.offer?.published).length;
 const available=balances.reduce((n,b)=>n+b.available,0);
 const routeName=!route?.record?'Sin ruta':route.inherited?'Ruta base compartida':'Ruta propia';
 const cards=[
  ['Oferta comercial','adminCash',`${published} de ${offers.length} ofertas publicadas`],
  ['Existencias','inventory',`${fmt(available)} disponibles en total`],
  ['Fabricación','manufacturing',`${routeName} · ${v?.layout?'Con plancha':recipe?'Con receta':'Sin receta'}`]
 ];
 const general=!cards.some(([name])=>name===tab);
 return `<div class="product-sheet">
  ${general?panel(tab,productData(p),v?btn('Volver a la variante','tab','Oferta comercial','small'):''):''}
  <section class="variant-context" aria-label="Presentación seleccionada">
   <div class="variant-picker"><div class="term-line"><h2>Variante</h2>${terms.button('Variante')}</div>
    ${v?recordPicker('Variante','catalogSku',p.variants.map(item=>[item.sku,item.name+' · '+item.sku]),sku,v.name):'<p>Este producto aún no tiene variantes.</p>'}
   </div>
   ${v?`<div class="sku-code"><div class="term-line"><b>SKU</b>${terms.button('SKU')}</div><code>${esc(sku)}</code> ${!v.active?tag('Inactiva','warn'):''}</div>`:''}
   ${p.active?btn('+ Variante','variant.add',p.id,v?'':'primary'):''}
   ${v?variantTools(p,v):'<small>Crea la primera presentación para configurar su precio, inventario y fabricación.</small>'}
  </section>
  ${v?`<nav class="variant-cards" aria-label="Información de la variante">
   ${cards.map(([name,glyph,value])=>`<button type="button" data-action="tab" data-id="${name}" aria-pressed="${name===tab}">
    ${icon(glyph)}<span><strong>${name}</strong><small>${value}</small></span></button>`).join('')}
  </nav>`:''}
  ${general||!v?'':variantDetails(p,v,offers,balances,route,routeName,recipe)}
 </div>`
}
function variantTools(p,v){
 const img=v.image||p.images[0],editable=p.active&&v.active;
 return `<div class="row variant-tools">
  ${img?`<a href="${esc(img.url)}" download="${esc(img.name)}"><img src="${esc(img.url)}" alt="${esc(img.name)}"></a>`:''}
  <small>${v.image?'Imagen propia':img?'Imagen general':'Sin imagen'}</small>
  ${editable?btn(v.image?'Cambiar imagen':'Imagen de variante','variant.image',p.id,'small')+
   (v.image?btn('Usar general','variant.clear',p.id,'small'):'')+
   (p.type!=='raw_material'?btn('Tamaño y máquinas','setup.open',v.sku,'small')+btn(v.layout?'Editar plancha':'Configurar plancha','variant.layout',v.sku,'small'):''):''}
 </div>`
}
function productData(p){
 if(tab==='Datos')return `<p class="panel-note">Estos datos son comunes a todas las variantes del producto.</p>
  <dl class="product-facts">
   <div><dt>Tipo de producto ${terms.button('Tipo de producto')}</dt><dd>${esc(types[p.type])}</dd></div>
   <div><dt>Categorías ${terms.button('Categoría')}</dt><dd>${p.categoryIds.map(id=>esc(by(S.categories,id)?.name||id)).join(', ')||'Sin categorías'}</dd></div>
   <div><dt>Variantes activas ${terms.button('Variante')}</dt><dd>${p.variants.filter(v=>v.active).length} de ${p.variants.length}</dd></div>
  </dl>
  ${p.active?`<details class="fab-details"><summary>Dar de baja el producto</summary><p>Se retirarán todas sus variantes y publicaciones. El historial y las existencias se conservan.</p>${btn('Dar de baja producto','product.disable',p.id,'danger')}</details>`:''}`;
 if(tab==='Variantes')return table(['Variante','SKU','Estado','Acciones'],p.variants.map(item=>[
  esc(item.name),esc(item.sku),tag(item.active?'Activa':'Inactiva'),
  `<div class="actions">${btn('Ver detalle','product.sku',item.sku,'small')}${item.active?btn('Dar de baja','variant.disable',item.sku,'small danger'):''}</div>`
 ]));
 return `<div class="grid imagegrid">${p.images.map(i=>`<div class="card"><img alt="${esc(i.name)}" src="${esc(i.url)}"><p>${esc(i.name)}</p>${btn('Retirar','image.remove',i.id,'small danger')}</div>`).join('')}</div>
  ${p.images.length?'':empty('Sin imágenes','Carga una imagen para todas las variantes de este producto.')}${p.active?btn('Añadir imagen','image.add',p.id,'primary'):''}`
}
function variantDetails(p,v,offers,balances,route,routeName,recipe){
 const editable=p.active&&v.active;
 if(tab==='Oferta comercial'){
  const rows=offers.map(({company,ch,offer,prices})=>{
   const key=company.id+'|'+ch;
   return [esc(company.name),channelName(ch),prices.length===1?`<b>${money(prices[0].amount)}</b>`:'—',offerStatus(offer),
    editable?`<div class="offer-actions">${btn('Precios','price.history',key,'small')}${btn(offer?.published?'Retirar':'Publicar','publication',key,'small')}</div>`:'—']
  });
  return panel(tab,`<small class="panel-note">Cada fila corresponde a una empresa y un canal. Define un precio vigente y publica la variante para ofrecerla allí.</small>`
   +table(['Empresa','Canal','Precio vigente','Estado comercial','Acciones'],rows)
   +(offers.some(o=>o.prices.length>1)?warn('Hay precios con fechas superpuestas. Revisa sus vigencias antes de cotizar.'):''))
 }
 if(tab==='Existencias')return panel(tab,`<small class="panel-note">El disponible es el físico menos lo reservado. Abre el Kardex de una ubicación para revisar sus movimientos.</small>`
  +table(['Titular','Ubicación','Físico','Reservado','Disponible','Movimientos'],balances.map(({owner,loc,physical,reserved,available})=>[
   esc(owner.name),esc(loc.name),fmt(physical),fmt(reserved),`<b>${fmt(available)}</b>`,
   btn('Ver Kardex','inventory.sku',JSON.stringify([owner.id,loc.id]),'small')
  ])));
 const processes=route.record?.versions.at(-1).processes.filter(pr=>pr.enabled)||[];
 return `<section class="production-pair">
  ${panel('Ruta de fabricación',`<small class="panel-note">Cómo se fabrica esta variante</small><b>${routeName}</b>
   <p>${processes.map(pr=>esc(by(S.templates,pr.template).name)).join(' → ')||'Sin procesos activos'}</p>
   ${editable?btn('Configurar ruta','fabricate',sku):''}`)}
  ${panel('Receta BOM',`<small class="panel-note">Qué materiales necesita una unidad</small><b>${recipe?'Versión '+recipe.n:'Sin receta'}</b>
   <p>${recipe?recipe.components.map(c=>`${fmt(c.qty)} ${esc(c.unit)} · ${esc(vname(c.sku))}`).join('<br>'):'No hay insumos definidos.'}</p>
   ${editable?btn('Configurar materiales','materials',sku):''}`)}
 </section>`+(p.type==='raw_material'?'':sheetPanel(M.variant(S,v.sku),editable,route.record&&(v.layout||recipe)))
}
function catalog(){if(!detail){let ps=S.products.filter(p=>searchText(p.name+' '+p.variants.map(v=>v.sku+' '+v.name).join(' ')).includes(searchText(filter)));return panel('Productos compartidos',`<div class="row" style="margin-bottom:14px"><input id="filter" placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU" value="${esc(filter)}"><span class="term-line muted">${ps.length} productos · Buscar por SKU ${terms.button('SKU')}</span></div>`+table(['Producto','Tipo','Variantes','Estado','Acciones'],ps.map(p=>[`<div class="left"><span class="productglyph">${icon('catalog')}</span><div>${link(esc(p.name),'product',p.id)}<br><small>${esc(p.desc)}</small></div></div>`,types[p.type],p.variants.length,tag(p.active?'Activo':'Dado de baja',p.active?'':'neutral'),btn('Abrir ficha','product',p.id,'small')])) ,btn('Definiciones','definitions')+btn('+ Nuevo producto','product.add','','primary'))}
 return productSheet(by(S.products,detail))
}
function customers(){let xs=S.customers.filter(c=>searchText(c.name).includes(searchText(filter)));return panel('Directorio global',`<input id="filter" aria-label="Buscar cliente" placeholder="Buscar cliente" value="${esc(filter)}" style="margin-bottom:14px">`+table(['Cliente','Estado','Acciones'],xs.map(c=>[esc(c.name),tag(c.active?'Activo':'Dado de baja',c.active?'':'neutral'),c.active?btn('Editar','customer.edit',c.id,'small')+' '+btn('Dar de baja','customer.disable',c.id,'small danger'):'—'])),btn('+ Nuevo cliente','customer.add','','primary'))}
function orders(){let xs=S.orders.filter(o=>!o.site&&companies().some(c=>c.id===o.company));return panel('Borradores de consola',table(['Pedido','Empresa','Canal','Cliente','Líneas','Acciones'],xs.map(o=>[esc(o.id),esc(cname(o.company)),channelName(o.channel),esc(by(S.customers,o.customer)?.name||'Sin cliente'),o.items.length,btn('Abrir','adminOrder',o.id,'small')]))+info('Los borradores no reservan stock, no fijan precios y no cobran. Un borrador de canal POS no pertenece a una sede.'),btn('+ Nuevo borrador','adminDraft','','primary'))}
function inventory(){let k=stockScope,b=M.balance(S,k),rs=S.reservations.filter(r=>r.owner===k.owner&&r.loc===k.loc&&r.sku===k.sku),ms=S.moves.filter(m=>m.owner===k.owner&&m.loc===k.loc&&m.sku===k.sku).slice().reverse();return panel('Ámbito de inventario',form(sel('Titular','stockOwner',opts(S.owners),k.owner)+sel('Ubicación','stockLoc',opts(S.locations),k.loc)+recordPicker('SKU','stockSku',vopts(),k.sku))+`<p class="muted">${esc(vname(k.sku))}</p>`)+grid(metric('Físico',fmt(b.physical),'Existencias reales','inventory')+metric('Reservado',fmt(b.reserved),'Reservas activas','orders')+metric('Disponible',fmt(b.available),'Físico menos reservado','catalog'))+panel('Acciones de inventario',`<div class="actions">${btn('Registrar movimiento','movement','','primary')}${btn('Crear reserva manual','reserve')}</div>`+info('Las reservas de pedidos se gestionan desde la venta. Aquí solo puedes liberar reservas manuales.'))+panel('Reservas',table(['Referencia','Cantidad','Origen','Estado','Acción'],rs.map(r=>[esc(r.ref),fmt(r.qty),r.origin==='manual'?'Manual':'Pedido',tag(({active:'Activa',released:'Liberada',consumed:'Consumida'})[r.status],r.status==='active'?'':'neutral'),r.status==='active'&&r.origin==='manual'?btn('Liberar','release',r.id,'small'):'—'])))+panel('Kardex',table(['Fecha','Movimiento','Motivo','Saldo físico'],ms.map(m=>[date(m.date),(m.delta>0?'+':'')+fmt(m.delta),esc(m.reason),fmt(m.physical)])))}
 const libraryTemplates=()=>S.templates.filter(template=>!template.archived);
 const archivedLabel=template=>template.archived?tag('Fuera de la biblioteca','neutral'):'';
 const fabricationFilters={};
 const searchText=value=>String(value).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
 function recordPicker(label,field,options,selected,caption){
  if(!options.length)return '<small>Sin opciones disponibles</small>';
  const name=options.find(([id])=>id===selected)?.[1]??selected;
  const rows=options.map(([id,name])=>({id,name,cells:[esc(name)]}));
  return `<details class="record" data-record="${field}">
   <summary>${caption?'':label+': '}<strong>${esc(caption||name||'Seleccionar')}</strong>${caption?'<span>Cambiar</span>':''}</summary>
   <input type="hidden" name="${field}" value="${esc(selected)}">
   ${fabricationTable({title:label,columns:[label],rows,selected,search:'Buscar '+label.toLowerCase()})}
  </details>`
 }
 document.addEventListener('click',event=>{
  const row=event.target.closest('[data-search-value]');
  if(!row||event.target.closest('[data-term]'))return;
  const choice=row.querySelector('[data-fab-choice]');
  if(!event.target.closest('button')){choice.click();return}
  const record=choice.closest('[data-record]');
  if(!record)return;
  const field=record.dataset.record,id=choice.dataset.id;
  if(field==='queueProduct'){
   queueProduct=id;render();root.querySelector('[data-record=queueProduct] summary').focus();return
  }
  if(field==='setupSku'){
   setupSku=id;render();root.querySelector('[data-record=setupSku] summary').focus();return
  }
  if(field==='stockSku'||field==='catalogSku'){
   if(field==='stockSku')stockScope.sku=id;
   else{sku=id;if(['Variantes','Imágenes','Datos'].includes(tab))tab='Oferta comercial'}
   render();
   root.querySelector(`[data-record="${field}"] summary`).focus();
   return
  }
  record.querySelector('input[type=hidden]').value=id;
  record.querySelector('strong').textContent=row.cells[0].textContent;
  finishChoice(record,choice)
  record.dispatchEvent(new Event('input',{bubbles:true}));
  if(field==='role')dialog.querySelector('.access-preview').innerHTML=accessSummary(by(S.roles,id).grants)
  if(field==='recipient'){
   const user=by(S.users,id);
   dialog.querySelector('[data-previous-role]').textContent=`Rol actual de ${user.name}: ${user.roles.map(key=>by(S.roles,key)?.name).join(', ')||'Sin rol'}. Se reemplazará al guardar.`;
   dialog.querySelector('[type=submit]').disabled=false
  }
 });
 function finishChoice(container,choice){
  for(const button of container.querySelectorAll('[data-fab-choice]')){
   const active=button===choice;
   button.closest('tr').classList.toggle('selected-row',active);
   button.setAttribute('aria-pressed',String(active));
   button.setAttribute('aria-label',(active?'Seleccionado: ':'Seleccionar ')+button.closest('tr').dataset.searchValue);
   button.textContent=active?'Seleccionado':'Seleccionar'
  }
  container.open=false;
  container.querySelector('summary').focus()
 }
 function fabricationTable({title,columns,rows,selected,action,search,filterKey}){
  const query=fabricationFilters[filterKey]??'';
  const matches=row=>searchText(row.search??row.name).includes(searchText(query));
  const rowMarkup=rows.map(row=>{
   const active=row.id===selected;
   return `<tr data-search-value="${esc(row.search??row.name)}" ${matches(row)?'':'hidden'} class="${active?'selected-row':''}">
    ${row.cells.map(cell=>`<td>${cell}</td>`).join('')}
    <td><button type="button" class="small" ${action?`data-action="${action}"`:''} data-fab-choice data-id="${esc(row.id)}" ${selected!==undefined?`aria-pressed="${active}"`:''} aria-label="${active?'Seleccionado:':'Seleccionar'} ${esc(row.name)}">${active?'Seleccionado':'Seleccionar'}</button></td></tr>`
  }).join('');
  return `<div class="fab-picker">
   ${search?`<label class="field fab-search"><span>${esc(search)}</span><input type="search" data-fab-search ${filterKey?`data-filter-key="${filterKey}"`:''} value="${esc(query)}"></label>`:''}
   <div class="tablewrap"><table aria-label="${esc(title)}"><thead><tr>${[...columns,'Selección'].map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
   <tbody>${rowMarkup}<tr data-fab-empty ${rows.some(matches)?'hidden':''}><td colspan="${columns.length+1}">${rows.length?'No hay coincidencias.':'No hay opciones disponibles.'}</td></tr></tbody></table></div>
  </div>`
 }
 function changeNote(versions,index){
  const version=versions[index],previous=versions[index-1];
  if(!previous)return '<small class="panel-note">Versión inicial</small>';
  function entries(v){
   if(v.components)return v.components.map(c=>[c.sku,`${c.sku}: ${fmt(c.qty)} ${c.unit}`]);
   if(v.processes)return v.processes.map((p,i)=>{
    const template=by(S.templates,p.template),version=template.versions.find(t=>t.n===p.version);
    const defaults=new Map(version.steps.map(s=>[s.key,s.enabled]));
    const active=stageGroups(version).flatMap((group,g)=>
     group.keys.flatMap((key,j)=>(p.overrides[key]??defaults.get(key))?[stageNumber(g,j,group.keys.length)]:[]));
    return [p.template,`${i+1}. ${template.name} v${p.version} · ${p.enabled?'activas: '+(active.join(', ')||'ninguna'):'omitido'}`]
   });
   return v.steps.map((s,i)=>[s.key,`${i+1}. ${s.name}`])
  }
  const before=new Map(entries(previous)),after=new Map(entries(version)),changes=[];
  for(const [key,value] of after){
   if(!before.has(key))changes.push('Se agregó '+value);
   else if(before.get(key)!==value)changes.push(before.get(key)+' → '+value)
  }
  for(const [key,value] of before)if(!after.has(key))changes.push('Se quitó '+value);
  return `<small class="panel-note">${changes.length?esc(changes.slice(0,2).join(' · '))+(changes.length>2?` y ${changes.length-2} más`:''):'Sin cambios visibles en la lista'}</small>`
 }
 function versionTable(title,versions,selected,action){
  return fabricationTable({title,columns:['Versión'],selected,action,rows:versions.map((v,i)=>({id:String(v.n),name:'v'+v.n,cells:['v'+v.n+changeNote(versions,i)]})).reverse()})
 }
 function templateVersionTable(template,selected){
  const versions=template.versions.filter(v=>!template.archived||v.n===selected);
  return versionTable('Versiones de '+template.name,versions,String(selected))
 }
 const pendingTemplateVersion=(template,process)=>{
  const latest=template.versions.at(-1);
  return !template.archived&&latest?.n>process.version?latest:null
 };
 function flowView(rev,canReview=false){return `<div class="flow">${rev.processes.map((pr,i)=>{
  const t=by(S.templates,pr.template),v=t.versions.find(v=>v.n===pr.version),update=pendingTemplateVersion(t,pr);
  return `<div class="process ${pr.enabled?'':'off'}"><div class="eyebrow">${String(i+1).padStart(2,'0')} · Plantilla v${pr.version}</div><h3>${esc(t.name)}</h3>${tag(pr.enabled?'Proceso activo':'Omitido',pr.enabled?'':'neutral')}${archivedLabel(t)}
  ${update?(canReview?btn('Revisar actualización a v'+update.n,'route.reviewTemplate',t.id,'small'):tag('v'+update.n+' disponible','warn')):''}
  ${stageGroups(v).map((group,index)=>`<div class="item"><strong>${index+1} · ${esc(group.name)}</strong>${group.keys.map((key,j)=>{
   const step=v.steps.find(s=>s.key===key),active=pr.enabled&&(pr.overrides[key]??step.enabled);
   return `<div>${group.keys.length>1?esc(stageNumber(index,j,group.keys.length))+' ':''}${step.name!==group.name?esc(step.name)+' ':''}${tag(active?'Incluida':'Omitida','neutral')}</div>`
 }).join('')}</div>`).join('')}</div>`}).join('')}</div>`}
 function fabricationScope(){
  const products=S.products.filter(p=>p.active);
  const p=by(products,fabrication.product)||products[0];
  const variants=p?.variants.filter(v=>v.active)??[];
  const sk=variants.some(v=>v.sku===fabrication.sku)?fabrication.sku:null;
  return {products,p,variants,sk,bomSku:sk||variants[0]?.sku}
 }
 function processLibrary(templates,template,relation=''){
  const list=template?fabricationTable({title:'Plantillas',columns:['Plantilla','Última versión'],selected:template.id,action:'fab.template',
   search:'Buscar plantilla por nombre',filterKey:'template',
   rows:templates.map(t=>({id:t.id,name:t.name,cells:[esc(t.name),t.versions.length?'v'+t.versions.at(-1).n:'Sin versiones']}))})
   +`<details class="fab-details"><summary>Versiones de ${esc(template.name)}</summary>${table(['Versión','Etapas','Conexiones'],[...template.versions].reverse().map(v=>[
    'v'+v.n+changeNote(template.versions,template.versions.indexOf(v)),stageGroups(v).map(group=>esc(group.name)+(group.keys.length>1?' ('+group.keys.length+' variantes)':'')).join(' → '),
    v.groups?'Automáticas':v.links.map(link=>link.map(key=>esc(v.steps.find(step=>step.key===key)?.name||key)).join(' → ')).join(' · ')||'Sin conexiones'
   ]))}</details>`:empty('No hay plantillas en la biblioteca','Usa + Plantilla para crear un proceso.');
  const actions=btn('+ Plantilla','template.add')+(template?btn('+ Nueva versión visual','template.version',template.id,'primary')+btn('Eliminar de la biblioteca','template.archive',template.id,'danger'):'');
  return panel('Biblioteca de procesos',list+relation,actions)
 }
 function manufacturing(){
  const {products,p,variants,sk,bomSku}=fabricationScope();
  const templates=libraryTemplates(),t=by(templates,fabrication.template)||templates[0];
  if(!p)return panel('Productos y variantes',empty('No hay productos activos','Crea un producto en Catálogo para configurar su ruta.'),btn('Abrir catálogo','nav','catalog'))+processLibrary(templates,t);
  const r=M.route(S,p.id,sk),current=r.record?.versions.at(-1);
  const rev=r.record?.versions.find(v=>String(v.n)===fabrication.routeVersion)||current;
  const b=S.boms.find(b=>b.sku===bomSku),bv=b?.versions.find(v=>String(v.n)===fabrication.bomVersion)||b?.versions.at(-1);
  const onRoute=current?.processes.find(process=>process.template===t?.id);
  const update=onRoute?pendingTemplateVersion(t,onRoute):null;
  const relation=t?.versions.length?`<div class="item row">
   <div><strong>${esc(p.name)} · ${esc(sk||'Ruta base')}</strong><br>
   <small>${onRoute?'La ruta seleccionada usa v'+onRoute.version+(update?'; v'+update.n+' disponible.':'.'):'Esta plantilla aún no forma parte de la ruta seleccionada.'}</small></div>
   ${btn(update?'Revisar actualización a v'+update.n:onRoute?'Ver en esta ruta':'Agregar a esta ruta','route.reviewTemplate',t.id,'small')}
  </div>`:'';
  const productTable=fabricationTable({title:'Productos',columns:['Producto','SKU activos'],selected:p.id,action:'fab.product',
   search:'Buscar producto por nombre o SKU',filterKey:'product',rows:products.map(product=>({
    id:product.id,name:product.name,search:[product.name,...product.variants.map(v=>v.sku)].join(' '),
    cells:[esc(product.name),String(product.variants.filter(v=>v.active).length)]
   }))});
  const scopeTable=fabricationTable({title:'Ruta base y variantes',columns:['Ámbito','SKU','Configuración'],selected:sk||'',action:'fab.sku',
   search:'Buscar variante por nombre o SKU',filterKey:'sku',
   rows:[{id:'',name:'Ruta base',cells:['Ruta base','—','Para los SKU sin ruta propia']},...variants.map(variant=>{
    const route=M.route(S,p.id,variant.sku);
    return {id:variant.sku,name:variant.name,search:variant.name+' '+variant.sku,cells:[esc(variant.name),esc(variant.sku),!route.record?'Sin ruta':route.inherited?'Hereda ruta base':'Ruta propia']}
   })]});
  return `<div class="route-bar"><div><small class="term-line">Ruta seleccionada ${terms.button('Ruta')}</small><strong>${esc(p.name)} · ${esc(sk?variants.find(v=>v.sku===sk).name:'Ruta base')}</strong>
   ${sk?`<small>SKU: ${esc(sk)} ${terms.button('SKU')}</small>`:''}</div><div class="actions">${sk&&p.type!=='raw_material'?btn('Tamaño y máquinas','setup.open',sk):''}${btn('Editar ruta en canvas','canvas.route','','primary')}</div></div>`
   +panel('Productos y variantes',`<div class="fab-scope"><div><h3>Productos</h3>${productTable}</div><div><h3>Ruta base y variantes</h3>${scopeTable}</div></div>`)
   +processLibrary(templates,t,relation)
   +panel('Ruta de producto',`<div class="item row"><strong>${esc(p.name)} · ${esc(sk||'Ruta base')}</strong><div>${tag(!r.record?'Sin ruta':r.inherited?'Hereda ruta base':sk?'Ruta propia':'Ruta base','neutral')} ${rev?' · Revisión '+rev.n:''}</div></div>`
    +(r.record?`<details class="fab-details" ${fabrication.routeVersion?'open':''}><summary>Historial de revisiones</summary>${versionTable('Revisiones de ruta',r.record.versions,String(rev.n),'fab.routeVersion')}</details>`:'')
    +(rev&&rev!==current?info('Estás consultando una revisión anterior. Los cambios se guardan a partir de la ruta vigente.'):'')
    +(rev?flowView(rev,rev===current):empty('Sin ruta','Agrega un proceso de la biblioteca y guarda la primera revisión.'))
    +`<div class="actions" style="margin-top:14px">${btn(sk?'Editar variante en lista':'Editar ruta en lista','route.edit')}</div>`)
   +panel('Receta BOM · '+esc(bomSku||'Sin SKU'),bv?`<details class="fab-details" ${fabrication.bomVersion?'open':''}><summary>Versiones de la receta · v${bv.n}</summary>${versionTable('Versiones de la receta',b.versions,String(bv.n),'fab.bomVersion')}</details>`+form(field('Cantidad a fabricar','bomQty','2','number',true,'min="0.000001" step="any"'))+`<div id="bomResult" style="margin-top:14px">${bomResult(bv,2)}</div>`:empty('Sin receta','Crea una versión sellada de materiales.'),btn('+ Versión BOM','bom.edit','','primary',!bomSku))
 }
function bomResult(v,n){return table(['Insumo','Por unidad','Requerido','Unidad'],v.components.map(c=>[esc(vname(c.sku)),fmt(c.qty),fmt(Math.round(n*c.qty*1e6)/1e6),esc(c.unit)]))}
 function adminCash(){
  const cs=cashCompanies(),canManage=owner();
  return panel('Caja por empresa',table(['Empresa','Estado','Fondo',...(canManage?['Acción']:[])],cs.map(c=>{
   const open=S.adminCash.find(record=>record.company===c.id&&record.open);
   return [esc(c.name),tag(open?'Abierta':'Sin caja abierta',open?'':'neutral'),money(open?.opening),...(canManage?[btn(open?'Declarar cierre':'Declarar apertura',open?'adminCash.close':'adminCash.open',c.id,'small primary')]:[])]
  }))+info('Los abonos de ventas se registran en la caja de la sede POS.'))
   +panel('Historial',table(['Empresa','Apertura','Fondo','Cierre','Importe declarado'],S.adminCash.filter(x=>cs.some(c=>c.id===x.company)).slice().reverse().map(x=>[esc(cname(x.company)),date(x.start),money(x.opening),date(x.end),money(x.closing)])))
 }
function companySettings(){return panel('Empresas',table(['Empresa','Modelo','Canales'],S.companies.map(c=>[esc(c.name),esc(c.kind),'Web · POS'])),btn('+ Empresa','company.add','','primary'))+panel('Sedes POS',table(['Sede','Empresa','Titular','Ubicación','Acciones'],S.sites.map(s=>[esc(s.name),esc(cname(s.company)),esc(by(S.owners,s.owner)?.name),esc(by(S.locations,s.loc)?.name),btn('Cambiar origen','site.scope',s.id,'small')])),btn('+ Sede','site.add','','primary'))+panel('Titulares',table(['Titular'],S.owners.map(o=>[esc(o.name)])),btn('+ Titular','owner.add','','primary'))+panel('Ubicaciones',table(['Ubicación'],S.locations.map(o=>[esc(o.name)])),btn('+ Ubicación','location.add','','primary'))}
 function accessText(key){
  return M.access(S,actor().grants).filter(spec=>spec.module===key).map(spec=>spec.summary).join(' ')
 }
 function delegatedView(){
  const variants=M.variants(S);
  switch(page){
   case 'catalog':return panel('Productos y presentaciones',table(['Producto','Variante','SKU','Estado'],variants.map(v=>[
    esc(v.product.name),esc(v.name),esc(v.sku),tag(v.product.active&&v.active?'Activo':'Inactivo')
   ])));
   case 'customers':return panel('Clientes registrados',table(['Cliente','Estado'],S.customers.map(c=>[esc(c.name),tag(c.active?'Activo':'Inactivo')])));
   case 'orders':return panel('Pedidos en preparación',table(['Pedido','Empresa','Canal','Líneas'],S.orders.filter(o=>!o.site&&can('orders:read',o.company)).map(o=>[
    esc(o.id),esc(cname(o.company)),channelName(o.channel),o.items.length
   ])));
   case 'inventory':return panel('Existencias por almacén',table(['SKU','Titular','Ubicación','Físico','Reservado','Disponible'],S.balances.map(k=>{
    const b=M.balance(S,k);
    return [esc(k.sku),esc(by(S.owners,k.owner).name),esc(by(S.locations,k.loc).name),fmt(b.physical),fmt(b.reserved),fmt(b.available)]
   })));
   case 'manufacturing':return panel('Rutas y materiales',table(['Producto','SKU','Ruta','Procesos activos','Insumos por unidad'],variants.map(v=>{
    const route=M.route(S,v.product.id,v.sku),recipe=S.boms.find(b=>b.sku===v.sku)?.versions.at(-1);
    return [esc(v.product.name),esc(v.sku),!route.record?'Sin ruta':route.inherited?'Base':'Propia',
     route.record?.versions.at(-1).processes.filter(p=>p.enabled).map(p=>esc(by(S.templates,p.template).name)).join(' → ')||'—',
     recipe?.components.map(c=>`${fmt(c.qty)} ${esc(c.unit)} · ${esc(c.sku)}`).join('<br>')||'Sin receta']
   })));
   case 'companies':return panel('Empresas y puntos de venta',table(['Empresa','Sede','Titular','Ubicación'],S.companies.flatMap(c=>{
    const sites=S.sites.filter(s=>s.company===c.id);
    return sites.length?sites.map(s=>[esc(c.name),esc(s.name),esc(by(S.owners,s.owner).name),esc(by(S.locations,s.loc).name)]):[[esc(c.name),'Sin sede','—','—']]
   })));
   case 'workshop':case 'home':case 'identity':case 'adminCash':case 'audit':return views[page]();
   default:return empty('Sin acceso','Esta consulta no está disponible para tu rol.')
  }
 }
 function scopeNames(spec,grants){
  if(!spec.scoped)return 'Global';
  const selected=grants.filter(g=>g.perm===spec.perm);
  return selected.some(g=>g.company==='*')?'Todas las empresas':selected.map(g=>cname(g.company)).join(', ')
 }
 function accessSummary(grants){
  const selected=M.access(S,grants);
  return `<h3>Vista previa · ${selected.length} de ${M.permissions.length} permisos</h3>
   ${selected.length?`<ul class="grant-summary">${selected.map(spec=>`<li><strong>${spec.title}</strong><span>${esc(scopeNames(spec,grants))}</span></li>`).join('')}</ul>`:'<p>Sin consultas de consola. Este rol puede usarse para una cuenta exclusivamente POS.</p>'}
   <small>${selected.some(x=>x.module==='workshop')?'Incluye operaciones de taller con movimientos de inventario.':'Solo lectura. No permite crear, modificar ni eliminar registros.'} El acceso POS se asigna por sede.</small>`
 }
 function roleEditor(action,id){
  const source=by(S.roles,id),editing=action==='role.update';
  const grants=source?.grants||[],members=editing?S.users.filter(u=>u.active&&u.roles.includes(id)):[];
  const presets={
   'Comercial':['catalog','customers','orders'],
   'Operaciones':['catalog','inventory','manufacturing'],
   'Finanzas':['orders','adminCash'],
   'Sin permisos':[]
  };
  const card=spec=>{
   const selected=grants.filter(g=>g.perm===spec.perm);
   const active=M.access(S,selected).length>0,global=selected.some(g=>g.company==='*');
   return `<section class="permission-card" data-permission="${spec.perm}">
    <label><input type="checkbox" data-access aria-label="${spec.title}" ${active?'checked':''}>
     <span><strong>${spec.title}</strong><small>${spec.summary}</small><small class="scope-text">${spec.scoped?'Por empresa':'Global · datos compartidos'}</small></span>
    </label>
    ${spec.scoped?`<fieldset ${active?'':'hidden'}><legend>Empresas para ${spec.title.toLowerCase()}</legend>
     <label><input type="checkbox" data-global ${global?'checked':''}>Todas, incluidas las futuras</label>
     ${S.companies.map(c=>`<label><input type="checkbox" data-company="${esc(c.id)}" ${selected.some(g=>g.company===c.id)?'checked':''} ${global?'disabled':''}>${esc(c.name)}</label>`).join('')}
    </fieldset>`:''}
   </section>`
  };
  const groups=[...new Set(M.permissions.map(p=>p.group))];
  const legacy=grants.some(g=>!M.access(S,[g]).length);
  modal(editing?'Editar rol':source?'Duplicar rol':'Crear rol',`<div class="role-builder">
   <div class="role-start">
    ${field('Nombre del rol','name',editing?source.name:source?'Copia de '+source.name:'','text',true,'placeholder="Ej. Consulta de almacén"')}
    <p class="muted">Empezar con un ejemplo sustituye la selección actual. Después puedes ajustarla.</p>
    <div class="actions">${Object.keys(presets).map(name=>`<button type="button" class="small" data-preset="${name}">${name}</button>`).join('')}</div>
   </div>
   <div class="role-options">
    <input type="search" aria-label="Buscar permisos" placeholder="Buscar por módulo o tarea" data-permission-search>
    ${groups.map(group=>`<section data-permission-group><h3>${group}</h3><div class="permission-grid">${M.permissions.filter(p=>p.group===group).map(card).join('')}</div></section>`).join('')}
    <p hidden data-no-permissions>Sin coincidencias. Prueba con otro término.</p>
   </div>
   <aside class="role-side">
    <div class="access-preview" aria-live="polite"></div>
    ${editing?`<p><b>${members.length} cuentas activas</b> con este rol. Los cambios se aplican al guardar.</p>${members.length?`<details><summary>Ver cuentas afectadas</summary>${members.map(u=>`<p>${esc(u.name)}</p>`).join('')}</details>`:''}`:'<p>Después de guardar, pulsa Asignar en la fila del rol o selecciónalo al crear una cuenta.</p>'}
    ${legacy?warn('Hay permisos anteriores sin efecto. Al guardar solo se conservarán los permisos seleccionados.'):''}
   </aside>
  </div>`,data=>{
   const {selected,missing}=selection();
   if(missing.length)throw Error('Selecciona al menos una empresa para: '+missing.join(', ')+'.');
   commit(editing?'role.update':'role.add',{id:editing?id:undefined,name:data.name,grants:selected},editing?'Rol actualizado para las cuentas asignadas.':'Rol creado. Pulsa Asignar en su fila para elegir una cuenta.')
  },editing?'Guardar cambios':'Crear rol');
  const builder=dialog.querySelector('.role-builder'),cards=[...builder.querySelectorAll('[data-permission]')];
  const search=builder.querySelector('[data-permission-search]');
  const jump=document.createElement('button');
  jump.type='button';jump.className='small preview-jump';
  dialog.querySelector('.modalfoot').prepend(jump);
  jump.addEventListener('click',()=>{
   const missing=cards.find(card=>card.querySelector('[data-access]').checked&&card.querySelector('fieldset')&&!card.querySelector('fieldset :checked'));
   if(missing){
    search.value='';filterPermissions();
    missing.querySelector('[data-global]').focus()
   }else builder.querySelector('.access-preview').scrollIntoView({block:'center'})
  });
  function selection(){
   const selected=[],missing=[];
   for(const tile of cards){
    if(!tile.querySelector('[data-access]').checked)continue;
    const perm=tile.dataset.permission,all=tile.querySelector('[data-global]');
    if(!all||all.checked)selected.push({perm,company:'*'});
    else{
     const companies=tile.querySelectorAll('[data-company]:checked');
     if(!companies.length)missing.push(tile.querySelector('strong').textContent);
     companies.forEach(c=>selected.push({perm,company:c.dataset.company}))
    }
   }
   return {selected,missing}
  }
  function refresh(){
   for(const tile of cards){
    const scope=tile.querySelector('fieldset');
    if(!scope)continue;
    scope.hidden=!tile.querySelector('[data-access]').checked;
    const all=scope.querySelector('[data-global]').checked;
    scope.querySelectorAll('[data-company]').forEach(c=>c.disabled=all)
   }
   const {selected,missing}=selection();
   builder.querySelector('.access-preview').innerHTML=accessSummary(selected)+(missing.length?warn('Falta elegir empresa: '+missing.join(', ')):'');
   jump.textContent=missing.length?'Elegir empresa':`Resumen (${M.access(S,selected).length})`;
   jump.classList.toggle('incomplete',!!missing.length);
   dialog.querySelector('[type=submit]').disabled=!!missing.length
  }
  function filterPermissions(){
   const query=searchText(search.value);
   cards.forEach(tile=>tile.hidden=!searchText(tile.textContent).includes(query));
   for(const group of builder.querySelectorAll('[data-permission-group]'))group.hidden=!group.querySelector('[data-permission]:not([hidden])');
   builder.querySelector('[data-no-permissions]').hidden=cards.some(tile=>!tile.hidden)
  }
  builder.addEventListener('change',refresh);
  search.addEventListener('input',filterPermissions);
  search.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault()});
  builder.addEventListener('click',e=>{
   const preset=e.target.closest('[data-preset]');
   if(!preset)return;
   for(const tile of cards){
    const spec=M.permissions.find(p=>p.perm===tile.dataset.permission);
    tile.querySelector('[data-access]').checked=presets[preset.dataset.preset].includes(spec.module);
    tile.querySelectorAll('fieldset input').forEach(c=>c.checked=false)
   }
   search.value='';filterPermissions();refresh()
  });
  refresh()
 }
 function assignRole(id){
  const role=by(S.roles,id);
  const candidates=S.users.filter(u=>u.active&&!u.owner&&!u.roles.includes(id));
  modal('Asignar rol · '+esc(role.name),
   (candidates.length?recordPicker('Cuenta','recipient',opts(candidates),''):info('No quedan cuentas activas sin este rol. Puedes crear una cuenta desde Usuarios.'))+
   `<p data-previous-role role="status"></p><div class="access-preview">${accessSummary(role.grants)}</div>`,data=>{
    if(!candidates.some(u=>u.id===data.recipient))throw Error('Selecciona una cuenta.');
    commit('user.role',{id:data.recipient,role:id},'Rol asignado. La cuenta verá sus permisos al ingresar.')
   },'Asignar rol');
  dialog.querySelector('[type=submit]').disabled=true
 }
 function accountEditor(action,id){
  const account=by(S.users,id),role=by(S.roles,account?.roles[0]);
  modal(account?'Cambiar rol · '+esc(account.name):'Nueva cuenta de evaluación',
   (account?'':form(field('Nombre','name')+field('Correo ficticio','email','','email')))+
   recordPicker('Rol','role',opts(S.roles),role?.id||'')+
   `<section class="access-preview" aria-live="polite">${role?accessSummary(role.grants):'Selecciona un rol para comprobar los permisos.'}</section>`,data=>{
    if(!data.role)throw Error('Selecciona un rol para esta cuenta.');
    commit(action,{...data,id})
   },account?'Asignar rol':'Crear cuenta')
 }
 function stagePermissions(id){
  const u=by(S.users,id),products=S.products.filter(p=>p.type!=='raw_material'&&p.variants.length);
  modal('Etapas · '+esc(u.name),`<p>Solo podrá trabajar en las etapas marcadas de cada producto. Revisa los permisos al actualizar la versión de una plantilla.</p>
   <div class="controls">${products.map(p=>{
    const keys=u.stageAccess?.[p.id]||[];
    return `<details class="inset" ${keys.length?'open':''} data-stage-product="${esc(p.id)}"><summary>${esc(p.name)} · ${keys.length} asignadas</summary>
     ${M.stageOptions(S,p.id).map(([key,label])=>`<label class="checkline"><input type="checkbox" value="${esc(key)}" ${keys.includes(key)?'checked':''}>${esc(label)}</label>`).join('')}</details>`
   }).join('')}</div>`,()=>{
    const changes=[...dialog.querySelectorAll('[data-stage-product]')].map(row=>({
     product:row.dataset.stageProduct,keys:[...row.querySelectorAll('input:checked')].map(c=>c.value)
    }));
    commit('stage.permissions',{user:id,changes})
   },'Guardar permisos')
 }
 function identity(){
  const manage=owner();
  const tabs=[...(can('users:read','*')?['users']:[]),...(can('roles:read','*')?['roles']:[]),...(manage?['assignments']:[])];
  if(!tabs.includes(identityTab))identityTab=tabs[0];
  const actions=manage?['Acciones']:[];
  const tabsMarkup=tabs.length>1?`<div class="tabs">${tabs.map(t=>btn(({users:'Usuarios',roles:'Roles',assignments:'Asignaciones POS'})[t],'identityTab',t,t===identityTab?'active':'')).join('')}</div>`:'';
  if(identityTab==='users'){
   return tabsMarkup+panel('Cuentas',table(['Nombre','Correo demo','Roles','Estado',...actions],S.users.map(user=>{
    const role=user.owner?'Propietario global':user.roles.map(id=>esc(by(S.roles,id)?.name)).join(', ');
    const controls=!user.owner&&user.active?(manage&&M.permit(M.actor(S,{user:user.id}),'job:pass')?btn('Etapas','stage.permissions',user.id,'small')+' ':'')+btn('Cambiar rol','user.role',user.id,'small')+' '+btn('Dar de baja','user.disable',user.id,'small danger'):'—';
    return [esc(user.name),esc(user.email),role,tag(user.active?'Activa':'Inactiva',user.active?'':'neutral'),...(manage?[controls]:[])]
   })),manage?btn('+ Cuenta','user.add','','primary'):'')
  }
  if(identityTab==='roles'){
   const steps=manage?`<div class="role-steps">
    <div><b>1 · Crear el rol</b><small>Elige consultas o acciones de producción.</small></div>
    <div><b>2 · Definir el alcance</b><small>Limita caja y pedidos por empresa. Las demás consultas son globales.</small></div>
    <div><b>3 · Asignar a una cuenta</b><small>Pulsa Asignar en la fila del rol. Para vender, usa Asignaciones POS.</small></div>
   </div>`:'';
   return tabsMarkup+steps+panel('Roles delegados',table(['Rol','Permisos y alcance',...actions],S.roles.map(role=>{
    const selected=M.access(S,role.grants);
    const count=S.users.filter(u=>u.active&&u.roles.includes(role.id)).length;
    return [
     `<b>${esc(role.name)}</b>${manage?`<small class="panel-note">${count} ${count===1?'cuenta activa':'cuentas activas'}</small>`:''}`,
     selected.map(spec=>`<div class="grant-row">${spec.title} <small>· ${esc(scopeNames(spec,role.grants))}</small></div>`).join('')||'Sin permisos de consola',
     ...(manage?[`<div class="actions">${btn('Asignar','role.assign',role.id,'small')}${btn('Editar','role.update',role.id,'small')}${btn('Duplicar','role.copy',role.id,'small')}</div>`]:[])
    ]
   })),manage?btn('+ Crear rol','role.add','','primary'):'')
  }
  return tabsMarkup+panel('Asignaciones de acceso POS',table(['Usuario','Sede','Perfil','Acciones'],S.assignments.map(a=>[esc(by(S.users,a.user)?.name),esc(by(S.sites,a.site)?.name),a.profile==='cajero'?'Cajero':'Supervisor',btn('Revocar','assignment.revoke',a.user+'|'+a.site,'small danger')])),btn('+ Asignar sede','assignment.set','','primary'))
   +info('Cajero y supervisor operan pedidos y caja de su propia sede. La consola administrativa usa un perfil independiente.')
 }
function audit(){
 const actions={
  'size.save':['Tamaño de producto actualizado'],'machine.save':['Configuración de máquina guardada'],'stage.assign':['Máquina de etapa actualizada'],
  'variant.image':['Imagen de variante actualizada'],'variant.layout':['Plancha actualizada'],
  'job.start':['Producción iniciada'],
  'job.pass':['Etapa aprobada'],'job.issue':['Caso de producción abierto'],'job.resolve':['Caso de producción resuelto'],
  'pos.confirm':['Pedido confirmado','Se asignaron reservas de stock o cupos de producción.'],
  'flow.save':['Cola de ventas configurada'],'queue.add':['Plancha programada'],'queue.update':['Cupos ajustados'],
  'queue.remove':['Plancha vacía retirada'],'queue.start':['Producción de ventas iniciada'],
  'job.verify':['Máquina e insumos verificados','Consumo registrado en Kardex.'],'job.check':['Avance de etapa guardado'],
  'stage.permissions':['Permisos de etapa actualizados'],'job.assign':['Responsable de etapa asignado'],
  'design.submit':['Diseño presentado'],'design.return':['Ajustes de diseño solicitados'],'design.approve':['Aprobación de cliente registrada'],
  'pos.pay':['Abono registrado','Se redujo el saldo por cobrar.'],
  'pos.deliver':['Pedido entregado','Se descontó el stock físico y se consumió la reserva.'],
  'stock.move':['Movimiento de inventario','Se actualizó el saldo físico en el Kardex.'],
  'stock.reserve':['Reserva creada','Disminuyó la cantidad disponible.'],
  'stock.release':['Reserva liberada','Las unidades volvieron a estar disponibles.'],
  'template.version':['Nueva versión de plantilla','Las rutas existentes conservan su versión.'],
  'template.archive':['Plantilla retirada','El historial permanece disponible.'],
  'route.version':['Ruta guardada','Se creó una revisión con los procesos y etapas elegidos.'],
  'bom.version':['Receta guardada','Se actualizaron los materiales por unidad.'],
  'assignment.set':['Acceso a sede asignado'],'assignment.revoke':['Acceso a sede revocado'],
  'site.scope':['Origen de inventario actualizado'],'user.role':['Rol de usuario actualizado'],
  'publication.set':['Publicación actualizada'],'draft.create':['Borrador creado','Sin reservas ni cobros.']
 };
 const subject={company:'Empresa',owner:'Titular',location:'Ubicación',site:'Sede',role:'Rol',user:'Cuenta',definition:'Definición',product:'Producto',variant:'Variante',image:'Imagen',price:'Precio',customer:'Cliente',template:'Plantilla',draft:'Borrador',posCash:'Caja POS',adminCash:'Caja administrativa'};
 const verb={add:'Alta',edit:'Edición',update:'Actualización',disable:'Baja',remove:'Retiro',open:'Apertura',close:'Cierre'};
 const rows=S.audit.slice().reverse().map(e=>{
  const [entity,operation]=e.action.split('.');
  const [title,note]=actions[e.action]??[subject[entity]&&verb[operation]?`${subject[entity]} · ${verb[operation]}`:e.action];
  return [`<b>${esc(title)}</b>${note?`<small class="panel-note">${note}</small>`:''}`,date(e.date),esc(by(S.users,e.actor)?.name||e.actor),esc(by(S.sites,e.site)?.name||'Consola')]
 });
 return panel('Actividad local de la demo',table(['Cambio','Fecha','Responsable','Sede'],rows))
}
function eligiblePOS(){let a=site();return M.variants(S).filter(v=>v.active&&v.product.active&&M.offer(S,v.sku,a.company,'pos')?.published)}
function posSale(){let a=site(),c=M.openCash(S,a.id),vs=eligiblePOS().filter(v=>searchText(v.product.name+' '+v.sku+' '+v.name).includes(searchText(filter)));let total=cart.reduce((n,i)=>{try{return n+M.amount(i.qty,M.price(S,i.sku,a.company,'pos'))}catch{return n}},0);return `<div class="stepper"><div class="on">1 · Preparar pedido</div><div class="${quotation?'on':''}">2 · Revisar cotización</div><div class="${quotation?'on':''}">3 · Confirmar venta</div></div>`+(!c?warn('Caja cerrada. Puedes preparar y cotizar, pero debes abrir caja antes de confirmar. '+link('Abrir caja','nav','posCash')):'')+`<div class="posgrid">${panel('Catálogo de la sede',`<input id="filter" aria-label="Buscar SKU" placeholder="Buscar producto o SKU" value="${esc(filter)}" style="width:100%;margin-bottom:14px"><div class="grid">${vs.map(v=>{let b=M.balance(S,{owner:a.owner,loc:a.loc,sku:v.sku}),o=M.offer(S,v.sku,a.company,'pos'),ps=M.currentPrices(o),produce=!!v.product.flow,eligible=v.product.type==='sellable'&&(produce||!S.boms.some(b=>b.sku===v.sku));return `<div class="producttile"><div class="row"><span class="productglyph">${icon('catalog')}</span>${produce?tag('Por cupos','neutral'):tag(fmt(b.available)+' disp.',b.available?'':'warn')}</div><h3>${esc(v.product.name)}</h3><small>${esc(v.name)} · ${esc(v.sku)}</small><div class="price">${ps.length===1?money(ps[0].amount):'Sin precio'}</div>${eligible?'':tag('No apto para stock','warn')}${btn('+ Agregar','cart.add',v.sku,'small',!!quotation)}</div>`}).join('')||empty('Sin resultados','Busca por otro nombre o SKU.')}</div>`)}${panel(draftId?'Pedido '+esc(draftId):'Pedido nuevo',cart.length?`<div>${cart.map(i=>`<div class="cartline"><div><b>${esc(M.variant(S,i.sku).product.name)}</b><br><small>${esc(i.sku)}</small>${M.variant(S,i.sku).product.flow?`<div>${btn(i.designs?i.designs+' sin diseño':'Cliente entrega arte','cart.design',i.sku,'small',!!quotation)}</div>`:''}</div><input type="number" min="0.000001" step="any" aria-label="Cantidad ${esc(i.sku)}" data-cartqty="${esc(i.sku)}" value="${i.qty}" ${quotation?'readonly':''}><span data-lineprice="${esc(i.sku)}">${(()=>{try{return money(M.amount(i.qty,M.price(S,i.sku,a.company,'pos')))}catch{return '—'}})()}</span>${btn('×','cart.remove',i.sku,'small',!!quotation)}</div>`).join('')}</div><div class="row item"><h3>Total ${quotation?'cotizado':'estimado'}</h3><div class="price" id="cartTotal">${money(quotation?quotation.total:total)}</div></div>${quotation?`<div class="notice info">Cotización revisada. ${quotation.items.some(i=>i.produce)?'Los cupos se enviarán al taller. Los artículos de stock se reservarán.':'Confirmar vuelve a comprobar precio y stock; reserva las líneas juntas.'}</div><div class="actions">${btn(quotation.items.some(i=>i.produce)?'Confirmar venta':'Confirmar y reservar','pos.confirm','','primary',!c)}${btn('Editar pedido','quote.edit')}</div>`:`<div class="actions">${btn('Guardar borrador','pos.save')}${btn('Cotizar','pos.quote','','primary')}</div>`}`:empty('Tu pedido está vacío','Agrega productos desde el catálogo.'))}</div>`}
function awaitingProduction(o){
 return o.items.some(i=>i.produce&&i.reservations.reduce((n,id)=>n+by(S.reservations,id).qty,0)<i.qty)
}
function orderProgress(o){
 const rows=o.items.flatMap(i=>(i.lines||[]).map(part=>{
  const line=by(S.queues,part.id),job=S.jobs.find(j=>j.line===part.id),step=job?.steps[job.index];
  const pending=S.designs.filter(t=>t.order===o.id&&t.sku===i.sku&&t.line===part.id&&t.status!=='done');
  const progress=pending.length?`${pending.length} en diseño o aprobación`:line?`${line.slots.length}/${line.target} · ${line.ready?'Plancha llena':'En cola'}`:
   `${job?.id} · ${step?step.process+' / '+step.name: 'Terminado'}`;
  return [esc(i.sku),esc(part.id),fmt(part.qty),esc(progress)]
 }));
 return rows.length?'<h3>Producción del pedido</h3>'+table(['Variante','Plancha','Cupos','Avance'],rows):''
}
function posOrderRows(xs){return table(['Pedido','Estado','Total','Saldo','Acciones'],xs.map(o=>[esc(o.id),awaitingProduction(o)?tag('En producción','neutral'):status(o),money(o.total),o.status==='draft'?'—':money(balance(o)),btn(o.status==='draft'?'Retomar':'Ver pedido','posOrder',o.id,'small')]))}
function posOrders(){let a=site(),xs=S.orders.filter(o=>o.site===a.id);return panel('Borradores',posOrderRows(xs.filter(o=>o.status==='draft')),btn('+ Nueva venta','newSale','','primary'))+panel('Confirmados',posOrderRows(xs.filter(o=>o.status==='confirmed').slice().reverse()))}
function posCash(){let a=site(),c=M.openCash(S,a.id);return grid(metric('Estado de caja',c?'Abierta':'Cerrada','Sede '+a.name,'posCash')+metric('Fondo',money(c?.opening),'Declarado al abrir','adminCash')+metric('Abonos del turno',money(c?.income),'Efectivo ficticio','orders'))+panel(c?'Cierre de caja':'Apertura de caja',c?`<div class="row"><div><small>Efectivo esperado</small><div class="metric">${money(c.opening+c.income)}</div></div>${btn('Declarar cierre','posCash.close','','primary')}</div>`:`<p>Declara el fondo de inicio de turno.</p>${btn('Abrir caja','posCash.open','','primary')}`)+panel('Historial de la sede',table(['Sesión','Fondo','Abonos','Esperado','Declarado','Diferencia'],S.posCash.filter(c=>c.site===a.id).slice().reverse().map(c=>[esc(c.id)+'<br><small>'+date(c.start)+'</small>',money(c.opening),money(c.income),money(c.opening+c.income),money(c.closing),money(c.difference)])))}
const views={workshop,home:dashboard,catalog,customers,orders,inventory,manufacturing,adminCash,companies:companySettings,identity,audit,sale:posSale,posOrders,posCash};const desc={home:'Visibilidad y acciones según tu contexto de trabajo.',catalog:'Productos compartidos, variantes y ofertas independientes.',customers:'Directorio global de clientes.',orders:'Preparación comercial sin afectar existencias ni caja.',inventory:'Control físico, reservas y movimientos por origen.',manufacturing:'Configura las rutas y recetas para el taller.',workshop:'Consulta el avance por cupo y valida cada etapa del lote.',adminCash:'Aperturas y cierres declarativos por empresa.',companies:'Estructura organizativa y origen del stock.',identity:'Acceso efectivo y asignaciones independientes por sede.',audit:'Trazabilidad de cambios de la simulación.',sale:'Vende desde stock o asigna cupos de producción.',posOrders:'Retoma pedidos y gestiona pagos y entregas de esta sede.',posCash:'Control del efectivo de tu sede.'};
 labels.settings='Configuración del taller';
 icons.settings='M4 6h4m4 0h8M4 18h9m4 0h3M4 12h12m4 0h0M8 4h4v4H8zM13 16h4v4h-4zM16 10h4v4h-4z';
 views.settings=settings;
 desc.settings='Define el tamaño del producto, asigna máquinas y comprueba el consumo por variante.';
 function render(){
  terms.close();
  if(!session){renderLogin();return}
  let a;
  try{a=actor()}catch{endSession();renderLogin();return}
  const modules=allowed(),persona=profileName(a),operator=modules.includes('workshop')&&!a.owner;
  if(!modules.includes(page))page='home';
  const posPages=a.profile==='supervisor'?['home','posCash','posOrders','sale']:['home','sale','posOrders','posCash'];
  const groups=a.site?[['Operación de la sede',posPages]]:[['Espacio de trabajo',['home']],['Ventas y catálogo',['catalog','customers','orders']],['Inventario y fabricación',['inventory','manufacturing','settings','workshop']],['Finanzas',['adminCash']],['Administración',['companies','identity','audit']]];
  const nav=groups.map(([group,pages])=>{
   const items=pages.filter(key=>modules.includes(key));
   if(!items.length)return '';
   return `<div class="group">${group}</div>${items.map(key=>`<button class="nav ${page===key?'active':''}" data-action="nav" data-id="${key}" ${page===key?'aria-current="page"':''}>${icon(key)}${key==='home'?'Inicio':labels[key]}</button>`).join('')}`
  }).join('');
  const subtitle=page==='home'?a.site?'Revisa tu turno, retoma pedidos o prepara una venta.':a.owner?'Accede a las tareas de las dos empresas desde un solo lugar.':'Estas son las tareas disponibles para tu perfil.':!a.owner&&!a.site?accessText(page):desc[page];
  const scope=a.site?`<span class="scope">${M.openCash(S,a.site.id)?'Caja abierta':'Caja cerrada'}</span>`:operator&&page==='workshop'?'<span class="scope">Taller</span>':!a.owner?'<span class="scope">Solo lectura</span>':['inventory','catalog','manufacturing'].includes(page)?'<span class="scope">Recurso compartido</span>':'';
  root.innerHTML=`<div class="app">
   <aside class="sidebar ${menuOpen?'show':''}" aria-label="Menú principal">
    <div class="brand"><span class="mark" aria-hidden="true">PW</span><div><div class="word">PerfectWork</div><div class="subbrand">Supercupos</div></div>${menuOpen?'<button type="button" class="mobile small" data-action="menu" aria-label="Cerrar menú">×</button>':''}</div>
    <nav id="workspace-nav" aria-label="Módulos de tu perfil">${nav}</nav>
    <div class="sidebarfoot"><b>${esc(persona)}</b><div class="muted">${a.site?esc(a.site.name):'Consola administrativa'}</div><div class="actions session-actions">${btn('Salir del perfil','logout','','small')}</div></div>
   </aside>
   <main class="main">
    <header class="top">
     <div class="context"><button type="button" class="mobile small" data-action="menu" aria-label="Abrir menú" aria-controls="workspace-nav" aria-expanded="${menuOpen}">${icon('menu')}</button>
      ${a.owner?`<label class="left"><span class="muted">Empresa</span><select id="context" aria-label="Empresa activa">${options([['*','Administración global'],...opts(S.companies)],context)}</select></label>`:`<div><b>${a.site?esc(a.site.name):esc(persona)}</b><div class="muted">${a.site?esc(cname(a.site.company)):operator?'Producción':'Solo lectura'}</div></div>`}
     </div>
     <div class="left"><div class="usertext right"><b>${esc(displayName(a.u))}</b><div class="muted">${esc(persona)}</div></div>${btn('Cambiar perfil','login','','small')}</div>
    </header>
    <div class="work">
     <div class="demo-strip"><span>Demo · Datos ficticios</span><div class="actions"><button type="button" class="small" data-notes>Ocultar descripciones</button>${btn('Guía rápida','help','','small')}${a.owner?btn('Reiniciar demo','reset','','small'):''}</div></div>
     ${page==='catalog'&&detail?productHeader(by(S.products,detail)):`<div class="pagehead"><div><div class="eyebrow">${a.site?'Punto de venta / '+esc(cname(a.site.company)):a.owner?(context==='*'?'Administración global':esc(cname(context))):operator?'Consola de producción':'Consola de consulta'}</div><h1>${labels[page]}</h1><p class="muted panel-note">${subtitle}</p></div>${scope}</div>`}
     ${notice?`<div role="status" class="notice ${notice.error?'error':'info'}">${esc(notice.text)} <button type="button" data-action="dismiss" class="small" aria-label="Cerrar aviso">×</button></div>`:''}
     ${a.owner||a.site?views[page]():delegatedView()}<footer class="foot">PerfectWork · Supercupos · Cambios guardados en este navegador.</footer>
    </div>
   </main></div>`;
  setupWorkspace();
  prepareLists(root);
  displayNotes();
  if(guideStep!==null)showGuide(root,guideStep)
 }
function linesEditor(items=[]){return `<div id="lines" class="stack">${(items.length?items:[{sku:M.variants(S)[0].sku,qty:1}]).map(i=>lineEditor(i)).join('')}</div><div style="margin-top:10px">${btn('+ Línea','modal.line')}</div>`}
function lineEditor(i={sku:M.variants(S)[0].sku,qty:1}){return `<div class="inset lineEdit"><div class="row">${recordPicker('SKU','lineSku',vopts(),i.sku)}${field('Cantidad','lineQty',i.qty,'number',true,'min="0.000001" step="any"')}${btn('Quitar','modal.remove','','small danger')}</div></div>`}
function readLines(){return [...dialog.querySelectorAll('.lineEdit')].map(e=>({sku:e.querySelector('[name=lineSku]').value,qty:e.querySelector('[name=lineQty]').value}))}
function saveDraft(){let items=cart.map(i=>({...i}));if(draftId){let old=by(S.orders,draftId);commit('draft.edit',{id:draftId,items,expected:old.items},'Borrador actualizado.')}else draftId=commit('draft.create',{items},'Borrador guardado. No se ha reservado inventario.');}
 function profileName(a){
  if(a.site)return a.profile==='cajero'?'Cajero POS':'Supervisor POS';
  if(a.owner)return 'Propietario global';
  return a.u.roles.map(id=>by(S.roles,id)?.name).filter(Boolean).join(' · ')||'Consulta delegada'
 }
 const displayName=user=>user.name.split(' · ')[0];
 function startSession(user,siteId){
  const next={user,site:siteId||null};
  M.actor(S,next);
  session=next;
  pane='';guideStep=null;folded.clear();
  try{sessionStorage.setItem(sessionKey,JSON.stringify(next))}catch{}
  if(location.protocol.startsWith('http')&&(location.pathname==='/'||['/login','/pos'].includes(location.pathname)))history.replaceState(null,'','/app');
  context='*';page='home';detail=null;filter='';notice=null;menuOpen=false;cart=[];draftId=null;quotation=null;identityTab='users'
 }
 function endSession(){
  session=null;
  guideStep=null;
  try{sessionStorage.removeItem(sessionKey)}catch{}
 }
 function loginSites(user,mode){
  const assigned=mode==='console'?[]:S.sites.filter(site=>site.active&&S.assignments.some(a=>a.user===user&&a.site===site.id));
  return [...(mode==='pos'?[]:[['','Consola administrativa']]),...opts(assigned)]
 }
 function loginProfiles(mode){
  const users=S.users.filter(user=>user.active);
  const consoleProfiles=mode==='pos'?[]:users.flatMap(user=>{
   const choice={user:user.id,site:null};
   return M.visible(S,choice).length>1?[choice]:[]
  });
  const posProfiles=mode==='console'?[]:S.assignments.flatMap(assignment=>{
   const site=by(S.sites,assignment.site);
   return site?.active&&by(users,assignment.user)?[{user:assignment.user,site:site.id}]:[]
  });
  return [...consoleProfiles,...posProfiles]
 }
 function loginContent(mode,current){
  const profiles=loginProfiles(mode);
  const selected=current||profiles[0];
  if(!selected)return empty('No hay perfiles disponibles','Elige otro tipo de acceso para continuar.');
  const users=S.users.filter(user=>user.active&&loginSites(user.id,mode).length);
  return `<div class="profile-picker" data-profile-picker="${mode}">
   <div class="profile-grid">${profiles.map(choice=>{
    const a=M.actor(S,choice),active=selected.user===choice.user&&selected.site===choice.site;
    return `<button type="button" class="profile-card" data-login-preset data-user="${esc(choice.user)}" data-site="${esc(choice.site||'')}" aria-pressed="${active}">
     <span class="profile-icon">${icon(a.site?'sale':a.owner?'home':'identity')}</span>
     <span><strong>${esc(profileName(a))}</strong><small>${esc(displayName(a.u))}${a.site?' · '+esc(a.site.name):''}</small></span>
     <span class="profile-check" aria-hidden="true">✓</span>
    </button>`
   }).join('')}</div>
   <div class="profile-fields">${form(sel('Cuenta de demo','loginUser',users.map(user=>[user.id,displayName(user)]),selected.user)+sel('Espacio seleccionado','loginSite',loginSites(selected.user,mode),selected.site||''))}
   <p class="muted" data-login-scope role="status">${esc(loginScope(selected))}</p></div>
  </div>`
 }
 function loginScope(choice){
  const a=M.actor(S,choice);
  if(a.site)return `${profileName(a)} · ${cname(a.site.company)}. Venta, pedidos y caja de esta sede.`;
  const modules=M.visible(S,choice).filter(key=>key!=='home');
  if(a.owner)return 'Propietario global · Acceso a todos los módulos de la consola.';
  return modules.length?(modules.includes('workshop')?'Acceso operativo: ':'Solo consulta: ')+modules.map(key=>labels[key]).join(' y ')+'.':'Esta cuenta no tiene módulos de consola asignados.'
 }
 function updateLogin(picker,preset,userChanged=false){
  const user=picker.querySelector('[name=loginUser]'),site=picker.querySelector('[name=loginSite]');
  const mode=picker.dataset.profilePicker;
  if(preset)user.value=preset.dataset.user;
  if(preset||userChanged)site.innerHTML=options(loginSites(user.value,mode),preset?.dataset.site||'');
  const choice={user:user.value,site:site.value||null};
  for(const card of picker.querySelectorAll('[data-login-preset]')){
   card.setAttribute('aria-pressed',String(card.dataset.user===choice.user&&card.dataset.site===(choice.site||'')))
  }
  picker.querySelector('[data-login-scope]').textContent=loginScope(choice)
 }
 function renderLogin(){
  const hasProfiles=loginProfiles(entryMode).length>0;
  const entryLinks=location.protocol.startsWith('http')?`<nav class="login-links" aria-label="Tipo de acceso">
   <a href="/login" ${entryMode==='console'?'aria-current="page"':''}>Consola administrativa</a>
   <a href="/pos" ${entryMode==='pos'?'aria-current="page"':''}>Punto de venta</a>
   ${entryMode==='all'?'':'<a href="/app">Todos los perfiles</a>'}</nav>`:'';
  root.innerHTML=`<main class="login-shell"><section class="login-panel" aria-labelledby="login-title">
   <div class="login-brand"><span class="mark" aria-hidden="true">PW</span><div><strong>PerfectWork</strong><small>Supercupos</small></div><span class="scope">Demo</span><button type="button" class="small" data-guide-start aria-expanded="false">Guía rápida</button></div>
   <div class="eyebrow">${entryMode==='pos'?'Punto de venta':entryMode==='console'?'Consola administrativa':'Entorno de demostración'}</div>
   <h1 id="login-title">Elige tu perfil de demo</h1>
   <p class="muted">Selecciona un perfil para completar la cuenta y el espacio. Puedes ingresar sin contraseña.</p>
   ${entryLinks}<form id="loginForm">${loginContent(entryMode,null)}<p data-login-error role="alert" class="login-error"></p>
   ${hasProfiles?'<button type="submit" class="primary">Ingresar a la demo</button>':''}</form>
  </section></main>`
 }
 function login(){
  modal('Cambiar perfil de demo','<p class="muted">Selecciona un perfil para completar la cuenta y el espacio. No necesitas contraseña.</p>'+loginContent('all',session),d=>startSession(d.loginUser,d.loginSite),'Ingresar a la demo')
 }
function priceHistory(id){let [company,ch]=id.split('|'),o=M.offer(S,sku,company,ch);modal('Precios · '+esc(cname(company))+' / '+channelName(ch),`<p><b>${esc(vname(sku))}</b> · ${esc(sku)}</p>`+table(['Monto','Desde','Hasta'],(o?.prices||[]).map(p=>[money(p.amount),date(p.from),date(p.to)]))+`<div class="divider"></div><h3>Registrar una nueva vigencia</h3>${form(field('Precio COP','amount','','number',true,'min="0" step="0.01"')+field('Válido desde (opcional)','from','','datetime-local',false)+field('Válido hasta (opcional)','to','','datetime-local',false))}${warn('El alta conserva el historial. Una vigencia que se solapa con otra bloqueará la cotización.')}`,d=>commit('price.add',{sku,company,channel:ch,...d}),'Registrar precio')}
 function stageGroups(version){
  return version.groups??version.steps.map(step=>({name:step.name,keys:[step.key]}))
 }
 function stageNumber(group,index,count){
  return count===1?String(group+1):`${group+1}.${String(index+1).padStart(2,'0')}`
 }
 function stageGraph(version,{overrides={},enabled=true,editable=false}={}){
  const groups=stageGroups(version),byKey=new Map(version.steps.map(step=>[step.key,step]));
  const points=new Map(),column=220,cardWidth=164,row=58;
  const width=Math.max(1,groups.length)*column;
  const height=64+Math.max(1,...groups.map(group=>group.keys.length))*row;
  const markup=groups.map((group,index)=>`<section class="stage-column">
   <h4 title="${esc(group.name)}">Etapa ${index+1} · ${esc(group.name)}</h4>
   ${group.keys.map((key,i)=>{
    const step=byKey.get(key),active=enabled&&(overrides[key]??step.enabled);
    const number=stageNumber(index,i,group.keys.length),caption=`${number} · ${step.name}`;
    points.set(key,{x:index*column+10,y:70+i*row});
    return `<div class="stage-branch ${active?'':'stage-off'}"><span title="${esc(caption)}"><b>${esc(number)}</b> · ${esc(step.name)}</span>${editable?`<label class="stage-switch"><input type="checkbox" role="switch" data-override="${esc(key)}" aria-label="${esc(caption)}" ${(overrides[key]??step.enabled)?'checked':''} ${enabled?'':'disabled'}><span></span></label>`:''}</div>`
   }).join('')}
   ${editable&&group.keys.length>1?`<div class="stage-bulk" data-group="${index}">
    <button type="button" class="small" data-all="on" aria-label="Activar todas en etapa ${index+1}" ${enabled?'':'disabled'}>Todas</button>
    <button type="button" class="small" data-all="off" aria-label="Omitir todas en etapa ${index+1}" ${enabled?'':'disabled'}>Ninguna</button>
   </div>`:''}</section>`).join('');
  const links=M.stageLinks(version,overrides,enabled).map(([from,to])=>{
   const a=points.get(from),b=points.get(to),x=a.x+cardWidth,y=a.y;
   const d=from===to?`M${x} ${y-8} C${x+35} ${y-35} ${x+35} ${y+35} ${x} ${y+8}`:`M${x} ${y} C${x+28} ${y}, ${b.x-28} ${b.y}, ${b.x} ${b.y}`;
   return `<path data-stage-link d="${d}" marker-end="url(#stageArrow)"/>`
  }).join('');
  return `<div class="stage-graph" style="width:${width}px;min-height:${height}px">
   <svg width="${width}" height="${height}" aria-hidden="true"><defs><marker id="stageArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>${links}</svg>${markup}</div>`
 }
 function stageTemplateEditor(id){
  const template=by(libraryTemplates(),id);
  if(!template)throw Error('La plantilla no está disponible en la biblioteca.');
  const old=template.versions.at(-1);
  const byKey=new Map(old?.steps.map(step=>[step.key,step]));
  const used=new Set(template.versions.flatMap(version=>version.steps.map(step=>step.key)));
  let sequence=0;
  const newStep=()=>{
   let key;
   do{key=`etapa_${++sequence}`}while(used.has(key));
   used.add(key);
   return {key,enabled:true,customName:''}
  };
  const groups=old?stageGroups(old).map(group=>({
   name:group.name,controls:byKey.get(group.keys[0]).controls?.join('\n'),count:group.keys.length,steps:group.keys.map(key=>{
    const step=byKey.get(key);
    return {...step,customName:step.name===group.name?'':step.name}
   })
  })):[{name:'Inicio',count:1,steps:[newStep()]}];
  function draftVersion(){
   const steps=groups.flatMap(group=>group.steps.slice(0,group.count).map(step=>({
    key:step.key,name:(group.count>1?step.customName.trim():'')||group.name.trim(),enabled:step.enabled,
    controls:(group.controls||'').split('\n').map(x=>x.trim()).filter(Boolean)
   })));
   return {id,steps,groups:groups.map(group=>({name:group.name,keys:group.steps.slice(0,group.count).map(step=>step.key)}))}
  }
  modal('Nueva versión visual · '+esc(template.name),`
   <p>Escribe el nombre y elige cuántas variantes tendrá cada etapa. Las variantes se numeran solas y se conectan con la etapa siguiente.</p>
   ${old&&!old.groups?info('Esta nueva versión usará conexiones automáticas según el orden mostrado. La versión anterior y sus conexiones se conservan.') : ''}
   <div id="stageGroupRows" class="stack"></div>
   <button type="button" data-stage-add>＋ Agregar etapa</button>
   <h3>Vista previa de las conexiones</h3>
   <div id="stageTemplateGraph" class="stage-scroll" tabindex="0" aria-label="Vista previa de las etapas"></div>
   <p class="muted">En la ruta de cada SKU puedes activar solo las variantes que necesita.</p>`,()=>commit('template.version',draftVersion()),'Guardar versión');
  dialog.classList.add('cv-dialog');
  const controller=new AbortController(),signal=controller.signal;
  dialog.addEventListener('close',()=>{controller.abort();dialog.classList.remove('cv-dialog')},{once:true});
  const rows=dialog.querySelector('#stageGroupRows'),preview=dialog.querySelector('#stageTemplateGraph');
  function paint(){
   const draft=draftVersion();
   for(const step of draft.steps)if(!step.name)step.name='Sin nombre';
   preview.innerHTML=groups.length?stageGraph(draft):'<p class="muted">Agrega una etapa para ver la ruta.</p>';
   dialog.querySelector('[type=submit]').disabled=!groups.length
  }
  function optionalNames(group,index){
   if(group.count===1)return '';
   return group.steps.slice(0,group.count).map((step,i)=>field(
    `Nombre de ${stageNumber(index,i,group.count)}`,'branchName',step.customName,'text',false,`data-branch-index="${i}" placeholder="Usar nombre de la etapa"`
   )).join('')
  }
  function renderRows(){
   rows.innerHTML=groups.map((group,index)=>`<section class="stage-group-row inset" data-stage-group="${index}">
    <h3>Etapa ${index+1}</h3>
    ${form(field('Nombre de la etapa','stageName',group.name)+field('Cantidad de variantes','stageCount',group.count,'number',true,'min="1" max="100" step="1"'))}
    <details ${group.count===1?'hidden':''}><summary>Nombres de variantes (opcional)</summary><div class="form" data-branch-names>${optionalNames(group,index)}</div></details>
    ${area('Controles de producción · uno por línea (vacío usa los predeterminados)','controls',group.controls)}
    <div class="actions"><button type="button" data-stage-edit="up" ${index===0?'disabled':''}>Subir</button><button type="button" data-stage-edit="down" ${index===groups.length-1?'disabled':''}>Bajar</button><button type="button" data-stage-edit="remove" class="danger">Quitar etapa</button></div>
   </section>`).join('');
   paint()
  }
  rows.addEventListener('input',event=>{
   const input=event.target,row=input.closest('[data-stage-group]'),index=Number(row.dataset.stageGroup),group=groups[index];
   if(input.name==='stageName')group.name=input.value;
   else if(input.name==='controls')group.controls=input.value;
   else if(input.name==='branchName')group.steps[Number(input.dataset.branchIndex)].customName=input.value;
   else if(input.name==='stageCount'&&input.validity.valid){
    group.count=input.valueAsNumber;
    while(group.steps.length<group.count)group.steps.push(newStep());
    row.querySelector('details').hidden=group.count===1;
    row.querySelector('[data-branch-names]').innerHTML=optionalNames(group,index)
   }
   paint()
  },{signal});
  rows.addEventListener('click',event=>{
   const action=event.target.closest('[data-stage-edit]');
   if(!action||action.disabled)return;
   const index=Number(action.closest('[data-stage-group]').dataset.stageGroup);
   const [group]=groups.splice(index,1);
   if(action.dataset.stageEdit!=='remove')groups.splice(index+(action.dataset.stageEdit==='up'?-1:1),0,group);
   renderRows();
   const focusIndex=groups.indexOf(group);
   (rows.children[focusIndex<0?Math.min(index,groups.length-1):focusIndex]?.querySelector('[name=stageName]')||dialog.querySelector('[data-stage-add]')).focus()
  },{signal});
  dialog.querySelector('[data-stage-add]').addEventListener('click',()=>{
   groups.push({name:'',count:1,steps:[newStep()]});
   renderRows();
   rows.lastElementChild.querySelector('[name=stageName]').focus()
  },{signal});
  renderRows()
 }
 // Visual configuration editor for product routes. Layout coordinates are presentation-only.
 function visualRouteEditor(templateId){
  const {p,sk}=fabricationScope();
  const route=M.route(S,p.id,sk),old=route.record?.versions.at(-1);
  let nodes=structuredClone(old?.processes||[]),selected=nodes[0]?.template,zoom=1,drag=null;
  const label=n=>by(S.templates,n.template).name;
  const getV=n=>by(S.templates,n.template).versions.find(v=>v.n===n.version);
  function addProcess(template){
   if(nodes.length>=20)throw Error('La ruta admite hasta 20 procesos. Quita uno antes de agregar otro.');
   nodes.push({template:template.id,version:template.versions.at(-1).n,enabled:true,overrides:{}});
   selected=template.id
  }
  let preview='';
  if(templateId){
   const template=by(libraryTemplates(),templateId);
   if(!template?.versions.length)throw Error('La plantilla debe tener una versión disponible.');
   const node=nodes.find(n=>n.template===template.id);
   if(node){
    selected=template.id;
    const latest=pendingTemplateVersion(template,node);
    if(latest){
     Object.assign(node,M.withProcessVersion(node,latest));
     preview=`Vista previa de v${latest.n}. Revisa los interruptores y guarda para aplicar el cambio.`
    }
   }else{
    addProcess(template);
    preview='Proceso agregado en el borrador. Guarda la revisión para incorporar la plantilla.'
   }
  }
  modal('Editor visual · '+esc(p.name)+' · '+esc(sk||'Ruta base'),`<p class="panel-note">Arrastra los procesos para ordenarlos o usa Antes y Después. Selecciona uno para cambiar sus etapas.</p>
   <div class="cv-toolbar"><button type="button" data-cv="add">＋ Agregar proceso</button><div class="cv-zoom"><button type="button" data-cv="minus" aria-label="Alejar">−</button><span id="cvZoom">100%</span><button type="button" data-cv="plus" aria-label="Acercar">＋</button></div></div>
   <div id="cvMessage" class="muted" role="status">${preview}</div>
   <div class="cv-workspace cv-route"><div class="cv-scroll"><div id="cvSpace"><div id="cvStage"></div></div></div><aside class="cv-inspector" id="cvInspector"></aside></div>
   <div id="cvProcessStages"></div>
   <p class="muted">${route.inherited?'Al guardar, este SKU tendrá una ruta propia y dejará de heredar la ruta base.':sk?'Al guardar se crea una revisión para este SKU.':'Al guardar se actualiza la ruta base y la de los SKU que la heredan.'} Las versiones de la plantilla se conservan.</p>`,()=>{
    commit('route.version',{product:p.id,sku:sk,processes:nodes},sk?'Ruta del SKU guardada.':'Ruta base guardada. Los SKU que la heredan usan esta revisión.');
    fabrication.routeVersion=''
  },'Guardar revisión');
  dialog.classList.add('cv-dialog');
  const controller=new AbortController(),signal=controller.signal;
  dialog.addEventListener('close',()=>{controller.abort();dialog.classList.remove('cv-dialog')},{once:true});
  const stage=dialog.querySelector('#cvStage'),space=dialog.querySelector('#cvSpace'),inspector=dialog.querySelector('#cvInspector');
  const stages=dialog.querySelector('#cvProcessStages');
  const process=()=>nodes.find(node=>node.template===selected);
  const left=index=>35+index*230;
  function msg(s){dialog.querySelector('#cvMessage').textContent=s}
  function paint(){
   const w=Math.max(240,left(nodes.length-1)+215),h=132;
   space.style.width=w*zoom+'px';space.style.height=h*zoom+'px';stage.style.cssText=`width:${w}px;height:${h}px;transform:scale(${zoom})`;
   stage.innerHTML=`<svg class="cv-lines" width="${w}" height="${h}" aria-hidden="true"><defs><marker id="cvArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#647080"/></marker></defs>${nodes.slice(1).map((_,i)=>`<path d="M${left(i)+176} 64 H${left(i+1)}" fill="none" stroke="#647080" stroke-width="2" marker-end="url(#cvArrow)"/>`).join('')}</svg>`
    +nodes.map((n,i)=>`<button type="button" class="cv-node ${selected===n.template?'selected':''} ${n.enabled?'':'off'}" data-node="${esc(n.template)}" aria-pressed="${selected===n.template}" style="left:${left(i)}px;top:24px"><small>PROCESO ${i+1} · v${n.version}</small><strong>${esc(label(n))}</strong><span class="cv-state">${n.enabled?'Activo':'Omitido'}</span></button>`).join('');
   dialog.querySelector('#cvZoom').textContent=Math.round(zoom*100)+'%';
   const index=nodes.indexOf(process()),viewport=space.parentElement;
   if(index>=0&&!drag){
    const start=(left(index)-10)*zoom,end=(left(index)+186)*zoom;
    if(start<viewport.scrollLeft)viewport.scrollLeft=start;
    else if(end>viewport.scrollLeft+viewport.clientWidth)viewport.scrollLeft=end-viewport.clientWidth
   }
  }
  function paintStages(){
   const node=process();
   if(!node){stages.innerHTML='';return}
   const scroll=stages.dataset.process===node.template?stages.querySelector('.stage-scroll'):null;
   stages.dataset.process=node.template;
   const x=scroll?.scrollLeft??0,y=scroll?.scrollTop??0;
   const version=getV(node);
   const count=version.steps.filter(s=>node.enabled&&(node.overrides[s.key]??s.enabled)).length;
   stages.innerHTML=`<div class="row"><h3>Etapas de este proceso · ${esc(label(node))}</h3><span class="badge" role="status">${count} de ${version.steps.length} activas</span></div>
    <small class="panel-note">${node.enabled?'Apaga las variantes que no uses. Si omites una etapa, la ruta se reconecta sola.':'Activa el proceso para editar sus etapas.'}</small>
    <div class="stage-scroll" tabindex="0" aria-label="Variantes y conexiones del proceso">${stageGraph(version,{overrides:node.overrides,enabled:node.enabled,editable:true})}</div>`;
   stages.querySelector('.stage-scroll').scrollTo(x,y)
  }
  function redraw(){
   paint();
   const node=process(),i=nodes.indexOf(node);
   const template=node?by(S.templates,node.template):null;
   const latest=template?pendingTemplateVersion(template,node):null;
   inspector.innerHTML=node?`<h3>${esc(label(node))}</h3>${archivedLabel(template)}<p class="muted">Versión fijada: v${node.version}</p>
    ${!template.archived&&template.versions.length>1?`<details class="fab-details" data-cv-versions><summary>Elegir versión de la plantilla</summary>${templateVersionTable(template,node.version)}</details>`:''}
    ${latest?`<button type="button" data-cv="update">Revisar v${latest.n}</button>`:''}
    <label class="checkline"><input type="checkbox" data-cv-field="enabled" ${node.enabled?'checked':''}> Proceso activo</label>
    <div class="actions"><button type="button" data-cv="left" ${i===0?'disabled':''}>← Antes</button><button type="button" data-cv="right" ${i===nodes.length-1?'disabled':''}>Después →</button></div>
    <button type="button" class="danger" data-cv="remove">Quitar proceso</button>`:'<h3>Procesos</h3><p>Agrega un proceso para configurar sus variantes.</p>';
   paintStages()
  }
  function move(from,to){
   const [node]=nodes.splice(from,1);
   nodes.splice(Math.max(0,Math.min(nodes.length,to)),0,node)
  }
  dialog.addEventListener('click',event=>{
   const choice=event.target.closest('#cvInspector [data-fab-choice]');
   if(choice){
    const node=process(),template=by(S.templates,node?.template);
    if(choice.closest('[data-cv-template-picker]')){
     addProcess(by(libraryTemplates(),choice.dataset.id));
     redraw();
     nodeButton(selected).focus()
    }else if(template&&!template.archived){
     const version=template.versions.find(v=>v.n===Number(choice.dataset.id));
     Object.assign(node,M.withProcessVersion(node,version));
     redraw();
     const options=inspector.querySelector('[data-cv-versions]');
     options.open=true;
     options.querySelector('[aria-pressed=true]').focus();
     msg(`Vista previa de v${version.n}. Guarda la revisión para aplicar el cambio.`)
    }
    return
   }
   const button=event.target.closest('[data-cv]');
   if(!button)return;
   const action=button.dataset.cv,node=process();
   msg('');
   if(action==='add'){
    if(nodes.length>=20){msg('La ruta admite hasta 20 procesos. Quita uno antes de agregar otro.');return}
    const available=libraryTemplates().filter(t=>t.versions.length&&!nodes.some(n=>n.template===t.id));
    if(!available.length){msg('No quedan plantillas con versiones para agregar.');return}
    inspector.innerHTML=`<h3>Agregar proceso</h3><div data-cv-template-picker>${fabricationTable({
     title:'Plantillas disponibles',columns:['Plantilla'],search:'Buscar proceso por nombre',
     rows:available.map(template=>({id:template.id,name:template.name,cells:[esc(template.name)]}))
    })}</div>`;
    inspector.querySelector('[data-fab-search]').focus();
    return
   }
   if(action==='update'){
    const latest=pendingTemplateVersion(by(S.templates,node.template),node);
    Object.assign(node,M.withProcessVersion(node,latest));
    msg(`Vista previa de v${latest.n}. Guarda la revisión para aplicar el cambio.`)
   }else if(action==='remove'){
    nodes=nodes.filter(n=>n!==node);
    selected=nodes[0]?.template
   }else if(action==='plus'||action==='minus'){
    zoom=Math.max(.5,Math.min(1.5,zoom+(action==='plus'?.1:-.1)));
    paint();
    return
   }else{
    const i=nodes.indexOf(node);
    move(i,i+(action==='left'?-1:1))
   }
   redraw()
  },{signal});
  inspector.addEventListener('change',event=>{
   const node=process(),target=event.target;
   if(target.dataset.cvField==='enabled'){node.enabled=target.checked;paint();paintStages();return}
  },{signal});
  stages.addEventListener('click',event=>{
   const button=event.target.closest('[data-all]');
   if(!button)return;
   const index=button.closest('[data-group]').dataset.group,node=process();
   for(const key of stageGroups(getV(node))[index].keys)node.overrides[key]=button.dataset.all==='on';
   paintStages();
   stages.querySelector(`[data-group="${index}"] [data-all="${button.dataset.all}"]`).focus({preventScroll:true})
  },{signal});
  stages.addEventListener('change',event=>{
   const key=event.target.dataset.override;
   if(!key)return;
   process().overrides[key]=event.target.checked;
   paintStages();
   stages.querySelector(`[data-override="${CSS.escape(key)}"]`)?.focus({preventScroll:true})
  },{signal});
  const nodeButton=key=>stage.querySelector(`[data-node="${CSS.escape(key)}"]`);
  stage.addEventListener('pointerdown',event=>{
   const button=event.target.closest('[data-node]');
   if(!button||event.button!==0)return;
   event.preventDefault();
   selected=button.dataset.node;
   drag={x:event.clientX,index:nodes.indexOf(process())};
   stage.setPointerCapture(event.pointerId);
   redraw()
  },{signal});
  stage.addEventListener('pointermove',event=>{
   if(drag)nodeButton(selected).style.transform=`translateX(${(event.clientX-drag.x)/zoom}px)`
  },{signal});
  stage.addEventListener('pointerup',event=>{
   if(!drag)return;
   move(drag.index,drag.index+Math.round((event.clientX-drag.x)/zoom/230));
   drag=null;
   redraw()
  },{signal});
  stage.addEventListener('pointercancel',()=>{drag=null;redraw()},{signal});
  stage.addEventListener('click',event=>{
   const button=event.target.closest('[data-node]');
   if(event.detail!==0||!button)return;
   selected=button.dataset.node;redraw();nodeButton(selected).focus()
  },{signal});
  redraw();
 }

 function routeStepOptions(version,overrides){
  return version.steps.map(step=>`<label class="checkline"><input type="checkbox" data-step="${esc(step.key)}" ${Object.hasOwn(overrides,step.key)?'data-explicit':''} ${(overrides[step.key]??step.enabled)?'checked':''}>${esc(step.name)}</label>`).join('')
 }
 function routeOverrides(row){
  return Object.fromEntries([...row.querySelectorAll('[data-step][data-explicit]')].map(input=>[input.dataset.step,input.checked]))
 }
 function routeEditor(){
  const {p,sk}=fabricationScope();
  const old=M.route(S,p.id,sk).record?.versions.at(-1)?.processes??[];
  const available=S.templates.filter(t=>t.versions.length&&(!t.archived||old.some(process=>process.template===t.id)));
  const rows=available.map((t,i)=>{
   const pr=old.find(process=>process.template===t.id),v=t.versions.find(v=>v.n===pr?.version)||t.versions.at(-1);
   return `<div class="inset routeEdit" data-template="${esc(t.id)}"><div class="row"><b>${esc(t.name)}</b>${archivedLabel(t)}${check('Incluir en ruta','include',!!pr)}</div>
   ${form(field('Posición','position',pr?old.indexOf(pr)+1:i+old.length+1,'number',true,'min="1" step="1"'))}
   <input type="hidden" name="processVersion" value="${v.n}"><p class="muted" data-process-version>Versión fijada: v${v.n}</p>
   ${!t.archived&&t.versions.length>1?`<details class="fab-details" data-route-form-versions><summary>Elegir versión</summary>${templateVersionTable(t,v.n)}</details>`:''}
   ${check('Proceso activo','enabled',pr?.enabled??true)}<div class="stepOverrides">${routeStepOptions(v,pr?.overrides??{})}</div></div>`
  }).join('');
  modal('Nueva revisión · '+esc(sk||'Ruta base'),`<p>Ordena procesos por posición. Selecciona una versión concreta; puedes omitir procesos y pasos. Se guarda una revisión nueva.</p><div id="routeRows" class="stack">${rows||empty('No hay procesos disponibles','Crea una plantilla con al menos una versión en la biblioteca.')}</div>`,()=>{
   const processes=[...dialog.querySelectorAll('.routeEdit')].filter(e=>e.querySelector('[name=include]').checked).sort((a,b)=>+a.querySelector('[name=position]').value-+b.querySelector('[name=position]').value).map(e=>({
    template:e.dataset.template,version:+e.querySelector('[name=processVersion]').value,enabled:e.querySelector('[name=enabled]').checked,
    overrides:routeOverrides(e)
   }));
   commit('route.version',{product:p.id,sku:sk,processes});
   fabrication.routeVersion=''
  },'Guardar revisión')
 }
 function bomComponent(sku,component,expand=false){
  const variants=M.variants(S).filter(v=>v.sku!==sku);
  const selected=component?.sku??'';
  const table=fabricationTable({title:'Insumos',columns:['Insumo','SKU'],selected,search:'Buscar insumo por nombre o SKU',
   rows:variants.map(v=>({id:v.sku,name:v.product.name+' · '+v.name,search:`${v.product.name} ${v.name} ${v.sku}`,cells:[esc(v.product.name+' · '+v.name),esc(v.sku)]}))
  });
  return `<div class="inset bomEdit">
   <input type="hidden" name="componentSku" value="${esc(selected)}">
   <details class="fab-details" data-bom-insumos ${expand?'open':''}><summary data-bom-item>${selected?esc(vname(selected))+' · '+esc(selected):'Elegir insumo'}</summary>${table}</details>
   ${form(field('Cantidad por unidad','componentQty',component?.qty??1,'number',true,'min="0.000001" step="any"')+field('Unidad','componentUnit',component?.unit??'m'))}
   ${btn('Quitar','modal.remove','','small danger')}</div>`
 }
 function bomEditor(){
  const {bomSku}=fabricationScope(),bom=S.boms.find(b=>b.sku===bomSku);
  const components=bom?.versions.at(-1).components??[null];
  modal('Nueva versión BOM · '+esc(bomSku),`<p>Elige los insumos y sus cantidades por unidad. El cálculo es teórico y no mueve stock.</p>
   <div id="bomRows" class="stack">${components.map(c=>bomComponent(bomSku,c,!c)).join('')}</div>${btn('+ Componente','modal.bom',bomSku)}`,()=>{
   const rows=[...dialog.querySelectorAll('.bomEdit')].map(row=>({
    sku:row.querySelector('[name=componentSku]').value,qty:row.querySelector('[name=componentQty]').value,unit:row.querySelector('[name=componentUnit]').value
   }));
   if(rows.some(row=>!row.sku))throw Error('Selecciona un insumo para cada componente.');
   commit('bom.version',{sku:bomSku,components:rows});
   fabrication.bomVersion=''
  },'Sellar versión')
 }
 function orderModal(id){let o=by(S.orders,id);if(!site()||o?.site!==site().id)throw Error('Pedido fuera de tu sede.');if(o.status==='draft'){cart=o.items.map(i=>({...i}));draftId=id;quotation=null;go('sale');return}let c=M.openCash(S,site().id),pending=awaitingProduction(o);modal('Pedido '+esc(o.id),`<div class="row">${status(o)}${tag(o.delivered?'Entregado':pending?'Pendiente de producción':balance(o)===0?'Saldo cero · listo para entregar':'Saldo pendiente',balance(o)?'warn':'')}</div><div class="divider"></div>${orderProgress(o)}${table(['SKU','Cantidad','Precio fijo','Total'],o.items.map(i=>[esc(i.sku),fmt(i.qty),money(i.price),money(i.total)]))}<div class="grid" style="margin-top:14px">${metric('Total',money(o.total),'Confirmado','orders')}${metric('Abonado',money(paid(o)),'Pagos registrados','posCash')}${metric('Saldo',money(balance(o)),'Pendiente','posCash')}</div><h3>Abonos</h3>${table(['Fecha','Importe','Caja'],o.payments.map(p=>[date(p.date),money(p.amount),esc(p.cash)]))}${o.delivered?info('Entregado el '+date(o.delivered)):balance(o)>0?(c?form(field('Abono en efectivo (COP)','amount',balance(o)/100,'number',true,'min="0.01" step="0.01"')):warn('Abre caja para registrar abonos.')):pending?info('Saldo cero. La entrega se habilita al completar todos los cupos.'):info('Saldo cero. Registra la entrega para consumir las reservas y descontar el físico.')}`,d=>{if(o.delivered||balance(o)>0&&!c||pending&&!balance(o))return;if(balance(o)>0)commit('pos.pay',{id,amount:d.amount},'Abono registrado.');else commit('pos.deliver',{id},'Entrega registrada. Reservas consumidas y stock descontado.')},o.delivered||balance(o)>0&&!c||pending&&!balance(o)?'Cerrar':balance(o)>0?'Registrar abono':'Registrar entrega')}
 function selectFabrication(action,id){
  const field=action.slice(4);
  if(field==='product'&&fabricationScope().p?.id===id)return;
  if(field==='product'){
   fabrication.sku='';
   fabricationFilters.sku=''
  }
  if(field==='product'||field==='sku'){
   fabrication.routeVersion='';
   fabrication.bomVersion=''
  }
  fabrication[field]=id;
  render();
  root.querySelector(`[data-action="${action}"][data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true})
 }
 let jobId='',queueProduct='';
 function plate(plan,refs,target=refs.length){
  const {layout,cols,rows,w,h,capacity,repeats,runs,sheets,waste}=plan;
  const {sheetW,sheetH,margin,bleed,gap,width,height}=layout;
  const dx=w+2*bleed,dy=h+2*bleed,used=refs.length*repeats;
  const cells=capacity<=1600?Array.from({length:capacity},(_,i)=>{
   const x=margin+i%cols*(dx+gap),y=margin+Math.floor(i/cols)*(dy+gap),occupied=i<target*repeats&&i%target<refs.length;
   return `<g transform="translate(${x} ${y})">
    <rect width="${dx}" height="${dy}" fill="#e4e7eb"/>
    <rect x="${bleed}" y="${bleed}" width="${w}" height="${h}" fill="${occupied?'#fff':'#e4e7eb'}" stroke="#646e7a" stroke-width="${Math.min(w,h)/55}"/>
    <text x="${dx/2}" y="${dy/2}" text-anchor="middle" dominant-baseline="central" font-size="${Math.min(w,h)*.3}">${occupied?1+i%target:'–'}</text>
   </g>`
  }).join(''):'';
  return `<div class="plate">
   <div>${cells?`<svg role="img" aria-label="Plancha de ${cols} columnas por ${rows} filas" viewBox="0 0 ${sheetW} ${sheetH}">${cells}</svg>`:info('Más de 1.600 posiciones: vista numérica.')}
   <small>${sheetW} × ${sheetH} mm · ${cols} × ${rows} = ${capacity} posiciones${plan.rotated?' · giro 90°':''}</small></div>
   <div><b>${fmt(sheets)} pliegos de papel</b>
    <p>${fmt(runs)} de tiraje + ${fmt(sheets-runs)} de merma · ${waste.toFixed(1)} % de área no entregada</p>
    <small>Pieza ${width} × ${height} mm · sangrado ${bleed} · margen ${margin} · separación ${gap} mm</small>
    <p>${repeats===1?'1 posición por cupo':repeats+' posiciones por diseño'} · ${capacity-used} libres</p>
    <small>${refs.slice(0,6).map((r,i)=>`${i+1} · ${esc(r)}`).join('<br>')}${refs.length>6?`<br>+ ${refs.length-6} cupos más`:''}</small>
   </div></div>`
 }
 function livePreview(draw){
  const f=dialog.querySelector('form'),submit=f.querySelector('[type=submit]');
  function refresh(){
   const preview=f.querySelector('[data-preview]');
   try{preview.innerHTML=draw(Object.fromEntries(new FormData(f)));submit.disabled=false}
   catch(e){preview.innerHTML=warn(esc(e.message));submit.disabled=true}
  }
  f.addEventListener('input',refresh);refresh()
 }
 let setupSku='SC-MILLAR';
 const sizeText=s=>s?`${fmt(s.width)} × ${fmt(s.height)} mm · ${fmt(s.pieces)} piezas · sangrado ${fmt(s.bleed)} mm`:'Sin tamaño definido';
 const machineText=m=>m?`${esc(m.name)} · v${m.revision}`:'Manual';
 const measureField=(values,label,key)=>field(label,key,values[key]??'','number',true,`min="0" step="${key==='pieces'?1:.01}"`);
 function sizeFields(s){
  return form(measureField(s,'Ancho de pieza','width')+measureField(s,'Alto de pieza','height')+measureField(s,'Piezas por unidad vendida','pieces')+measureField(s,'Sangrado por lado','bleed'))
 }
 function pressFields(m){
  return form(measureField(m,'Margen por lado','margin')+measureField(m,'Separación entre sangrados','gap')+measureField(m,'Merma adicional (%)','extra')+check('Permitir giro de 90°','rotate',m.rotate))
 }
 function sheetPanel(v,editable,ready){
  const machine=M.printingMachine(S,v);
  const preview=v.layout?plate(M.impose(M.layoutFor(S,v),1),[v.sku])+`<p>${esc(vname(v.layout.material))} · ${machineText(machine)}</p>`:'Elige el papel y el tamaño del pliego para calcular el consumo. La receta cubre los demás insumos.';
  return panel('Plancha',preview,editable?btn(v.layout?'Editar plancha':'Configurar plancha','variant.layout',v.sku)+
   (v.layout?btn('Quitar plancha','layout.clear',v.sku):'')+(ready?btn('Nueva producción','job.new',v.sku,'primary'):''):'')
 }
 function settings(){
  const variants=M.variants(S).filter(v=>v.active&&v.product.active&&v.product.type!=='raw_material');
  const v=variants.find(x=>x.sku===setupSku)||variants[0];
  const machines=panel('Máquinas',`<div data-equipment><small class="panel-note">Los cambios se aplican a los próximos lotes de todas las variantes vinculadas.</small>`+
   table(['Máquina','Parámetros','Variantes','Acción'],S.machines.map(m=>[
    `<b>${machineText(m)}</b>`,m.kind==='print'?`Máx. ${m.maxW} × ${m.maxH} mm · margen ${m.margin} mm · separación ${m.gap} mm · merma ${m.extra} % · ${m.rotate?'con giro':'sin giro'}`:'Auxiliar · sin consumo de papel',
    variants.filter(x=>Object.values(x.equipment||{}).includes(m.id)).length,btn('Editar','machine.edit',m.id,'small')
   ]))+'</div>',btn('+ Impresora','machine.new','print')+btn('+ Auxiliar','machine.new','other'));
  if(!v)return machines+empty('Sin variantes activas','Crea una variante de producto en Catálogo.');
  setupSku=v.sku;
  const p=v.product,steps=M.stages(S,v),stale=Object.keys(v.equipment||{}).filter(key=>!steps.some(x=>x.key===key));
  const sizeCard=(title,description,actions)=>`<div class="inset"><h3>${title}</h3><p>${description}</p><div class="actions">${actions}</div></div>`;
  const sizes=panel('Producto y tamaño',recordPicker('Producto o SKU','setupSku',variants.map(x=>[x.sku,vname(x.sku)+' · '+x.sku]),setupSku)+
   `<div class="production-pair setup-sizes">${sizeCard('Base del producto',sizeText(p.size),btn('Tamaño base','size.edit','base','small'))}
   ${sizeCard(v.size?'Tamaño propio':'Variante · hereda la base',sizeText(v.size||p.size),btn('Tamaño propio','size.edit','sku','small')+(v.size&&p.size?btn('Usar base','size.inherit','','small'):''))}</div>`,btn('Ver ficha','product.sku',setupSku,'small'));
  const stations=panel('Máquinas por etapa',`<div data-stations>`+
   stale.map(key=>warn(`La ruta cambió. Retira la asignación anterior de ${esc(by(S.machines,v.equipment[key]).name)} y vuelve a elegir la etapa. ${btn('Retirar','stage.clear',key,'small')}`)).join('')+
   (steps.length?table(['Proceso','Etapa','Máquina','Acción'],steps.map(s=>[
    `${esc(s.process)} v${s.version}`,esc(s.name),machineText(s.machine),btn(s.machine?'Cambiar':'Asignar','stage.select',s.key,'small')
   ])):info('Configura la ruta de fabricación para poder asignar máquinas.'))+'</div>',btn('Gestionar máquinas','setup.machines')+btn('Ver ruta','setup.route',v.sku));
  const flow=p.type==='sellable'?panel('Ventas a producción',p.flow?
   `<b>Cola activa · ${esc(p.name)}</b><p>Referencia: ${esc(p.flow.sku)} · ${p.flow.target?fmt(p.flow.target)+' cupos como máximo':'Capacidad completa de la plancha'}</p>
    <small>Las variantes sin configuración propia usan la plancha y los equipos de referencia. Los formatos incompatibles se encolan por separado.</small>`:
   'Venta desde existencias. Activa la fabricación por pedido cuando tengas una ruta, una impresora y un pliego.',
   btn(p.flow?'Configurar cola':'Activar cola','flow.edit',p.id)+(p.flow?btn('Ver cola','flow.view',p.id)+btn('Desactivar','flow.off',p.id,'small') :'')):'';
  return sizes+flow+stations+sheetPanel(v,true,steps.length&&!stale.length&&(v.layout||S.boms.some(b=>b.sku===setupSku)))+machines
 }
 function flowEditor(id){
  const p=by(S.products,id),choices=p.variants.filter(v=>v.active).map(v=>[v.sku,`${v.name} · ${v.sku}`]);
  modal('Ventas a producción · '+esc(p.name),
   '<p>Al confirmar en POS, cada unidad de este producto ocupa un cupo en vez de reservar stock. Elige la variante de referencia para las demás presentaciones.</p>'+
   recordPicker('Variante de referencia','sku',choices,p.flow?.sku||setupSku)+
   field('Máximo de cupos por plancha · vacío usa toda la capacidad','target',p.flow?.target||'','number',false,'min="1" step="1"')+
   '<div data-preview aria-live="polite"></div><small>El cambio aplica a nuevas planchas. Las que ya están en cola conservan su configuración.</small>',
   d=>commit('flow.save',{...d,product:id}),'Guardar cola');
  livePreview(d=>{
   const preview=M.apply(S,session,'flow.save',{...d,product:id}).state;
   return choices.map(([sku,name])=>{
    try{
     const spec=M.flowProfile(preview,sku);
     return `<p>${esc(name)} · ${spec.target} cupos · ${spec.capacity} posiciones</p>`
    }catch(e){return warn(esc(name)+': '+esc(e.message))}
   }).join('')
  })
 }
 function sizeEditor(scope){
  const v=M.variant(S,setupSku),base=scope==='base',size=base?v.product.size:v.size||v.product.size;
  modal(base?'Tamaño base · '+esc(v.product.name):'Tamaño propio · '+esc(v.sku),
   `<p>Medidas finales en milímetros. ${base?'Aplica a las variantes sin tamaño propio.':'Solo cambia esta variante.'}</p>`+
   sizeFields(size||{pieces:1,bleed:0})+'<div data-preview aria-live="polite"></div>',
   d=>commit('size.save',{...d,product:v.product.id,sku:base?null:v.sku}),'Guardar tamaño');
  livePreview(d=>{
   const affected=base?v.product.variants.filter(x=>x.active&&!x.size):[v];
   return affected.filter(x=>x.layout).map(x=>{
    const plan=M.impose({...M.layoutFor(S,{...x,product:v.product}),...d},1);
    return `<p>${esc(x.sku)} · ${plan.capacity} posiciones · ${fmt(plan.sheets)} pliegos por unidad</p>`
   }).join('')
  })
 }
 function machineEditor(id,kind){
  const m=by(S.machines,id)||{kind,margin:0,gap:0,extra:0,rotate:true};
  const affected=id?M.variants(S).filter(v=>v.active&&v.product.active&&Object.values(v.equipment||{}).includes(id)):[];
  modal(id?'Editar máquina':kind==='print'?'Nueva impresora':'Nueva máquina auxiliar',
   field('Nombre de la máquina','name',m.name)+
   (m.kind==='print'?'<p>Formato máximo de entrada en milímetros. El pliego real se elige en cada variante.</p>'+
    form(measureField(m,'Ancho máximo','maxW')+measureField(m,'Alto máximo','maxH'))+pressFields(m):'<p>Equipo para preparación, corte o acabados. No calcula la plancha.</p>')+
   `<small>${affected.length} variantes vinculadas. Se mantienen los lotes en curso.</small><div data-preview aria-live="polite"></div>`,
   d=>commit('machine.save',{...d,id,kind:m.kind}),'Guardar máquina');
  if(m.kind==='print')livePreview(d=>{
   const preview={...S,machines:S.machines.map(x=>x.id===id?{...x,...d,rotate:!!d.rotate}:x)};
   return affected.filter(v=>v.layout).map(v=>{
    const plan=M.impose(M.layoutFor(preview,v),1);
    return `<p>${esc(v.sku)} · ${plan.capacity} posiciones · ${fmt(plan.sheets)} pliegos por unidad</p>`
   }).join('')
  })
 }
 function stageMachineEditor(key){
  const v=M.variant(S,setupSku),stage=M.stages(S,v).find(x=>x.key===key);
  const data=d=>({sku:v.sku,key,machine:d.machine});
  modal('Máquina · '+esc(stage.name),`<p>${esc(vname(v.sku))} · ${esc(stage.process)}</p>`+
   recordPicker('Máquina','machine',[['','Manual · sin máquina'],...S.machines.map(m=>[m.id,m.name+(m.kind==='print'?' · Impresión':' · Auxiliar')])],stage.machine?.id||'')+
   '<p>Una sola etapa calcula la plancha. Las demás pueden ser manuales o usar máquinas auxiliares.</p><div data-preview aria-live="polite"></div>',
   d=>commit('stage.assign',data(d)),'Guardar asignación');
  livePreview(d=>{
   const proposed=M.apply(S,session,'stage.assign',data(d)).state,updated=M.variant(proposed,v.sku);
   return updated.layout?plate(M.impose(M.layoutFor(proposed,updated),1),[v.sku]):info('Configura el papel y el pliego para ver la distribución.')
  })
 }
 function layoutEditor(id){
  const v=M.variant(S,id),size=v.size||v.product.size,machine=M.printingMachine(S,v);
  const l=v.layout||{pieces:1,sheetW:machine?.maxW,sheetH:machine?.maxH,margin:0,bleed:0,gap:0,extra:0,rotate:true};
  const raw=M.variants(S).filter(m=>m.active&&m.product.active&&m.product.type==='raw_material'&&m.sku!==id).map(m=>[m.sku,vname(m.sku)+' · '+m.sku]);
  modal('Plancha · '+esc(id),`<p>Medidas en milímetros. Usa una materia prima cuyo inventario se cuente por pliego. No la repitas en la receta.</p>
   ${recordPicker('Papel','material',raw,l.material||raw.find(([id])=>id==='SC-PAPEL')?.[0]||'')}
   <h3>Producto terminado</h3>
   ${size?`<p>${sizeText(size)} · ${v.size?'Tamaño propio':'Tamaño base'}</p>`:sizeFields(l)}
   <h3>Pliego y máquina</h3>
   ${form(measureField(l,'Ancho del pliego','sheetW')+measureField(l,'Alto del pliego','sheetH'))}
   ${machine?info(`${machineText(machine)} · Máx. ${machine.maxW} × ${machine.maxH} mm · margen ${machine.margin} mm · separación ${machine.gap} mm · merma ${machine.extra} %`):'<small>Parámetros manuales. Asigna una impresora en Configuración del taller para reutilizar sus valores.</small>'+pressFields(l)}
   <h3>Vista previa · una unidad</h3><div data-preview aria-live="polite"></div>`,
   d=>commit('variant.layout',{...d,product:v.product.id,sku:id}),'Guardar plancha');
  livePreview(d=>plate(M.impose(M.layoutFor(S,v,d),1),[id]))
 }
 function inputList(j){
  return j.inputs.map(c=>`<b>${fmt(c.qty)} ${esc(c.unit)}</b> · ${esc(vname(c.sku))} (${esc(c.sku)})`).join('<br>')
 }
 function jobEditor(id){
  const list=M.variants(S).filter(v=>v.active&&v.product.active&&(v.layout||S.boms.some(b=>b.sku===v.sku))).map(v=>[v.sku,vname(v.sku)+' · '+v.sku]);
  const selected=id||(list.some(([key])=>key==='SC-MILLAR')?'SC-MILLAR':list[0]?.[0]);
  modal('Nueva producción',recordPicker('Variante','sku',list,selected)+
   form(sel('Empresa','company',opts(companies()),context==='*'?'sc':context)+field('Unidades por cupo','qty',1,'number',true,'min="1"')+
   sel('Titular','owner',opts(S.owners),'t1')+sel('Almacén','loc',opts(S.locations),'l1')+
   area('Referencias de pedido o diseño · una por línea','refs')+area('Instrucciones de producción','note'))+
   `<small>Cada referencia es un cupo con el mismo tiraje. Ejemplo: PED-21-A y PED-21-B en líneas distintas.</small>
   <h3>Vista previa y consumo previsto</h3><div data-preview aria-live="polite"></div>`,
   d=>{jobId=commit('job.start',d,'Producción iniciada. Verifica los insumos antes de consumirlos.');page='workshop';detail=null;filter='';guideStep=null},'Iniciar lote');
  livePreview(d=>{
   const j=M.prepare(S,d);
   return (j.plan?plate(j.plan,j.positions||j.refs):'')+`<p>${(j.positions||j.refs).length} cupos · ${fmt(j.units)} unidades${j.plan?' · '+fmt(j.units*j.plan.layout.pieces)+' piezas':''}</p>${inputList(j)}<p>${j.steps.map(s=>esc(s.name)+(s.machine?' · '+machineText(s.machine):'')).join(' → ')}</p>`
  })
 }
 function queueEditor(id){
  const line=by(S.queues,id);
  const list=M.variants(S).filter(v=>v.active&&v.product.active&&v.product.flow&&(!queueProduct||queueProduct===v.product.id));
  const choices=list.map(v=>[v.sku,vname(v.sku)+' · '+v.sku]);
  const sites=S.sites.filter(x=>x.active&&(context==='*'||x.company===context));
  const selected=list.find(v=>v.sku===v.product.flow.sku)||list[0];
  modal(line?'Ajustar plancha · '+esc(id):'Programar plancha',
   (line?`<p>${esc(vname(line.sku))} · ${line.slots.length} cupos vendidos. El ajuste conserva las ventas.</p>`:
    `<p>Las ventas compatibles ocuparán primero las planchas pendientes, en orden de creación. Al llenarse se abre la siguiente.</p>
    ${recordPicker('Producto y variante','sku',choices,selected?.sku)}
    ${sel('Sede de origen','site',opts(sites),sites.find(x=>x.company==='sc')?.id)}`)+
   form(field('Nombre de la plancha','name',line?.name||'Próximo turno')+
    field('Cupos · vacío usa la configuración','target',line?.target||'','number',!!line,`min="${line?.slots.length||1}" step="1"`))+
   '<div data-preview aria-live="polite"></div>',d=>{
    commit(line?'queue.update':'queue.add',{...d,id,target:d.target||undefined});jobId=''
   },line?'Guardar cupos':'Programar');
  livePreview(d=>{
   if(!line&&!d.sku)throw Error('Configura primero un producto con ventas a producción.');
   const spec=line||M.flowProfile(S,d.sku),target=Number(d.target||spec.target);
   if(target>spec.capacity||target<(line?.slots.length||1))throw Error('Revisa los cupos vendidos y la capacidad física.');
   const plan=M.impose(spec.profile.layout,target,1,true);
   return info(`${esc(spec.profile.steps.find(x=>x.machine?.kind==='print').machine.name)} · ${spec.capacity} posiciones · ${target} cupos · ${plan.repeats} posiciones por diseño · ${fmt(plan.sheets)} pliegos al completar.`)
  })
 }
 function queuePanel(lines){
  const products=S.products.filter(p=>can('job:start')&&p.flow||lines.some(l=>l.product===p.id));
  const list=lines.filter(l=>!queueProduct||l.product===queueProduct);
  const pick=recordPicker('Producto en cola','queueProduct',[['','Todos los productos'],...opts(products)],queueProduct);
  const rows=list.map(l=>{
   const reason=M.waitReason(S,l),machine=l.profile.steps.find(x=>x.machine?.kind==='print').machine;
   return [`<b>${esc(by(S.products,l.product).name)}</b><br>${esc(l.id)} · ${esc(l.name)}<br><small>${esc(cname(l.company))}</small>`,
    `${machineText(machine)}<br><small>${l.profile.layout.width} × ${l.profile.layout.height} mm</small>`,
    `<b>${l.slots.length} / ${l.target}</b><progress aria-label="Cupos ocupados" value="${l.slots.length}" max="${l.target}"></progress>`,
    !l.ready?tag(l.slots.some(x=>x.design&&!x.approved)?'Diseño pendiente':l.slots.length?'Recibiendo ventas':'Programada','neutral'):reason?tag('Llena · en espera','warn')+`<br><small>${can('job:start')?esc(reason):'Esperando máquina'}</small>`:tag('Lista para iniciar','passed'),
    btn('Ver plancha','queue.open',l.id,'small')]
  });
  return panel('Colas por producto',`<div class="queue-list">${pick}
   <p class="panel-note">Cada venta confirmada ocupa cupos del mismo producto. Las planchas llenas pasan al operario en orden de llenado por impresora.</p>
   ${rows.length?table(['Producto y plancha','Máquina','Cupos','Estado','Acción'],rows):empty('Sin planchas pendientes','La primera venta por cupos abrirá la cola automáticamente.')}</div>`,
   can('job:start')?btn('Programar plancha','queue.add','','primary',!products.length):'')
 }
 function queueDetails(line){
  const job=M.queuedJob(S,line),reason=M.waitReason(S,line),machine=line.profile.steps.find(x=>x.machine?.kind==='print').machine;
  const manage=can('job:start'),operate=M.assigned(actor(),line.product,job.steps[0].key);
  const actions=(operate&&line.ready?btn('Iniciar producción','queue.start',line.id,'primary',!!reason):'')+
   (manage&&!line.ready?btn('Ajustar cupos','queue.edit',line.id):'')+
   (manage&&!line.slots.length?btn('Retirar','queue.remove',line.id,'small danger'):'');
  return link('← Volver a las colas','job.open')+panel(`${esc(line.id)} · ${esc(line.name)}`,
   `<b>${esc(by(S.products,line.product).name)} · ${esc(cname(line.company))}</b>
   <p>${machineText(machine)} · ${esc(by(S.locations,line.origin.loc).name)} · ${line.slots.length} de ${line.target} cupos</p>
   ${reason?info(manage?esc(reason):'Esperando turno de máquina.'):tag('Lista para iniciar','passed')}
   ${plate(job.plan,job.refs,line.target)}
   <p>${job.steps.filter(x=>manage||M.assigned(actor(),line.product,x.key)).map(x=>esc(x.name)).join(' → ')}</p>
   <small>Consumo previsto al llenar: ${fmt(job.plan.sheets)} pliegos de ${esc(vname(line.profile.material))}. La receta adicional depende de las variantes vendidas.</small>`,actions)+
   panel('Cupos de venta',line.slots.length?table(['Posición','Pedido','Variante','SKU','Unidad'],line.slots.map((slot,i)=>[
    i+1,esc(slot.order),esc(M.variant(S,slot.sku).name),esc(slot.sku),slot.unit
   ])):info('Esta plancha está esperando ventas.'))
 }
 function designPanel(){
  const tasks=S.designs.filter(t=>(context==='*'||t.company===context)&&(can('job:start')||M.assigned(actor(),t.product,t.status)));
  if(!tasks.length)return '';
  return panel('Diseño y aprobación',table(['Pedido','Cupo','Estado','Acción'],tasks.slice().reverse().map(t=>[
   `${esc(t.order)} · ${esc(t.id)}`,`${esc(t.sku)} · ${t.unit}<br>${esc(t.line)}`,
   tag(({design:'Diseñar',approve:'Esperando aprobación',done:'Aprobado'})[t.status],t.status==='done'?'passed':'neutral'),
   btn('Ver diseño','design.open',t.id,'small')
  ])))
 }
 function designEditor(id,action){
  const t=by(S.designs,id),allowed=M.assigned(actor(),t.product,t.status);
  if(!allowed&&!can('job:start'))return;
  const labels={'design.submit':'Enviar a aprobación','design.return':'Solicitar ajustes','design.approve':'Registrar aprobación'};
  const next=action==='design.return'?action:t.status==='design'?'design.submit':'design.approve';
  const edit=allowed&&t.status!=='done';
  modal('Diseño · '+esc(t.id),`<b>${esc(t.order)} · ${esc(t.sku)} · Cupo ${t.unit}</b>
   ${t.events.map(e=>`<p>${esc(labels[e.action])} · ${date(e.date)} · ${esc(by(S.users,e.actor).name)}<br>${esc(e.note)}</p>`).join('')}
   ${edit?area(next==='design.submit'?'Descripción y referencia del arte':next==='design.return'?'Ajustes solicitados':'Referencia de aprobación del cliente','note')+
    (next==='design.approve'?check('El cliente aprobó este diseño','approved',false)+btn('Solicitar ajustes','design.return',id,'small'):''):''}`,
   d=>{
    if(!edit)return;
    if(next==='design.approve'&&!d.approved)throw Error('Confirma la aprobación del cliente.');
    commit(next,{id,note:d.note},'Diseño actualizado.')
   },edit?labels[next]:'Cerrar')
 }
 function workshop(){
  const inContext=x=>context==='*'||x.company===context;
  const manage=can('job:start'),allowed=(j,t)=>manage||M.canStep(actor(),j,t);
  const lines=S.queues.filter(l=>inContext(l)&&(manage||l.ready&&M.assigned(actor(),l.product,l.profile.steps[0].key))),line=by(lines,jobId);
  if(line)return queueDetails(line);
  const jobs=S.jobs.filter(j=>inContext(j)&&(manage||M.canStep(actor(),j,j.steps[j.index]||j.steps.at(-1)))),j=by(jobs,jobId);
  if(!j){
   const rows=jobs.filter(j=>(!queueProduct||M.variant(S,j.sku).product.id===queueProduct)&&searchText([j.id,j.line,j.refs.join(' '),j.sku,vname(j.sku)].join(' ')).includes(searchText(filter))).reverse();
   return designPanel()+(manage||lines.length?queuePanel(lines):'')+panel(manage?'Lotes de producción':'Mis lotes',`<input type="search" id="filter" aria-label="Buscar lote, cupo o SKU" placeholder="Buscar lote, cupo o SKU" value="${esc(filter)}">`+
    (jobs.length?table(['Lote','Cupos','Variante','Proceso actual','Avance','Acción'],rows.map(j=>{
     const step=j.steps[j.index];
     return [`<b>${esc(j.id)}</b><br>${esc(cname(j.company))}`,j.line?`${esc(j.line)} · ${j.units} cupos`:esc(j.refs.join(' · ')),j.line?esc([...new Set(j.outputs.map(o=>vname(o.sku)))].join(' / ')):esc(vname(j.sku)),
      step?`${esc(step.process)} · ${esc(step.name)} ${j.issue?tag('Caso abierto','warn'):''}`:tag('Terminado'),step?`${step.checks?.filter(Boolean).length||0} / ${step.controls.length} controles`:'Completo',btn('Abrir','job.open',j.id)]
    })):empty('Sin lotes',manage?'Planifica la siguiente plancha.':'Aquí aparecerán los lotes cuando llegue tu etapa.')),
    can('job:start')?btn('Nueva producción','job.new','','primary'):'')
  }
  const step=j.steps[j.index],operate=M.canStep(actor(),j,step);
  const active=step?`<h3>${esc(step.process)} · ${esc(step.name)}</h3>${step.machine?info('Máquina: '+machineText(step.machine)):''}
   ${j.issue?warn('Caso abierto: '+esc(j.issue)):step.controls.map((t,i)=>`<p>${step.checks?.[i]?tag('✓ Listo','passed'):'○'} ${esc(t)}</p>`).join('')}
   ${operate?`<div class="actions">${j.issue?btn('Resolver caso','job.resolve',j.id,'primary'):(M.needsVerification(j)?btn('Verificar insumos','job.verify',j.id,'primary'):btn('Validar etapa','job.pass',j.id,'primary'))+btn('Abrir caso','job.issue',j.id)}</div>`:info('Pendiente de validación por el operario.')}`:tag('Terminado · ingreso registrado en Kardex');
  return link('← Todos los lotes','job.open')+
   panel(esc(j.id)+' · '+esc(cname(j.company)),`<b>${j.line?esc(by(S.products,j.product).name)+' · '+esc(j.line):esc(vname(j.sku))} · ${fmt(j.units)} unidades</b>
    ${j.line?`<p>${esc(j.name)}</p>`:`<p>${esc(j.sku)} · ${esc(j.refs.join(' · '))} · ${fmt(j.qty)} por cupo</p>`}${j.size?`<small>${sizeText(j.size)}</small>`:''}${active}`)+
   (j.line?panel('Cupos de venta',table(['Posición','Pedido','SKU','Unidad','Arte','Ruta','Receta'],j.slots.map((slot,i)=>[i+1,esc(slot.order),esc(slot.sku),slot.unit,slot.design?esc(by(S.designs,slot.design).events.at(-2)?.note):'Aportado por cliente','v'+slot.routeVersion,slot.bomVersion?'v'+slot.bomVersion:'—']))):'')+
   panel('Etapas',table(['Proceso','Etapa','Estado','Controles','Responsable'],j.steps.map((s,i)=>allowed(j,s)?[
    `${esc(s.process)} v${s.version}`,esc(s.name)+(s.machine?`<br><small>${machineText(s.machine)}</small>`:''),s.approval?tag('✓ Aprobada','passed'):tag(i===j.index?'En curso':'Pendiente','neutral'),
    s.controls.map((t,k)=>s.approval||s.checks?.[k]?`<span class="passed">✓ ${esc(t)}</span>`:esc(t)).join('<br>'),
    esc(by(S.users,s.approval?.actor||s.user)?.name||'Equipo autorizado')+(owner()&&!s.approval?btn('Asignar','job.assign',i,'small'):'')
   ]:null).filter(Boolean)))+
   panel(j.consumed?'Material consumido':'Material previsto',`<small>${esc(by(S.owners,j.origin.owner).name)} · ${esc(by(S.locations,j.origin.loc).name)} · Ruta v${j.routeVersion}${j.bomVersion?' · BOM v'+j.bomVersion:''}${j.plan?' · Plancha '+esc(j.layoutVersion):''}</small>
    <p>${inputList(j)}</p>${j.plan?plate(j.plan,j.positions||j.refs):''}`)+
   panel('Historial del lote',table(['Fecha','Responsable','Etapa','Evento','Descripción'],[...j.events].reverse().filter(e=>manage||allowed(j,j.steps[e.index??0])).map(e=>[date(e.date),esc(by(S.users,e.actor).name),esc(j.steps[e.index]?.name||'—'),esc(e.label),esc(e.note)])))
 }
 function stageEditor(action,id){
  const j=by(S.jobs,id),index=j.index,step=j.steps[index],pass=action==='job.pass';
  if(!M.canStep(actor(),j,step))throw Error('Sin permiso para esta etapa.');
  if(action==='job.verify'){
   modal('Verificar máquina y materiales',`<p>${esc(j.id)} · ${esc(by(S.locations,j.origin.loc).name)}. Comprueba el equipo y los insumos físicos antes de descontar.</p>
    <div class="controls">${step.machine?check('Máquina: '+step.machine.name+' · v'+step.machine.revision,'machine',false):''}
    ${j.inputs.map((c,i)=>check(`${vname(c.sku)} · ${c.sku} · ${fmt(c.qty)} ${c.unit} · disponibles: ${fmt(M.balance(S,{...j.origin,sku:c.sku}).available)}`,'material'+i,false)).join('')}</div>`,
    d=>commit(action,{id,index,machine:d.machine?step.machine.id:null,materials:j.inputs.filter((_,i)=>d['material'+i])},'Insumos descontados en Kardex.'),'Verificar y descontar');
   const f=dialog.querySelector('form');
   f.oninput=()=>{f.querySelector('[type=submit]').disabled=!!f.querySelector('input:not(:checked)')};
   f.oninput();return
  }
  const label=pass?'Aprobar etapa':action==='job.issue'?'Abrir caso':'Resolver caso';
  modal(label+' · '+esc(step.name),
   (pass?`<div class="controls">${step.controls.map((t,i)=>check(t,'ok'+i,step.checks?.[i])).join('')}</div>`:j.issue?warn(esc(j.issue)):'')+
   area(pass?'Resultado de la revisión':j.issue?'Solución aplicada':'Descripción del problema','note',pass?step.note||'':'')+
   (pass?'<button type="button" data-progress>Guardar avance</button>':'')+
   (pass&&index===j.steps.length-1?info(`Al aprobar se recibirán ${fmt(j.units)} unidades en inventario.`):''),
   d=>commit(action,{id,index,note:d.note,checks:step.controls.map((_,i)=>!!d['ok'+i])}),label);
  if(pass){
   const f=dialog.querySelector('form');
   f.querySelector('[data-progress]').onclick=e=>{
    e.stopPropagation();
    try{
     commit('job.check',{id,index,note:f.elements.note.value,checks:step.controls.map((_,i)=>f.elements['ok'+i].checked)},'Avance guardado.');
     dialog.close();render()
    }catch(err){$('#modalError').textContent=err.message}
   };
   f.oninput=()=>{f.querySelector('[type=submit]').disabled=!!f.querySelector('input:not(:checked)')||!f.elements.note.value.trim()};
   f.oninput()
  }
 }
 function handle(a,id){notice=null;let p=detail?by(S.products,detail):null;switch(a){
 case 'stage.permissions':stagePermissions(id);return;
 case 'design.open':case 'design.return':designEditor(id,a);return;
 case 'job.assign':{
  const j=by(S.jobs,jobId),index=Number(id),step=j.steps[index];
  modal('Responsable · '+esc(step.name),'<p>Solo se muestran usuarios habilitados para esta etapa en Usuarios y roles.</p>'+
   recordPicker('Responsable','user',[['','Equipo autorizado'],...opts(M.responsible(S,j.product,step.key))],step.user||''),
   d=>commit(a,{id:j.id,index,user:d.user}),'Asignar');return
 }
 case 'cart.design':{
  const i=cart.find(x=>x.sku===id);
  modal('Diseño · '+esc(id),`<p>Cada unidad es un cupo. Indica cuántos necesitan diseño del taller. Los demás tienen arte entregado por el cliente.</p>`+
   field('Cupos sin diseño','designs',i.designs||0,'number',true,`min="0" max="${Number(i.qty)}" step="1"`),
   d=>{i.designs=Number(d.designs)},'Guardar');return
 }
 case 'nav':jobId='';queueProduct='';go(id);return;case 'menu':menuOpen=!menuOpen;break;case 'dismiss':break;case 'login':login();return;
 case 'flow.edit':flowEditor(id);return;
 case 'flow.off':confirm('Desactivar cola','Las nuevas ventas volverán a requerir existencias disponibles.','flow.save',{product:id,disable:true});return;
 case 'flow.view':jobId='';queueProduct=id;go('workshop');return;
 case 'queue.add':case 'queue.edit':queueEditor(id);return;
 case 'queue.open':jobId=id;window.scrollTo(0,0);break;
 case 'queue.remove':modal('Retirar plancha vacía','Se quitará esta programación de la cola.',()=>{commit('queue.remove',{id});jobId=''},'Retirar');return;
 case 'queue.start':{
  const line=by(S.queues,id);
  if(!M.assigned(actor(),line.product,line.profile.steps[0].key))throw Error('Sin permiso para iniciar esta plancha.');
  const j=M.queuedJob(S,line);
  modal('Iniciar producción · '+esc(id),`<p>Consumo previsto al verificar la máquina:</p>${inputList(j)}`+area('Observaciones de inicio','note'),
   d=>{jobId=commit('queue.start',{id,note:d.note},'Plancha iniciada.')},'Iniciar lote');return
 }
 case 'logout':endSession();break;
 case 'help':showGuide(root,guideStep===null?Math.max(0,workspacePages().findIndex(item=>item[0]===pane)):null,true);return;
 case 'reset':if(!owner())return;modal('Reiniciar demo','<p>Se perderán los cambios locales y se recuperarán los datos iniciales.</p>',()=>{S=M.initial();try{localStorage.removeItem('perfectwork-demo-v2')}catch{}startSession('u0',null)},'Reiniciar');return;
 case 'product':{
  const match=filter&&by(S.products,id).variants.find(v=>searchText(v.sku+' '+v.name).includes(searchText(filter)));
  showProduct(id,match?.sku);return
 }
 case 'product.sku':showProduct(M.variant(S,id).product.id,id);return;
 case 'backCatalog':detail=null;sku=null;guideStep=null;break;
 case 'tab':
  tab=id;
  render();
  root.querySelector('[data-action=tab][aria-pressed=true]')?.focus({preventScroll:true});
  if(innerWidth<=680)root.querySelector('.product-sheet .panel')?.scrollIntoView({block:'start'});
  return;
 case 'inventory.sku':{
  const [owner,loc]=JSON.parse(id);
  stockScope={owner,loc,sku};go('inventory','ledger');return
 }
 case 'fabricate':case 'materials':
  fabrication={...fabrication,product:p.id,sku:id,routeVersion:'',bomVersion:''};
  fabricationFilters.product=fabricationFilters.sku='';
  go('manufacturing',a==='materials'?'materials':'route');return;
case 'definitions':modal('Definiciones del catálogo',`<p>Las categorías se asocian a productos. Los atributos son definiciones globales, no generan variantes.</p>${['categories','attributes'].map(k=>`<h3 style="margin-top:16px">${k==='categories'?'Categorías':'Atributos'}</h3>${table(['Nombre','Estado','Acciones'],S[k].map(x=>[esc(x.name),tag(x.active?'Activo':'Inactivo','neutral'),x.active?btn('Editar','definition.edit',k+'|'+x.id,'small')+' '+btn('Dar de baja','definition.disable',k+'|'+x.id,'small danger'):'—']))}${btn('+ Nueva definición','definition.add',k,'small')}`).join('')}`,()=>{},'Cerrar');return;
case 'definition.add':edit('Nueva definición',field('Nombre','name'),'definition.add',d=>({...d,kind:id}));return;
case 'definition.edit':{let [kind,x]=id.split('|');edit('Editar definición',field('Nombre','name',by(S[kind],x).name),'definition.edit',d=>({...d,kind,id:x}));return}
case 'definition.disable':{let [kind,x]=id.split('|');confirm('Dar de baja','La definición se conservará en el historial.','definition.disable',{kind,id:x});return}
case 'product.add':modal('Nuevo producto',form(field('Nombre','name')+sel('Tipo','type',Object.entries(types),'sellable')+area('Descripción','desc'))+
 '<h3>Primera variante · opcional</h3>'+form(field('Nombre de variante','presentation','','text',false)+field('SKU único','sku','','text',false)),
 d=>{detail=commit('product.add',d);sku=by(S.products,detail).variants[0]?.sku||null;tab=sku?'Oferta comercial':'Datos'},'Crear producto');return;
case 'product.edit':modal('Editar producto',form(field('Nombre','name',p.name)+area('Descripción','desc',p.desc))+`<h3>Categorías</h3>${S.categories.filter(c=>c.active).map(c=>check(c.name,'cat_'+c.id,p.categoryIds.includes(c.id))).join('')}`,d=>commit('product.edit',{...d,product:p.id,categories:S.categories.filter(c=>d['cat_'+c.id]).map(c=>c.id)}));return;
case 'product.disable':confirm('Dar de baja producto','Se retirarán sus variantes y publicaciones. No se modifica el stock.','product.disable',{product:id});return;
case 'variant.add':modal('Nueva variante',`<p>Producto: <b>${esc(p.name)}</b></p><p class="muted">Usa un código único y un nombre que distinga esta presentación de las demás.</p>`+form(field('SKU único','sku')+field('Nombre de variante','name')),d=>{sku=commit('variant.add',{...d,product:id});tab='Variantes'},'Crear variante');return;
case 'variant.disable':confirm('Dar de baja variante','Se retirarán sus publicaciones. No se modifica el stock.','variant.disable',{product:p.id,sku:id});return;
case 'variant.clear':commit('variant.image',{product:id,sku,remove:true});break;
case 'variant.layout':layoutEditor(id);return;
case 'setup.open':setupSku=id;go('settings');return;
case 'setup.machines':{
 const target=root.querySelector('[data-equipment]').closest('.panel');
 target.querySelector('[data-fold][aria-expanded=false]')?.click();
 target.scrollIntoView({block:'center'});target.querySelector('button').focus({preventScroll:true});return
}
case 'setup.route':fabrication={...fabrication,product:M.variant(S,id).product.id,sku:id,routeVersion:'',bomVersion:''};fabricationFilters.product=fabricationFilters.sku='';go('manufacturing','route');return;
case 'machine.new':machineEditor('',id);return;
case 'machine.edit':machineEditor(id);return;
case 'stage.select':stageMachineEditor(id);return;
case 'stage.clear':commit('stage.assign',{sku:setupSku,key:id,machine:''});break;
case 'size.edit':sizeEditor(id);return;
case 'size.inherit':commit('size.save',{product:M.variant(S,setupSku).product.id,sku:setupSku,inherit:true});break;
case 'layout.clear':confirm('Quitar plancha','Los lotes existentes conservan su distribución.','variant.layout',{product:M.variant(S,id).product.id,sku:id,remove:true});return;
case 'job.new':jobEditor(id);return;
case 'job.open':jobId=id;window.scrollTo(0,0);break;
case 'job.verify':case 'job.pass':case 'job.issue':case 'job.resolve':stageEditor(a,id);return;
case 'variant.image':case 'image.add':modal(a==='variant.image'?'Imagen · '+esc(sku):'Cargar imagen privada',`<label class="field"><span>JPEG o PNG · hasta 5 MiB</span><input type="file" name="file" accept="image/png,image/jpeg" required></label>`,async ()=>{
 const f=dialog.querySelector('[name=file]').files[0];
 if(!f||!['image/png','image/jpeg'].includes(f.type)||f.size>5*1024*1024)throw Error('Formato o tamaño de imagen no válido.');
 const bitmap=await createImageBitmap(f),canvas=document.createElement('canvas');
 const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 commit(a,{product:id,sku,url:canvas.toDataURL(f.type,.82),name:f.name})
},'Cargar');return;
case 'image.remove':confirm('Retirar imagen','La imagen se eliminará de la ficha local.','image.remove',{product:p.id,id});return;
case 'price.history':priceHistory(id);return;case 'publication':{let [company,ch]=id.split('|'),published=!M.offer(S,sku,company,ch)?.published;commit('publication.set',{sku,company,channel:ch,published});break}
case 'customer.add':edit('Nuevo cliente',field('Nombre','name'),'customer.add');return;
case 'customer.edit':edit('Editar cliente',field('Nombre','name',by(S.customers,id).name),'customer.edit',d=>({...d,id}));return;
case 'customer.disable':confirm('Dar de baja cliente','Se excluye de nuevas selecciones; sus pedidos históricos conservan el vínculo.','customer.disable',{id});return;
case 'adminDraft':modal('Nuevo borrador',form(sel('Empresa','company',opts(companies()),companies()[0].id)+sel('Canal','channel',[['web','Web'],['pos','POS']],'web')+recordPicker('Cliente (opcional)','customer',[['','Sin cliente'],...opts(S.customers.filter(c=>c.active))],''))+`<h3>Líneas del pedido</h3>${linesEditor()}`,d=>commit('draft.create',{...d,channel:d.channel==='web'?channel(d.company):'pos',items:readLines()},'Borrador creado sin reservas ni cobros.'),'Guardar borrador');return;
case 'adminOrder':{let o=by(S.orders,id);modal('Editar '+esc(id),`<p>${esc(cname(o.company))} · ${channelName(o.channel)} · ${esc(by(S.customers,o.customer)?.name||'Sin cliente')}</p>${linesEditor(o.items)}`,()=>commit('draft.edit',{id,items:readLines()}),'Guardar líneas');return}
case 'movement':edit('Registrar movimiento',sel('Tipo','kind',[['receipt','Recepción'],['out','Salida'],['adjust','Ajuste con signo']],'receipt')+field('Cantidad','qty','1','number',true,'step="any"')+area('Motivo','reason'),'stock.move',d=>({...scopeKeys(),...d}),'Movimiento registrado en Kardex.');return;
case 'reserve':edit('Crear reserva manual',field('Cantidad','qty','1','number',true,'min="0.000001" step="any"')+field('Referencia única','ref'),'stock.reserve',d=>({...scopeKeys(),...d}),'Reserva activa. Disponible actualizado.');return;
case 'release':confirm('Liberar reserva','Se restituye la cantidad completa al disponible. No se modifica el físico.','stock.release',{id});return;
 case 'template.add':modal('Nueva plantilla',form(field('Nombre','name')),d=>{fabrication.template=commit('template.add',d);fabricationFilters.template=''},'Crear plantilla');return;
 case 'template.archive':{
  const template=by(libraryTemplates(),id);
  if(!template)return;
  modal('Eliminar de la biblioteca · '+esc(template.name),'<p>La plantilla dejará de estar disponible para agregarla a nuevas rutas. Las rutas que ya la usan y sus versiones guardadas se conservan.</p>',()=>{
   commit('template.archive',{id},'Plantilla retirada de la biblioteca.');
   fabrication.template=libraryTemplates()[0]?.id
  },'Eliminar de la biblioteca');
  return
 }
  case 'template.version':stageTemplateEditor(id);return;case 'canvas.route':visualRouteEditor();return;case 'route.reviewTemplate':visualRouteEditor(id);return;case 'route.edit':routeEditor();return;case 'bom.edit':bomEditor();return;
 case 'fab.product':case 'fab.sku':case 'fab.template':case 'fab.routeVersion':case 'fab.bomVersion':selectFabrication(a,id);return;
case 'adminCash.open':case 'adminCash.close':edit(a.endsWith('open')?'Declarar apertura · '+esc(cname(id)):'Declarar cierre · '+esc(cname(id)),field('Importe declarado COP','amount','50000','number',true,'step="0.01"'),a,d=>({...d,company:id}));return;
case 'company.add':edit('Nueva empresa',field('Nombre','name')+field('Modelo comercial','kind'),a);return;
case 'owner.add':edit('Nuevo titular persona natural',field('Nombre de referencia','name'),a);return;case 'location.add':edit('Nueva ubicación',field('Nombre','name'),a);return;
case 'site.add':edit('Nueva sede POS',field('Nombre','name')+sel('Empresa','company',opts(S.companies),S.companies[0].id)+sel('Titular','owner',opts(S.owners),S.owners[0].id)+sel('Ubicación','loc',opts(S.locations),S.locations[0].id),a);return;
case 'site.scope':{let s=by(S.sites,id);edit('Origen de stock · '+esc(s.name),sel('Titular','owner',opts(S.owners),s.owner)+sel('Ubicación','loc',opts(S.locations),s.loc),a,d=>({...d,id}));return}
case 'identityTab':identityTab=id;break;
case 'role.add':case 'role.update':case 'role.copy':roleEditor(a,id);return;
case 'role.assign':assignRole(id);return;
case 'user.add':case 'user.role':accountEditor(a,id);return;
case 'user.disable':confirm('Dar de baja cuenta','La cuenta perderá acceso, incluidas sus asignaciones POS.','user.disable',{id});return;
case 'assignment.set':edit('Asignar acceso POS',sel('Cuenta','user',opts(S.users.filter(u=>u.active)),S.users[0].id)+sel('Sede','site',opts(S.sites),S.sites[0].id)+sel('Perfil','profile',[['cajero','Cajero'],['supervisor','Supervisor']],'cajero'),a);return;
case 'assignment.revoke':{let [user,site]=id.split('|');confirm('Revocar acceso','La cuenta no podrá volver a ingresar a esta sede.','assignment.revoke',{user,site});return}
case 'posCash.open':case 'posCash.close':{let c=M.openCash(S,site().id);edit(a.endsWith('open')?'Abrir caja de sede':'Cerrar caja de sede',field(a.endsWith('open')?'Fondo de apertura COP':'Efectivo contado COP','amount',c?(c.opening+c.income)/100:50000,'number',true,'min="0" step="0.01"'),a);return}
case 'newSale':cart=[];draftId=null;quotation=null;go('sale');return;
case 'cart.add':{let i=cart.find(i=>i.sku===id);if(i)i.qty=Math.round((i.qty+1)*1e6)/1e6;else cart.push({sku:id,qty:1});break}
case 'cart.remove':cart=cart.filter(i=>i.sku!==id);break;
case 'pos.save':saveDraft();cart=[];draftId=null;quotation=null;page='posOrders';pane='drafts';guideStep=null;break;
case 'pos.quote':saveDraft();quotation=M.quote(S,actor(),draftId);notice={text:'Cotización calculada. Revisa el total antes de confirmar.'};break;
case 'quote.edit':quotation=null;break;
case 'pos.confirm':commit('pos.confirm',{id:draftId,quote:quotation},quotation.items.some(i=>i.produce)?'Venta confirmada. Cupos asignados a producción.':'Pedido confirmado. El stock quedó reservado.');cart=[];draftId=null;quotation=null;page='posOrders';pane='confirmed';guideStep=null;break;
case 'posOrder':orderModal(id);return;
}render()}
function guarded(a,id){try{handle(a,id)}catch(e){notice={error:true,text:e.message||String(e)};render()}}
root.addEventListener('click',e=>{let b=e.target.closest('button[data-action]');if(!b||b.disabled)return;guarded(b.dataset.action,b.dataset.id)});
 root.addEventListener('change',e=>{let t=e.target;try{if(t.id==='context'){context=t.value;notice=null;render()}else if(t.name==='stockOwner'||t.name==='stockLoc'){stockScope[({stockOwner:'owner',stockLoc:'loc'})[t.name]]=t.value;render()}else if(t.dataset.cartqty){let i=cart.find(i=>i.sku===t.dataset.cartqty);i.qty=M.num(t.value,6,true);let a=site();let subtotal=x=>{try{return M.amount(x.qty,M.price(S,x.sku,a.company,'pos'))}catch{return null}};let line=[...root.querySelectorAll('[data-lineprice]')].find(x=>x.dataset.lineprice===i.sku);line.textContent=money(subtotal(i));$('#cartTotal').textContent=money(cart.reduce((n,x)=>n+(subtotal(x)||0),0))}}catch(e){notice={error:true,text:e.message};render()}});
 root.addEventListener('input',e=>{let t=e.target;if(t.id==='filter'){filter=t.value;let pos=t.selectionStart;render();let f=$('#filter');f.focus();f.setSelectionRange(pos,pos)}else if(t.name==='bomQty'){const {bomSku}=fabricationScope(),b=S.boms.find(b=>b.sku===bomSku),v=b?.versions.find(v=>String(v.n)===fabrication.bomVersion)||b?.versions.at(-1);if(v&&Number(t.value)>0)$('#bomResult').innerHTML=bomResult(v,Number(t.value));else if($('#bomResult'))$('#bomResult').innerHTML='<p class="muted">Introduce una cantidad positiva.</p>'}});
 dialog.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(!button)return;
  if(button.hasAttribute('data-close')){dialog.close();return}
  const id=button.dataset.id,action=button.dataset.action;
  if(button.hasAttribute('data-fab-choice')){
   const component=button.closest('[data-bom-insumos]');
   const versions=button.closest('[data-route-form-versions]');
   if(component){
    component.parentElement.querySelector('[name=componentSku]').value=id;
    const summary=component.querySelector('summary');
    summary.textContent=vname(id)+' · '+id;
    finishChoice(component,button)
   }else if(versions){
    const row=versions.closest('.routeEdit'),template=by(S.templates,row.dataset.template),version=template.versions.find(v=>v.n===Number(id));
    const next=M.withProcessVersion({overrides:routeOverrides(row)},version);
    row.querySelector('[name=processVersion]').value=next.version;
    row.querySelector('[data-process-version]').textContent='Versión fijada: v'+next.version;
    row.querySelector('.stepOverrides').innerHTML=routeStepOptions(version,next.overrides);
    versions.querySelector('.fab-picker').outerHTML=templateVersionTable(template,next.version);
    versions.querySelector('[aria-pressed=true]').focus()
   }
   return
  }
  if(!action)return;
  if(action==='modal.line'){$('#lines').insertAdjacentHTML('beforeend',lineEditor());return}
  if(action==='modal.remove'){button.closest('.lineEdit,.bomEdit').remove();return}
  if(action==='modal.bom'){
   const rows=$('#bomRows');
   rows.insertAdjacentHTML('beforeend',bomComponent(id,null,true));
   rows.lastElementChild.querySelector('[data-fab-search]').focus();
   return
  }
  dialog.close();
  guarded(action,id)
 });
 dialog.addEventListener('change',e=>{
  const target=e.target;
  if(target.hasAttribute('data-step'))target.setAttribute('data-explicit','');
 });
 dialog.addEventListener('submit',async e=>{e.preventDefault();let f=e.target,data=Object.fromEntries(new FormData(f).entries());let submit=f.querySelector('[type=submit]');submit.disabled=true;try{await modalHandler(data);dialog.close();render()}catch(err){$('#modalError').innerHTML=`<div class="notice error">${esc(err.message||String(err))}</div>`;submit.disabled=false}});
 document.addEventListener('click',e=>{
  const preset=e.target.closest('[data-login-preset]');
  if(preset)updateLogin(preset.closest('[data-profile-picker]'),preset)
 });
 document.addEventListener('change',e=>{
  const picker=e.target.closest('[data-profile-picker]');
  if(picker)updateLogin(picker,null,e.target.name==='loginUser')
 });
 document.addEventListener('input',event=>{
  const input=event.target;
  if(input.hasAttribute('data-list-search')){paginate(input.parentElement.nextElementSibling,0);return}
  if(!input.hasAttribute('data-fab-search'))return;
  if(input.dataset.filterKey)fabricationFilters[input.dataset.filterKey]=input.value;
  paginate(input.closest('.fab-picker').querySelector('.tablewrap'),0)
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target.matches('[data-fab-search],[data-list-search]'))event.preventDefault()
 });
 root.addEventListener('submit',e=>{
  if(e.target.id!=='loginForm')return;
  e.preventDefault();
  const data=new FormData(e.target);
  try{
   startSession(data.get('loginUser'),data.get('loginSite'));
   render();
   root.querySelector('h1').setAttribute('tabindex','-1');
   root.querySelector('h1').focus()
  }catch(error){
   e.target.querySelector('[data-login-error]').textContent=error.message
  }
 });
 // El editor sustituye sus listas al cambiar de proceso, versión o insumo.
 new MutationObserver(()=>prepareLists(dialog)).observe(dialog,{childList:true,subtree:true});
 render();
})();
