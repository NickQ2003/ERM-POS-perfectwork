/* PerfectWorkModel local demo domain. This is not a production authorization boundary. */
const PerfectWorkModel=(()=>{
 const clone=x=>JSON.parse(JSON.stringify(x)), now=()=>new Date().toISOString(), uid=(s,p)=>p+'-'+String(++s.seq).padStart(4,'0');
 const fail=m=>{throw Error(m)}, check=(v,m)=>{if(!v)fail(m);return v};
 const text=(v,m='Completa el campo obligatorio.')=>{let t=String(v??'').trim();check(t,m);return t};
 const num=(v,dec=6,positive=false)=>{check(v!==''&&v!==null&&v!==undefined,'Introduce una cantidad.');let n=Number(v), scale=10**dec;check(Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*scale))&&Math.abs(n*scale-Math.round(n*scale))<.00001,'Cantidad o precisión no válida.');check(!positive||n>0,'La cantidad debe ser mayor que cero.');return Math.round(n*scale)/scale};
 const q=n=>Math.round(n*1e6)/1e6, cents=v=>Math.round(num(v,2)*100), amount=(n,p)=>{let x=n*p;check(Math.abs(x-Math.round(x))<1e-6&&Number.isSafeInteger(Math.round(x)),'El total no es exacto a centavos.');return Math.round(x)};
 const seed=()=>({seq:100,companies:[{id:'pw',name:'PerfectWork',kind:'Minorista'},{id:'sc',name:'Supercupos',kind:'Mayorista'}],owners:[{id:'t1',name:'Titular de ejemplo'}],locations:[{id:'l1',name:'Almacén central'},{id:'l2',name:'Almacén auxiliar'}],sites:[{id:'s1',name:'Sede PerfectWork',company:'pw',owner:'t1',loc:'l1',active:true},{id:'s2',name:'Sede Supercupos',company:'sc',owner:'t1',loc:'l1',active:true}],roles:[{id:'r1',name:'Lectura de caja PW',grants:[{perm:'cash:read',company:'pw'}]},{id:'r2',name:'Lectura de identidad',grants:[{perm:'users:read',company:'*'},{perm:'roles:read',company:'*'}]},{id:'r3',name:'Operación POS',grants:[]}],users:[{id:'u0',name:'Administración global',email:'owner@demo.local',owner:true,active:true,roles:[]},{id:'u1',name:'Andrea · Caja',email:'andrea@demo.local',active:true,roles:['r3']},{id:'u2',name:'Mateo · Supervisor',email:'mateo@demo.local',active:true,roles:['r3']},{id:'u3',name:'Laura · Finanzas',email:'laura@demo.local',active:true,roles:['r1']},{id:'u4',name:'Camila · Identidad',email:'camila@demo.local',active:true,roles:['r2']}],assignments:[{user:'u1',site:'s1',profile:'cajero'},{user:'u2',site:'s1',profile:'supervisor'},{user:'u2',site:'s2',profile:'cajero'},{user:'u0',site:'s2',profile:'supervisor'}],categories:[{id:'c1',name:'Impresión comercial',active:true},{id:'c2',name:'Gran formato',active:true},{id:'c3',name:'Materiales',active:true}],attributes:[{id:'a1',name:'Acabado',active:true}],products:[{id:'p1',name:'Tarjetas de presentación',type:'sellable',desc:'Pack de 100 tarjetas de presentación.',active:true,categoryIds:['c1'],images:[],variants:[{sku:'DEMO-TAR-001',name:'Mate · 100 unidades',active:true},{sku:'DEMO-TAR-002',name:'Brillante · 100 unidades',active:true}]},{id:'p2',name:'Pendón publicitario',type:'sellable',desc:'Impresión de gran formato bajo pedido.',active:true,categoryIds:['c2'],images:[],variants:[{sku:'DEMO-PEN-001',name:'80 × 120 cm',active:true}]},{id:'p3',name:'Lona para impresión',type:'raw_material',desc:'Insumo por metro.',active:true,categoryIds:['c3'],images:[],variants:[{sku:'DEMO-LONA-MP',name:'Lona estándar',active:true}]},{id:'p4',name:'Stickers adhesivos',type:'sellable',desc:'Pack de 50 unidades.',active:true,categoryIds:['c1'],images:[],variants:[{sku:'DEMO-STK-001',name:'Troquel estándar',active:true}]}],offers:[],balances:[{owner:'t1',loc:'l1',sku:'DEMO-TAR-001',physical:100},{owner:'t1',loc:'l1',sku:'DEMO-TAR-002',physical:35},{owner:'t1',loc:'l1',sku:'DEMO-PEN-001',physical:0},{owner:'t1',loc:'l1',sku:'DEMO-LONA-MP',physical:45},{owner:'t1',loc:'l1',sku:'DEMO-STK-001',physical:8},{owner:'t1',loc:'l2',sku:'DEMO-TAR-001',physical:20}],reservations:[],moves:[],customers:[{id:'cl1',name:'Estudio creativo demo',active:true},{id:'cl2',name:'Comercializadora demo',active:true}],orders:[{id:'BOR-0001',company:'pw',channel:'perfectwork_web',site:null,customer:'cl1',status:'draft',items:[{sku:'DEMO-TAR-001',qty:2}],created:now()},{id:'BOR-0002',company:'sc',channel:'pos',site:null,customer:null,status:'draft',items:[{sku:'DEMO-PEN-001',qty:1}],created:now()}],adminCash:[],posCash:[],templates:[{id:'w1',name:'Preparación',versions:[{n:1,steps:[{key:'arte',name:'Revisar arte',enabled:true},{key:'archivo',name:'Preparar archivo',enabled:true}],links:[['arte','archivo']]}]},{id:'w2',name:'Impresión',versions:[{n:1,steps:[{key:'imp',name:'Imprimir',enabled:true},{key:'cal',name:'Control de calidad',enabled:true}],links:[['imp','cal']]}]}],routes:[{product:'p2',sku:null,versions:[{n:1,processes:[{template:'w1',version:1,enabled:true,overrides:{}},{template:'w2',version:1,enabled:true,overrides:{}}]}]}],boms:[{sku:'DEMO-PEN-001',versions:[{n:1,components:[{sku:'DEMO-LONA-MP',qty:1.1,unit:'m'}]}]}],audit:[]});
 function initial(){let s=seed();for(let p of s.products.filter(p=>p.type==='sellable'))for(let v of p.variants)for(let c of s.companies)for(let ch of [c.id==='pw'?'perfectwork_web':'supercupos_web','pos']){let base={'DEMO-TAR-001':12500,'DEMO-TAR-002':15000,'DEMO-PEN-001':75000,'DEMO-STK-001':18000}[v.sku];s.offers.push({sku:v.sku,company:c.id,channel:ch,published:true,prices:[{id:'seed-'+v.sku+c.id+ch,amount:base*(c.id==='sc'?80:100),from:'2020-01-01T00:00:00.000Z',to:null}]})}return upgrade(s)}
 function upgrade(s){
  upgradeQueues(s);
  if(s.designs)return s;
  s.designs=[];
  const press=s.users.find(u=>u.id==='press');
  if(press)press.stageAccess={cup:['w1:1:arte','w1:1:archivo','w2:1:imp','w2:1:cal']};
  if(!s.users.some(u=>u.email==='diseno@demo.local')){
   s.users.push({id:'designer',name:'Diseño · Taller',email:'diseno@demo.local',active:true,roles:['press'],stageAccess:{cup:['design','approve']}})
  }
  for(const j of s.jobs){
   j.product=variant(s,j.sku).product.id;
   j.consumed=true
  }
  return s
 }
 function upgradeQueues(s){
  if(s.queues)return s;
  upgradeMachines(s);
  s.queues=[];
  const cup=s.products.find(p=>p.id==='cup'),sample=cup?.variants.find(v=>v.sku==='SC-MILLAR');
  if(sample?.active&&cup.active&&sample.layout&&printingMachine(s,sample)){
   cup.flow={sku:sample.sku,target:0};
   if(!variants(s).some(v=>v.sku==='SC-MILLAR-B'))cup.variants.push({sku:'SC-MILLAR-B',name:'Mate · millar · diseño B',active:true});
   for(const v of cup.variants.filter(v=>['SC-MILLAR','SC-MILLAR-B'].includes(v.sku))){
    if(!offer(s,v.sku,'sc','pos'))s.offers.push({sku:v.sku,company:'sc',channel:'pos',published:true,prices:[{id:'demo-'+v.sku,amount:3500000,from:'2020-01-01T00:00:00.000Z',to:null}]})
   }
  }
  return s
 }
 function upgradeMachines(s){
  if(s.machines)return s;
  upgradeJobs(s);
  s.machines=[
   {id:'offset',name:'Offset 01',kind:'print',maxW:500,maxH:350,margin:5,gap:2,extra:3,rotate:true,revision:1},
   {id:'prepress',name:'Estación de preprensa',kind:'other',revision:1}
  ];
  for(const p of s.products)for(const v of p.variants){
   if(!v.layout)continue;
   const {width,height,bleed,pieces,n}=v.layout;
   const sample=p.id==='cup'&&v.sku==='SC-MILLAR'&&n===1;
   if(sample)p.size={width,height,bleed,pieces};
   else v.size={width,height,bleed,pieces};
   if(sample&&stages(s,{...v,product:p}).some(x=>x.key==='w2:1:imp'))v.equipment={'w2:1:imp':'offset'}
  }
  return s
 }
 function upgradeJobs(s){
  if(s.jobs)return s;
  s.jobs=[];
  for(const [id,name,perm] of [['planner','Planificación de producción','job:start'],['press','Operario de producción','job:pass']]){
   s.roles.push({id,name,grants:[{perm,company:'*'}]});
   s.users.push({id,name,email:id+'@demo.local',active:true,roles:[id]})
  }
  if(variants(s).some(v=>['SC-PAPEL','SC-MILLAR'].includes(v.sku)))return s;
  s.products.push(
   {id:'paper',type:'raw_material',name:'Papel para impresión',active:true,desc:'Inventario por pliego.',images:[],categoryIds:[],variants:[{sku:'SC-PAPEL',name:'Pliego 500 × 350 mm',active:true}]},
   {id:'cup',type:'sellable',name:'Cupo diario · presentación',desc:'Ejemplo de Supercupos, un diseño por cupo.',active:true,images:[],categoryIds:[],variants:[{sku:'SC-MILLAR',name:'Mate · millar',active:true,layout:{n:1,material:'SC-PAPEL',width:90,height:54,pieces:1000,sheetW:500,sheetH:350,margin:5,gap:2,bleed:2,extra:3,rotate:true}}]});
  s.balances.push({owner:'t1',loc:'l1',sku:'SC-PAPEL',physical:3000});
  s.routes.push({product:'cup',sku:null,versions:[{n:1,processes:seed().routes[0].versions[0].processes}]});
  return s
 }
 const get=(xs,id,msg='Registro no encontrado.')=>check(xs.find(x=>x.id===id),msg);
 function actor(s,session){let u=get(s.users,session.user,'Sesión no válida.');check(u.active,'Cuenta inactiva.');if(session.site){let site=get(s.sites,session.site);check(site.active,'Sede inactiva.');let a=check(s.assignments.find(a=>a.user===u.id&&a.site===site.id),'No tienes asignación en esta sede.');return {u,site,profile:a.profile,owner:false,grants:[]}}return {u,site:null,owner:!!u.owner,grants:s.roles.filter(r=>u.roles.includes(r.id)).flatMap(r=>r.grants)}}
 const permit=(a,p,company)=>a.owner||(!a.site&&a.grants.some(g=>g.perm===p&&(g.company==='*'||g.company===company)));
 const permissions=[
  {perm:'job:start',module:'workshop',title:'Planificar producción',group:'Taller · escritura',summary:'Programar planchas, ajustar cupos e iniciar trabajos manuales de cualquier empresa.'},
  {perm:'job:pass',module:'workshop',title:'Validar producción',group:'Taller · escritura',summary:'Trabajar solo en las etapas asignadas a la cuenta. Configura sus permisos en Usuarios → Etapas.'},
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
 function lines(s,items,c,ch){
  check(Array.isArray(items)&&items.length,'Agrega al menos una línea.');
  const seen=new Set();
  return items.map(i=>{
   const v=eligible(s,i.sku,c,ch);
   check(!seen.has(i.sku),'No repitas un SKU en el pedido.');seen.add(i.sku);
   const qty=num(i.qty,6,true),designs=num(i.designs||0,0);
   check(designs>=0&&designs<=qty&&(!designs||v.product.flow),'Revisa cuántos cupos necesitan diseño.');
   return {sku:i.sku,qty,...(designs?{designs}:{})}
  })
 }
 function assigned(a,product,key){
  return a.owner||!!(key&&permit(a,'job:pass')&&a.u.stageAccess?.[product]?.includes(key))
 }
 function stageOptions(s,product){
  const p=get(s.products,product);
  const options=new Map([['design','Diseñar'],['approve','Registrar aprobación del cliente']]);
  const add=steps=>steps.forEach(t=>{
   if(t.key)options.set(t.key,`${t.process} v${t.version} · ${t.name}`)
  });
  for(const v of p.variants)add(stages(s,{...v,product:p}));
  for(const line of s.queues)if(line.product===product)add(line.profile.steps);
  for(const j of s.jobs)if(j.product===product)add(j.steps);
  return [...options]
 }
 function canStep(a,j,step){
  return assigned(a,j.product,step?.key)&&(!step?.user||step.user===a.u.id||a.owner)
 }
 function responsible(s,product,key){
  return s.users.filter(u=>u.active&&!u.owner&&assigned(actor(s,{user:u.id}),product,key))
 }
 function needsVerification(j){
  return !j.consumed&&j.index===j.consumeAt
 }
 function quote(s,a,id){
  pos(a);
  const o=order(s,a,id);
  check(o.status==='draft','Solo se cotizan borradores.');
  const items=o.items.map(i=>{
   const v=eligible(s,i.sku,o.company,'pos'),produce=!!v.product.flow;
   check(v.product.type==='sellable'&&(produce||!s.boms.some(b=>b.sku===i.sku)),'SKU no elegible para venta desde stock.');
   if(produce){
    check(Number.isInteger(i.qty)&&i.qty<=10000,'Indica un número entero de cupos (máximo 10.000 por línea).');
    flowProfile(s,i.sku)
   }
   const p=price(s,i.sku,o.company,'pos');
   return {...i,price:p,total:amount(i.qty,p),...(produce?{produce:true}:{})}
  });
  return {id,items,total:items.reduce((n,i)=>n+i.total,0)}
 }
 function route(s,product,sku){let own=s.routes.find(r=>r.product===product&&r.sku===sku),base=s.routes.find(r=>r.product===product&&!r.sku);return {record:own||base||null,inherited:!!sku&&!own&&!!base}}
 function apply(old,session,action,d={}){let s=clone(old),a=actor(s,session),result=null; const item=()=>get(s.products,d.product);const o=()=>order(s,a,d.id); const k=()=>scope(s,d);const assertDraft=x=>check(x.status==='draft','El pedido confirmado no se puede editar.');const ensureActive=v=>check(v.active,'Registro dado de baja.');
 switch(action){
 case 'stage.permissions':{
  admin(a);
  const user=get(s.users,d.user);
  check(user.active&&!user.owner&&permit(actor(s,{user:user.id}),'job:pass'),'Selecciona una cuenta de producción.');
  for(const {product,keys} of d.changes||[d]){
   const options=stageOptions(s,product);
   check(Array.isArray(keys)&&keys.every(k=>options.some(([key])=>key===k)),'Etapa inválida.');
   (user.stageAccess??={})[product]=[...new Set(keys)]
  }
  break
 }
 case 'job.assign':{
  admin(a);
  const j=get(s.jobs,d.id),step=j.steps[d.index];
  check(step&&d.index>=j.index,'Etapa ya terminada.');
  check(!d.user||responsible(s,j.product,step.key).some(u=>u.id===d.user),'El usuario no tiene permiso para esta etapa.');
  step.user=d.user||null;
  j.events.push({actor:a.u.id,date:now(),index:d.index,label:'Asignación',note:d.user?get(s.users,d.user).name:'Equipo autorizado'});
  break
 }
 case 'design.submit':case 'design.return':case 'design.approve':{
  const task=get(s.designs,d.id),submit=action==='design.submit';
  check(assigned(a,task.product,submit?'design':'approve'),'Sin permiso para esta etapa de diseño.');
  check(task.status===(submit?'design':'approve'),'El diseño ya cambió de etapa.');
  task.events.push({action,actor:a.u.id,date:now(),note:text(d.note,'Describe el arte, los cambios o la aprobación del cliente.')});
  task.status=submit?'approve':action==='design.return'?'design':'done';
  if(task.status==='done'){
   const line=get(s.queues,task.line);
   line.slots[task.position].approved=true;
   markReady(s,line)
  }
  break
 }
 case 'flow.save':{
  admin(a);
  const p=item();
  check(p.active&&p.type==='sellable','Selecciona un producto vendible activo.');
  if(d.disable){
   check(!s.queues.some(line=>line.product===p.id),'Termina o retira las planchas pendientes antes de desactivar.');
   delete p.flow
  }else{
   check(p.variants.some(v=>v.sku===d.sku&&v.active),'Selecciona una variante del producto.');
   const target=d.target?num(d.target,0,true):0;
   p.flow={sku:d.sku,target};
   check(target<=flowProfile(s,d.sku).capacity,'Los cupos superan la capacidad física de la plancha.')
  }
  break
 }
 case 'queue.add':case 'queue.update':case 'queue.remove':{
  check(permit(a,'job:start'),'Sin permiso para planificar.');
  if(action==='queue.add'){
   const site=get(s.sites,d.site);ensureActive(site);
   const profile=flowProfile(s,d.sku);
   result=newLine(s,profile,site,d.target,d.name,a).id
  }else{
   const line=get(s.queues,d.id);
   if(action==='queue.remove'){
    check(!line.slots.length,'La plancha ya tiene ventas asignadas.');
    s.queues=s.queues.filter(x=>x!==line)
   }
   else{
   check(!line.ready,'La plancha ya está llena.');
    line.target=slotCount(d.target,line.capacity);
    check(line.target>=line.slots.length,'Ya hay más cupos vendidos que el nuevo límite.');
    line.name=text(d.name)
    markReady(s,line)
   }
  }
  break
 }
 case 'queue.start':{
  check(permit(a,'job:pass'),'Sin permiso para iniciar planchas.');
  const line=get(s.queues,d.id,'Esta plancha ya salió de la cola.');
  check(assigned(a,line.product,line.profile.steps[0].key),'Sin permiso para la primera etapa.');
  const reason=waitReason(s,line);
  check(!reason,reason);
  const job=queuedJob(s,line);
  result=startJob(s,a,job,d.note);
  s.queues=s.queues.filter(x=>x!==line);
  break
 }
 case 'machine.save':{
  admin(a);
  const old=d.id?get(s.machines,d.id):null,name=text(d.name),kind=old?.kind||d.kind;
  check(['print','other'].includes(kind),'Tipo de máquina no válido.');
  check(!s.machines.some(m=>m!==old&&m.name.toLowerCase()===name.toLowerCase()),'Ya existe una máquina con ese nombre.');
  result=old?.id||uid(s,'MAQ');
  const m={id:result,name,kind,revision:(old?.revision||0)+1};
  if(kind==='print'){
   for(const k of ['maxW','maxH','margin','gap','extra'])m[k]=measure(d,k);
   check(2*m.margin<Math.min(m.maxW,m.maxH),'El margen no deja espacio útil.');
   m.rotate=!!d.rotate
  }
  if(old)Object.assign(old,m);else s.machines.push(m);
  for(const v of variants(s).filter(v=>v.active&&v.product.active&&Object.values(v.equipment||{}).includes(m.id))){
   if(v.layout)validatePlate(s,v)
  }
  break
 }
 case 'size.save':{
  admin(a);
  const p=item(),target=d.sku?check(p.variants.find(x=>x.sku===d.sku&&x.active),'Variante no disponible.'):p;
  ensureActive(p);
  if(d.inherit){
   check(d.sku&&p.size,'Configura antes el tamaño del producto.');
   delete target.size
  }else target.size={width:measure(d,'width'),height:measure(d,'height'),bleed:measure(d,'bleed'),pieces:num(d.pieces,0,true)};
  for(const v of p.variants.filter(v=>v.active&&v.layout&&(d.sku?v===target:!v.size)))validatePlate(s,{...v,product:p});
  break
 }
 case 'stage.assign':{
  admin(a);
  const v=variant(s,d.sku),raw=v.product.variants.find(x=>x.sku===v.sku);
  ensureActive(v);ensureActive(v.product);
  const active=stages(s,v);
  check(active.some(x=>x.key===d.key)||(!d.machine&&Object.hasOwn(v.equipment||{},d.key)),'La etapa no está activa.');
  const assignments={...v.equipment};
  const previous=printingMachine(s,v);
  if(d.machine)assignments[d.key]=get(s.machines,d.machine).id;
  else delete assignments[d.key];
  raw.equipment=assignments;
  const updated=variant(s,d.sku),current=printingMachine(s,updated);
  if(raw.layout&&previous&&!current){
   // Retain the last effective settings when switching back to manual printing.
   for(const k of ['margin','gap','rotate','extra'])raw.layout[k]=previous[k]
  }
  if(updated.layout&&current)validatePlate(s,updated);
  break
 }
 case 'variant.image':case 'variant.layout':{
  admin(a);
  const v=check(item().variants.find(v=>v.sku===d.sku&&v.active&&item().active),'Variante no disponible.');
  if(action==='variant.image'){
   if(d.remove)delete v.image;
   else{
    check(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(d.url)&&d.url.length<7100000,'Imagen no válida.');
    v.image={url:d.url,name:text(d.name)}
   }
  }else if(d.remove)delete v.layout;
  else{
   const raw=variant(s,d.material);
   check(raw.active&&raw.product.active&&raw.product.type==='raw_material'&&raw.sku!==v.sku,'Elige otra materia prima activa.');
   const product=item(),size=v.size||product.size;
   const sheet={sheetW:measure(d,'sheetW'),sheetH:measure(d,'sheetH'),material:raw.sku,n:uid(s,'PL')};
   const machine=printingMachine(s,{...v,product});
   if(!size)v.size={width:measure(d,'width'),height:measure(d,'height'),pieces:num(d.pieces,0,true),bleed:measure(d,'bleed')};
   const source=machine||d;
   for(const k of ['margin','gap','extra'])sheet[k]=measure(source,k);
   sheet.rotate=!!source.rotate;
   v.layout=sheet;
   validatePlate(s,{...v,product})
  }
  break
 }
 case 'job.start':{
  check(permit(a,'job:start'),'Sin permiso para iniciar producción.');
  const job=prepare(s,d);
  result=startJob(s,a,job,d.note);
  break
 }
 case 'job.verify':case 'job.check':case 'job.pass':case 'job.issue':case 'job.resolve':{
  check(permit(a,'job:pass'),'Sin permiso para validar etapas.');
  const j=get(s.jobs,d.id),step=j.steps[j.index];
  check(step&&j.index===d.index,'La etapa ya cambió o el lote terminó.');
  check(canStep(a,j,step),'Sin permiso para esta etapa.');
  if(action==='job.verify'){
   check(!j.issue&&needsVerification(j),'La verificación no está disponible.');
   check((d.machine||null)===(step.machine?.id||null),'Verifica la máquina asignada.');
   check(Array.isArray(d.materials)&&d.materials.length===j.inputs.length&&j.inputs.every((c,i)=>{
    const actual=d.materials[i];
    return actual?.sku===c.sku&&actual.qty===c.qty&&actual.unit===c.unit
   }),'Verifica cada material y su cantidad.');
   consume(s,a,j);
   j.events.push({actor:a.u.id,date:now(),index:j.index,label:'Verificación y consumo',note:[step.machine?.name||'Manual',...j.inputs.map(c=>`${c.sku}: ${c.qty} ${c.unit}`)].join(' · ')});
   break
  }
  if(action==='job.check'){
   check(!j.issue&&!needsVerification(j),'Resuelve el caso y verifica los insumos antes de continuar.');
   step.checks=step.controls.map((_,i)=>d.checks?.[i]===true);
   step.note=String(d.note||'').trim();
   j.events.push({actor:a.u.id,date:now(),index:j.index,label:'Avance guardado',note:step.checks.filter(Boolean).length+'/'+step.controls.length+' · '+step.note,checks:step.checks});
   break
  }
  const event={actor:a.u.id,date:now(),index:j.index,note:text(d.note,'Describe el resultado o el caso.')};
  if(action==='job.resolve'){
   check(j.issue,'No hay caso abierto.');
   event.label='Caso resuelto';
   j.issue=null
  }else{
   check(!j.issue,'Resuelve el caso abierto antes de continuar.');
   if(action==='job.issue'){
    event.label='Caso abierto';
    j.issue=event.note
   }else{
    check(!needsVerification(j),'Verifica máquina y materiales antes de aprobar.');
    check(step.controls.every((_,i)=>d.checks?.[i]===true),'Completa todos los controles.');
    event.label='Etapa aprobada';
    step.approval={...event,checks:step.controls.map(()=>true)};
    if(++j.index===j.steps.length)receiveJob(s,a,j)
   }
  }
  j.events.push(event);
  break
 }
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
 case 'product.add':admin(a);{
  check(['physical','raw_material','sellable'].includes(d.type),'Tipo inválido.');
  const first=[];
  if(d.sku||d.presentation){
   const sku=text(d.sku,'Indica el SKU de la primera variante.').toUpperCase();
   check(!variants(s).some(v=>v.sku===sku),'SKU duplicado.');
   first.push({sku,name:text(d.presentation,'Indica el nombre de la variante.'),active:true})
  }
  result=uid(s,'PRD');s.products.push({id:result,name:text(d.name),type:d.type,desc:d.desc||'',active:true,categoryIds:[],variants:first,images:[]});break
 }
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
 case 'pos.confirm':{
  pos(a);const x=o();assertDraft(x);check(openCash(s,a.site.id),'Abre caja para confirmar.');
  const proposed=quote(s,a,x.id);
  check(JSON.stringify(d.quote)===JSON.stringify(proposed),'La cotización cambió; vuelve a cotizar.');
  for(const i of proposed.items){
   if(i.produce)enqueue(s,a,x,i);
   else i.reservation=reserve(s,{owner:a.site.owner,loc:a.site.loc,sku:i.sku},i.qty,x.id+'/'+i.sku,x.id).id
  }
  x.items=proposed.items;x.total=proposed.total;x.status='confirmed';x.confirmed=now();x.payments=[];x.delivered=null;break
 }
 case 'pos.pay':{pos(a);let x=o(),c=check(openCash(s,a.site.id),'Abre caja para registrar abonos.');check(x.status==='confirmed'&&!x.delivered,'Pedido no disponible para abonos.');let n=cents(d.amount),paid=x.payments.reduce((a,p)=>a+p.amount,0);check(n>0&&n<=x.total-paid,'El abono debe ser positivo y no superar el saldo.');x.payments.push({id:uid(s,'ABO'),amount:n,cash:c.id,date:now()});c.income+=n;break}
 case 'pos.deliver':{
  pos(a);const x=o();check(x.status==='confirmed'&&!x.delivered,'Pedido no disponible para entrega.');
  check(x.payments.reduce((a,p)=>a+p.amount,0)===x.total,'El saldo debe ser cero.');
  for(const i of x.items){
   const reservations=(i.produce?i.reservations:[i.reservation]).map(id=>get(s.reservations,id));
   check(reservations.reduce((n,r)=>n+r.qty,0)===i.qty,'Pedido pendiente de producción.');
   for(const r of reservations){
    check(r.status==='active'&&r.sku===i.sku&&r.origin===x.id,'Reserva incompleta o no disponible.');
    r.status='consumed';move(s,{owner:r.owner,loc:r.loc,sku:r.sku},-r.qty,'Entrega '+x.id,a)
   }
  }
  x.delivered=now();break
 }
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
   const controls=step.controls?.map(c=>text(c));
   if(controls)check(new Set(controls).size===controls.length,'No repitas controles dentro de una etapa.');
   return {key,name:text(step.name,'Escribe el nombre de la etapa.'),enabled:!!step.enabled,...(controls?.length?{controls}:{})}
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
  return ['home',...new Set(items.map(p=>p.module)),...(a.owner?['settings']:[])]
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
 function measure(d,key){
  const n=num(d[key],2,['width','height','sheetW','sheetH','maxW','maxH'].includes(key));
  check(n>=0&&n<=(key==='extra'?100:100000),'Revisa medidas y merma (0 a 100 %).');
  return n
 }
 function printingMachine(s,v){
  const machines=Object.values(v.equipment||{}).map(id=>get(s.machines,id)).filter(m=>m.kind==='print');
  check(machines.length<=1,'Asigna una sola máquina de impresión por plancha. Retira la anterior primero.');
  return machines[0]
 }
 function layoutFor(s,v,sheet=v.layout){
  const machine=printingMachine(s,v),size=v.size||v.product.size;
  const layout={...sheet,...size,single:!!v.product.flow};
  if(machine){
   check(Number(sheet.sheetW)<=machine.maxW&&Number(sheet.sheetH)<=machine.maxH,`${v.sku}: el pliego supera el formato de ${machine.name} (${machine.maxW} × ${machine.maxH} mm).`);
   for(const k of ['margin','gap','rotate','extra'])layout[k]=machine[k]
  }
  return layout
 }
 function validatePlate(s,v){
  impose(layoutFor(s,v),1)
 }
 function impose(d,count,qty=1,single=d.single){
  const layout={rotate:!!d.rotate,pieces:num(d.pieces,0,true)};
  for(const key of ['width','height','sheetW','sheetH','margin','bleed','gap','extra']){
   layout[key]=measure(d,key)
  }
  const {width,height,sheetW,sheetH,margin,bleed,gap,extra,pieces}=layout;
  const fit=(sheet,size)=>Math.max(0,Math.floor(Math.round((sheet-2*margin+gap)*100)/Math.round((size+2*bleed+gap)*100)));
  function grid(rotated){
   const w=rotated?height:width,h=rotated?width:height,cols=fit(sheetW,w),rows=fit(sheetH,h);
   return {cols,rows,w,h,rotated,capacity:cols*rows}
  }
  const normal=grid(false),turned=grid(true),best=layout.rotate&&turned.capacity>normal.capacity?turned:normal;
  check(best.capacity,'La pieza no cabe en el área útil.');
  check(count>0&&count<=best.capacity,'Hay más cupos que posiciones. Divide el lote.');
  const repeats=single?1:Math.floor(best.capacity/count),runs=Math.ceil(pieces*qty/repeats);
  const sheets=runs+Math.ceil(runs*Math.round(extra*100)/10000);
  check(Number.isSafeInteger(pieces*qty*count)&&sheets<=1e8,'Tiraje demasiado grande.');
  const waste=100*(1-width*height*pieces*qty*count/(sheetW*sheetH*sheets));
  return {...best,layout,repeats,runs,sheets,waste}
 }
 function stages(s,v){
  const routeVersion=route(s,v.product.id,v.sku).record?.versions.at(-1);
  const steps=[];
  for(const p of routeVersion?.processes||[]){
   if(!p.enabled)continue;
   const t=get(s.templates,p.template),rev=t.versions.find(r=>r.n===p.version);
   const pending=rev.steps.filter(x=>p.overrides?.[x.key]??x.enabled),links=stageLinks(rev,p.overrides);
   while(pending.length){
    const i=pending.findIndex(x=>!links.some(([from,to])=>to===x.key&&pending.some(y=>y.key===from)));
    check(i>=0,'La ruta contiene un ciclo.');
    const [step]=pending.splice(i,1);
    const controls={arte:['Medidas y sangrado correctos','Diseño aprobado'],archivo:['Archivos completos','Distribución revisada'],imp:['Material y tiraje verificados','Registro y color correctos'],cal:['Acabado conforme','Cantidad final verificada']};
    const key=`${t.id}:${p.version}:${step.key}`,machine=s.machines.find(m=>m.id===v.equipment?.[key]);
    steps.push({key,machine,process:t.name,version:p.version,name:step.name,controls:step.controls|| (Object.hasOwn(controls,step.key)?controls[step.key]:['Insumos y especificaciones verificados','Resultado conforme'])})
   }
  }
  return steps
 }
 function flowProfile(s,sku){
  const v=variant(s,sku),p=v.product;
  check(p.flow&&p.active&&v.active,'Activa la cola de ventas en Configuración del taller.');
  const base=variant(s,p.flow.sku);
  check(base.product.id===p.id&&base.active,'Revisa la variante de referencia del producto.');
  const effective={...v,layout:v.layout||base.layout,size:v.size||p.size||base.size,equipment:v.equipment??base.equipment};
  const machine=printingMachine(s,effective),steps=stages(s,effective);
  check(machine&&effective.layout,'Configura una impresora y una plancha para '+sku+'.');
  check(Object.keys(effective.equipment).every(key=>steps.some(step=>step.key===key)),'Revisa las máquinas de la ruta de '+sku+'.');
  const material=effective.layout.material,raw=variant(s,material);
  check(raw.active&&raw.product.active,'Papel inactivo.');
  const plan=impose(layoutFor(s,effective),1),capacity=plan.capacity;
  const bom=s.boms.find(b=>b.sku===sku)?.versions.at(-1);
  check(!bom?.components.some(c=>c.sku===material),'No dupliques el papel en la receta.');
  const profile={product:p.id,machine:machine.id,material,layout:plan.layout,steps};
  return {sku,profile,capacity,target:Math.min(p.flow.target||capacity,capacity),bom,
   routeVersion:route(s,p.id,sku).record.versions.at(-1).n,layoutVersion:effective.layout.n}
 }
 function slotCount(n,capacity){
  const target=num(n,0,true);
  check(target<=capacity,'Los cupos superan la capacidad de la plancha.');
  return target
 }
 function newLine(s,spec,site,target,name,a){
  const {sku,profile,capacity}=spec;
  const line={id:uid(s,'COL'),name:String(name||'').trim()||'Plancha automática',product:profile.product,sku,profile,capacity,
   target:slotCount(target??spec.target,capacity),company:site.company,origin:{owner:site.owner,loc:site.loc},
   slots:[],created:now(),actor:a.u.id};
  s.queues.push(line);
  return line
 }
 function markReady(s,line){
  if(!line.ready&&line.slots.length===line.target&&!line.slots.some(x=>x.design&&!x.approved)){line.ready=++s.seq;line.filled=now()}
 }
 function enqueue(s,a,order,item){
  const spec=flowProfile(s,item.sku),site=a.site,signature=JSON.stringify(spec.profile);
  const lines=s.queues.filter(l=>l.slots.length<l.target&&l.company===site.company&&l.origin.owner===site.owner&&l.origin.loc===site.loc&&JSON.stringify(l.profile)===signature);
  item.reservations=[];item.lines=[];
  let index=0,remaining=item.qty;
  while(remaining){
   const line=lines[index++]||newLine(s,spec,site,undefined,'',a);
   const count=Math.min(remaining,line.target-line.slots.length);
   item.lines.push({id:line.id,qty:count});
   for(let i=0;i<count;i++){
    const slot={order:order.id,sku:item.sku,unit:item.qty-remaining+i+1,bomVersion:spec.bom?.n,routeVersion:spec.routeVersion,layoutVersion:spec.layoutVersion};
    if(slot.unit<=item.designs){
     slot.design=uid(s,'ART');
     s.designs.push({id:slot.design,line:line.id,position:line.slots.length,product:line.product,company:line.company,order:order.id,sku:item.sku,unit:slot.unit,status:'design',events:[]})
    }
    line.slots.push(slot)
   }
   remaining-=count;
   markReady(s,line)
  }
 }
 function waitReason(s,line){
  if(line.slots.some(x=>x.design&&!x.approved))return 'Falta la aprobación de diseño.';
  if(!line.ready||line.slots.length!==line.target)return 'Falta llenar la plancha.';
  const machine=line.profile.machine;
  const busy=s.jobs.find(j=>j.index<j.steps.length&&j.steps.some(step=>step.machine?.id===machine));
  if(busy)return 'Máquina ocupada por '+busy.id+'.';
  const first=s.queues.filter(l=>l.profile.machine===machine&&l.ready).sort((a,b)=>a.ready-b.ready)[0];
  if(first!==line)return 'Espera el turno de '+first.id+'.';
  return ''
 }
 function queuedJob(s,line){
  const {profile,slots,target,origin,company}=line;
  const plan=impose(profile.layout,target,1,true),inputs=[{sku:profile.material,qty:plan.sheets,unit:'pliegos'}];
  const refs=[],outputs=[];
  for(const slot of slots){
   const {order,sku,unit,bomVersion}=slot;
   refs.push(`${order} · ${sku} · ${unit}`);
   const previous=outputs.find(o=>o.sku===sku&&o.order===order);
   if(previous)previous.qty++;
   else outputs.push({order,sku,qty:1});
   if(!bomVersion)continue;
   const bom=s.boms.find(b=>b.sku===sku).versions.find(v=>v.n===bomVersion);
   for(const c of bom.components){
    const input=inputs.find(x=>x.sku===c.sku&&x.unit===c.unit);
    if(input)input.qty=q(input.qty+c.qty);
    else inputs.push({...c})
   }
  }
  return {line:line.id,name:line.name,product:line.product,sku:slots[0]?.sku||line.sku,origin,company,refs,slots,outputs,inputs,qty:1,units:target,
   plan,steps:clone(profile.steps),index:0,routeVersion:slots[0]?.routeVersion,layoutVersion:slots[0]?.layoutVersion}
 }
 function startJob(s,a,job,note){
  const press=job.steps.find(step=>step.machine?.kind==='print')?.machine;
  if(press&&!job.line){
   check(!s.queues.some(l=>l.ready&&l.profile.machine===press.id),'Hay una plancha llena en la cola de esta máquina.');
   check(!s.jobs.some(j=>j.index<j.steps.length&&j.steps.some(step=>step.machine?.id===press.id)),'Máquina ocupada.')
  }
  job.id=uid(s,'OP');
  job.product=variant(s,job.sku).product.id;
  job.consumeAt=Math.max(0,job.steps.findIndex(t=>t.machine?.kind==='print'));
  for(const c of job.inputs)check(balance(s,{...job.origin,sku:c.sku}).available>=c.qty,'Stock disponible insuficiente: '+c.sku);
  job.events=[{actor:a.u.id,date:now(),label:'Inicio del lote',note:note||''}];
  s.jobs.push(job);
  return job.id
 }
 function consume(s,a,job){
  for(const c of job.inputs){
   const raw=variant(s,c.sku),k={...job.origin,sku:c.sku};
   check(raw.active&&raw.product.active,'Insumo inactivo: '+c.sku);
   check(balance(s,k).available>=c.qty,'Stock disponible insuficiente: '+c.sku+' · requiere '+c.qty+' '+c.unit);
   move(s,k,-c.qty,job.id+' · Consumo',a)
  }
  job.consumed=true
 }
 function receiveJob(s,a,j){
  for(const o of j.outputs||[{sku:j.sku,qty:j.units}]){
   const k={...j.origin,sku:o.sku};
   move(s,k,o.qty,j.id+' · Producción terminada'+(o.order?' · '+o.order:''),a);
   if(o.order){
    const item=get(s.orders,o.order).items.find(i=>i.sku===o.sku);
    item.reservations.push(reserve(s,k,o.qty,j.id+'/'+o.order+'/'+o.sku,o.order).id)
   }
  }
 }
 function prepare(s,d){
  const v=variant(s,d.sku),origin=scope(s,d);
  delete origin.sku;
  get(s.companies,d.company);
  check(v.active&&v.product.active,'Variante inactiva.');
  const refs=text(d.refs,'Escribe una referencia por cupo.').split(/\r?\n/).map(x=>x.trim().toUpperCase()).filter(Boolean);
  check(new Set(refs).size===refs.length&&!s.jobs.some(j=>j.company===d.company&&j.refs.some(x=>refs.includes(x))),'Referencia repetida. Usa un identificador único por cupo.');
  const qty=num(d.qty,0,true),units=num(qty*refs.length,6,true);
  const routeVersion=route(s,v.product.id,v.sku).record?.versions.at(-1),steps=stages(s,v);
  check(steps.length,'Configura una ruta con etapas activas en Fabricación.');
  check(Object.keys(v.equipment||{}).every(key=>steps.some(step=>step.key===key)),'La ruta cambió. Revisa las máquinas en Configuración del taller.');
  check(!printingMachine(s,v)||v.layout,'Completa el papel y el pliego en Configuración del taller.');
  const bom=s.boms.find(b=>b.sku===v.sku)?.versions.at(-1);
  const inputs=(bom?.components||[]).map(c=>({...c,qty:num(q(c.qty*units),6,true)}));
  const plan=v.layout?impose(layoutFor(s,v),v.product.flow?units:refs.length,v.product.flow?1:qty):null;
  const positions=plan&&v.product.flow&&qty>1?refs.flatMap(ref=>Array.from({length:qty},(_,i)=>ref+' · '+(i+1))):undefined;
  if(plan){
   check(!inputs.some(c=>c.sku===v.layout.material),'El papel ya está en la receta. Evita duplicar su consumo.');
   inputs.unshift({sku:v.layout.material,qty:plan.sheets,unit:'pliegos'})
  }
  check(inputs.length,'Configura una plancha o una receta de materiales.');
  for(const c of inputs){
   const raw=variant(s,c.sku);
   check(raw.active&&raw.product.active,'Insumo inactivo: '+c.sku);
   check(balance(s,{...origin,sku:c.sku}).available>=c.qty,'Stock disponible insuficiente: '+c.sku+' · requiere '+c.qty+' '+c.unit)
  }
  return {sku:v.sku,size:v.size||v.product.size,company:d.company,refs,positions,qty,units,origin,inputs,steps,index:0,plan,layoutVersion:v.layout?.n,routeVersion:routeVersion.n,bomVersion:bom?.n}
 }
 return {initial,upgrade,assigned,stageOptions,canStep,responsible,needsVerification,flowProfile,queuedJob,waitReason,prepare,impose,stages,printingMachine,layoutFor,actor,permit,visible,permissions,access,apply,quote,balance,variant,variants,offer,currentPrices,price,route,clone,openCash,num,cents,amount,stageLinks,withProcessVersion};
})();
if(typeof module!=='undefined')module.exports=PerfectWorkModel;
