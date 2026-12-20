const assert=require('node:assert/strict'),M=require('./model');
const owner={user:'u0'},cash={user:'u2',site:'s2'},op={user:'press'},planner={user:'planner'};
let s=M.initial();
function act(a,x,d){
 const out=M.apply(s,a,x,d);
 s=out.state;
 return out.result
}
const sku='SC-MILLAR',second='SC-MILLAR-B',loc={owner:'t1',loc:'l1'};
const stock=sku=>M.balance(s,{...loc,sku});
function sale(items){
 const id=act(cash,'draft.create',{items});
 const quote=M.quote(s,M.actor(s,cash),id);
 act(cash,'pos.confirm',{id,quote});
 return id
}
act(cash,'posCash.open',{amount:0});
const line=act(planner,'queue.add',{sku,site:'s2',target:3,name:'Turno A'});
assert.throws(()=>act(planner,'queue.add',{sku,site:'s2',target:26}),/capacidad/);
const first=sale([{sku,qty:2},{sku:'DEMO-STK-001',qty:1}]);
assert.equal(s.queues[0].slots.length,2);
assert.equal(stock('SC-PAPEL').physical,3000);
assert.equal(stock('DEMO-STK-001').reserved,1);
assert.throws(()=>act(op,'queue.start',{id:line}),/llen/);
assert.throws(()=>act(cash,'pos.confirm',{id:first}),/confirmado/);
assert.throws(()=>sale([{sku,qty:1.5}]),/entero/);
const other=sale([{sku:second,qty:26}]);
assert.deepEqual(s.queues.map(q=>q.slots.length),[3,25]);
assert.equal(s.queues[0].slots[2].sku,second);
assert.throws(()=>act(planner,'queue.start',{id:line}),/permiso/);
assert.throws(()=>act(op,'queue.start',{id:s.queues[1].id}),/turno/);
const pay=id=>act(cash,'pos.pay',{id,amount:s.orders.find(o=>o.id===id).total/100});
pay(first);pay(other);
assert.throws(()=>act(cash,'pos.deliver',{id:first}),/producción/);
const id=act(op,'queue.start',{id:line});
assert.throws(()=>act(op,'queue.start',{id:line}));
assert.equal(stock('SC-PAPEL').physical,3000);
assert.throws(()=>act(op,'queue.start',{id:s.queues[0].id}),/ocupada/);
function finish(id){
 for(let index=0;index<4;index++){
  if(index===2)act(op,'job.verify',{id,index,machine:'offset',materials:s.jobs.find(j=>j.id===id).inputs});
  act(op,'job.pass',{id,index,checks:[true,true],note:'Conforme'})
 }
}
finish(id);
assert.equal(stock('SC-PAPEL').physical,3000-s.jobs[0].plan.sheets);
assert.equal(stock(sku).reserved,2);
assert.equal(stock(second).reserved,1);
act(cash,'pos.deliver',{id:first});
assert.equal(stock(sku).physical,0);
assert.throws(()=>act(cash,'pos.deliver',{id:other}),/producción/);
finish(act(op,'queue.start',{id:s.queues[0].id}));
act(cash,'pos.deliver',{id:other});
assert.equal(stock(second).physical,0);
const product=act(owner,'product.add',{name:'Calendarios',type:'sellable',sku:'CAL',presentation:'Mate'});
act(owner,'price.add',{sku:'CAL',company:'sc',channel:'pos',amount:100});
act(owner,'publication.set',{sku:'CAL',company:'sc',channel:'pos',published:true});
act(owner,'route.version',{product,processes:M.route(s,'cup',sku).record.versions[0].processes});
act(owner,'variant.layout',{product,sku:'CAL',...M.variant(s,sku).layout,...s.products.find(p=>p.id==='cup').size});
act(owner,'stage.assign',{sku:'CAL',key:'w2:1:imp',machine:'offset'});
act(owner,'flow.save',{product,sku:'CAL',target:4});
sale([{sku,qty:1},{sku:'CAL',qty:5}]);
assert.deepEqual(s.queues.map(q=>[q.product,q.slots.length]),[['cup',1],[product,4],[product,1]]);
act(owner,'size.save',{product:'cup',sku:second,width:70,height:50,pieces:1000,bleed:2});
sale([{sku:second,qty:1}]);
assert.equal(s.queues.length,4);
const pending=s.queues.at(-1).id;
assert.throws(()=>act(planner,'queue.remove',{id:pending}),/ventas/);
act(planner,'queue.update',{id:pending,target:1,name:'Formato nuevo'});
assert(s.queues.at(-1).ready);
assert.throws(()=>act(planner,'queue.update',{id:pending,target:2,name:'Cambio'}),/llena/);
act(owner,'stock.move',{...loc,sku:'SC-PAPEL',kind:'receipt',qty:1000,reason:'Reposición de papel'});
assert.throws(()=>act(planner,'job.start',{sku,owner:'t1',loc:'l1',company:'sc',qty:1,refs:'manual'}),/cola/);
const old=s.queues[1].id;
s.balances.find(b=>b.sku==='SC-PAPEL').physical=0;
assert.throws(()=>act(op,'queue.start',{id:old}),/permiso/);
assert.throws(()=>act(owner,'queue.start',{id:old}),/insuficiente/);
assert.equal(s.queues[1].id,old);
console.log('PASS colas por producto, variantes compatibles, división, turnos, consumos y entrega');
