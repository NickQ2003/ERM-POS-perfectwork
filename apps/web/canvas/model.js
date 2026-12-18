/* PerfectWorkModel local demo domain. This is not a production authorization boundary. */
const PerfectWorkModel=(()=>{
 const clone=x=>JSON.parse(JSON.stringify(x)), now=()=>new Date().toISOString(), uid=(s,p)=>p+'-'+String(++s.seq).padStart(4,'0');
 const fail=m=>{throw Error(m)}, check=(v,m)=>{if(!v)fail(m);return v};
 const text=(v,m='Completa el campo obligatorio.')=>{let t=String(v??'').trim();check(t,m);return t};
 const num=(v,dec=6,positive=false)=>{check(v!==''&&v!==null&&v!==undefined,'Introduce una cantidad.');let n=Number(v), scale=10**dec;check(Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*scale))&&Math.abs(n*scale-Math.round(n*scale))<.00001,'Cantidad o precisión no válida.');check(!positive||n>0,'La cantidad debe ser mayor que cero.');return Math.round(n*scale)/scale};
 const q=n=>Math.round(n*1e6)/1e6, cents=v=>Math.round(num(v,2)*100), amount=(n,p)=>{let x=n*p;check(Math.abs(x-Math.round(x))<1e-6&&Number.isSafeInteger(Math.round(x)),'El total no es exacto a centavos.');return Math.round(x)};
 const seed=()=>({seq:100,companies:[{id:'pw',name:'PerfectWork',kind:'Minorista'},{id:'sc',name:'Supercupos',kind:'Mayorista'}],owners:[{id:'t1',name:'Titular de ejemplo'}],locations:[{id:'l1',name:'Almacén central'},{id:'l2',name:'Almacén auxiliar'}],sites:[{id:'s1',name:'Sede PerfectWork',company:'pw',owner:'t1',loc:'l1',active:true},{id:'s2',name:'Sede Supercupos',company:'sc',owner:'t1',loc:'l1',active:true}],roles:[{id:'r1',name:'Lectura de caja PW',grants:[{perm:'cash:read',company:'pw'}]},{id:'r2',name:'Lectura de identidad',grants:[{perm:'users:read',company:'*'},{perm:'roles:read',company:'*'}]},{id:'r3',name:'Operación POS',grants:[]}],users:[{id:'u0',name:'Administración global',email:'owner@demo.local',owner:true,active:true,roles:[]},{id:'u1',name:'Andrea · Caja',email:'andrea@demo.local',active:true,roles:['r3']},{id:'u2',name:'Mateo · Supervisor',email:'mateo@demo.local',active:true,roles:['r3']},{id:'u3',name:'Laura · Finanzas',email:'laura@demo.local',active:true,roles:['r1']},{id:'u4',name:'Camila · Identidad',email:'camila@demo.local',active:true,roles:['r2']}],assignments:[{user:'u1',site:'s1',profile:'cajero'},{user:'u2',site:'s1',profile:'supervisor'},{user:'u2',site:'s2',profile:'cajero'},{user:'u0',site:'s2',profile:'supervisor'}],categories:[{id:'c1',name:'Impresión comercial',active:true},{id:'c2',name:'Gran formato',active:true},{id:'c3',name:'Materiales',active:true}],attributes:[{id:'a1',name:'Acabado',active:true}],products:[{id:'p1',name:'Tarjetas de presentación',type:'sellable',desc:'Pack de 100 tarjetas de presentación.',active:true,categoryIds:['c1'],images:[],variants:[{sku:'DEMO-TAR-001',name:'Mate · 100 unidades',active:true},{sku:'DEMO-TAR-002',name:'Brillante · 100 unidades',active:true}]},{id:'p2',name:'Pendón publicitario',type:'sellable',desc:'Impresión de gran formato bajo pedido.',active:true,categoryIds:['c2'],images:[],variants:[{sku:'DEMO-PEN-001',name:'80 × 120 cm',active:true}]},{id:'p3',name:'Lona para impresión',type:'raw_material',desc:'Insumo por metro.',active:true,categoryIds:['c3'],images:[],variants:[{sku:'DEMO-LONA-MP',name:'Lona estándar',active:true}]},{id:'p4',name:'Stickers adhesivos',type:'sellable',desc:'Pack de 50 unidades.',active:true,categoryIds:['c1'],images:[],variants:[{sku:'DEMO-STK-001',name:'Troquel estándar',active:true}]}],offers:[],balances:[{owner:'t1',loc:'l1',sku:'DEMO-TAR-001',physical:100},{owner:'t1',loc:'l1',sku:'DEMO-TAR-002',physical:35},{owner:'t1',loc:'l1',sku:'DEMO-PEN-001',physical:0},{owner:'t1',loc:'l1',sku:'DEMO-LONA-MP',physical:45},{owner:'t1',loc:'l1',sku:'DEMO-STK-001',physical:8},{owner:'t1',loc:'l2',sku:'DEMO-TAR-001',physical:20}],reservations:[],moves:[],customers:[{id:'cl1',name:'Estudio creativo demo',active:true},{id:'cl2',name:'Comercializadora demo',active:true}],orders:[{id:'BOR-0001',company:'pw',channel:'perfectwork_web',site:null,customer:'cl1',status:'draft',items:[{sku:'DEMO-TAR-001',qty:2}],created:now()},{id:'BOR-0002',company:'sc',channel:'pos',site:null,customer:null,status:'draft',items:[{sku:'DEMO-PEN-001',qty:1}],created:now()}],adminCash:[],posCash:[],templates:[{id:'w1',name:'Preparación',versions:[{n:1,steps:[{key:'arte',name:'Revisar arte',enabled:true},{key:'archivo',name:'Preparar archivo',enabled:true}],links:[['arte','archivo']]}]},{id:'w2',name:'Impresión',versions:[{n:1,steps:[{key:'imp',name:'Imprimir',enabled:true},{key:'cal',name:'Control de calidad',enabled:true}],links:[['imp','cal']]}]}],routes:[{product:'p2',sku:null,versions:[{n:1,processes:[{template:'w1',version:1,enabled:true,overrides:{}},{template:'w2',version:1,enabled:true,overrides:{}}]}]}],boms:[{sku:'DEMO-PEN-001',versions:[{n:1,components:[{sku:'DEMO-LONA-MP',qty:1.1,unit:'m'}]}]}],audit:[]});
 function initial(){let s=seed();for(let p of s.products.filter(p=>p.type==='sellable'))for(let v of p.variants)for(let c of s.companies)for(let ch of [c.id==='pw'?'perfectwork_web':'supercupos_web','pos']){let base={'DEMO-TAR-001':12500,'DEMO-TAR-002':15000,'DEMO-PEN-001':75000,'DEMO-STK-001':18000}[v.sku];s.offers.push({sku:v.sku,company:c.id,channel:ch,published:true,prices:[{id:'seed-'+v.sku+c.id+ch,amount:base*(c.id==='sc'?80:100),from:'2020-01-01T00:00:00.000Z',to:null}]})}return s}
 const get=(xs,id,msg='Registro no encontrado.')=>check(xs.find(x=>x.id===id),msg);
 function actor(s,session){let u=get(s.users,session.user,'Sesión no válida.');check(u.active,'Cuenta inactiva.');if(session.site){let site=get(s.sites,session.site);check(site.active,'Sede inactiva.');let a=check(s.assignments.find(a=>a.user===u.id&&a.site===site.id),'No tienes asignación en esta sede.');return {u,site,profile:a.profile,owner:false,grants:[]}}return {u,site:null,owner:!!u.owner,grants:s.roles.filter(r=>u.roles.includes(r.id)).flatMap(r=>r.grants)}}
 const permit=(a,p,company)=>a.owner||(!a.site&&a.grants.some(g=>g.perm===p&&(g.company==='*'||g.company===company)));
 const permissions=[
  {perm:'catalog:read',module:'catalog',title:'Catálogo',group:'Comercial',summary:'Productos, variantes, códigos SKU y estado. No incluye precios.'},
  {perm:'customers:read',module:'customers',title:'Clientes',group:'Comercial',summary:'Nombres y estado de los clientes del directorio compartido.'},
  {perm:'orders:read',module:'orders',title:'Pedidos administrativos',group:'Pedidos y caja',summary:'Número, canal y cantidad de líneas de los borradores de consola.',scoped:true},
  {perm:'inventory:read',module:'inventory',title:'Inventario',group:'Operaciones',summary:'Unidades físicas, reservadas y disponibles por SKU y almacén.'},
  {perm:'manufacturing:read',module:'manufacturing',title:'Fabricación',group:'Operaciones',summary:'Ruta vigente, procesos activos y materiales por variante.'},
  {perm:'cash:read',module:'adminCash',title:'Caja administrativa',group:'Pedidos y caja',summary:'Estado, fondos e historial de aperturas y cierres. No incluye la caja POS.',scoped:true},
  {perm:'companies:read',module:'companies',title:'Empresas y sedes',group:'Administración',summary:'Empresas, sedes y origen de sus existencias.'},
  {perm:'users:read',module:'identity',title:'Usuarios',group:'Administración',summary:'Nombre, correo de demo, rol y estado de todas las cuentas.'},
  {perm:'roles:read',module:'identity',title:'Roles',group:'Administración',summary:'Permisos y alcance de cada rol, sin acceso a la lista de usuarios.'},
  {perm:'audit:read',module:'audit',title:'Auditoría',group:'Administración',summary:'Historial global de acciones, fechas, responsables y sedes.'}
 ];
 function access(s,grants){
  return permissions.filter(p=>grants.some(g=>g.perm===p.perm&&
   (g.company==='*'||(p.scoped&&s.companies.some(c=>c.id===g.company)))))
 }
 const admin=a=>check(a.owner&&!a.site,'Operación exclusiva del propietario global.'); const pos=a=>check(a.site,'Necesitas una sesión POS asignada.');
 const variants=s=>s.products.flatMap(p=>p.variants.map(v=>({...v,product:p}))); const variant=(s,sku)=>check(variants(s).find(v=>v.sku===sku),'SKU no encontrado.');
 const offer=(s,sku,company,channel)=>s.offers.find(o=>o.sku===sku&&o.company===company&&o.channel===channel);
 const validChannel=(s,c,ch)=>{get(s.companies,c);check(['pos',c==='pw'?'perfectwork_web':c==='sc'?'supercupos_web':'web'].includes(ch),'Canal no válido para esta empresa en la demo.')};
 const currentPrices=(o,at=now())=>(o?.prices||[]).filter(p=>p.from<=at&&(!p.to||at<p.to));
 function eligible(s,sku,c,ch){let v=variant(s,sku),o=offer(s,sku,c,ch);check(v.active&&v.product.active&&o?.published,'SKU inactivo o no publicado para este canal.');return v}
 function price(s,sku,c,ch,at=now()){let ps=currentPrices(offer(s,sku,c,ch),at);check(ps.length===1&&ps[0].amount>0,'Precio vigente inexistente, cero o solapado.');return ps[0].amount}
 const same=(x,k)=>x.owner===k.owner&&x.loc===k.loc&&x.sku===k.sku;
 function balance(s,k){let physical=s.balances.find(x=>same(x,k))?.physical||0,reserved=q(s.reservations.filter(r=>same(r,k)&&r.status==='active').reduce((a,r)=>a+r.qty,0));return {physical,reserved,available:q(physical-reserved)}}
 function scope(s,k){get(s.owners,k.owner);get(s.locations,k.loc);variant(s,k.sku);return {owner:k.owner,loc:k.loc,sku:k.sku}}
 function move(s,k,delta,reason,a){let b=s.balances.find(x=>same(x,k));if(!b){b={...k,physical:0};s.balances.push(b)}check(q(b.physical+delta)>=balance(s,k).reserved,'El movimiento consumiría existencias reservadas o dejaría saldo negativo.');b.physical=q(b.physical+delta);s.moves.push({id:uid(s,'MOV'),...k,delta,physical:b.physical,reason,actor:a.u.id,date:now()})}
 function reserve(s,k,qty,ref,origin){check(balance(s,k).available>=qty,'Stock disponible insuficiente.');check(!s.reservations.some(r=>r.owner===k.owner&&r.ref===ref),'Referencia de reserva duplicada.');let r={id:uid(s,'RES'),...k,qty,ref,origin,status:'active',date:now()};s.reservations.push(r);return r}
 const openCash=(s,site)=>s.posCash.find(c=>c.site===site&&c.open);
 const order=(s,a,id)=>{let o=get(s.orders,id);if(a.site)check(o.site===a.site.id,'Pedido fuera de tu sede.');else admin(a);return o};
 function lines(s,items,c,ch){check(Array.isArray(items)&&items.length,'Agrega al menos una línea.');let seen=new Set();return items.map(i=>{eligible(s,i.sku,c,ch);check(!seen.has(i.sku),'No repitas un SKU en el pedido.');seen.add(i.sku);return {sku:i.sku,qty:num(i.qty,6,true)}})}
 function quote(s,a,id){pos(a);let o=order(s,a,id);check(o.status==='draft','Solo se cotizan borradores.');let items=o.items.map(i=>{let v=eligible(s,i.sku,o.company,'pos');check(v.product.type==='sellable'&&!s.boms.some(b=>b.sku===i.sku),'SKU no elegible para venta desde stock.');let p=price(s,i.sku,o.company,'pos');return {...i,price:p,total:amount(i.qty,p)}});return {id,items,total:items.reduce((n,i)=>n+i.total,0)}}
 function route(s,product,sku){let own=s.routes.find(r=>r.product===product&&r.sku===sku),base=s.routes.find(r=>r.product===product&&!r.sku);return {record:own||base||null,inherited:!!sku&&!own&&!!base}}
 function apply(old,session,action,d={}){let s=clone(old),a=actor(s,session),result=null; const item=()=>get(s.products,d.product);const o=()=>order(s,a,d.id); const k=()=>scope(s,d);const assertDraft=x=>check(x.status==='draft','El pedido confirmado no se puede editar.');const ensureActive=v=>check(v.active,'Registro dado de baja.');
 switch(action){
 case 'company.add':admin(a);s.companies.push({id:uid(s,'EMP'),name:text(d.name),kind:text(d.kind)});break;
 case 'owner.add':case 'location.add':admin(a);s[action==='owner.add'?'owners':'locations'].push({id:uid(s,action==='owner.add'?'TIT':'LOC'),name:text(d.name)});break;
 case 'site.add':admin(a);get(s.companies,d.company);get(s.owners,d.owner);get(s.locations,d.loc);s.sites.push({id:uid(s,'SEDE'),name:text(d.name),company:d.company,owner:d.owner,loc:d.loc,active:true});break;
 case 'site.scope':admin(a);{let site=get(s.sites,d.id);get(s.owners,d.owner);get(s.locations,d.loc);check(!openCash(s,site.id)&&!s.orders.some(o=>o.site===site.id&&o.status==='confirmed'&&!o.delivered),'Cierra caja y entrega pedidos pendientes antes de cambiar el origen (guardarraíl demo).');site.owner=d.owner;site.loc=d.loc;break}
 case 'assignment.set':admin(a);ensureActive(get(s.users,d.user));ensureActive(get(s.sites,d.site));check(['cajero','supervisor'].includes(d.profile),'Perfil inválido.');s.assignments=s.assignments.filter(x=>!(x.user===d.user&&x.site===d.site));s.assignments.push({user:d.user,site:d.site,profile:d.profile});break;
 case 'assignment.revoke':admin(a);s.assignments=s.assignments.filter(x=>!(x.user===d.user&&x.site===d.site));break;
 case 'role.add':case 'role.update':{
  admin(a);
  const editing=action==='role.update';
  check(editing||!d.id,'El identificador del rol se genera automáticamente.');
  const role=editing?get(s.roles,d.id):null;
  const name=text(d.name,'Escribe el nombre del rol.');
  check(!s.roles.some(r=>r!==role&&r.name.trim().toLowerCase()===name.toLowerCase()),'Ya existe un rol con ese nombre.');
  const grants=[];
  for(const {perm,company} of d.grants||[]){
   const spec=check(permissions.find(p=>p.perm===perm),'Permiso no delegable.');
   if(company!=='*'){
    check(spec.scoped,'Este permiso solo admite alcance global.');
    get(s.companies,company)
   }
   check(!grants.some(g=>g.perm===perm&&(g.company===company||g.company==='*'||company==='*')),'Revisa los permisos duplicados.');
   grants.push({perm,company})
  }
  result=role?.id||uid(s,'ROL');
  if(role)Object.assign(role,{name,grants});
  else s.roles.push({id:result,name,grants});
  break
 }
 case 'user.add':admin(a);{let email=text(d.email);check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Correo inválido.');check(!s.users.some(u=>u.email===email),'Correo duplicado.');get(s.roles,d.role);s.users.push({id:uid(s,'USR'),name:text(d.name),email,roles:[d.role],active:true});break}
 case 'user.role':admin(a);{let u=get(s.users,d.id);check(!u.owner,'El propietario global no se modifica.');get(s.roles,d.role);u.roles=[d.role];break}
 case 'user.disable':admin(a);{let u=get(s.users,d.id);check(!u.owner,'No puedes dar de baja al propietario.');u.active=false;s.assignments=s.assignments.filter(x=>x.user!==u.id);break}
 case 'definition.add':case 'definition.edit':case 'definition.disable':admin(a);{check(['categories','attributes'].includes(d.kind),'Tipo no válido.');let xs=s[d.kind];if(action==='definition.add')xs.push({id:uid(s,'DEF'),name:text(d.name),active:true});else{let x=get(xs,d.id);if(action==='definition.edit')x.name=text(d.name);else x.active=false}break}
 case 'product.add':admin(a);check(['physical','raw_material','sellable'].includes(d.type),'Tipo inválido.');result=uid(s,'PRD');s.products.push({id:result,name:text(d.name),type:d.type,desc:d.desc||'',active:true,categoryIds:[],variants:[],images:[]});break;
 case 'product.edit':admin(a);{let p=item();ensureActive(p);p.name=text(d.name);p.desc=d.desc||'';p.categoryIds=(d.categories||[]).filter(id=>s.categories.some(c=>c.id===id&&c.active));break}
 case 'product.disable':admin(a);{let p=item();p.active=false;p.variants.forEach(v=>v.active=false);s.offers.filter(o=>p.variants.some(v=>v.sku===o.sku)).forEach(o=>o.published=false);break}
 case 'variant.add':admin(a);{let p=item(),sku=text(d.sku).toUpperCase();ensureActive(p);check(!variants(s).some(v=>v.sku===sku),'SKU duplicado.');p.variants.push({sku,name:text(d.name),active:true});result=sku;break}
 case 'variant.disable':admin(a);{let v=check(item().variants.find(v=>v.sku===d.sku),'SKU ajeno.');v.active=false;s.offers.filter(o=>o.sku===v.sku).forEach(o=>o.published=false);break}
 case 'image.add':admin(a);check(/^data:image\/(png|jpeg);base64,/.test(d.url)&&d.url.length<7.1e6,'Imagen no válida o supera 5 MiB.');item().images.push({id:uid(s,'IMG'),url:d.url,name:text(d.name)});break;
 case 'image.remove':admin(a);item().images=item().images.filter(x=>x.id!==d.id);break;
 case 'price.add':case 'publication.set':admin(a);{let v=variant(s,d.sku);check(v.active&&v.product.active,'SKU inactivo.');validChannel(s,d.company,d.channel);let of=offer(s,d.sku,d.company,d.channel);if(!of){of={sku:d.sku,company:d.company,channel:d.channel,published:false,prices:[]};s.offers.push(of)}if(action==='publication.set')of.published=!!d.published;else{let p=cents(d.amount);check(p>=0,'Precio no negativo requerido.');let from=d.from?new Date(d.from).toISOString():now(),to=d.to?new Date(d.to).toISOString():null;check(!to||to>from,'Fin de vigencia posterior al inicio requerido.');of.prices.push({id:uid(s,'PREC'),amount:p,from,to})}break}
 case 'customer.add':admin(a);s.customers.push({id:uid(s,'CLI'),name:text(d.name),active:true});break;
 case 'customer.edit':case 'customer.disable':admin(a);{let c=get(s.customers,d.id);ensureActive(c);if(action==='customer.edit')c.name=text(d.name);else c.active=false;break}
 case 'draft.create':{let company=a.site?a.site.company:d.company,ch=a.site?'pos':d.channel;validChannel(s,company,ch);if(!a.site)admin(a);if(!a.site&&d.customer)ensureActive(get(s.customers,d.customer));let items=lines(s,d.items,company,ch);result=uid(s,a.site?'POS':'BOR');s.orders.push({id:result,company,channel:ch,site:a.site?.id||null,customer:a.site?null:d.customer||null,status:'draft',items,created:now()});break}
 case 'draft.edit':{let x=o();assertDraft(x);if(a.site&&d.expected)check(JSON.stringify(d.expected)===JSON.stringify(x.items),'El borrador cambió. Actualiza antes de editar.');x.items=lines(s,d.items,x.company,x.channel);break}
 case 'pos.confirm':{pos(a);let x=o();assertDraft(x);check(openCash(s,a.site.id),'Abre caja para confirmar.');let proposed=quote(s,a,x.id);check(JSON.stringify(d.quote)===JSON.stringify(proposed),'La cotización cambió; vuelve a cotizar.');for(let i of proposed.items){let r=reserve(s,{owner:a.site.owner,loc:a.site.loc,sku:i.sku},i.qty,x.id+'/'+i.sku,x.id);i.reservation=r.id}x.items=proposed.items;x.total=proposed.total;x.status='confirmed';x.confirmed=now();x.payments=[];x.delivered=null;break}
 case 'pos.pay':{pos(a);let x=o(),c=check(openCash(s,a.site.id),'Abre caja para registrar abonos.');check(x.status==='confirmed'&&!x.delivered,'Pedido no disponible para abonos.');let n=cents(d.amount),paid=x.payments.reduce((a,p)=>a+p.amount,0);check(n>0&&n<=x.total-paid,'El abono debe ser positivo y no superar el saldo.');x.payments.push({id:uid(s,'ABO'),amount:n,cash:c.id,date:now()});c.income+=n;break}
 case 'pos.deliver':{pos(a);let x=o();check(x.status==='confirmed'&&!x.delivered,'Pedido no disponible para entrega.');check(x.payments.reduce((a,p)=>a+p.amount,0)===x.total,'El saldo debe ser cero.');for(let i of x.items){let r=get(s.reservations,i.reservation);check(r.status==='active'&&r.qty===i.qty&&r.origin===x.id,'Reserva incompleta o no disponible.');r.status='consumed';move(s,{owner:r.owner,loc:r.loc,sku:r.sku},-r.qty,'Entrega '+x.id,a)}x.delivered=now();break}
 case 'stock.move':admin(a);{let delta=num(d.qty);check(delta!==0,'Movimiento no puede ser cero.');check(['receipt','out','adjust'].includes(d.kind),'Tipo inválido.');if(d.kind==='receipt')delta=Math.abs(delta);if(d.kind==='out')delta=-Math.abs(delta);move(s,k(),delta,text(d.reason),a);break}
 case 'stock.reserve':admin(a);reserve(s,k(),num(d.qty,6,true),text(d.ref),'manual');break;
 case 'stock.release':admin(a);{let r=get(s.reservations,d.id);check(r.origin==='manual','Reserva de pedido: no liberar desde inventario (guardarraíl propuesto).');check(r.status==='active','La reserva ya no está activa.');r.status='released';break}
 case 'adminCash.open':case 'adminCash.close':admin(a);{get(s.companies,d.company);let c=s.adminCash.find(c=>c.company===d.company&&c.open),n=cents(d.amount);if(action.endsWith('open')){check(!c,'Ya existe una caja administrativa abierta.');s.adminCash.push({id:uid(s,'CA'),company:d.company,open:true,opening:n,start:now()})}else{check(c,'No existe caja administrativa abierta.');Object.assign(c,{open:false,closing:n,end:now()})}break}
 case 'posCash.open':case 'posCash.close':{pos(a);let c=openCash(s,a.site.id),n=cents(d.amount);check(n>=0,'Importe no negativo requerido.');if(action.endsWith('open')){check(!c,'Ya hay caja abierta en esta sede.');s.posCash.push({id:uid(s,'CP'),site:a.site.id,open:true,opening:n,income:0,start:now()})}else{check(c,'No hay caja abierta.');Object.assign(c,{open:false,closing:n,difference:n-c.opening-c.income,end:now()})}break}
 case 'template.add':admin(a);result=uid(s,'WF');s.templates.push({id:result,name:text(d.name),versions:[]});break;
 case 'template.archive':admin(a);{
  const template=get(s.templates,d.id,'Plantilla no encontrada.');
  check(!template.archived,'La plantilla ya fue retirada de la biblioteca.');
  template.archived=true;
  break
 }
 case 'template.version':admin(a);{
  const template=get(s.templates,d.id),keys=new Set();
  check(!template.archived,'La plantilla fue retirada de la biblioteca.');
  check(d.steps?.length,'Agrega etapas.');
  const steps=d.steps.map(step=>{
   const key=text(step.key);
   check(!keys.has(key),'Clave de etapa duplicada.');
   keys.add(key);
   return {key,name:text(step.name,'Escribe el nombre de la etapa.'),enabled:!!step.enabled}
  });
  const version={n:template.versions.length+1,steps};
  if(d.groups){
   const remaining=new Set(keys);
   version.groups=d.groups.map(group=>{
    check(group.keys.length,'Cada etapa debe tener al menos una alternativa.');
    for(const key of group.keys)check(remaining.delete(key),'Cada alternativa debe pertenecer a una sola etapa.');
    return {name:text(group.name,'Escribe el nombre de la etapa.'),keys:group.keys}
   });
   check(!remaining.size,'Incluye todas las alternativas en una etapa.');
   version.links=groupLinks(version.groups.map(group=>group.keys))
  }else{
   const seen=new Set();
   version.links=(d.links||[]).map(([a,b])=>{
    check(keys.has(a)&&keys.has(b)&&!seen.has(a+'>'+b),'Transición inválida o duplicada.');
    seen.add(a+'>'+b);
    return [a,b]
   })
  }
  template.versions.push(version);
  break
 }
 case 'route.version':admin(a);{
  const product=item(),sku=d.sku||null;
  if(sku)check(product.variants.some(v=>v.sku===sku&&v.active),'SKU no pertenece al producto.');
  check(d.processes?.length>=1&&d.processes.length<=20,'Agrega entre 1 y 20 procesos.');
  const current=route(s,product.id,sku).record?.versions.at(-1)?.processes??[],seen=new Set();
  const processes=d.processes.map(process=>{
   check(!seen.has(process.template),'Plantilla repetida.');
   seen.add(process.template);
   const template=get(s.templates,process.template),number=Number(process.version);
   check(!template.archived||current.some(p=>p.template===template.id&&p.version===number),'La plantilla fue retirada y solo puede mantenerse en su versión ya asignada.');
   const version=check(template.versions.find(v=>v.n===number),'Versión no disponible.');
   for(const key of Object.keys(process.overrides||{}))check(version.steps.some(step=>step.key===key),'Etapa inválida.');
   return {...process,version:number,enabled:!!process.enabled}
  });
  let record=s.routes.find(r=>r.product===product.id&&r.sku===sku);
  if(!record){record={product:product.id,sku,versions:[]};s.routes.push(record)}
  record.versions.push({n:record.versions.length+1,processes});
  break
 }
 case 'bom.version':admin(a);variant(s,d.sku);check(d.components?.length,'Agrega componentes.');{let seen=new Set(),components=d.components.map(c=>{variant(s,c.sku);check(!seen.has(c.sku)&&c.sku!==d.sku,'Componente repetido o circular directo.');seen.add(c.sku);return {sku:c.sku,qty:num(c.qty,6,true),unit:text(c.unit)}}),b=s.boms.find(b=>b.sku===d.sku);if(!b){b={sku:d.sku,versions:[]};s.boms.push(b)}b.versions.push({n:b.versions.length+1,components});break}
 default:fail('Operación no reconocida.');
 }
 s.audit.push({id:uid(s,'EVT'),action,actor:a.u.id,site:a.site?.id||null,date:now()});return {state:s,result};}
 function visible(s,session){
  const a=actor(s,session);
  if(a.site)return ['home','sale','posOrders','posCash'];
  const items=a.owner?permissions:access(s,a.grants);
  return ['home',...new Set(items.map(p=>p.module))]
 }
 function groupLinks(groups){
  const active=groups.filter(keys=>keys.length);
  return active.slice(1).flatMap((keys,index)=>active[index].flatMap(from=>keys.map(to=>[from,to])))
 }
 function stageLinks(version,overrides={},processEnabled=true){
  if(!processEnabled)return [];
  const active=new Set(version.steps.filter(step=>overrides[step.key]??step.enabled).map(step=>step.key));
  if(version.groups)return groupLinks(version.groups.map(group=>group.keys.filter(key=>active.has(key))));
  return version.links.filter(([from,to])=>active.has(from)&&active.has(to))
 }
 function withProcessVersion(process,version){
  const keys=new Set(version.steps.map(step=>step.key));
  const overrides=Object.fromEntries(Object.entries(process.overrides??{}).filter(([key])=>keys.has(key)));
  return {...process,version:version.n,overrides}
 }
 return {initial,actor,permit,visible,permissions,access,apply,quote,balance,variant,variants,offer,currentPrices,price,route,clone,openCash,num,cents,amount,stageLinks,withProcessVersion};
})();
if(typeof module!=='undefined')module.exports=PerfectWorkModel;
