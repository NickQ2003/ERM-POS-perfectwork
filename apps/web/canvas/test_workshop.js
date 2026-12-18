const assert=require('node:assert/strict'),M=require('./model');
const owner={user:'u0'},op={user:'press'},planner={user:'planner'};
let s=M.initial();
function act(who,action,d){
 const out=M.apply(s,who,action,d);
 s=out.state;
 return out.result
}
const layout={width:90,height:54,sheetW:130,sheetH:200,margin:5,bleed:2,gap:2,extra:5,rotate:true,pieces:1000};
const plan=M.impose(layout,2);
assert.deepEqual([plan.cols,plan.rows,plan.rotated,plan.runs,plan.sheets],[2,2,true,500,525]);
assert.equal(M.impose({...layout,rotate:false},1).capacity,3);
assert.throws(()=>M.impose({...layout,sheetH:30},1),/cabe/);
assert.throws(()=>M.impose(layout,5),/cupos/);
const image={product:'p1',sku:'DEMO-TAR-001',name:'A',url:'data:image/png;base64,YQ=='};
act(owner,'variant.image',image);
assert.equal(M.variant(s,image.sku).image.url,image.url);
assert(!M.variant(s,'DEMO-TAR-002').image);
assert.throws(()=>act(op,'variant.image',image),/propietario/);
const data={sku:'SC-MILLAR',owner:'t1',loc:'l1',company:'sc',refs:'A\nB',qty:1};
const paper={owner:'t1',loc:'l1',sku:'SC-PAPEL'};
const stock=()=>M.balance(s,paper).physical;
const before=stock();
assert.throws(()=>act(op,'job.start',data),/permiso/);
assert.throws(()=>act(planner,'job.start',{...data,loc:'l2'}),/disponible/);
const id=act(planner,'job.start',data);
const job=()=>s.jobs[0];
assert.equal(stock(),before-job().plan.sheets);
assert.throws(()=>act(planner,'job.start',data),/referencia/i);
const approve={id,index:0,checks:[true,true],note:'Conforme'};
assert.throws(()=>act(planner,'job.pass',approve),/permiso/);
assert.throws(()=>act(op,'job.pass',{...approve,checks:[true,false]}),/controles/);
act(op,'job.issue',{id,index:0,note:'Falta sangrado'});
assert.throws(()=>act(op,'job.pass',approve),/caso/);
act(op,'job.resolve',{id,index:0,note:'Arte corregido'});
for(let index=0;index<job().steps.length;index++){
 act(op,'job.pass',{...approve,index});
 assert.throws(()=>act(op,'job.pass',{...approve,index}),/etapa/);
}
assert.equal(job().events.at(-1).actor,'press');
assert.equal(M.balance(s,{...paper,sku:data.sku}).physical,2);
assert.equal(s.moves.length,2);
act(owner,'template.version',{id:'w1',steps:[{key:'a',name:'Probar',enabled:true,controls:['Calibración','Registro','Prueba firmada']}]});
act(owner,'route.version',{product:'p2',processes:[{template:'w1',version:2,enabled:true}]});
const banner=act(planner,'job.start',{...data,sku:'DEMO-PEN-001',qty:3,refs:'Pendón 1'});
assert.equal(s.moves.at(-1).delta,-3.3);
assert.throws(()=>act(op,'job.pass',{...approve,id:banner}),/controles/);
assert.equal(s.jobs.at(-1).steps[0].controls[2],'Prueba firmada');
console.log('PASS planchas, imágenes, cupos, autorización, incidencias y Kardex');
