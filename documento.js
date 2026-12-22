const CAPACIDAD_EGRESO = 30;   // el Egreso debe caber en una hoja
const CAPACIDAD_ORDEN = 60;    // la Orden pasa a una segunda hoja si hace falta

let documentosCache = [];
let itemsDocCache = [];
let asignacionesDocCache = [];
let movimientosDocCache = [];
let editandoId = null;   // ID del documento que se está editando (null = documento nuevo)

function initDocumentos() {
    const cont = document.getElementById('itemsContainer');
    if (cont && cont.children.length === 0) {
        for (let i = 0; i < 8; i++) agregarFilaItem();
    }
    document.getElementById('responsableNombre').value = RESPONSABLE_NOMBRE;
    document.getElementById('responsableCargo').value = RESPONSABLE_CARGO;
}

function tipoActual() {
    return document.getElementById('tipoDoc').value === 'egreso' ? 'EGRESO' : 'ORDEN';
}

function cambiarTipoDoc() {
    const esOrden = tipoActual() === 'ORDEN';
    ['camposOrden', 'camposOrden2'].forEach(id => { document.getElementById(id).style.display = esOrden ? 'block' : 'none'; });
    ['camposEgreso', 'camposEgresoObra'].forEach(id => { document.getElementById(id).style.display = esOrden ? 'none' : 'block'; });
    document.getElementById('opcionDescuento').style.display = esOrden ? 'none' : 'block';
    document.getElementById('campoFecha').style.display = esOrden ? 'none' : 'block';   // la Orden solo usa fecha de solicitud y de culminación
    document.getElementById('campoCapturas').style.display = esOrden ? 'block' : 'none';
    mostrarNumeroSiguiente();
}

// Muestra el número que se asignará (el definitivo lo da el sistema al generar el documento)
function mostrarNumeroSiguiente() {
    if (editandoId !== null) return;   // al editar se conserva el número del documento
    const tipo = tipoActual();
    document.getElementById('numOrden').value = siguienteNumero(documentosCache, tipo) + ' (automático)';
}

// Carga lo que necesita el formulario: productos, personal, asignaciones y documentos ya generados
async function cargarDatosDocumento() {
    const [productos, trabajadores, asignaciones, documentos, items, unidades, movimientos] = await Promise.all([
        apiGet('Inventario'), apiGet('Trabajadores'), apiGet('Asignaciones'),
        apiGet('Documentos'), apiGet('DocumentosItems'), apiGet('Unidades'), apiGet('Movimientos')
    ]);
    movimientosDocCache = movimientos;
    productosCache = productos;
    trabajadoresCache = trabajadores;
    asignacionesDocCache = asignaciones;
    documentosCache = documentos;
    itemsDocCache = items;

    document.getElementById('listaProductos').innerHTML = productos
        .map(p => `<option value="${esc(p.Producto)}" label="${esc(p.Codigo)} · ${esc(unidadDe(p))}"></option>`).join('');
    document.getElementById('listaUnidades').innerHTML = unidades
        .map(u => `<option value="${esc(u.Unidad)}"></option>`).join('');

    dibujarPersonal();
    llenarSelectAsignaciones();
    llenarListaOrdenes();
    mostrarNumeroSiguiente();
    dibujarDocumentos();
}

// Casillas del personal: ninguna viene marcada, se eligen las personas que hacen el trabajo
function dibujarPersonal() {
    const marcados = new Set(obtenerPersonalMarcado());
    const div = document.getElementById('listaPersonal');
    div.innerHTML = trabajadoresCache.length ? trabajadoresCache.map(t => {
        const marcada = marcados.has(String(t.ID));
        return `<label class="casilla-persona"><input type="checkbox" value="${esc(t.ID)}" ${marcada ? 'checked' : ''}> ${esc(t.Nombre)}</label>`;
    }).join('') : '<p>No hay trabajadores. Agrégalos en la sección Horarios.</p>';
}

function obtenerPersonalMarcado() {
    return [...document.querySelectorAll('#listaPersonal input:checked')].map(c => c.value);
}

function llenarSelectAsignaciones() {
    const sel = document.getElementById('asignacionDoc');
    const actual = sel.value;
    sel.innerHTML = '<option value="">-- Sin asignación --</option>' + [...asignacionesDocCache].reverse().map(a =>
        `<option value="${esc(a.ID)}">#${esc(a.ID)} · ${esc(a.Fecha)} · ${esc(nombreTrabajador(a.TrabajadorID))} · ${esc(a.Tarea)}</option>`).join('');
    sel.value = actual;
}

// Sugerencias del campo "Orden de trabajo relacionada" (también se puede escribir un número a mano)
function llenarListaOrdenes() {
    const ordenes = documentosCache.filter(d => d.Tipo === 'ORDEN').reverse();
    document.getElementById('listaOrdenes').innerHTML = ordenes.map(o =>
        `<option value="${esc(o.Numero)}" label="${esc(o.Fecha)} · ${esc(o.Direccion)}"></option>`).join('');
}

function ponerValor(id, valor) {
    if (valor !== undefined && valor !== null && String(valor) !== '') document.getElementById(id).value = valor;
}

// Al elegir una asignación se copian su dirección, piso, día, horas y trabajo; y su trabajador queda marcado
function elegirAsignacion() {
    const a = asignacionesDocCache.find(x => String(x.ID) === document.getElementById('asignacionDoc').value);
    if (!a) return;
    ponerValor('direccion', a.Direccion);
    ponerValor('piso', a.Piso);
    ponerValor('fecha', a.Fecha);
    ponerValor('horaInicio', a.HoraInicio);
    const check = document.querySelector(`#listaPersonal input[value="${String(a.TrabajadorID)}"]`);
    if (check) check.checked = true;
}

// Al elegir la orden relacionada de un egreso se copian sus datos de lugar y de obra
function elegirOrdenRelacionada() {
    const o = documentosCache.find(x => x.Tipo === 'ORDEN' && String(x.Numero).toUpperCase() === document.getElementById('ordenRelacionada').value.trim().toUpperCase());
    if (!o) return;
    ponerValor('direccion', o.Direccion);
    ponerValor('piso', o.Piso);
    ponerValor('fecha', o.Fecha);
    ponerValor('tipoObraEgreso', o.TipoObra);
    const esp = document.getElementById('especialidadEgreso');
    if ([...esp.options].some(op => op.value === o.Especialidad || op.text === o.Especialidad)) esp.value = o.Especialidad;
}

function agregarFilaItem() {
    const cont = document.getElementById('itemsContainer');
    const div = document.createElement('div');
    div.className = 'fila-item';
    div.innerHTML = `
        <input type="text" class="item-material" placeholder="Material" list="listaProductos" onchange="completarUnidad(this)">
        <input type="text" class="item-herramienta" placeholder="Herramienta">
        <input type="number" class="item-cantidad" placeholder="Cant." min="0" step="any">
        <input type="text" class="item-unidad" placeholder="Unidad" list="listaUnidades" value="Unidad">
        <button type="button" onclick="this.parentElement.remove()">X</button>
    `;
    cont.appendChild(div);
}

function buscarProducto(nombre) {
    const n = String(nombre).trim().toLowerCase();
    return n ? productosCache.find(p => String(p.Producto).trim().toLowerCase() === n) : null;
}

// Si el material es un producto del inventario, la unidad se llena sola
function completarUnidad(input) {
    const prod = buscarProducto(input.value);
    if (prod) input.parentElement.querySelector('.item-unidad').value = unidadDe(prod);
}

function obtenerItems() {
    const items = [];
    document.querySelectorAll('.fila-item').forEach(f => {
        const Material = f.querySelector('.item-material').value.trim();
        const Herramienta = f.querySelector('.item-herramienta').value.trim();
        const Cantidad = f.querySelector('.item-cantidad').value.trim();
        const Unidad = f.querySelector('.item-unidad').value.trim();
        if (Material || Herramienta) {
            const prod = buscarProducto(Material);
            items.push({ Codigo: prod ? prod.Codigo : '', Material, Herramienta, Cantidad, Unidad });
        }
    });
    return items;
}

// Junta los datos del formulario con los mismos nombres que las columnas de la hoja Documentos
function leerFormulario() {
    const v = id => document.getElementById(id).value.trim();
    const tipo = tipoActual();
    const esOrden = tipo === 'ORDEN';
    return {
        Tipo: tipo,
        Fecha: esOrden ? v('fechaSolicitud') : v('fecha'), HoraInicio: v('horaInicio'), HoraFin: '',
        Direccion: v('direccion'), Piso: v('piso'),
        TipoObra: esOrden ? v('tipoObra') : v('tipoObraEgreso'),
        Especialidad: esOrden ? v('especialidad') : v('especialidadEgreso'),
        TipoMantenimiento: esOrden ? v('tipoMantenimiento') : '',
        Estado: esOrden ? v('estadoOrden') : '',
        FechaSolicitud: esOrden ? v('fechaSolicitud') : '',
        FechaCulminacion: esOrden ? v('fechaCulminacion') : '',
        RecibidoPor: v('recibidoPor'),
        ResponsableNombre: esOrden ? v('responsableNombre') : '',
        ResponsableCargo: esOrden ? v('responsableCargo') : '',
        AsignacionID: esOrden ? v('asignacionDoc') : '',
        OrdenRelacionada: esOrden ? '' : v('ordenRelacionada').toUpperCase(),
        Personal: esOrden ? obtenerPersonalMarcado().map(nombreTrabajador) : []
    };
}

// GENERAR: guardar en la base de datos y luego descargar el PDF
let generandoPDF = false;

function nombreArchivo(d) {
    return `${d.Tipo === 'EGRESO' ? 'egreso' : 'orden'}_${String(d.Numero).replace(/[^\w\-]+/g, '_')}.pdf`;
}

function crearPDF(d, items, capturas = []) {
    return d.Tipo === 'EGRESO' ? crearPDFEgreso(d, items) : crearPDFOrden(d, items, capturas);
}

async function descargarPDF() {
    if (generandoPDF) return;

    if (!window.jspdf) {
        return toast('No cargó la librería del PDF. Revisa tu conexión a internet y recarga la página.', 'error');
    }

    const d = leerFormulario();
    const items = obtenerItems();
    const capturas = capturasActuales.slice();   // solo van al PDF; no se envían a la base de datos
    const capacidad = d.Tipo === 'EGRESO' ? CAPACIDAD_EGRESO : CAPACIDAD_ORDEN;
    if (items.length > capacidad) {
        return toast(`Máximo ${capacidad} ítems por documento y tienes ${items.length}. Divide el documento en dos.`, 'error');
    }
    const descontar = d.Tipo === 'EGRESO' && document.getElementById('descontarInventario').checked;
    if (descontar && items.some(it => it.Material && !(Number(it.Cantidad) > 0) && it.Codigo)) {
        return toast('Escribe la cantidad de cada material que se descuenta del inventario', 'error');
    }

    generandoPDF = true;
    const boton = document.getElementById('btnGenerar');
    boton.disabled = true;
    try {
        // 1) El sistema valida el stock, asigna el número y guarda todo (documento, ítems, movimientos, historial)
        const peticion = { accion: 'documento', hoja: 'Documentos', documento: d, items, descontar };
        if (editandoId !== null) peticion.id = editandoId;
        const res = await apiPost(peticion);
        if (!res || !res.ok) {
            return toast((res && res.error) || 'No se pudo guardar el documento', 'error');
        }
        d.Numero = res.numero;

        // 2) Avisos de stock
        (res.descuentos || []).forEach(x => {
            if (x.nueva <= 0) toast(`¡SIN STOCK! "${x.producto}" llegó a 0`, 'error');
            else if (x.minimo !== null && x.minimo !== undefined && x.nueva <= x.minimo) {
                toast(`¡Stock bajo! "${x.producto}" quedan ${x.nueva} (mínimo ${x.minimo})`, 'alerta');
            }
        });
        if (res.noDescontados && res.noDescontados.length) {
            toast(`No se descontaron (no están en el inventario): ${res.noDescontados.join(', ')}`, 'alerta');
        }

        // 3) PDF con el número definitivo
        crearPDF(d, items, d.Tipo === 'ORDEN' ? capturas : []).save(nombreArchivo(d));
        limpiarCapturas();
        toast(`Documento ${res.numero} ${editandoId !== null ? 'actualizado' : 'guardado'} y PDF descargado`, 'ok');
        if (editandoId !== null) cancelarEdicion();
        cargarDatosDocumento();
    } catch (e) {
        console.error(e);
        toast('Error al generar el PDF: ' + e.message, 'error');
    } finally {
        generandoPDF = false;
        boton.disabled = false;
    }
}


function dibujarDocumentos() {
    const div = document.getElementById('listaDocumentos');
    if (!documentosCache.length) {
        div.innerHTML = '<p>Todavía no se ha generado ningún documento.</p>';
        return;
    }
    div.innerHTML = `
        <table>
            <thead><tr><th>N°</th><th>Tipo</th><th>Fecha</th><th>Dirección</th><th>Relación</th><th>Creado</th><th></th></tr></thead>
            <tbody>
                ${[...documentosCache].reverse().map(d => `
                    <tr>
                        <td><b>${esc(d.Numero)}</b></td>
                        <td>${d.Tipo === 'EGRESO' ? 'Egreso' : 'Orden de trabajo'}</td>
                        <td>${esc(d.Fecha)}</td>
                        <td>${esc(d.Direccion)}</td>
                        <td>${esc(d.OrdenRelacionada || (d.AsignacionID ? 'Asignación #' + d.AsignacionID : ''))}</td>
                        <td>${esc(d.FechaCreacion)}</td>
                        <td>
                            <button class="mini" onclick="redescargarDocumento('${esc(d.ID)}')">PDF</button>
                            <button class="mini" onclick="editarDocumento('${esc(d.ID)}')">Editar</button>
                        </td>
                    </tr>`).join('')}
            </tbody>
        </table>`;
}

function redescargarDocumento(id) {
    if (!window.jspdf) return toast('No cargó la librería del PDF', 'error');
    const d = documentosCache.find(x => String(x.ID) === String(id));
    if (!d) return;
    const items = itemsDocCache.filter(i => String(i.DocumentoID) === String(d.ID));
    crearPDF({ ...d, Personal: String(d.Personal || '').split(';').map(x => x.trim()).filter(Boolean) }, items).save(nombreArchivo(d));
}

// EDITAR UN DOCUMENTO YA GENERADO
// Carga sus datos guardados en el formulario. Al guardar se actualiza el MISMO documento (mismo número)
// y, si es un Egreso, el inventario solo se ajusta por la diferencia.

function ponerTexto(id, valor) {
    document.getElementById(id).value = (valor === undefined || valor === null) ? '' : valor;
}

function ponerSelect(id, valor) {
    const sel = document.getElementById(id);
    if ([...sel.options].some(op => op.value === valor || op.text === valor)) sel.value = valor;
}

function editarDocumento(id) {
    const d = documentosCache.find(x => String(x.ID) === String(id));
    if (!d) return;
    editandoId = d.ID;

    document.getElementById('tipoDoc').value = d.Tipo === 'EGRESO' ? 'egreso' : 'orden';
    document.getElementById('tipoDoc').disabled = true;   // el tipo no se puede cambiar
    cambiarTipoDoc();
    document.getElementById('numOrden').value = d.Numero;

    ['fecha:Fecha', 'horaInicio:HoraInicio', 'direccion:Direccion', 'piso:Piso', 'recibidoPor:RecibidoPor',
     'fechaSolicitud:FechaSolicitud', 'fechaCulminacion:FechaCulminacion', 'responsableNombre:ResponsableNombre',
     'responsableCargo:ResponsableCargo'].forEach(par => {
        const [campoId, col] = par.split(':');
        ponerTexto(campoId, d[col]);
    });
    if (d.Tipo === 'ORDEN') {
        ponerSelect('tipoObra', d.TipoObra);
        ponerSelect('especialidad', d.Especialidad);
        ponerSelect('tipoMantenimiento', d.TipoMantenimiento);
        ponerSelect('estadoOrden', d.Estado);
        document.getElementById('asignacionDoc').value = d.AsignacionID || '';
        const nombres = String(d.Personal || '').split(';').map(x => x.trim()).filter(Boolean);
        document.querySelectorAll('#listaPersonal input').forEach(c => { c.checked = nombres.includes(nombreTrabajador(c.value)); });
    } else {
        ponerSelect('tipoObraEgreso', d.TipoObra);
        ponerSelect('especialidadEgreso', d.Especialidad);
        document.getElementById('ordenRelacionada').value = d.OrdenRelacionada || '';
        document.getElementById('descontarInventario').checked = movimientosDocCache.some(m => m.Documento === d.Numero);
    }

    // Ítems guardados (más algunas filas vacías por si hay que agregar)
    document.getElementById('itemsContainer').innerHTML = '';
    const items = itemsDocCache.filter(i => String(i.DocumentoID) === String(d.ID));
    items.forEach(it => {
        agregarFilaItem();
        const fila = document.getElementById('itemsContainer').lastElementChild;
        fila.querySelector('.item-material').value = it.Material || '';
        fila.querySelector('.item-herramienta').value = it.Herramienta || '';
        fila.querySelector('.item-cantidad').value = it.Cantidad;
        fila.querySelector('.item-unidad').value = it.Unidad || 'Unidad';
    });
    for (let i = items.length; i < 3; i++) agregarFilaItem();

    document.getElementById('textoEdicion').textContent = `Editando ${d.Tipo === 'EGRESO' ? 'el Egreso' : 'la Orden de Trabajo'} N° ${d.Numero}. Al guardar se actualiza este mismo documento.` + (d.Tipo === 'ORDEN' ? ' Las capturas no se guardan: si las quieres en el PDF, pégalas de nuevo.' : '');
    document.getElementById('avisoEdicion').style.display = 'block';
    document.getElementById('btnGenerar').textContent = 'Guardar cambios y descargar PDF';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelarEdicion() {
    editandoId = null;
    limpiarCapturas();
    document.getElementById('tipoDoc').disabled = false;
    document.getElementById('avisoEdicion').style.display = 'none';
    document.getElementById('btnGenerar').textContent = 'Guardar y descargar PDF';
    document.getElementById('itemsContainer').innerHTML = '';
    for (let i = 0; i < 8; i++) agregarFilaItem();
    ['fecha', 'horaInicio', 'direccion', 'piso', 'recibidoPor', 'fechaSolicitud', 'fechaCulminacion'].forEach(id => ponerTexto(id, ''));
    ponerTexto('responsableNombre', RESPONSABLE_NOMBRE);
    ponerTexto('responsableCargo', RESPONSABLE_CARGO);
    document.getElementById('asignacionDoc').value = '';
    document.getElementById('ordenRelacionada').value = '';
    document.getElementById('descontarInventario').checked = true;
    document.getElementById('listaPersonal').innerHTML = '';
    dibujarPersonal();
    mostrarNumeroSiguiente();
}

// Capturas de pantalla (solo para la Orden de trabajo): se pueden pegar desde el portapapeles o subir desde archivos.
const MAX_CAPTURAS = 6;
const LADO_MAX_CAPTURA = 1400;   // píxeles del lado mayor: se reducen para que el PDF no pese demasiado
let capturasActuales = [];       // [{ data: 'data:image/jpeg;base64,...', w, h }]

function ordenVisible() {
    const seccion = document.getElementById('documento');
    return seccion && seccion.style.display !== 'none' && tipoActual() === 'ORDEN';
}

// Reduce la imagen y la convierte a JPEG
function comprimirImagen(archivo) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(archivo);
        const img = new Image();
        img.onload = () => {
            const escala = Math.min(1, LADO_MAX_CAPTURA / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * escala));
            const h = Math.max(1, Math.round(img.height * escala));
            const lienzo = document.createElement('canvas');
            lienzo.width = w;
            lienzo.height = h;
            const ctx = lienzo.getContext('2d');
            ctx.fillStyle = '#fff';   // el JPEG no admite transparencia
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            resolve({ data: lienzo.toDataURL('image/jpeg', 0.85), w, h });
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen no válida')); };
        img.src = url;
    });
}

async function agregarCapturas(archivos) {
    for (const archivo of archivos) {
        if (capturasActuales.length >= MAX_CAPTURAS) {
            toast(`Máximo ${MAX_CAPTURAS} capturas por documento`, 'alerta');
            break;
        }
        try {
            capturasActuales.push(await comprimirImagen(archivo));
        } catch (e) {
            toast('No se pudo leer una de las imágenes', 'error');
        }
    }
    dibujarMiniaturas();
}

function agregarDesdeArchivos(input) {
    agregarCapturas(Array.from(input.files || []));
    input.value = '';
}

function dibujarMiniaturas() {
    document.getElementById('miniaturas').innerHTML = capturasActuales
        .map((c, i) => `<div class="miniatura"><img src="${c.data}" alt="Captura ${i + 1}"><button type="button" onclick="quitarCaptura(${i})">Quitar</button></div>`)
        .join('');
}

function quitarCaptura(i) {
    capturasActuales.splice(i, 1);
    dibujarMiniaturas();
}

function limpiarCapturas() {
    capturasActuales = [];
    dibujarMiniaturas();
}

document.addEventListener('paste', e => {
    if (!ordenVisible() || !e.clipboardData) return;
    const imagenes = Array.from(e.clipboardData.items || [])
        .filter(it => it.kind === 'file' && it.type.startsWith('image/'))
        .map(it => it.getAsFile())
        .filter(Boolean);
    if (!imagenes.length) return;   
    e.preventDefault();
    agregarCapturas(imagenes);
});