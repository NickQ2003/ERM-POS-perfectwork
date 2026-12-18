const assert=require('node:assert/strict'), M=require('./model');let S=M.initial(),passed=0,failed=0;const O={user:'u0'},P={user:'u1',site:'s1'},Q={user:'u2',site:'s2'},L={user:'u3'},I={user:'u4'};const K={owner:'t1',loc:'l1',sku:'DEMO-TAR-001'},K2={...K,loc:'l2'};let pid,other,manual,product,sku;const run=(n,f)=>{try{f();console.log('PASS '+n);passed++}catch(e){console.log('FAIL '+n+': '+e.message);failed++}};const doIt=(a,x,d)=>{let r=M.apply(S,a,x,d);S=r.state;return r.result};const deny=(a,x,d,pattern)=>{let before=JSON.stringify(S);assert.throws(()=>M.apply(S,a,x,d),pattern);assert.equal(JSON.stringify(S),before)};
run('Propietario tiene módulos administrativos y configuración del taller',()=>assert(M.visible(S,O).includes('settings')&&M.visible(S,O).length===12));
run('Cajero ve solo módulos POS',()=>assert.deepEqual(M.visible(S,P),['home','sale','posOrders','posCash']));
run('Lector de caja restringido a PerfectWork',()=>{assert.deepEqual(M.visible(S,L),['home','adminCash']);assert(M.permit(M.actor(S,L),'cash:read','pw'));assert(!M.permit(M.actor(S,L),'cash:read','sc'))});
run('Lector identidad sin escritura',()=>{assert.deepEqual(M.visible(S,I),['home','identity']);deny(I,'user.add',{name:'x'},/propietario/)});
run('Cajero no puede acceder a sede no asignada',()=>assert.throws(()=>M.actor(S,{user:'u1',site:'s2'}),/asignación/));
run('Owner requiere asignación POS',()=>assert.throws(()=>M.actor(S,{user:'u0',site:'s1'}),/asignación/));
run('No delegar permisos de negocio inexistentes',()=>deny(O,'role.add',{name:'x',grants:[{perm:'stock:write',company:'*'}]},/no delegable/));
run('No editar inventario como POS',()=>deny(P,'stock.move',{...K,qty:1,kind:'receipt',reason:'x'},/propietario/));
run('Cajas administrativas no delegan escritura',()=>deny(L,'adminCash.open',{company:'pw',amount:1},/propietario/));
run('Saldo inicial por origen',()=>{assert.equal(M.balance(S,K).available,100);assert.equal(M.balance(S,K2).available,20)});
run('Precio por empresa independiente',()=>{assert.equal(M.price(S,K.sku,'pw','pos'),1250000);assert.equal(M.price(S,K.sku,'sc','pos'),1000000)});
run('Borrador administrativo no reserva',()=>{doIt(O,'draft.create',{company:'pw',channel:'perfectwork_web',items:[{sku:K.sku,qty:3}]});assert.equal(M.balance(S,K).reserved,0)});
run('POS crea pedido sin caja y sin reserva',()=>{pid=doIt(P,'draft.create',{company:'sc',site:'s2',items:[{sku:K.sku,qty:2}]});let o=S.orders.find(o=>o.id===pid);assert.equal(o.company,'pw');assert.equal(o.site,'s1');assert.equal(M.balance(S,K).reserved,0)});
run('Cotización sin caja no modifica stock',()=>{assert.equal(M.quote(S,M.actor(S,P),pid).total,2500000);assert.equal(M.balance(S,K).reserved,0)});
run('Confirmación exige caja',()=>deny(P,'pos.confirm',{id:pid,quote:M.quote(S,M.actor(S,P),pid)},/Abre caja/));
run('Pedido de otra sede no accesible',()=>{assert.throws(()=>M.quote(S,M.actor(S,Q),pid),/fuera/);deny(Q,'draft.edit',{id:pid,items:[]},/fuera/)});
run('BOM bloquea cotización de stock',()=>{let id=doIt(P,'draft.create',{items:[{sku:'DEMO-PEN-001',qty:1}]});assert.throws(()=>M.quote(S,M.actor(S,P),id),/no elegible/)});
run('Apertura POS y duplicado rechazado',()=>{doIt(P,'posCash.open',{amount:50000});deny(P,'posCash.open',{amount:1},/caja abierta/)});
run('Confirmar reserva sin tocar físico',()=>{doIt(P,'pos.confirm',{id:pid,quote:M.quote(S,M.actor(S,P),pid)});assert.deepEqual(M.balance(S,K),{physical:100,reserved:2,available:98})});
run('Pedido confirmado no editable',()=>deny(P,'draft.edit',{id:pid,items:[{sku:K.sku,qty:1}]},/confirmado/));
run('Confirmación repetida no duplica reserva',()=>deny(P,'pos.confirm',{id:pid},/confirmado/));
run('Reserva de venta protegida de liberación manual',()=>deny(O,'stock.release',{id:S.reservations.find(r=>r.origin===pid).id},/Reserva de pedido/));
run('Entrega bloqueada con saldo pendiente',()=>deny(P,'pos.deliver',{id:pid},/saldo/));
run('Sobrepago bloqueado',()=>deny(P,'pos.pay',{id:pid,amount:25000.01},/saldo/));
run('Abonos parciales y caja correcta',()=>{doIt(P,'pos.pay',{id:pid,amount:10000});doIt(P,'pos.pay',{id:pid,amount:15000});assert.equal(M.openCash(S,'s1').income,2500000);assert.equal(M.openCash(S,'s2'),undefined)});
run('Entrega consume reserva y Kardex',()=>{doIt(P,'pos.deliver',{id:pid});assert.deepEqual(M.balance(S,K),{physical:98,reserved:0,available:98});assert.equal(S.moves.at(-1).delta,-2);assert.equal(S.orders.find(o=>o.id===pid).status,'confirmed')});
run('Entrega duplicada bloqueada',()=>deny(P,'pos.deliver',{id:pid},/no disponible/));
run('Cierre POS concilia efectivo',()=>{doIt(P,'posCash.close',{amount:75000});assert.equal(S.posCash.at(-1).difference,0)});
run('Caja administrativa independiente',()=>{doIt(O,'adminCash.open',{company:'pw',amount:1000});assert.equal(S.adminCash[0].opening,100000);assert.equal(S.posCash[0].income,2500000);doIt(O,'adminCash.close',{company:'pw',amount:900})});
run('Reserva manual reduce disponible y se libera completa',()=>{doIt(O,'stock.reserve',{...K,qty:10,ref:'manual-1'});manual=S.reservations.at(-1).id;assert.equal(M.balance(S,K).available,88);doIt(O,'stock.release',{id:manual});assert.equal(M.balance(S,K).available,98)});
run('Movimiento no puede consumir reserva',()=>{doIt(O,'stock.reserve',{...K,qty:97,ref:'manual-2'});deny(O,'stock.move',{...K,qty:2,kind:'out',reason:'salida'},/reservadas/);doIt(O,'stock.release',{id:S.reservations.at(-1).id})});
run('Movimiento en otra ubicación no cambia origen central',()=>{doIt(O,'stock.move',{...K2,qty:3,kind:'receipt',reason:'recepción'});assert.equal(M.balance(S,K2).physical,23);assert.equal(M.balance(S,K).physical,98)});
run('Confirmación multirenglón atómica ante falta de stock',()=>{doIt(Q,'posCash.open',{amount:100});other=doIt(Q,'draft.create',{items:[{sku:K.sku,qty:2},{sku:'DEMO-STK-001',qty:1000}]});deny(Q,'pos.confirm',{id:other,quote:M.quote(S,M.actor(S,Q),other)},/insuficiente/);assert.equal(M.balance(S,K).reserved,0)});
run('Cotización vencida detecta cambio de precio',()=>{let id=doIt(Q,'draft.create',{items:[{sku:K.sku,qty:1}]});let q=M.quote(S,M.actor(S,Q),id);q.total+=1;deny(Q,'pos.confirm',{id,quote:q},/cotización cambió/)});
run('Publicación independiente no altera físico',()=>{doIt(O,'publication.set',{sku:K.sku,company:'sc',channel:'pos',published:false});assert.equal(M.balance(S,K).physical,98);assert(M.offer(S,K.sku,'pw','pos').published);doIt(O,'publication.set',{sku:K.sku,company:'sc',channel:'pos',published:true})});
run('Solapamiento de precio bloquea cotización',()=>{doIt(O,'price.add',{sku:K.sku,company:'sc',channel:'pos',amount:11000});assert.throws(()=>M.price(S,K.sku,'sc','pos'),/solapado/)});
run('Producto y SKU nuevos; duplicado rechazado',()=>{product=doIt(O,'product.add',{name:'Demo nueva',type:'sellable'});sku=doIt(O,'variant.add',{product,sku:'NEW-01',name:'Variante'});assert.equal(sku,'NEW-01');deny(O,'variant.add',{product,sku:'NEW-01',name:'X'},/duplicado/)});
run('Baja conserva historia y retira publicación',()=>{doIt(O,'publication.set',{sku,company:'pw',channel:'pos',published:true});doIt(O,'product.disable',{product});assert(!M.offer(S,sku,'pw','pos').published)});
run('Cliente inactivo no puede usarse en borrador nuevo',()=>{doIt(O,'customer.disable',{id:'cl1'});deny(O,'draft.create',{company:'pw',channel:'pos',customer:'cl1',items:[{sku:K.sku,qty:1}]},/baja/);assert(S.orders.some(o=>o.customer==='cl1'))});
run('Herencia de ruta base y personalización independiente',()=>{let base=M.route(S,'p2','DEMO-PEN-001');assert(base.inherited);let pr=M.clone(base.record.versions.at(-1).processes);pr[0].enabled=false;doIt(O,'route.version',{product:'p2',sku:'DEMO-PEN-001',processes:pr});assert(!M.route(S,'p2','DEMO-PEN-001').inherited);assert(M.route(S,'p2',null).record.versions[0].processes[0].enabled)});
 run('Versiones de plantilla no cambian ruta fijada',()=>{doIt(O,'template.version',{id:'w1',steps:[{key:'x',name:'Nueva',enabled:true}],links:[]});assert.equal(S.templates[0].versions.length,2);assert.equal(M.route(S,'p2',null).record.versions[0].processes[0].version,1)});
 run('Actualizar una versión conserva solo los ajustes de las etapas que siguen existiendo',()=>{
  const process={template:'w1',version:1,enabled:true,overrides:{arte:false,archivo:true}};
  const version={n:2,steps:[{key:'arte',enabled:true},{key:'nuevo',enabled:true}]};
  assert.deepEqual(M.withProcessVersion(process,version),{template:'w1',version:2,enabled:true,overrides:{arte:false}});
  assert.deepEqual(process.overrides,{arte:false,archivo:true})
 });
 run('Actualizar la ruta base alcanza al SKU que hereda y respeta la ruta propia',()=>{
  let s=M.initial();
  const initial=[{template:'w1',version:1,enabled:true,overrides:{}}];
  s=M.apply(s,O,'route.version',{product:'p1',processes:initial}).state;
  s=M.apply(s,O,'route.version',{product:'p1',sku:'DEMO-TAR-001',processes:initial}).state;
  s=M.apply(s,O,'template.version',{id:'w1',steps:[{key:'arte',name:'Arte',enabled:true}],links:[]}).state;
  const next=[{...initial[0],version:2}];
  s=M.apply(s,O,'route.version',{product:'p1',processes:next}).state;
  assert.equal(M.route(s,'p1','DEMO-TAR-001').record.versions.at(-1).processes[0].version,1);
  assert.equal(M.route(s,'p1','DEMO-TAR-002').record.versions.at(-1).processes[0].version,2);
  assert.equal(M.route(s,'p1',null).record.versions[0].processes[0].version,1)
 });
run('BOM versionada no toca stock',()=>{let before=M.balance(S,K);doIt(O,'bom.version',{sku:'DEMO-PEN-001',components:[{sku:'DEMO-LONA-MP',qty:1.4,unit:'m'}]});assert.equal(S.boms[0].versions.length,2);assert.deepEqual(M.balance(S,K),before)});
 run('Transición a etapa inexistente bloqueada',()=>deny(O,'template.version',{id:'w1',steps:[{key:'a',name:'A'}],links:[['a','b']]},/Transición/));
 run('Las etapas agrupadas abren y reúnen ramas sin editar flechas',()=>{
  const steps=['a','b1','b2','b3','c'].map(key=>({key,name:key,enabled:true}));
  const groups=[{name:'Inicio',keys:['a']},{name:'Impresión',keys:['b1','b2','b3']},{name:'Empaque',keys:['c']}];
  doIt(O,'template.version',{id:'w1',steps,groups});
  const version=S.templates[0].versions.at(-1);
  assert.deepEqual(version.groups,groups);
  assert.deepEqual(version.links,[['a','b1'],['a','b2'],['a','b3'],['b1','c'],['b2','c'],['b3','c']]);
  assert.deepEqual(M.stageLinks(version,{b1:false,b3:false}),[['a','b2'],['b2','c']]);
  assert.deepEqual(M.stageLinks(version,{b1:false,b2:false,b3:false}),[['a','c']]);
  assert.deepEqual(M.stageLinks(version,{},false),[]);
  assert.deepEqual(M.stageLinks(S.templates[0].versions[0]),[['arte','archivo']])
 });
 run('Una alternativa debe pertenecer exactamente a una etapa agrupada',()=>{
  const steps=[{key:'a',name:'A',enabled:true},{key:'b',name:'B',enabled:true}];
  deny(O,'template.version',{id:'w1',steps,groups:[{name:'Etapa',keys:['a','a']}]},/una sola etapa/);
  deny(O,'template.version',{id:'w1',steps,groups:[{name:'Etapa',keys:['a']}]},/todas las alternativas/)
 });
 run('Retirar una plantilla conserva la versión fijada y evita nuevas referencias',()=>{
  const current=M.route(S,'p2',null).record.versions.at(-1).processes;
  deny(P,'template.archive',{id:'w1'},/propietario/);
  doIt(O,'template.archive',{id:'w1'});
  const template=S.templates.find(t=>t.id==='w1');
  assert.equal(template.archived,true);
  assert(template.versions.some(v=>v.n===current[0].version));
  doIt(O,'route.version',{product:'p2',processes:current});
  deny(O,'route.version',{product:'p2',processes:[{...current[0],version:2}]},/retirada/);
  deny(O,'route.version',{product:'p1',processes:current},/retirada/);
  deny(O,'template.version',{id:'w1',steps:[{key:'a',name:'A'}]},/retirada/)
 });
run('Revocación de asignación invalida sesión',()=>{doIt(O,'assignment.revoke',{user:'u1',site:'s1'});assert.throws(()=>M.actor(S,P),/asignación/)});
run('Auditoría local registra actor y acción',()=>assert(S.audit.some(e=>e.action==='pos.deliver'&&e.actor==='u1'&&e.site==='s1')));
run('Las concesiones antiguas por empresa no abren listados globales',()=>{
 const old=M.initial();
 old.roles[0].grants=[{perm:'users:read',company:'pw'}];
 assert.deepEqual(M.visible(old,L),['home']);
 deny(O,'role.add',{name:'Identidad por empresa',grants:old.roles[0].grants},/global/);
});
run('Rol de operaciones: consultas por módulo y empresa sin permisos de escritura',()=>{
 const id=doIt(O,'role.add',{name:'Control de operaciones',grants:[
  {perm:'inventory:read',company:'*'},{perm:'orders:read',company:'pw'},{perm:'manufacturing:read',company:'*'}
 ]});
 doIt(O,'user.role',{id:L.user,role:id});
 assert.deepEqual(M.visible(S,L),['home','orders','inventory','manufacturing']);
 assert(M.permit(M.actor(S,L),'orders:read','pw'));
 assert(!M.permit(M.actor(S,L),'orders:read','sc'));
 deny(L,'stock.move',{...K,kind:'receipt',qty:1},/propietario/);
 deny(L,'role.update',{id,name:'Más permisos',grants:[]},/propietario/);
 doIt(O,'role.update',{id,name:'Solo catálogo',grants:[{perm:'catalog:read',company:'*'}]});
 assert.deepEqual(M.visible(S,L),['home','catalog']);
 deny(L,'product.add',{name:'Cambio'},/propietario/);
});
run('Un rol nuevo no puede sobrescribir un rol existente',()=>{
 deny(O,'role.add',{id:'r1',name:'Otro rol',grants:[]},/identificador/);
 deny(O,'role.add',{name:'  lectura de caja PW ',grants:[]},/nombre/);
});
console.log(`RESULTADO ${passed} aprobadas, ${failed} fallidas`);process.exitCode=failed?1:0;
