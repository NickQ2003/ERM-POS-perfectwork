// Las definiciones son comunes a la ficha, las tablas y los formularios.
const terms=(()=>{
 const glossary={
  'Colas por producto':['Planchas que esperan ventas o un turno de máquina.','Solo se agrupan variantes compatibles del mismo producto, empresa y origen de inventario. La primera plancha llena de una impresora se inicia primero.'],
  'Ventas a producción':['Cada unidad vendida en el POS ocupa un cupo al confirmar.','Los cupos se asignan en orden. Al terminar la producción, el inventario queda reservado para cada pedido.'],
  'Cupos de venta':['Un cupo representa una unidad comercial, por ejemplo un millar de tarjetas.','Una misma venta puede ocupar varias planchas. Para entregarla se deben completar todos sus cupos.'],
  'Producto y tamaño':['El tamaño base se comparte entre las variantes del producto.','Un tamaño propio sustituye al de la base solo en el SKU seleccionado. Las medidas se expresan en milímetros.'],
  'Máquinas por etapa':['Relaciona una etapa activa de la ruta de este SKU con un equipo del taller.','Solo una impresora determina la plancha. Las máquinas auxiliares se muestran en el lote sin duplicar el consumo.'],
  'Máquinas':['Equipos reutilizables en varias rutas.','El máximo de entrada limita el pliego. Los parámetros de la impresora se combinan con el tamaño de la pieza para calcular el tiraje.'],
  Producto:['La ficha común de un artículo, por ejemplo, tarjetas de presentación.','Agrupa variantes. Cada una puede tener su propia imagen o usar la primera del producto.'],
  Plancha:['Distribución de los diseños sobre el pliego de papel.','Se compara una cuadrícula normal con otra girada. Cada diseño usa el mismo número de posiciones. El papel se descuenta por pliegos completos.'],
  'Lotes de producción':['Cada lote reúne cupos de una variante con igual tiraje.','La referencia distingue cada diseño. Los controles y los casos se registran para todo el lote.'],
  'Sangrado por lado':['Extensión del arte más allá de cada borde de corte.','Se suma dos veces al ancho y al alto. La separación entre piezas se añade después.'],
  Variante:['Una presentación concreta de un producto, como 100 tarjetas con acabado mate.','Cada variante tiene un SKU propio. Al cambiarla, cambian los precios, el inventario y la ruta que consultas.'],
  SKU:['Código único de una variante. Sirve para identificarla sin confundirla con otra presentación.','Conecta el catálogo con los precios, el inventario, las ventas y la fabricación.'],
  Categoría:['Grupo de productos con algo en común, como papelería.','Clasifica la ficha completa. No crea variantes ni cambia sus precios.'],
  'Tipo de producto':['Indica si el artículo es vendible, materia prima o un artículo físico.','El punto de venta utiliza variantes de productos vendibles. En una receta se eligen los insumos por su SKU.'],
  'Oferta comercial':['Condiciones para vender una variante en una empresa y un canal.','Combina la publicación y el precio vigente. Un mismo SKU puede tener precios distintos en cada empresa.'],
  Canal:['Lugar donde se ofrece el producto: la web o el punto de venta (POS).','Cada empresa elige el precio y la publicación de cada SKU por canal.'],
  Publicación:['Indica si una empresa ofrece la variante en ese canal.','Publicar no crea un precio ni agrega existencias. Retirar la oferta conserva el historial.'],
  'Precio vigente':['Importe aplicable en este momento. Se define con una fecha de inicio y, opcionalmente, una de fin.','Para cotizar debe haber un único precio vigente mayor que cero para esa empresa, canal y SKU.'],
  Existencias:['Unidades de una variante en inventario.','Se separan por titular y ubicación. Cambiar de empresa no duplica el inventario.'],
  Titular:['Persona o entidad a la que pertenece el inventario.','Varias sedes pueden usar existencias del mismo titular y almacén.'],
  Ubicación:['Almacén o lugar físico donde se guardan los artículos.','Con el titular y el SKU determina qué saldo y qué movimientos ves.'],
  Físico:['Unidades que hay en el almacén, incluidas las apartadas.','Una entrada aumenta el saldo y una entrega lo reduce. Reservar no cambia el físico.'],
  Reservado:['Unidades apartadas para pedidos confirmados o reservas manuales.','Siguen en el almacén, pero no están disponibles para otra venta.'],
  Disponible:['Cantidad que puedes ofrecer ahora. Se calcula restando lo reservado del saldo físico.','Si hay 20 unidades y 5 están reservadas, quedan 15 disponibles.'],
  Kardex:['Historial de entradas y salidas de inventario.','Muestra el motivo y el saldo después de cada movimiento de un SKU, titular y ubicación.'],
  Ruta:['Secuencia de procesos para fabricar un producto.','La ruta base se comparte. Una ruta propia permite cambiar las etapas de un SKU sin afectar a los demás.'],
  Plantilla:['Modelo reutilizable que describe las etapas de un proceso.','Cada ruta usa una versión concreta. Crear otra versión no modifica las rutas ya guardadas.'],
  Etapa:['Paso dentro de un proceso de fabricación, como imprimir o cortar.','Puede tener varias opciones. Los interruptores de la ruta indican cuáles usa ese SKU.'],
  'Variante de etapa':['Una alternativa para realizar un paso de fabricación. Por ejemplo, impresión digital o impresión en gran formato.','No crea un SKU. La ruta de cada SKU determina cuáles de estas opciones se usan.'],
  BOM:['Receta de materiales: lista de insumos y cantidades para fabricar una unidad.','La ruta explica cómo fabricar; la receta calcula cuánto material requiere el SKU. El cálculo no descuenta inventario.'],
  Insumo:['Material que se utiliza para elaborar una unidad, por ejemplo, la lona de un pendón.','La receta vincula el SKU del material con el producto terminado e indica cuánto usar.'],
  POS:['Punto de venta de una sede.','Usa los precios de su empresa y el inventario del titular y la ubicación asignados a la sede.'],
  Abono:['Pago parcial o total aplicado a un pedido confirmado.','Se registra en la caja de la sede y reduce el saldo pendiente. La entrega requiere saldo cero.'],
  Rol:['Conjunto de permisos de una cuenta.','Define qué puede consultar en la consola. El acceso al POS se asigna por sede.']
 };
 const aliases={
  Variantes:'Variante','SKU activos':'SKU','SKU único':'SKU','Nombre de variante':'Variante',
  'Estado comercial':'Publicación','Saldo físico':'Físico',Titulares:'Titular',Ubicaciones:'Ubicación',
  'Ruta de producto':'Ruta','Ruta de fabricación':'Ruta','Ruta base y variantes':'Ruta','Biblioteca de procesos':'Plantilla',
  'Cantidad de variantes':'Variante de etapa','Productos compartidos':'Producto','Catálogo de la sede':'POS',
  'Abonado':'Abono','Abonos del turno':'Abono','Reservas':'Reservado',
  'Receta BOM':'BOM','Sedes POS':'POS','Roles delegados':'Rol','Nombre de la etapa':'Etapa',
  'Precio COP':'Precio vigente','Abono en efectivo (COP)':'Abono','Cantidad por unidad':'Insumo'
 };
 function button(label){
  const key=Object.hasOwn(aliases,label)?aliases[label]:label;
  if(!Object.hasOwn(glossary,key))return '';
  return `<button type="button" class="term-info" data-term="${key}" aria-label="¿Qué es ${key}?"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6v.4"/></svg></button>`
 }
 let active,tip,pinned=false,timer;
 function close(){
  clearTimeout(timer);
  active?.removeAttribute('aria-describedby');
  tip?.remove();
  active=tip=null;
  pinned=false
 }
 function show(button){
  clearTimeout(timer);
  if(active===button)return;
  close();
  active=button;
  const key=button.dataset.term,[meaning,relation]=glossary[key];
  tip=document.createElement('div');
  tip.id='term-description';
  tip.setAttribute('role','tooltip');
  tip.className='term-popover';
  tip.innerHTML=`<strong>${key}</strong><p>${meaning}</p><small>Cómo se relaciona</small><p>${relation}</p>`;
  (button.closest('dialog')||document.body).append(tip);
  if(tip.showPopover){tip.popover='manual';tip.showPopover()}
  button.setAttribute('aria-describedby',tip.id);
  position()
 }
 function position(){
  if(!active)return;
  const rect=active.getBoundingClientRect(),gap=8;
  if(!active.isConnected||rect.bottom<=0||rect.top>=innerHeight||rect.left>=innerWidth||rect.right<=0){close();return}
  const left=Math.max(gap,Math.min(rect.left+rect.width/2-tip.offsetWidth/2,innerWidth-tip.offsetWidth-gap));
  const top=rect.bottom+gap+tip.offsetHeight<=innerHeight?rect.bottom+gap:Math.max(gap,rect.top-gap-tip.offsetHeight);
  tip.style.left=left+'px';
  tip.style.top=top+'px'
 }
 document.addEventListener('pointerover',event=>{
  if(event.pointerType==='touch'||pinned)return;
  if(tip?.contains(event.target))clearTimeout(timer);
  const button=event.target.closest('[data-term]');
  if(button)show(button)
 });
 document.addEventListener('pointerout',event=>{
  if(!pinned&&(active?.contains(event.target)||tip?.contains(event.target))){
   clearTimeout(timer);
   timer=setTimeout(close,180)
  }
 });
 document.addEventListener('focusin',event=>{
  if(event.target.matches('[data-term]'))show(event.target);
  else if(active)close()
 });
 document.addEventListener('focusout',event=>{if(event.target===active)close()});
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-term]');
  if(button){
   if(active===button&&pinned)close();
   else{show(button);pinned=true}
  }else if(!tip?.contains(event.target))close()
 });
 document.addEventListener('keydown',event=>{
  if(active&&event.key==='Escape'){event.preventDefault();close()}
 });
 document.addEventListener('scroll',event=>{if(active&&event.target!==tip)position()},true);
 document.addEventListener('close',close,true);
 window.addEventListener('resize',close);
 return {button,close}
})();
