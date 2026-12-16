(()=>{
'use strict';
const M=NEXUS,$=s=>document.querySelector(s),root=$('#app'),dialog=$('#modal');let S;try{S=JSON.parse(localStorage.getItem('nexus-demo-v2'))||M.initial()}catch{S=M.initial()}
 const entryMode=location.pathname==='/pos'?'pos':location.pathname==='/login'?'console':'all';
 const sessionKey='nexus-demo-profile';
 let session=null;
 if(entryMode==='all'){
  try{session=JSON.parse(sessionStorage.getItem(sessionKey))}catch{}
 }
 let context='*',page='home',detail=null,sku=null,tab='Datos',filter='',stockScope={owner:'t1',loc:'l1',sku:'DEMO-TAR-001'},fabrication={product:'p2',sku:'',template:'w1',routeVersion:'',bomVersion:''},identityTab='users',cart=[],draftId=null,quotation=null,notice=null,menuOpen=false,modalHandler=null;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const fmt=n=>Number(n).toLocaleString('es-CO',{maximumFractionDigits:6}),money=n=>n==null?'—':(n/100).toLocaleString('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:2,minimumFractionDigits:0}),date=d=>d?new Date(d).toLocaleString('es-CO',{dateStyle:'short',timeStyle:'short'}):'—';
const by=(xs,id)=>xs.find(x=>x.id===id), cname=id=>by(S.companies,id)?.name||id, vname=sku=>{let v=M.variant(S,sku);return v.product.name+' · '+v.name}, channelName=ch=>ch==='pos'?'POS':'Web',channel=c=>c==='pw'?'perfectwork_web':c==='sc'?'supercupos_web':'web',types={sellable:'Vendible',raw_material:'Materia prima',physical:'Físico'};
const labels={home:'Centro de operaciones',catalog:'Catálogo',customers:'Clientes',orders:'Pedidos administrativos',inventory:'Inventario',manufacturing:'Fabricación',adminCash:'Caja administrativa',companies:'Empresas y sedes',identity:'Usuarios y roles',audit:'Auditoría',sale:'Nueva venta',posOrders:'Pedidos de sede',posCash:'Caja POS'};
const icons={home:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',catalog:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',customers:'M4 21v-3a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v3M12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8',orders:'M4 5h16v16H4zM8 3h8v5H8zM8 12h8m-8 4h8',inventory:'M3 12h8v9H3zm10 0h8v9h-8zM8 3h8v7H8z',manufacturing:'M3 3h7v7H3zm11 11h7v7h-7zM6 10v8h8',adminCash:'M3 6h18v14H3zM21 11h-6v5h6',companies:'M3 10l3-6h12l3 6M4 10h16v10H4zm6 10v-6h4v6',identity:'M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6zM8 12l3 3 5-6',audit:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l4 2',sale:'M3 4h3l3 11h10l3-8H7M10 20h.1M18 20h.1',posOrders:'M4 4h16v16H4zM8 9h8m-8 5h8',posCash:'M3 6h18v14H3zM21 11h-6v5h6',menu:'M3 6h18M3 12h18M3 18h18',plus:'M12 4v16M4 12h16',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 6 6',arrow:'M5 12h14m-6-6 6 6-6 6'};const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]||icons.catalog}"/></svg>`;
const actor=()=>M.actor(S,session),can=(p,c)=>M.permit(actor(),p,c),owner=()=>actor().owner,site=()=>actor().site,allowed=()=>M.visible(S,session),companies=()=>S.companies.filter(c=>context==='*'||c.id===context),cashCompanies=()=>S.companies.filter(c=>can('cash:read',c.id)&&(context==='*'||context===c.id));
const btn=(t,a,id='',cls='',disabled=false)=>`<button type="button" class="${cls}" data-action="${a}" data-id="${esc(id)}" ${disabled?'disabled':''}>${t}</button>`,link=(t,a,id='')=>btn(t,a,id,'link'),tag=(t,c='')=>`<span class="badge ${c}">${esc(t)}</span>`,panel=(t,body,actions='')=>`<section class="panel"><div class="panelhead"><h2>${t}</h2>${actions?`<div class="actions">${actions}</div>`:''}</div>${body}</section>`,table=(heads,rows)=>rows.length?`<div class="tablewrap"><table><thead><tr>${heads.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('Sin registros','Aún no hay elementos en este contexto.'),empty=(title,msg)=>`<div class="empty">${icon('catalog')}<h3>${title}</h3><p>${msg}</p></div>`,metric=(t,v,sub,i)=>`<div class="card"><div class="row"><span class="muted">${t}</span><span class="metricicon">${icon(i)}</span></div><div class="metric">${v}</div><small>${sub}</small></div>`,grid=c=>`<div class="grid">${c}</div>`,info=t=>`<div class="notice info">${t}</div>`,warn=t=>`<div class="notice">${t}</div>`;
const options=(xs,v)=>xs.map(([id,n])=>`<option value="${esc(id)}" ${String(id)===String(v)?'selected':''}>${esc(n)}</option>`).join(''),opts=xs=>xs.map(x=>[x.id,x.name]),vopts=()=>M.variants(S).map(v=>[v.sku,v.product.name+' · '+v.sku]),field=(label,name,value='',type='text',required=true,extra='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}></label>`,sel=(label,name,xs,v)=>`<label class="field"><span>${label}</span><select name="${name}">${options(xs,v)}</select></label>`,area=(label,name,value='')=>`<label class="field full"><span>${label}</span><textarea name="${name}" rows="3">${esc(value)}</textarea></label>`,check=(label,name,value)=>`<label class="checkline"><input type="checkbox" name="${name}" ${value?'checked':''}>${esc(label)}</label>`,form=h=>`<div class="form">${h}</div>`;
function commit(a,d={},message='Cambios guardados.'){let out=M.apply(S,session,a,d);S=out.state;try{localStorage.setItem('nexus-demo-v2',JSON.stringify(S))}catch{notice={error:true,text:'Cambios guardados en memoria; almacenamiento local lleno o no disponible.'}}if(!notice?.error)notice={text:message};return out.result}
function modal(title,html,fn,submit='Guardar'){dialog.innerHTML=`<form id="modalForm"><div class="modalhead"><h2>${title}</h2><button type="button" data-close aria-label="Cerrar">×</button></div><div class="modalbody"><div id="modalError" role="alert"></div>${html}</div><div class="modalfoot"><button type="button" data-close>Cancelar</button><button type="submit" class="primary">${submit}</button></div></form>`;modalHandler=fn;dialog.showModal()}
function edit(title,html,action,transform=d=>d,msg){modal(title,form(html),d=>commit(action,transform(d),msg))}
function confirm(title,desc,action,data){modal(title,`<p>${desc}</p>`,()=>commit(action,data),'Confirmar')}
function go(p){if(!allowed().includes(p))return;page=p;detail=null;filter='';notice=null;menuOpen=false;render()}
function showProduct(id,s=null,t='Oferta comercial'){page='catalog';detail=id;sku=s||by(S.products,id)?.variants[0]?.sku||null;tab=t;render()}
function scopeKeys(){return stockScope}const status=o=>o.delivered?tag('Entregado'):o.status==='draft'?tag('Borrador','neutral'):tag('Confirmado');const paid=o=>(o.payments||[]).reduce((n,p)=>n+p.amount,0);const balance=o=>o.total-paid(o);
 function taskCard(title,description,page){return `<button type="button" class="task-card" data-action="nav" data-id="${page}"><span class="profile-icon">${icon(page)}</span><span><strong>${title}</strong><small>${description}</small></span>${icon('arrow')}</button>`}
 function dashboard(){let a=actor();if(a.site){
  const cash=M.openCash(S,a.site.id),orders=S.orders.filter(order=>order.site===a.site.id),supervisor=a.profile==='supervisor';
  const next=!cash?['Abrir caja','Declara el fondo para confirmar ventas y recibir abonos.','posCash']:supervisor?['Revisar caja de la sede','Consulta los abonos del turno y el efectivo esperado.','posCash']:['Preparar una venta','Busca artículos, revisa cantidades y cotiza el pedido.','sale'];
  return panel('Siguiente paso',`<div class="task-grid">${taskCard(...next)}${taskCard('Retomar pedidos','Continúa un borrador, registra un abono o entrega un pedido.','posOrders')}${supervisor||!cash?taskCard('Preparar pedido','Consulta los productos disponibles en esta sede.','sale'):taskCard('Ver caja del turno','Revisa la apertura, los abonos y el efectivo esperado.','posCash')}</div>`)
   +grid(metric('Caja de turno',cash?'Abierta':'Cerrada',a.site.name,'posCash')+metric('Borradores',orders.filter(o=>o.status==='draft').length,'Sin confirmar','orders')+metric('Listos para entregar',orders.filter(o=>o.status==='confirmed'&&!o.delivered&&balance(o)===0).length,'Confirmados con saldo cero','catalog'))
   +panel('Pedidos recientes',orders.length?posOrderRows(orders.slice(-5).reverse()):empty('Aún no hay pedidos','Los pedidos de esta sede aparecerán aquí.'));
 }
 if(!a.owner)return panel('Consultas disponibles',`<div class="task-grid">${allowed().filter(key=>key!=='home').map(key=>taskCard(labels[key],key==='adminCash'?'Consulta aperturas y cierres de las empresas asignadas.':'Consulta las cuentas y los roles que puedes ver.',key)).join('')}</div>${allowed().length===1?empty('Sin módulos asignados','Solicita acceso al administrador.'):''}`);
let cs=companies(),os=S.orders.filter(o=>!o.site&&cs.some(c=>c.id===o.company)),vs=M.variants(S).filter(v=>v.active&&v.product.active),issues=vs.filter(v=>v.product.type==='sellable'&&S.offers.some(o=>o.sku===v.sku&&cs.some(c=>c.id===o.company)&&o.published&&(M.currentPrices(o).length!==1||M.currentPrices(o)[0].amount<=0)));
 return panel('¿Qué quieres hacer?',`<div class="task-grid">${taskCard('Gestionar productos','Crea productos, variantes y precios.','catalog')}${taskCard('Revisar inventario','Consulta existencias o registra movimientos.','inventory')}${taskCard('Configurar fabricación','Diseña etapas y rutas o calcula materiales.','manufacturing')}</div>`)
  +grid(metric('Empresas en contexto',cs.length,'Según el selector superior','companies')+metric('Pedidos en borrador',os.length,'Sin reserva ni cobro','orders')+metric('SKU activos',vs.length,'Catálogo compartido','catalog')+metric('Precios a revisar',issues.length,'En ofertas publicadas','audit'))
  +panel('Precios que requieren atención',issues.length?issues.map(v=>`<div class="item row"><div><b>${esc(v.product.name)}</b><small> · ${esc(v.sku)}</small></div>${btn('Revisar oferta','product',v.product.id,'small')}</div>`).join(''):info('No hay conflictos de precios en las ofertas publicadas del contexto.'))
 }
function offerStatus(o){let ps=M.currentPrices(o);return !o?.published?tag('No publicado','neutral'):ps.length!==1?tag(ps.length?'Precios solapados':'Sin precio','warn'):ps[0].amount<=0?tag('Precio cero','warn'):tag('Precio válido')}
function catalog(){if(!detail){let ps=S.products.filter(p=>(p.name+' '+p.variants.map(v=>v.sku).join(' ')).toLowerCase().includes(filter.toLowerCase()));return panel('Productos compartidos',`<div class="row" style="margin-bottom:14px"><input id="filter" placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU" value="${esc(filter)}"><span class="muted">${ps.length} productos · catálogo global</span></div>`+table(['Producto','Tipo','Variantes','Estado','Acciones'],ps.map(p=>[`<div class="left"><span class="productglyph">${icon('catalog')}</span><div>${link(esc(p.name),'product',p.id)}<br><small>${esc(p.desc)}</small></div></div>`,types[p.type],p.variants.length,tag(p.active?'Activo':'Dado de baja',p.active?'':'neutral'),btn('Abrir ficha','product',p.id,'small')])) ,btn('Definiciones','definitions')+btn('+ Nuevo producto','product.add','','primary'))}
let p=by(S.products,detail),v=p.variants.find(v=>v.sku===sku);return `<div class="row" style="margin-bottom:12px">${link('← Volver al catálogo','backCatalog')}<span class="scope">Ficha global</span></div>`+panel(esc(p.name),`<div class="row"><div><p>${esc(p.desc)}</p><div class="tagrow">${tag(types[p.type],'neutral')}${tag(p.active?'Activo':'Dado de baja',p.active?'':'neutral')}</div></div>${p.active?btn('Editar datos','product.edit',p.id):''}</div><div class="divider"></div><div class="row"><label class="field"><span>Variante seleccionada</span><select id="sku">${options(p.variants.map(v=>[v.sku,v.sku+' · '+v.name]),sku)}</select></label>${p.active?btn('+ Variante','variant.add',p.id):''}</div><div class="tabs" role="navigation" aria-label="Ficha del producto">${['Datos','Variantes','Oferta comercial','Imágenes','Existencias','Fabricación'].map(t=>btn(t,'tab',t,t===tab?'active':'')).join('')}</div>${catalogTab(p,v)}`)}
function catalogTab(p,v){if(tab==='Datos')return `<h3>Categorías</h3><p>${p.categoryIds.map(id=>tag(by(S.categories,id)?.name||id,'neutral')).join(' ')||'Sin categorías'}</p>${p.active?`<div class="divider"></div>${btn('Dar de baja producto','product.disable',p.id,'danger')}`:''}`;
if(tab==='Variantes')return table(['SKU','Nombre','Estado','Acciones'],p.variants.map(v=>[esc(v.sku),esc(v.name),tag(v.active?'Activo':'Dado de baja',v.active?'':'neutral'),v.active?btn('Dar de baja','variant.disable',v.sku,'small danger'):'—']));
if(tab==='Imágenes')return `<div class="grid imagegrid">${p.images.map(i=>`<div class="card"><img alt="${esc(i.name)}" src="${esc(i.url)}"><p>${esc(i.name)}</p>${btn('Retirar','image.remove',i.id,'small danger')}</div>`).join('')}</div>${p.images.length?'':empty('Sin imágenes','Carga una imagen privada para la ficha local.')}${p.active?btn('Añadir imagen','image.add',p.id,'primary'):''}`;
if(!v)return empty('Crea una variante','La oferta, el inventario y la fabricación se configuran por SKU.');if(tab==='Oferta comercial')return `<p class="muted">${esc(v.sku)} · Precio y publicación son independientes; los importes tienen vigencia.</p><div class="divider"></div>${table(['Empresa','Canal','Precio vigente','Estado comercial','Acciones'],companies().flatMap(c=>[channel(c.id),'pos'].map(ch=>{let o=M.offer(S,v.sku,c.id,ch),ps=M.currentPrices(o);return [esc(c.name),channelName(ch),ps.length===1?money(ps[0].amount):'—',offerStatus(o),p.active&&v.active?btn('Precios','price.history',c.id+'|'+ch,'small')+' '+btn(o?.published?'Retirar':'Publicar','publication',c.id+'|'+ch,'small'):'—']})))}${info('El precio histórico no se sobrescribe. Si hay vigencias simultáneas, cotizar queda bloqueado.')}`;
if(tab==='Existencias')return table(['Titular','Ubicación','Físico','Reservado','Disponible'],S.owners.flatMap(o=>S.locations.map(l=>{let b=M.balance(S,{owner:o.id,loc:l.id,sku:v.sku});return [esc(o.name),esc(l.name),fmt(b.physical),fmt(b.reserved),fmt(b.available)]})))+info('La empresa activa no cambia el saldo físico.')+btn('Ver Kardex','inventory.sku',v.sku);
let r=M.route(S,p.id,v.sku),b=S.boms.find(b=>b.sku===v.sku);return `<div class="row"><div><h3>Ruta de fabricación</h3><p>${r.record?tag(r.inherited?'Hereda ruta base':'Ruta propia'):tag('Sin ruta','neutral')}</p></div>${btn('Configurar ruta','fabricate',v.sku)}</div>${r.record?flowView(r.record.versions.at(-1)):''}<div class="divider"><\/div><div class="row"><div><h3>Receta BOM</h3><p>${b?'Versión '+b.versions.at(-1).n:'Sin receta'}</p></div>${btn('Configurar materiales','fabricate',v.sku)}</div>${warn('Configuración solamente. No hay órdenes de taller ejecutables.')}`}
function customers(){let xs=S.customers.filter(c=>c.name.toLowerCase().includes(filter.toLowerCase()));return panel('Directorio global',`<input id="filter" aria-label="Buscar cliente" placeholder="Buscar cliente" value="${esc(filter)}" style="margin-bottom:14px">`+table(['Cliente','Estado','Acciones'],xs.map(c=>[esc(c.name),tag(c.active?'Activo':'Dado de baja',c.active?'':'neutral'),c.active?btn('Editar','customer.edit',c.id,'small')+' '+btn('Dar de baja','customer.disable',c.id,'small danger'):'—'])),btn('+ Nuevo cliente','customer.add','','primary'))}
function orders(){let xs=S.orders.filter(o=>!o.site&&companies().some(c=>c.id===o.company));return panel('Borradores de consola',table(['Pedido','Empresa','Canal','Cliente','Líneas','Acciones'],xs.map(o=>[esc(o.id),esc(cname(o.company)),channelName(o.channel),esc(by(S.customers,o.customer)?.name||'Sin cliente'),o.items.length,btn('Abrir','adminOrder',o.id,'small')]))+info('Los borradores no reservan stock, no fijan precios y no cobran. Un borrador de canal POS no pertenece a una sede.'),btn('+ Nuevo borrador','adminDraft','','primary'))}
function inventory(){let k=stockScope,b=M.balance(S,k),rs=S.reservations.filter(r=>r.owner===k.owner&&r.loc===k.loc&&r.sku===k.sku),ms=S.moves.filter(m=>m.owner===k.owner&&m.loc===k.loc&&m.sku===k.sku).slice().reverse();return panel('Ámbito de inventario',form(sel('Titular','stockOwner',opts(S.owners),k.owner)+sel('Ubicación','stockLoc',opts(S.locations),k.loc)+sel('SKU','stockSku',vopts(),k.sku))+`<p class="muted">${esc(vname(k.sku))}</p>`)+grid(metric('Físico',fmt(b.physical),'Existencias reales','inventory')+metric('Reservado',fmt(b.reserved),'Reservas activas','orders')+metric('Disponible',fmt(b.available),'Físico menos reservado','catalog'))+panel('Acciones de inventario',`<div class="actions">${btn('Registrar movimiento','movement','','primary')}${btn('Crear reserva manual','reserve')}</div>`+info('Los saldos no se duplican por tienda. Las reservas vinculadas a ventas no se liberan manualmente (protección propuesta).'))+panel('Reservas',table(['Referencia','Cantidad','Origen','Estado','Acción'],rs.map(r=>[esc(r.ref),fmt(r.qty),r.origin==='manual'?'Manual':'Pedido',tag(({active:'Activa',released:'Liberada',consumed:'Consumida'})[r.status],r.status==='active'?'':'neutral'),r.status==='active'&&r.origin==='manual'?btn('Liberar','release',r.id,'small'):'—'])))+panel('Kardex',table(['Fecha','Movimiento','Motivo','Saldo físico'],ms.map(m=>[date(m.date),(m.delta>0?'+':'')+fmt(m.delta),esc(m.reason),fmt(m.physical)])))}
function flowView(rev){return `<div class="flow">${rev.processes.map((pr,i)=>{let t=by(S.templates,pr.template),v=t.versions.find(v=>v.n===pr.version);return `<div class="process ${pr.enabled?'':'off'}"><div class="eyebrow">${String(i+1).padStart(2,'0')} · v${pr.version}</div><h3>${esc(t.name)}</h3>${tag(pr.enabled?'Proceso activo':'Omitido',pr.enabled?'':'neutral')}${v.steps.map(st=>`<div class="item">${esc(st.name)} ${tag((pr.overrides[st.key]??st.enabled)&&pr.enabled?'Incluido':'Omitido','neutral')}</div>`).join('')}</div>`}).join('')}</div>`}
 function manufacturing(){
  const p=by(S.products,fabrication.product)||S.products[0];
  const sk=p.variants.some(v=>v.sku===fabrication.sku)?fabrication.sku:null;
  const r=M.route(S,p.id,sk),rev=r.record?.versions.find(v=>String(v.n)===fabrication.routeVersion)||r.record?.versions.at(-1);
  const b=S.boms.find(b=>b.sku===(sk||p.variants[0]?.sku)),bv=b?.versions.find(v=>String(v.n)===fabrication.bomVersion)||b?.versions.at(-1);
  const t=by(S.templates,fabrication.template)||S.templates[0];
  return warn('Configuración de fabricación · no ejecuta órdenes, no reserva ni consume materiales.')
   +panel('Biblioteca de procesos',form(sel('Plantilla','template',opts(S.templates),t.id))+`<div class="item"><h3>${esc(t.name)}</h3>${t.versions.map(v=>`<div class="inset item"><b>Versión ${v.n}</b><p>${v.steps.map(s=>esc(s.name)).join(' → ')}</p><small>${v.links.map(l=>l.map(k=>esc(v.steps.find(s=>s.key===k)?.name||k)).join(' → ')).join(' · ')}</small></div>`).join('')||'Sin versiones'}</div>`,btn('+ Plantilla','template.add')+btn('+ Nueva versión visual','template.version',t.id,'primary'))
   +panel('Ruta de producto',form(sel('Producto','fabProduct',opts(S.products.filter(p=>p.active)),p.id)+sel('Editar ruta para','fabSku',[['','Ruta base'],...p.variants.map(v=>[v.sku,v.sku])],sk||''))+`<div class="item row"><div>${tag(r.record?r.inherited?'Hereda ruta base':'Ruta propia / base':'Sin ruta','neutral')} ${rev?' · versión '+rev.n:''}</div>${r.record?`<label>Historial <select name="routeVersion">${options(r.record.versions.map(v=>[v.n,'v'+v.n]),rev.n)}</select></label>`:''}</div>`+(rev?flowView(rev):empty('Sin ruta','Crea una revisión de ruta.'))+`<div class="actions" style="margin-top:14px">${btn(sk?'Guardar ruta de la variante':'Guardar ruta base','route.edit')}${btn('Editar ruta en canvas','canvas.route','','primary')}</div>`)
   +panel('Receta BOM · '+esc(sk||p.variants[0]?.sku||'Sin SKU'),bv?form(sel('Versión sellada','bomVersion',b.versions.map(v=>[v.n,'v'+v.n]),bv.n)+field('Cantidad a fabricar','bomQty','2','number',true,'min="0.000001" step="any"'))+`<div id="bomResult" style="margin-top:14px">${bomResult(bv,2)}</div>`:empty('Sin receta','Crea una versión sellada de materiales.'),btn('+ Versión BOM','bom.edit','','primary',!p.variants.length))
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
function companySettings(){return panel('Empresas',table(['Empresa','Modelo','Canales'],S.companies.map(c=>[esc(c.name),esc(c.kind),'Web · POS'])),btn('+ Empresa','company.add','','primary'))+panel('Sedes POS',table(['Sede','Empresa','Titular','Ubicación','Acciones'],S.sites.map(s=>[esc(s.name),esc(cname(s.company)),esc(by(S.owners,s.owner)?.name),esc(by(S.locations,s.loc)?.name),btn('Cambiar origen','site.scope',s.id,'small')])),btn('+ Sede','site.add','','primary'))+`<div class="posgrid">${panel('Titulares',S.owners.map(o=>`<div class="item">${esc(o.name)}</div>`).join(''),btn('+ Titular','owner.add'))}${panel('Ubicaciones',S.locations.map(o=>`<div class="item">${esc(o.name)}</div>`).join(''),btn('+ Ubicación','location.add'))}</div>`}
 const permissionLabels={'users:read':'Consultar usuarios','roles:read':'Consultar roles','cash:read':'Consultar caja administrativa'};
 function identity(){
  const manage=owner();
  const tabs=[...(can('users:read','*')?['users']:[]),...(can('roles:read','*')?['roles']:[]),...(manage?['assignments']:[])];
  if(!tabs.includes(identityTab))identityTab=tabs[0];
  const actions=manage?['Acciones']:[];
  const tabsMarkup=tabs.length>1?`<div class="tabs">${tabs.map(t=>btn(({users:'Usuarios',roles:'Roles',assignments:'Asignaciones POS'})[t],'identityTab',t,t===identityTab?'active':'')).join('')}</div>`:'';
  if(identityTab==='users'){
   return tabsMarkup+panel('Cuentas',table(['Nombre','Correo demo','Roles','Estado',...actions],S.users.map(user=>{
    const role=user.owner?'Propietario global':user.roles.map(id=>esc(by(S.roles,id)?.name)).join(', ');
    const controls=!user.owner&&user.active?btn('Cambiar rol','user.role',user.id,'small')+' '+btn('Dar de baja','user.disable',user.id,'small danger'):'—';
    return [esc(user.name),esc(user.email),role,tag(user.active?'Activa':'Inactiva',user.active?'':'neutral'),...(manage?[controls]:[])]
   })),manage?btn('+ Cuenta','user.add','','primary'):'')
  }
  if(identityTab==='roles'){
   return tabsMarkup+panel('Roles delegados',table(['Rol','Permisos y alcance',...actions],S.roles.map(role=>[
    esc(role.name),role.grants.map(grant=>`${esc(permissionLabels[grant.perm]||grant.perm)} · ${esc(grant.company==='*'?'Global':cname(grant.company))}`).join('<br>')||'Sin permisos de consola',
    ...(manage?[btn('Editar','role.update',role.id,'small')]:[])
   ])),manage?btn('+ Rol','role.add','','primary'):'')
  }
  return tabsMarkup+panel('Asignaciones de acceso POS',table(['Usuario','Sede','Perfil','Acciones'],S.assignments.map(a=>[esc(by(S.users,a.user)?.name),esc(by(S.sites,a.site)?.name),a.profile==='cajero'?'Cajero':'Supervisor',btn('Revocar','assignment.revoke',a.user+'|'+a.site,'small danger')])),btn('+ Asignar sede','assignment.set','','primary'))
   +info('Cajero y supervisor operan pedidos y caja de su propia sede. La consola administrativa usa un perfil independiente.')
 }
function audit(){return panel('Actividad local de la demo',table(['Fecha','Actor','Acción','Sede'],S.audit.slice().reverse().map(e=>[date(e.date),esc(by(S.users,e.actor)?.name||e.actor),esc(e.action),esc(by(S.sites,e.site)?.name||'Consola')])))}
function eligiblePOS(){let a=site();return M.variants(S).filter(v=>v.active&&v.product.active&&M.offer(S,v.sku,a.company,'pos')?.published)}
function posSale(){let a=site(),c=M.openCash(S,a.id),vs=eligiblePOS().filter(v=>(v.product.name+' '+v.sku+' '+v.name).toLowerCase().includes(filter.toLowerCase()));let total=cart.reduce((n,i)=>{try{return n+M.amount(i.qty,M.price(S,i.sku,a.company,'pos'))}catch{return n}},0);return `<div class="stepper"><div class="on">1 · Preparar pedido</div><div class="${quotation?'on':''}">2 · Revisar cotización</div><div class="${quotation?'on':''}">3 · Confirmar y reservar</div></div>`+(!c?warn('Caja cerrada. Puedes preparar y cotizar, pero debes abrir caja antes de confirmar. '+link('Abrir caja','nav','posCash')):'')+`<div class="posgrid">${panel('Catálogo de la sede',`<input id="filter" aria-label="Buscar SKU" placeholder="Buscar producto o SKU" value="${esc(filter)}" style="width:100%;margin-bottom:14px"><div class="grid">${vs.map(v=>{let b=M.balance(S,{owner:a.owner,loc:a.loc,sku:v.sku}),o=M.offer(S,v.sku,a.company,'pos'),ps=M.currentPrices(o),eligible=v.product.type==='sellable'&&!S.boms.some(b=>b.sku===v.sku);return `<div class="producttile"><div class="row"><span class="productglyph">${icon('catalog')}</span>${tag(fmt(b.available)+' disp.',b.available?'':'warn')}</div><h3>${esc(v.product.name)}</h3><small>${esc(v.name)} · ${esc(v.sku)}</small><div class="price">${ps.length===1?money(ps[0].amount):'Sin precio'}</div>${eligible?'':tag('No apto para stock','warn')}${btn('+ Agregar','cart.add',v.sku,'small',!!quotation)}</div>`}).join('')||empty('Sin resultados','Busca por otro nombre o SKU.')}</div>`)}${panel(draftId?'Pedido '+esc(draftId):'Pedido nuevo',cart.length?`<div>${cart.map(i=>`<div class="cartline"><div><b>${esc(M.variant(S,i.sku).product.name)}</b><br><small>${esc(i.sku)}</small></div><input type="number" min="0.000001" step="any" aria-label="Cantidad ${esc(i.sku)}" data-cartqty="${esc(i.sku)}" value="${i.qty}" ${quotation?'readonly':''}><span data-lineprice="${esc(i.sku)}">${(()=>{try{return money(M.amount(i.qty,M.price(S,i.sku,a.company,'pos')))}catch{return '—'}})()}</span>${btn('×','cart.remove',i.sku,'small',!!quotation)}</div>`).join('')}</div><div class="row item"><h3>Total ${quotation?'cotizado':'estimado'}</h3><div class="price" id="cartTotal">${money(quotation?quotation.total:total)}</div></div>${quotation?`<div class="notice info">Cotización revisada. Confirmar vuelve a comprobar precio y stock; reserva las líneas juntas.</div><div class="actions">${btn('Confirmar y reservar','pos.confirm','','primary',!c)}${btn('Editar pedido','quote.edit')}</div>`:`<div class="actions">${btn('Guardar borrador','pos.save')}${btn('Cotizar','pos.quote','','primary')}</div>`}`:empty('Tu pedido está vacío','Agrega productos desde el catálogo.'))}</div>`}
function posOrderRows(xs){return table(['Pedido','Estado','Total','Saldo','Acciones'],xs.map(o=>[esc(o.id),status(o),money(o.total),o.status==='draft'?'—':money(balance(o)),btn(o.status==='draft'?'Retomar':'Ver pedido','posOrder',o.id,'small')]))}
function posOrders(){let a=site(),xs=S.orders.filter(o=>o.site===a.id);return panel('Borradores',posOrderRows(xs.filter(o=>o.status==='draft')),btn('+ Nueva venta','newSale','','primary'))+panel('Confirmados',posOrderRows(xs.filter(o=>o.status==='confirmed').slice().reverse()))}
function posCash(){let a=site(),c=M.openCash(S,a.id);return grid(metric('Estado de caja',c?'Abierta':'Cerrada','Sede '+a.name,'posCash')+metric('Fondo',money(c?.opening),'Declarado al abrir','adminCash')+metric('Abonos del turno',money(c?.income),'Efectivo ficticio','orders'))+panel(c?'Cierre de caja':'Apertura de caja',c?`<div class="row"><div><small>Efectivo esperado</small><div class="metric">${money(c.opening+c.income)}</div></div>${btn('Declarar cierre','posCash.close','','primary')}</div>`:`<p>Declara el fondo de inicio de turno.</p>${btn('Abrir caja','posCash.open','','primary')}`)+panel('Historial de la sede',table(['Sesión','Fondo','Abonos','Esperado','Declarado','Diferencia'],S.posCash.filter(c=>c.site===a.id).slice().reverse().map(c=>[esc(c.id)+'<br><small>'+date(c.start)+'</small>',money(c.opening),money(c.income),money(c.opening+c.income),money(c.closing),money(c.difference)])))}
const views={home:dashboard,catalog,customers,orders,inventory,manufacturing,adminCash,companies:companySettings,identity,audit,sale:posSale,posOrders,posCash};const desc={home:'Visibilidad y acciones según tu contexto de trabajo.',catalog:'Productos compartidos, variantes y ofertas independientes.',customers:'Directorio global de clientes.',orders:'Preparación comercial sin afectar existencias ni caja.',inventory:'Control físico, reservas y movimientos por origen.',manufacturing:'Plantillas versionadas, rutas y cálculo teórico de materiales.',adminCash:'Aperturas y cierres declarativos por empresa.',companies:'Estructura organizativa y origen del stock.',identity:'Acceso efectivo y asignaciones independientes por sede.',audit:'Trazabilidad de cambios de la simulación.',sale:'Prepara, cotiza y confirma una venta de stock.',posOrders:'Retoma pedidos y gestiona pagos y entregas de esta sede.',posCash:'Control del efectivo de tu sede.'};
 function render(){
  if(!session){renderLogin();return}
  let a;
  try{a=actor()}catch{endSession();renderLogin();return}
  const modules=allowed(),persona=profileName(a);
  if(!modules.includes(page))page='home';
  const posPages=a.profile==='supervisor'?['home','posCash','posOrders','sale']:['home','sale','posOrders','posCash'];
  const groups=a.site?[['Operación de la sede',posPages]]:[['Espacio de trabajo',['home']],['Ventas y catálogo',['catalog','customers','orders']],['Inventario y fabricación',['inventory','manufacturing']],['Finanzas',['adminCash']],['Administración',['companies','identity','audit']]];
  const nav=groups.map(([group,pages])=>{
   const items=pages.filter(key=>modules.includes(key));
   if(!items.length)return '';
   return `<div class="group">${group}</div>${items.map(key=>`<button class="nav ${page===key?'active':''}" data-action="nav" data-id="${key}" ${page===key?'aria-current="page"':''}>${icon(key)}${key==='home'?'Inicio':labels[key]}</button>`).join('')}`
  }).join('');
  const subtitle=page==='home'?a.site?'Revisa tu turno, retoma pedidos o prepara una venta.':a.owner?'Accede a las tareas de las dos empresas desde un solo lugar.':'Estas son las consultas disponibles para tu perfil.':desc[page];
  const scope=a.site?`<span class="scope">${M.openCash(S,a.site.id)?'Caja abierta':'Caja cerrada'}</span>`:!a.owner?'<span class="scope">Solo lectura</span>':['inventory','catalog','manufacturing'].includes(page)?'<span class="scope">Recurso compartido</span>':'';
  root.innerHTML=`<div class="app">
   <aside class="sidebar ${menuOpen?'show':''}" aria-label="Menú principal">
    <div class="brand"><span class="mark">N</span><div><div class="word">NEXUS</div><div class="subbrand">${a.site?'PUNTO DE VENTA':'CONSOLA ADMINISTRATIVA'}</div></div>${menuOpen?'<button type="button" class="mobile small" data-action="menu" aria-label="Cerrar menú">×</button>':''}</div>
    <nav id="workspace-nav" aria-label="Módulos de tu perfil">${nav}</nav>
    <div class="sidebarfoot"><b>${esc(persona)}</b><div class="muted">${a.site?esc(a.site.name):'Consola administrativa'}</div><div class="actions session-actions">${btn('Salir del perfil','logout','','small')}</div></div>
   </aside>
   <main class="main">
    <header class="top">
     <div class="context"><button type="button" class="mobile small" data-action="menu" aria-label="Abrir menú" aria-controls="workspace-nav" aria-expanded="${menuOpen}">${icon('menu')}</button>
      ${a.owner?`<label class="left"><span class="muted">Empresa</span><select id="context" aria-label="Empresa activa">${options([['*','Administración global'],...opts(S.companies)],context)}</select></label>`:`<div><b>${a.site?esc(a.site.name):esc(persona)}</b><div class="muted">${a.site?esc(cname(a.site.company)):'Solo lectura'}</div></div>`}
     </div>
     <div class="left"><div class="usertext right"><b>${esc(displayName(a.u))}</b><div class="muted">${esc(persona)}</div></div>${btn('Cambiar perfil','login','','small')}</div>
    </header>
    <div class="work">
     <div class="demo-strip"><span><b>Demo</b> · Datos ficticios</span><div class="actions">${btn('Guía rápida','help','','small')}${a.owner?btn('Reiniciar demo','reset','','small'):''}</div></div>
     <div class="pagehead"><div><div class="eyebrow">${a.site?'Punto de venta / '+esc(cname(a.site.company)):a.owner?(context==='*'?'Administración global':esc(cname(context))):'Consola de consulta'}</div><h1>${labels[page]}</h1><p class="muted">${subtitle}</p></div>${scope}</div>
     ${notice?`<div role="status" class="notice ${notice.error?'error':'info'}">${esc(notice.text)} <button type="button" data-action="dismiss" class="small" aria-label="Cerrar aviso">×</button></div>`:''}
     ${views[page]()}<footer class="foot">NEXUS · PerfectWork / Supercupos · Los cambios de la demo se guardan en este navegador.</footer>
    </div>
   </main></div>`
 }
function linesEditor(items=[]){return `<div id="lines" class="stack">${(items.length?items:[{sku:M.variants(S)[0].sku,qty:1}]).map(i=>lineEditor(i)).join('')}</div><div style="margin-top:10px">${btn('+ Línea','modal.line')}</div>`}
function lineEditor(i={sku:M.variants(S)[0].sku,qty:1}){return `<div class="inset lineEdit"><div class="row">${sel('SKU','lineSku',vopts(),i.sku)}${field('Cantidad','lineQty',i.qty,'number',true,'min="0.000001" step="any"')}${btn('Quitar','modal.remove','','small danger')}</div></div>`}
function readLines(){return [...dialog.querySelectorAll('.lineEdit')].map(e=>({sku:e.querySelector('[name=lineSku]').value,qty:e.querySelector('[name=lineQty]').value}))}
function saveDraft(){let items=cart.map(i=>({...i}));if(draftId){let old=by(S.orders,draftId);commit('draft.edit',{id:draftId,items,expected:old.items},'Borrador actualizado.')}else draftId=commit('draft.create',{items},'Borrador guardado. No se ha reservado inventario.');}
 function profileName(a){
  if(a.site)return a.profile==='cajero'?'Cajero POS':'Supervisor POS';
  if(a.owner)return 'Propietario global';
  const modules=M.visible(S,{user:a.u.id,site:null});
  if(modules.includes('adminCash')&&!modules.includes('identity'))return 'Consulta de caja';
  if(modules.includes('identity')&&!modules.includes('adminCash'))return 'Consulta de usuarios y roles';
  return 'Consulta delegada'
 }
 const displayName=user=>user.name.split(' · ')[0];
 function startSession(user,siteId){
  const next={user,site:siteId||null};
  M.actor(S,next);
  session=next;
  try{sessionStorage.setItem(sessionKey,JSON.stringify(next))}catch{}
  if(location.protocol.startsWith('http')&&(location.pathname==='/'||['/login','/pos'].includes(location.pathname)))history.replaceState(null,'','/app');
  context='*';page='home';detail=null;filter='';notice=null;menuOpen=false;cart=[];draftId=null;quotation=null;identityTab='users'
 }
 function endSession(){
  session=null;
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
  return modules.length?'Solo consulta: '+modules.map(key=>labels[key]).join(' y ')+'.':'Esta cuenta no tiene módulos de consola asignados.'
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
   <div class="login-brand"><span class="mark">N</span><div><strong>NEXUS</strong><small>PerfectWork · Supercupos</small></div><span class="scope">Demo</span></div>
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
function priceHistory(id){let [company,ch]=id.split('|'),o=M.offer(S,sku,company,ch);modal('Precios · '+esc(cname(company))+' / '+channelName(ch),table(['Monto','Desde','Hasta'],(o?.prices||[]).map(p=>[money(p.amount),date(p.from),date(p.to)]))+`<div class="divider"></div><h3>Registrar una nueva vigencia</h3>${form(field('Precio COP','amount','','number',true,'min="0" step="0.01"')+field('Válido desde (opcional)','from','','datetime-local',false)+field('Válido hasta (opcional)','to','','datetime-local',false))}${warn('El alta conserva el historial. Una vigencia que se solapa con otra bloqueará la cotización.')}`,d=>commit('price.add',{sku,company,channel:ch,...d}),'Registrar precio')}
// Visual configuration editor. Layout coordinates are presentation-only.
function visualCanvas(mode,id){
 const isRoute=mode==='route',p=by(S.products,fabrication.product),sk=fabrication.sku||null,t=by(S.templates,id),r=isRoute?M.route(S,p.id,sk):null;
 const old=isRoute?r.record?.versions.at(-1):t.versions.at(-1);
  let nodes=isRoute?(old?.processes||[]).map(pr=>({...structuredClone(pr),key:pr.template})):structuredClone(old?.steps??[{key:'inicio',name:'Inicio',enabled:true}]);
  let edges=isRoute?[]:structuredClone(old?.links||[]),selected=nodes[0]?.key||null,connect=null,zoom=1,positions={},serial=0;
 const label=n=>isRoute?by(S.templates,n.template).name:n.name;
 const getV=n=>by(S.templates,n.template).versions.find(v=>v.n===n.version);
 const position=(n,i)=>isRoute?{x:35+i*230,y:95}:positions[n.key]||(positions[n.key]={x:35+(i%4)*220,y:60+Math.floor(i/4)*125});
 const save=()=>{if(isRoute){commit('route.version',{product:p.id,sku:sk,processes:nodes.map(({key,...pr})=>pr)});fabrication.routeVersion=''}else commit('template.version',{id,steps:nodes,links:edges})};
  modal(isRoute?'Editor visual · '+esc(sk||'Ruta base'):'Nueva versión visual · '+esc(t.name),`<p class="muted">${isRoute?'Ordena procesos, selecciona versiones y ajusta etapas por SKU.':'Agrega etapas y ponles un nombre. Para unir dos etapas, selecciona la de origen y elige una etapa de destino.'} Se guardará una nueva ${isRoute?'revisión':'versión'}; las anteriores no cambian.</p><div class="cv-toolbar"><button type="button" data-cv="add">＋ ${isRoute?'Agregar proceso':'Agregar etapa'}</button>${isRoute?'':'<button type="button" data-cv="connect">↗ Conectar etapas</button>'}<button type="button" data-cv="layout">Organizar</button><div class="cv-zoom"><button type="button" data-cv="minus" aria-label="Alejar">−</button><span id="cvZoom">100%</span><button type="button" data-cv="plus" aria-label="Acercar">＋</button></div></div><div id="cvMessage" class="muted" role="status"></div><div class="cv-workspace"><div class="cv-scroll"><div id="cvSpace"><div id="cvStage"></div></div></div><aside class="cv-inspector" id="cvInspector"></aside></div><p class="muted">${isRoute?'Arrastra un proceso horizontalmente o usa las flechas para cambiar su orden. Las conexiones representan la secuencia.':'Arrastra las etapas para acomodarlas. Las posiciones son temporales; las transiciones y etapas sí se guardan.'} No ejecuta órdenes de taller.</p>`,save,isRoute?'Guardar revisión':'Guardar versión');
 dialog.classList.add('cv-dialog');dialog.addEventListener('close',()=>dialog.classList.remove('cv-dialog'),{once:true});
 const stage=dialog.querySelector('#cvStage'),space=dialog.querySelector('#cvSpace'),inspector=dialog.querySelector('#cvInspector');
 function msg(s){dialog.querySelector('#cvMessage').textContent=s}
 function paint(){
  const pts=nodes.map(position),w=Math.max(760,...pts.map(p=>p.x+215)),h=Math.max(350,...pts.map(p=>p.y+125));space.style.width=w*zoom+'px';space.style.height=h*zoom+'px';stage.style.cssText=`width:${w}px;height:${h}px;transform:scale(${zoom})`;
  const links=isRoute?nodes.slice(1).map((n,i)=>[nodes[i].key,n.key]):edges;
  stage.innerHTML=`<svg class="cv-lines" width="${w}" height="${h}" aria-hidden="true"><defs><marker id="cvArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#73988a"/></marker></defs>${links.map(([a,b])=>{let i=nodes.findIndex(n=>n.key===a),j=nodes.findIndex(n=>n.key===b);if(i<0||j<0)return '';let x=pts[i],y=pts[j];let d=i===j?`M${x.x+176} ${x.y+20} C${x.x+230} ${x.y-50} ${x.x+230} ${x.y+105} ${x.x+176} ${x.y+58}`:`M${x.x+176} ${x.y+40} C${x.x+205} ${x.y+40} ${y.x-30} ${y.y+40} ${y.x} ${y.y+40}`;return `<path d="${d}" fill="none" stroke="#73988a" stroke-width="2" marker-end="url(#cvArrow)"/>`}).join('')}</svg>`+nodes.map((n,i)=>`<button type="button" class="cv-node ${selected===n.key?'selected':''} ${n.enabled?'':'off'}" data-node="${esc(n.key)}" style="left:${pts[i].x}px;top:${pts[i].y}px"><span class="cv-port in"></span><span class="cv-port out"></span><small>${isRoute?'PROCESO '+(i+1)+' · v'+n.version:'ETAPA '+(i+1)}</small><strong>${esc(label(n))}</strong><span class="cv-state">${n.enabled?'● Activo':'○ Omitido'}${isRoute?' · '+getV(n).steps.length+' etapas':''}</span></button>`).join('');
  dialog.querySelector('#cvZoom').textContent=Math.round(zoom*100)+'%';
 }
  function inspect(){
   const node=nodes.find(n=>n.key===selected);
   if(!node){
    inspector.innerHTML=`<h3>${isRoute?'Procesos':'Etapas'}</h3><p class="muted">${isRoute?'Selecciona o agrega un proceso.':'Agrega una etapa para empezar.'}</p>`;
    return
   }
   const kind=isRoute?'proceso':'etapa';
   const active=`<label class="checkline"><input type="checkbox" data-cv-field="enabled" ${node.enabled?'checked':''}> ${isRoute?'Proceso activo':'Activa por defecto'}</label>`;
   let details;
   if(isRoute){
    const index=nodes.indexOf(node);
    details=`<label class="field"><span>Versión fijada</span><select data-cv-field="version">${options(by(S.templates,node.template).versions.map(v=>[v.n,'v'+v.n]),node.version)}</select></label><div class="actions"><button type="button" data-cv="left" ${index===0?'disabled':''}>← Antes</button><button type="button" data-cv="right" ${index===nodes.length-1?'disabled':''}>Después →</button></div>${active}<h3>Etapas de la versión</h3>${getV(node).steps.map(st=>`<label class="checkline"><input type="checkbox" data-override="${esc(st.key)}" ${(node.overrides[st.key]??st.enabled)?'checked':''}>${esc(st.name)}</label>`).join('')}`
   }else{
    const destinations=nodes.filter(candidate=>!edges.some(([from,to])=>from===node.key&&to===candidate.key));
    const outgoing=edges.map(([from,to],index)=>{
     if(from!==node.key)return '';
     const name=label(nodes.find(candidate=>candidate.key===to));
     return `<div class="row"><span>${esc(name)}</span><button type="button" data-cv="edge:${index}" aria-label="Quitar transición a ${esc(name)}">×</button></div>`
    }).join('');
    details=`<label class="field"><span>Nombre de la etapa</span><input data-cv-field="name" value="${esc(node.name)}" required></label>${active}<h3>Transiciones salientes</h3><div class="cv-edge-list">${outgoing||'<small>Sin transiciones.</small>'}</div><label class="field"><span>Etapa de destino</span><select id="cvTarget" ${destinations.length?'':'disabled'}>${options([['',destinations.length?'Seleccionar destino':'No quedan destinos'],...destinations.map(candidate=>[candidate.key,label(candidate)+(candidate===node?' (misma etapa)':'')])],'')}</select></label><button type="button" data-cv="link" disabled>Agregar transición</button>`
   }
   inspector.innerHTML=`<div class="eyebrow">${isRoute?'Proceso seleccionado':'Etapa seleccionada'}</div><h3 data-cv-selection>${esc(label(node))}</h3>${details}<hr><button type="button" class="danger" data-cv="remove">Quitar ${kind}</button>`;
  }
 function redraw(){paint();inspect()}
 function linkTo(a,b){if(!a||!b||edges.some(e=>e[0]===a&&e[1]===b)){msg('La transición ya existe o no es válida.');return}edges.push([a,b]);msg('Transición agregada.');redraw()}
 function add(){if(isRoute){let avail=S.templates.filter(t=>t.versions.length&&!nodes.some(n=>n.template===t.id));if(!avail.length){msg('Todas las plantillas disponibles están en la ruta.');return}inspector.innerHTML=`<h3>Agregar proceso</h3><label class="field"><span>Plantilla</span><select id="cvTemplate">${options(opts(avail),avail[0].id)}</select></label><button type="button" class="primary" data-cv="addProcess">Incluir proceso</button>`;return}let key;do{key='etapa_'+(++serial)}while(nodes.some(n=>n.key===key));nodes.push({key,name:'Nueva etapa',enabled:true});selected=key;redraw();inspector.querySelector('[data-cv-field=name]').focus()}
 const workspace=dialog.querySelector('.cv-workspace');
 const controller=new AbortController(),signal=controller.signal;dialog.addEventListener('close',()=>controller.abort(),{once:true});
 dialog.addEventListener('click',e=>{let b=e.target.closest('[data-cv]');if(!b)return;let a=b.dataset.cv,n=nodes.find(n=>n.key===selected);if(a==='add')add();else if(a==='addProcess'){let t=by(S.templates,dialog.querySelector('#cvTemplate').value);nodes.push({key:t.id,template:t.id,version:t.versions.at(-1).n,enabled:true,overrides:{}});selected=t.id;redraw()}else if(a==='connect'){connect=selected;msg(connect?'Selecciona el nodo de destino.':'Selecciona primero una etapa de origen.')}else if(a==='link'){linkTo(selected,dialog.querySelector('#cvTarget').value)}else if(a.startsWith('edge:')){edges.splice(+a.split(':')[1],1);redraw()}else if(a==='remove'&&n){nodes=nodes.filter(x=>x!==n);edges=edges.filter(e=>!e.includes(n.key));selected=nodes[0]?.key||null;connect=null;redraw()}else if(a==='layout'){positions={};paint()}else if(a==='plus'||a==='minus'){zoom=Math.max(.5,Math.min(1.5,zoom+(a==='plus'?.1:-.1)));paint()}else if(n&&(a==='left'||a==='right')){let i=nodes.indexOf(n),j=i+(a==='left'?-1:1);if(j>=0&&j<nodes.length){[nodes[i],nodes[j]]=[nodes[j],nodes[i]];redraw()}}},{signal});
  inspector.addEventListener('input',e=>{
   if(e.target.dataset.cvField!=='name')return;
   const node=nodes.find(n=>n.key===selected);
   node.name=e.target.value.trim();
   inspector.querySelector('[data-cv-selection]').textContent=node.name||'Etapa sin nombre';
   const ownOption=[...inspector.querySelector('#cvTarget').options].find(option=>option.value===node.key);
   if(ownOption)ownOption.textContent=(node.name||'Etapa sin nombre')+' (misma etapa)';
   paint()
  },{signal});
  inspector.addEventListener('change',e=>{
   const target=e.target;
   if(target.id==='cvTarget'){
    inspector.querySelector('[data-cv=link]').disabled=!target.value;
    return
   }
   const node=nodes.find(n=>n.key===selected),field=target.dataset.cvField;
   if(!node)return;
   if(field==='enabled'){node.enabled=target.checked;paint()}
   else if(field==='version'){node.version=+target.value;node.overrides={};redraw()}
   else if(target.dataset.override)node.overrides[target.dataset.override]=target.checked
  },{signal});
 let drag=null;
 stage.addEventListener('pointerdown',e=>{let el=e.target.closest('[data-node]');if(!el||e.button!==0)return;e.preventDefault();let key=el.dataset.node;if(connect){let from=connect;connect=null;linkTo(from,key);return}selected=key;let i=nodes.findIndex(n=>n.key===key),pos=position(nodes[i],i);drag={key,i,x:e.clientX,y:e.clientY,px:pos.x,py:pos.y,moved:false};stage.setPointerCapture(e.pointerId);redraw()},{signal});
 stage.addEventListener('pointermove',e=>{if(!drag)return;let dx=(e.clientX-drag.x)/zoom,dy=(e.clientY-drag.y)/zoom;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(!drag.moved)return;if(isRoute){let el=[...stage.querySelectorAll('[data-node]')].find(n=>n.dataset.node===drag.key);if(el)el.style.transform=`translateX(${dx}px)`}else{positions[drag.key]={x:Math.max(8,drag.px+dx),y:Math.max(8,drag.py+dy)};paint()}},{signal});
 stage.addEventListener('pointerup',e=>{if(!drag)return;if(isRoute&&drag.moved){let j=Math.max(0,Math.min(nodes.length-1,drag.i+Math.round((e.clientX-drag.x)/zoom/230)));let [n]=nodes.splice(drag.i,1);nodes.splice(j,0,n)}drag=null;redraw()},{signal});stage.addEventListener('pointercancel',()=>{drag=null;redraw()},{signal});
  stage.addEventListener('click',e=>{
   const button=e.target.closest('[data-node]');
   if(e.detail!==0||!button)return;
   const key=button.dataset.node;
   if(connect){
    const from=connect;
    connect=null;
    linkTo(from,key)
   }else{
    selected=key;
    redraw()
   }
   stage.querySelector(`[data-node="${CSS.escape(key)}"]`)?.focus()
  },{signal});
 redraw();
}

function routeEditor(){let p=by(S.products,fabrication.product),sk=fabrication.sku||null,r=M.route(S,p.id,sk),old=r.record?.versions.at(-1)?.processes||[];let available=S.templates.filter(t=>t.versions.length);modal('Nueva revisión · '+(sk?esc(sk):'Ruta base'),`<p>Ordena procesos por posición. Selecciona una versión concreta; puedes omitir procesos y pasos. Se guarda una revisión nueva.</p><div id="routeRows" class="stack">${available.map((t,i)=>{let pr=old.find(x=>x.template===t.id),v=t.versions.find(v=>v.n===pr?.version)||t.versions.at(-1);return `<div class="inset routeEdit" data-template="${esc(t.id)}"><div class="row"><b>${esc(t.name)}</b>${check('Incluir en ruta','include',!!pr)}</div>${form(field('Posición','position',pr?old.indexOf(pr)+1:i+old.length+1,'number',true,'min="1" step="1"')+sel('Versión','processVersion',t.versions.map(v=>[v.n,'v'+v.n]),v.n))}${check('Proceso activo','enabled',pr?pr.enabled:true)}<div class="stepOverrides">${v.steps.map(st=>`<label class="checkline"><input type="checkbox" data-step="${esc(st.key)}" ${((pr?.overrides||{})[st.key]??st.enabled)?'checked':''}>${esc(st.name)}</label>`).join('')}</div></div>`}).join('')}</div>`,()=>{let processes=[...dialog.querySelectorAll('.routeEdit')].filter(e=>e.querySelector('[name=include]').checked).sort((a,b)=>+a.querySelector('[name=position]').value-+b.querySelector('[name=position]').value).map(e=>({template:e.dataset.template,version:+e.querySelector('[name=processVersion]').value,enabled:e.querySelector('[name=enabled]').checked,overrides:Object.fromEntries([...e.querySelectorAll('[data-step]')].map(x=>[x.dataset.step,x.checked]))}));commit('route.version',{product:p.id,sku:sk,processes});fabrication.routeVersion=''},'Guardar revisión')}
function bomEditor(){let p=by(S.products,fabrication.product),sk=fabrication.sku||p.variants[0].sku,b=S.boms.find(x=>x.sku===sk);function row(c={sku:M.variants(S).find(v=>v.sku!==sk).sku,qty:1,unit:'m'}){return `<div class="inset bomEdit">${form(sel('Insumo','componentSku',vopts().filter(v=>v[0]!==sk),c.sku)+field('Cantidad por unidad','componentQty',c.qty,'number',true,'min="0.000001" step="any"')+field('Unidad','componentUnit',c.unit))}${btn('Quitar','modal.remove','','small danger')}</div>`}modal('Nueva versión BOM · '+esc(sk),`<p>El cálculo es teórico. No consulta ni afecta stock.</p><div id="bomRows" class="stack">${(b?.versions.at(-1).components||[undefined]).map(c=>row(c)).join('')}</div>${btn('+ Componente','modal.bom',sk)}`,()=>{let components=[...dialog.querySelectorAll('.bomEdit')].map(e=>({sku:e.querySelector('[name=componentSku]').value,qty:e.querySelector('[name=componentQty]').value,unit:e.querySelector('[name=componentUnit]').value}));commit('bom.version',{sku:sk,components});fabrication.bomVersion=''},'Sellar versión')}
function orderModal(id){let o=by(S.orders,id);if(!site()||o?.site!==site().id)throw Error('Pedido fuera de tu sede.');if(o.status==='draft'){cart=o.items.map(i=>({...i}));draftId=id;quotation=null;go('sale');return}let c=M.openCash(S,site().id);modal('Pedido '+esc(o.id),`<div class="row">${status(o)}${tag(o.delivered?'Entregado':balance(o)===0?'Saldo cero · listo para entregar':'Saldo pendiente',balance(o)?'warn':'')}</div><div class="divider"></div>${table(['SKU','Cantidad','Precio fijo','Total'],o.items.map(i=>[esc(i.sku),fmt(i.qty),money(i.price),money(i.total)]))}<div class="grid" style="margin-top:14px">${metric('Total',money(o.total),'Confirmado','orders')}${metric('Abonado',money(paid(o)),'Pagos registrados','posCash')}${metric('Saldo',money(balance(o)),'Pendiente','posCash')}</div><h3>Abonos</h3>${table(['Fecha','Importe','Caja'],o.payments.map(p=>[date(p.date),money(p.amount),esc(p.cash)]))}${o.delivered?info('Entregado el '+date(o.delivered)):balance(o)>0?(c?form(field('Abono en efectivo (COP)','amount',balance(o)/100,'number',true,'min="0.01" step="0.01"')):warn('Abre caja para registrar abonos.')):info('Saldo cero. Registra la entrega para consumir las reservas y descontar el físico.')}`,d=>{if(o.delivered||balance(o)>0&&!c)return;if(balance(o)>0)commit('pos.pay',{id,amount:d.amount},'Abono registrado.');else commit('pos.deliver',{id},'Entrega registrada. Reservas consumidas y stock descontado.')},o.delivered||balance(o)>0&&!c?'Cerrar':balance(o)>0?'Registrar abono':'Registrar entrega')}
function handle(a,id){notice=null;let p=detail?by(S.products,detail):null;switch(a){
 case 'nav':go(id);return;case 'menu':menuOpen=!menuOpen;break;case 'dismiss':break;case 'login':login();return;
 case 'logout':endSession();break;
 case 'help':{
  const a=actor();
  const steps=a.site?['Abre la caja de tu sede con el fondo inicial.','Prepara el pedido, revisa la cotización y confirma para reservar el stock.','Desde Pedidos de sede, registra abonos y entrega cuando el saldo llegue a cero.','Al cerrar la caja, compara el efectivo contado con el esperado.']
   :a.owner?['Crea un producto en Catálogo y agrega al menos una variante.','Registra el saldo inicial desde Inventario, seleccionando ubicación y SKU.','En Fabricación, usa el editor visual para conectar las etapas de una plantilla.','Usa Cambiar perfil para mostrar el POS y los perfiles de consulta.']
   :['Abre una de las consultas de tu inicio.','Usa Cambiar perfil para elegir otra cuenta de demostración.'];
  modal('Guía rápida · '+esc(profileName(a)),`<ol class="quick-guide">${steps.map(step=>`<li>${step}</li>`).join('')}</ol>`,()=>{},'Entendido');return
 }
 case 'reset':if(!owner())return;modal('Reiniciar demo','<p>Se perderán los cambios locales y se recuperarán los datos iniciales.</p>',()=>{S=M.initial();try{localStorage.removeItem('nexus-demo-v2')}catch{}startSession('u0',null)},'Reiniciar');return;
case 'product':showProduct(id);return;case 'backCatalog':detail=null;sku=null;break;case 'tab':tab=id;break;case 'inventory.sku':stockScope.sku=id;go('inventory');return;case 'fabricate':fabrication.product=p.id;fabrication.sku=id;fabrication.routeVersion='';fabrication.bomVersion='';go('manufacturing');return;
case 'definitions':modal('Definiciones del catálogo',`<p>Las categorías se asocian a productos. Los atributos son definiciones globales, no generan variantes.</p>${['categories','attributes'].map(k=>`<h3 style="margin-top:16px">${k==='categories'?'Categorías':'Atributos'}</h3>${table(['Nombre','Estado','Acciones'],S[k].map(x=>[esc(x.name),tag(x.active?'Activo':'Inactivo','neutral'),x.active?btn('Editar','definition.edit',k+'|'+x.id,'small')+' '+btn('Dar de baja','definition.disable',k+'|'+x.id,'small danger'):'—']))}${btn('+ Nueva definición','definition.add',k,'small')}`).join('')}`,()=>{},'Cerrar');return;
case 'definition.add':edit('Nueva definición',field('Nombre','name'),'definition.add',d=>({...d,kind:id}));return;
case 'definition.edit':{let [kind,x]=id.split('|');edit('Editar definición',field('Nombre','name',by(S[kind],x).name),'definition.edit',d=>({...d,kind,id:x}));return}
case 'definition.disable':{let [kind,x]=id.split('|');confirm('Dar de baja','La definición se conservará en el historial.','definition.disable',{kind,id:x});return}
case 'product.add':modal('Nuevo producto',form(field('Nombre','name')+sel('Tipo','type',Object.entries(types),'sellable')+area('Descripción','desc')),d=>{let id=commit('product.add',d);detail=id;sku=null;tab='Datos'},'Crear producto');return;
case 'product.edit':modal('Editar producto',form(field('Nombre','name',p.name)+area('Descripción','desc',p.desc))+`<h3>Categorías</h3>${S.categories.filter(c=>c.active).map(c=>check(c.name,'cat_'+c.id,p.categoryIds.includes(c.id))).join('')}`,d=>commit('product.edit',{...d,product:p.id,categories:S.categories.filter(c=>d['cat_'+c.id]).map(c=>c.id)}));return;
case 'product.disable':confirm('Dar de baja producto','Se retirarán sus variantes y publicaciones. No se modifica el stock.','product.disable',{product:id});return;
case 'variant.add':modal('Nueva variante',form(field('SKU único','sku')+field('Nombre de variante','name')),d=>{sku=commit('variant.add',{...d,product:id});tab='Variantes'},'Crear variante');return;
case 'variant.disable':confirm('Dar de baja variante','Se retirarán sus publicaciones. No se modifica el stock.','variant.disable',{product:p.id,sku:id});return;
case 'image.add':modal('Cargar imagen privada',`<label class="field"><span>JPEG o PNG · hasta 5 MiB</span><input type="file" name="file" accept="image/png,image/jpeg" required></label>`,async d=>{let f=dialog.querySelector('[name=file]').files[0];if(!f||!['image/png','image/jpeg'].includes(f.type)||f.size>5*1024*1024)throw Error('Formato o tamaño de imagen no válido.');let bitmap=await createImageBitmap(f);bitmap.close();let url=await new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});commit('image.add',{product:id,url,name:f.name})},'Cargar');return;
case 'image.remove':confirm('Retirar imagen','La imagen se eliminará de la ficha local.','image.remove',{product:p.id,id});return;
case 'price.history':priceHistory(id);return;case 'publication':{let [company,ch]=id.split('|'),published=!M.offer(S,sku,company,ch)?.published;commit('publication.set',{sku,company,channel:ch,published});break}
case 'customer.add':edit('Nuevo cliente',field('Nombre','name'),'customer.add');return;
case 'customer.edit':edit('Editar cliente',field('Nombre','name',by(S.customers,id).name),'customer.edit',d=>({...d,id}));return;
case 'customer.disable':confirm('Dar de baja cliente','Se excluye de nuevas selecciones; sus pedidos históricos conservan el vínculo.','customer.disable',{id});return;
case 'adminDraft':modal('Nuevo borrador',form(sel('Empresa','company',opts(companies()),companies()[0].id)+sel('Canal','channel',[['web','Web'],['pos','POS']],'web')+sel('Cliente (opcional)','customer',[['','Sin cliente'],...opts(S.customers.filter(c=>c.active))],''))+`<h3>Líneas del pedido</h3>${linesEditor()}`,d=>commit('draft.create',{...d,channel:d.channel==='web'?channel(d.company):'pos',items:readLines()},'Borrador creado sin reservas ni cobros.'),'Guardar borrador');return;
case 'adminOrder':{let o=by(S.orders,id);modal('Editar '+esc(id),`<p>${esc(cname(o.company))} · ${channelName(o.channel)} · ${esc(by(S.customers,o.customer)?.name||'Sin cliente')}</p>${linesEditor(o.items)}`,()=>commit('draft.edit',{id,items:readLines()}),'Guardar líneas');return}
case 'movement':edit('Registrar movimiento',sel('Tipo','kind',[['receipt','Recepción'],['out','Salida'],['adjust','Ajuste con signo']],'receipt')+field('Cantidad','qty','1','number',true,'step="any"')+area('Motivo','reason'),'stock.move',d=>({...scopeKeys(),...d}),'Movimiento registrado en Kardex.');return;
case 'reserve':edit('Crear reserva manual',field('Cantidad','qty','1','number',true,'min="0.000001" step="any"')+field('Referencia única','ref'),'stock.reserve',d=>({...scopeKeys(),...d}),'Reserva activa. Disponible actualizado.');return;
case 'release':confirm('Liberar reserva','Se restituye la cantidad completa al disponible. No se modifica el físico.','stock.release',{id});return;
case 'template.add':modal('Nueva plantilla',form(field('Nombre','name')),d=>{fabrication.template=commit('template.add',d)},'Crear plantilla');return;
 case 'template.version':visualCanvas('template',id);return;case 'canvas.route':visualCanvas('route');return;case 'route.edit':routeEditor();return;case 'bom.edit':bomEditor();return;
case 'adminCash.open':case 'adminCash.close':edit(a.endsWith('open')?'Declarar apertura · '+esc(cname(id)):'Declarar cierre · '+esc(cname(id)),field('Importe declarado COP','amount','50000','number',true,'step="0.01"'),a,d=>({...d,company:id}));return;
case 'company.add':edit('Nueva empresa',field('Nombre','name')+field('Modelo comercial','kind'),a);return;
case 'owner.add':edit('Nuevo titular persona natural',field('Nombre de referencia','name'),a);return;case 'location.add':edit('Nueva ubicación',field('Nombre','name'),a);return;
case 'site.add':edit('Nueva sede POS',field('Nombre','name')+sel('Empresa','company',opts(S.companies),S.companies[0].id)+sel('Titular','owner',opts(S.owners),S.owners[0].id)+sel('Ubicación','loc',opts(S.locations),S.locations[0].id),a);return;
case 'site.scope':{let s=by(S.sites,id);edit('Origen de stock · '+esc(s.name),sel('Titular','owner',opts(S.owners),s.owner)+sel('Ubicación','loc',opts(S.locations),s.loc),a,d=>({...d,id}));return}
case 'identityTab':identityTab=id;break;
case 'role.add':case 'role.update':{let r=id?by(S.roles,id):null;modal(r?'Editar rol':'Nuevo rol',form(field('Nombre del rol','name',r?.name||''))+['users:read','roles:read','cash:read'].map((perm,i)=>{let g=r?.grants.find(g=>g.perm===perm);return `<div class="item">${check(perm,'perm'+i,!!g)}${sel('Ámbito','scope'+i,[['*','Global'],...opts(S.companies)],g?.company||'*')}</div>`}).join(''),d=>commit(a,{id:id||undefined,name:d.name,grants:['users:read','roles:read','cash:read'].flatMap((perm,i)=>d['perm'+i]?[{perm,company:d['scope'+i]}]:[])}));return}
case 'user.add':edit('Nueva cuenta de evaluación',field('Nombre','name')+field('Correo ficticio','email','','email')+sel('Rol','role',opts(S.roles),S.roles[0].id),a);return;
case 'user.role':edit('Cambiar rol',sel('Rol','role',opts(S.roles),by(S.users,id).roles[0]),a,d=>({...d,id}));return;
case 'user.disable':confirm('Dar de baja cuenta','La cuenta perderá acceso, incluidas sus asignaciones POS.','user.disable',{id});return;
case 'assignment.set':edit('Asignar acceso POS',sel('Cuenta','user',opts(S.users.filter(u=>u.active)),S.users[0].id)+sel('Sede','site',opts(S.sites),S.sites[0].id)+sel('Perfil','profile',[['cajero','Cajero'],['supervisor','Supervisor']],'cajero'),a);return;
case 'assignment.revoke':{let [user,site]=id.split('|');confirm('Revocar acceso','La cuenta no podrá volver a ingresar a esta sede.','assignment.revoke',{user,site});return}
case 'posCash.open':case 'posCash.close':{let c=M.openCash(S,site().id);edit(a.endsWith('open')?'Abrir caja de sede':'Cerrar caja de sede',field(a.endsWith('open')?'Fondo de apertura COP':'Efectivo contado COP','amount',c?(c.opening+c.income)/100:50000,'number',true,'min="0" step="0.01"'),a);return}
case 'newSale':cart=[];draftId=null;quotation=null;go('sale');return;
case 'cart.add':{let i=cart.find(i=>i.sku===id);if(i)i.qty=Math.round((i.qty+1)*1e6)/1e6;else cart.push({sku:id,qty:1});break}
case 'cart.remove':cart=cart.filter(i=>i.sku!==id);break;
case 'pos.save':saveDraft();cart=[];draftId=null;quotation=null;page='posOrders';break;
case 'pos.quote':saveDraft();quotation=M.quote(S,actor(),draftId);notice={text:'Cotización calculada. Revisa el total antes de confirmar.'};break;
case 'quote.edit':quotation=null;break;
case 'pos.confirm':commit('pos.confirm',{id:draftId,quote:quotation},'Pedido confirmado. El stock quedó reservado.');cart=[];draftId=null;quotation=null;page='posOrders';break;
case 'posOrder':orderModal(id);return;
}render()}
function guarded(a,id){try{handle(a,id)}catch(e){notice={error:true,text:e.message||String(e)};render()}}
root.addEventListener('click',e=>{let b=e.target.closest('button[data-action]');if(!b||b.disabled)return;guarded(b.dataset.action,b.dataset.id)});
root.addEventListener('change',e=>{let t=e.target;try{if(t.id==='context'){context=t.value;notice=null;render()}else if(t.id==='sku'){sku=t.value;render()}else if(t.name==='stockOwner'||t.name==='stockLoc'||t.name==='stockSku'){stockScope[({stockOwner:'owner',stockLoc:'loc',stockSku:'sku'})[t.name]]=t.value;render()}else if(t.name==='fabProduct'){fabrication.product=t.value;fabrication.sku='';fabrication.routeVersion='';fabrication.bomVersion='';render()}else if(t.name==='fabSku'){fabrication.sku=t.value;fabrication.routeVersion='';fabrication.bomVersion='';render()}else if(['template','routeVersion','bomVersion'].includes(t.name)){fabrication[t.name]=t.value;render()}else if(t.dataset.cartqty){let i=cart.find(i=>i.sku===t.dataset.cartqty);i.qty=M.num(t.value,6,true);let a=site();let subtotal=x=>{try{return M.amount(x.qty,M.price(S,x.sku,a.company,'pos'))}catch{return null}};let line=[...root.querySelectorAll('[data-lineprice]')].find(x=>x.dataset.lineprice===i.sku);line.textContent=money(subtotal(i));$('#cartTotal').textContent=money(cart.reduce((n,x)=>n+(subtotal(x)||0),0))}}catch(e){notice={error:true,text:e.message};render()}});
root.addEventListener('input',e=>{let t=e.target;if(t.id==='filter'){filter=t.value;let pos=t.selectionStart;render();let f=$('#filter');f.focus();f.setSelectionRange(pos,pos)}else if(t.name==='bomQty'){let p=by(S.products,fabrication.product),b=S.boms.find(b=>b.sku===(fabrication.sku||p.variants[0]?.sku)),v=b?.versions.find(v=>String(v.n)===fabrication.bomVersion)||b?.versions.at(-1);if(v&&Number(t.value)>0)$('#bomResult').innerHTML=bomResult(v,Number(t.value));else if($('#bomResult'))$('#bomResult').innerHTML='<p class="muted">Introduce una cantidad positiva.</p>'}});
dialog.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-close')){dialog.close();return}let a=b.dataset.action;if(!a)return;let id=b.dataset.id;if(a==='modal.line'){$('#lines').insertAdjacentHTML('beforeend',lineEditor());return}if(a==='modal.remove'){b.closest('.lineEdit,.bomEdit').remove();return}if(a==='modal.bom'){$('#bomRows').insertAdjacentHTML('beforeend',`<div class="inset bomEdit">${form(sel('Insumo','componentSku',vopts().filter(v=>v[0]!==id),'')+field('Cantidad por unidad','componentQty','1','number',true,'min="0.000001" step="any"')+field('Unidad','componentUnit','m'))}${btn('Quitar','modal.remove','','small danger')}</div>`);return}dialog.close();guarded(a,id)});
 dialog.addEventListener('change',e=>{let t=e.target;if(t.name==='processVersion'){let row=t.closest('.routeEdit'),v=by(S.templates,row.dataset.template).versions.find(v=>v.n===+t.value);row.querySelector('.stepOverrides').innerHTML=v.steps.map(st=>`<label class="checkline"><input type="checkbox" data-step="${esc(st.key)}" ${st.enabled?'checked':''}>${esc(st.name)}</label>`).join('')}});
 dialog.addEventListener('submit',async e=>{e.preventDefault();let f=e.target,data=Object.fromEntries(new FormData(f).entries());let submit=f.querySelector('[type=submit]');submit.disabled=true;try{await modalHandler(data);dialog.close();render()}catch(err){$('#modalError').innerHTML=`<div class="notice error">${esc(err.message||String(err))}</div>`;submit.disabled=false}});
 document.addEventListener('click',e=>{
  const preset=e.target.closest('[data-login-preset]');
  if(preset)updateLogin(preset.closest('[data-profile-picker]'),preset)
 });
 document.addEventListener('change',e=>{
  const picker=e.target.closest('[data-profile-picker]');
  if(picker)updateLogin(picker,null,e.target.name==='loginUser')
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
 render();
})();
