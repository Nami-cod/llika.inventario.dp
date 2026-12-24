const URL_SCRIPT = 'https://script.google.com/macros/s/AKfycbygM-ZS2oP_14t6ItKs7-1k-kFNhQV0NdM_FGXB-kaQVVfZDPWmDJv3UOqPbntvH6sK/exec';

// Clave simple compartida con Code.gs (debe ser igual en los dos). Evita que cualquiera
// que encuentre la URL pueda escribir en la hoja. No es seguridad fuerte, pero ayuda.
const TOKEN = '2026-Segura';

// Versión de Code.gs que espera esta página. Si en Google quedó una implementación vieja,
// el cartel de conexión lo avisa (ver probarConexion).
const VERSION_SCRIPT_ESPERADA = '5';

// esta lista solo se usa para sembrar el modo local la primera vez.
const PERSONAL_PREDETERMINADO = [
    'SEGUNDO ORLANDO ALBARRACIN TENEZACA',
    'DARWIN ANDRES GRIJALVA ESPINOZA',
    'EDGAR ROBERTO CARLOSAMA ERAZO',
    'FLAVIO MIGUEL ORTIZ MORALES',
    'FRANKLIN VINICIO IZA GUILCAMAIGUA',
    'MANUEL ANGEL LLANO FAZ',
    'JUAN CELIO BAYAS ORTEGA',
    'WILLIAN RAMIRO MALDONADO MUÑOZ'
];

// Firmas que salen impresas en los documentos (vienen de la plantilla ORDENES.xlsx)
const ENTREGA_POR = 'ING. ALEXANDER SEGURA';
const SUPERVISOR_NOMBRE = 'ING. ALEXANDER SEGURA';
const SUPERVISOR_CARGO = 'UNIDAD DE SERVICIOS INSTITUCIONALES';

// "Responsable de departamento" de la Orden de Trabajo: valores que salen escritos de antemano
// en el formulario (se pueden cambiar en cada documento). Déjalos vacíos si cambian siempre.
const RESPONSABLE_NOMBRE = '';
const RESPONSABLE_CARGO = '';

// Categorías y unidades por defecto (con Google Sheets se leen de las hojas "Categorias" y "Unidades")
const CATEGORIAS_DEFECTO = [
    { Prefijo: 'E', Nombre: 'Eléctrico' },
    { Prefijo: 'C', Nombre: 'Carpintería y construcción' },
    { Prefijo: 'G', Nombre: 'Gasfitería y sanitario' },
    { Prefijo: 'R', Nombre: 'Soldadura' },
    { Prefijo: 'P', Nombre: 'Pintura' },
    { Prefijo: 'H', Nombre: 'Herramientas' },
    { Prefijo: 'L', Nombre: 'Limpieza' }
];
const UNIDADES_DEFECTO = ['Unidad', 'Metro', 'Galón', '1/4 galón', 'Caneca', 'Litro', 'Kilo', 'Libra', 'Rollo', 'Caja', 'Funda', 'Saco', 'Par', 'Juego'];

const SECCIONES = ['inicio', 'inventario', 'documento', 'horarios', 'movimientos'];

// UTILIDADES

// Evita que un texto escrito por el usuario rompa el HTML (por ejemplo "<b>" o comillas).
function esc(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function dosDigitos(n) {
    return String(n).padStart(2, '0');
}

// Fecha de hoy en formato AAAA-MM-DD usando la hora LOCAL
// (toISOString() usa UTC y en Ecuador, de noche, devolvía el día siguiente).
function hoyLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
}

function ahoraLocal() {
    const d = new Date();
    return `${hoyLocal()} ${dosDigitos(d.getHours())}:${dosDigitos(d.getMinutes())}:${dosDigitos(d.getSeconds())}`;
}


// Un producto "tiene mínimo" solo si ese campo tiene un número (vacío = todavía no definido)
function tieneMinimo(p) {
    return p.StockMinimo !== '' && p.StockMinimo !== null && p.StockMinimo !== undefined && !isNaN(Number(p.StockMinimo));
}

// Hay alerta cuando el stock llegó o bajó del mínimo definido
function enAlerta(p) {
    return tieneMinimo(p) && Number(p.Cantidad) <= Number(p.StockMinimo);
}

// Unidad de medida de un producto ("Unidad" si todavía no se definió)
function unidadDe(p) {
    return (p && String(p.Unidad || '').trim()) || 'Unidad';
}

// NAVEGACIÓN
function mostrar(id) {
    SECCIONES.forEach(sec => {
        const el = document.getElementById(sec);
        if (el) el.style.display = (sec === id) ? 'block' : 'none';
    });

    // Resalta el botón del menú de la sección activa
    document.querySelectorAll('nav button').forEach(b => {
        b.classList.toggle('activo', b.dataset.seccion === id);
    });

    if (id === 'inventario') cargarInventario();
    if (id === 'movimientos') cargarMovimientos();
    if (id === 'documento') cargarDatosDocumento();
    if (id === 'horarios') {
        cargarTrabajadores().then(cargarAsignaciones);
    }
}

function alternarMenu() {
    document.body.classList.toggle('menu-cerrado');
}

// NOTIFICACIONES EN PANTALLA
function toast(mensaje, tipo = 'info') {
    let color = '#333';
    if (tipo === 'error') color = '#c0392b';
    if (tipo === 'alerta') color = '#e67e22';
    if (tipo === 'ok') color = '#27ae60';

    // Si la librería no cargó (sin internet), usamos un alert normal para no perder el aviso
    if (typeof Toastify === 'undefined') {
        alert(mensaje);
        return;
    }

    Toastify({
        text: mensaje,
        duration: 3500,
        close: true,
        gravity: 'top',
        position: 'right',
        style: { background: color }
    }).showToast();
}

// MODO LOCAL (LOCALSTORAGE) COMO RESPALDO
// Si cambias algo aquí, cambia también Code.gs (y al revés).
function lsGet(hoja) {
    try {
        return JSON.parse(localStorage.getItem('db_' + hoja) || '[]');
    } catch (e) {
        return [];
    }
}

function lsSet(hoja, datos) {
    localStorage.setItem('db_' + hoja, JSON.stringify(datos));
}

// La primera vez en modo local se carga el personal predeterminado (el inventario empieza vacío).
function sembrarDatosLocales() {
    try {
        if (localStorage.getItem('db_Trabajadores') === null) {
            lsSet('Trabajadores', PERSONAL_PREDETERMINADO.map((n, i) => ({
                ID: i + 1, Nombre: n, Telefono: '', Predeterminado: 'SI'
            })));
        }
    } catch (e) { /* sin localStorage: se trabaja vacío */ }
}

function localGet(hoja) {
    if (hoja === 'Categorias') {
        const guardadas = lsGet('Categorias');
        return guardadas.length ? guardadas : CATEGORIAS_DEFECTO;
    }
    if (hoja === 'Unidades') {
        const guardadas = lsGet('Unidades');
        return guardadas.length ? guardadas : UNIDADES_DEFECTO.map(u => ({ Unidad: u }));
    }
    return lsGet(hoja);
}

function siguienteId(datos) {
    return datos.length ? Math.max(...datos.map(d => Number(d.ID) || 0)) + 1 : 1;
}

// Código nuevo para una categoría: el siguiente número libre (E091 -> E092)
function siguienteCodigo(datos, prefijo) {
    const numeros = datos
        .filter(d => String(d.Codigo).startsWith(prefijo))
        .map(d => Number(String(d.Codigo).slice(1)) || 0);
    return prefijo + String((numeros.length ? Math.max(...numeros) : 0) + 1).padStart(3, '0');
}

// Número de documento: ER001 (egresos), OT001 (órdenes de trabajo) e IN001 (ingresos)
const PREFIJO_DOCUMENTO = { EGRESO: 'ER', ORDEN: 'OT', INGRESO: 'IN' };

function siguienteNumero(docs, tipo) {
    const nums = docs.filter(d => d.Tipo === tipo).map(d => Number(String(d.Numero).replace(/\D/g, '')) || 0);
    return PREFIJO_DOCUMENTO[tipo] + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
}

function lsAgregar(hoja, objeto) {
    const datos = lsGet(hoja);
    const fila = { ID: siguienteId(datos), ...objeto };
    datos.push(fila);
    lsSet(hoja, datos);
    return fila;
}

function registrarMovimiento(tipo, codigo, producto, cantidad, documento, destino, responsable) {
    lsAgregar('Movimientos', {
        Fecha: hoyLocal(), Tipo: tipo, Codigo: codigo || '', Producto: producto, Cantidad: Number(cantidad),
        Documento: documento || '', Destino_Orden: destino || '', Responsable: responsable || ''
    });
}

// Columnas (sin ID) que recibe cada hoja con la acción "agregar", en este orden
const COLUMNAS_AGREGAR = {
    Trabajadores: ['Nombre', 'Telefono', 'Predeterminado'],
    Asignaciones: ['TrabajadorID', 'Tarea', 'Direccion', 'Piso', 'Fecha', 'HoraInicio', 'HoraFin']
};

const HOJAS_PROTEGIDAS = ['Movimientos', 'Documentos', 'DocumentosItems'];

function localPost(body) {
    switch (body.accion) {
        case 'agregar': return localAgregar(body);
        case 'ajustar': return localAjustar(body);
        case 'minimo': return localMinimo(body);
        case 'quitar': return localQuitar(body);
        case 'documento': return localDocumento(body);
        case 'editar': return localEditar(body);
        case 'whatsapp': return { ok: false, error: 'El envío automático (UltraMsg) solo funciona conectado a Google Sheets' };
        default: return { ok: false, error: 'Acción desconocida' };
    }
}

// Solo Trabajadores y Asignaciones. Los productos nuevos entran por un documento de Ingreso.
function localAgregar(body) {
    const { hoja, valores } = body;
    if (hoja !== 'Trabajadores' && hoja !== 'Asignaciones') {
        return { ok: false, error: 'Los productos nuevos y el stock entran por un documento de Ingreso' };
    }
    const datos = lsGet(hoja);

    const columnas = COLUMNAS_AGREGAR[hoja];

    const fila = { ID: siguienteId(datos) };
    columnas.forEach((col, i) => { if (valores[i] !== undefined) fila[col] = valores[i]; });
    if (hoja === 'Trabajadores' && !fila.Predeterminado) fila.Predeterminado = 'NO';
    datos.push(fila);
    lsSet(hoja, datos);

    return { ok: true, id: fila.ID };
}

// Ajuste de stock con motivo obligatorio (igual que accionAjustar de Code.gs). "id" es el CÓDIGO del producto
function localAjustar(body) {
    const datos = lsGet('Inventario');
    const prod = datos.find(d => String(d.Codigo) === String(body.id));
    if (!prod) return { ok: false, error: 'Producto no encontrado' };

    const nueva = Number(body.cantidad);
    if (body.cantidad === '' || body.cantidad === null || isNaN(nueva) || nueva < 0) return { ok: false, error: 'Cantidad real inválida' };
    const motivo = String(body.motivo || '').trim();
    if (!motivo) return { ok: false, error: 'Escribe el motivo del ajuste' };

    const anterior = Number(prod.Cantidad);
    const delta = nueva - anterior;
    if (delta === 0) return { ok: false, error: 'La cantidad real es igual a la registrada (' + anterior + ')' };

    prod.Cantidad = nueva;
    lsSet('Inventario', datos);
    registrarMovimiento('AJUSTE', prod.Codigo, prod.Producto, delta, '', 'Ajuste: ' + motivo, body.responsable || 'Bodega');
    return { ok: true, anterior: anterior, nueva: nueva, delta: delta, producto: prod.Producto };
}

function localMinimo(body) {
    const datos = lsGet('Inventario');
    const prod = datos.find(d => String(d.Codigo) === String(body.id));
    if (!prod) return { ok: false, error: 'Producto no encontrado' };
    const valor = (body.cantidad === '' || body.cantidad === null) ? '' : Number(body.cantidad);
    prod.StockMinimo = valor;
    lsSet('Inventario', datos);
    return { ok: true };
}

function localQuitar(body) {
    const hoja = body.hoja;
    if (HOJAS_PROTEGIDAS.includes(hoja)) {
        return { ok: false, error: 'Los registros de ' + hoja + ' no se pueden eliminar: son la constancia de lo realizado' };
    }
    const llave = hoja === 'Inventario' ? 'Codigo' : (hoja === 'Categorias' ? 'Prefijo' : (hoja === 'Unidades' ? 'Unidad' : 'ID'));
    const datos = lsGet(hoja);
    const antes = datos.find(d => String(d[llave]) === String(body.id));
    if (!antes) return { ok: false, error: 'No encontrado' };
    if (hoja === 'Inventario' && Number(antes.Cantidad) > 0) {
        return { ok: false, error: 'No se puede quitar el producto porque tiene ' + Number(antes.Cantidad) + ' en stock. Primero ajusta su cantidad a 0 con un motivo' };
    }

    lsSet(hoja, datos.filter(d => String(d[llave]) !== String(body.id)));
    return { ok: true };
}

const COLUMNAS_DOCUMENTO = ['ID', 'Tipo', 'Numero', 'FechaCreacion', 'Fecha', 'HoraInicio', 'HoraFin', 'Direccion', 'Piso',
    'TipoObra', 'Especialidad', 'TipoMantenimiento', 'Estado', 'FechaSolicitud', 'FechaCulminacion',
    'RecibidoPor', 'ResponsableNombre', 'ResponsableCargo', 'AsignacionID', 'OrdenRelacionada', 'Personal', 'Proveedor', 'Factura'];

// Genera un documento (Egreso, Orden o Ingreso) y ajusta el inventario según corresponda. 
function localDocumento(body) {
    const d = body.documento || {};
    const items = body.items || [];
    const editando = body.id !== undefined && body.id !== '' && body.id !== null;
    const docs = lsGet('Documentos');
    let tipo = d.Tipo, numero = '', existente = null;

    if (editando) {
        existente = docs.find(x => String(x.ID) === String(body.id));
        if (!existente) return { ok: false, error: 'Documento no encontrado' };
        tipo = existente.Tipo;
        numero = existente.Numero;
    }
    if (!PREFIJO_DOCUMENTO[tipo]) return { ok: false, error: 'Tipo de documento inválido' };
    if (!editando) numero = siguienteNumero(docs, tipo);
    const ref = numero;   // el número ya es único (ER001 / OT001 / IN001) y sirve de referencia en Movimientos

    // Lo que este documento ya había movido (neto, con las correcciones), por código
    const previo = {};
    if (editando && (tipo === 'EGRESO' || tipo === 'INGRESO')) {
        lsGet('Movimientos').filter(m => m.Documento === ref).forEach(m => {
            previo[m.Codigo] = (previo[m.Codigo] || 0) + (m.Tipo === tipo ? 1 : -1) * Number(m.Cantidad);
        });
    }

    // 1) Validar ANTES de escribir nada
    const inventario = {};
    lsGet('Inventario').forEach(p => { inventario[String(p.Codigo)] = p; });
    const plan = {};
    const noDescontados = [];
    const nuevos = [];   // materiales de un Ingreso que todavía no existen
    if (tipo === 'EGRESO' && body.descontar) {
        for (const it of items) {
            if (!String(it.Material || '').trim()) continue;
            const prod = it.Codigo ? inventario[String(it.Codigo)] : null;
            if (!prod) { noDescontados.push(it.Material); continue; }
            const cant = Number(it.Cantidad);
            if (!(cant > 0)) return { ok: false, error: 'Escribe una cantidad válida para "' + it.Material + '"' };
            if (!plan[prod.Codigo]) plan[prod.Codigo] = { producto: prod, cantidad: 0 };
            plan[prod.Codigo].cantidad += cant;
        }
        for (const codigo of Object.keys(plan)) {
            const p = plan[codigo];
            const disponible = Number(p.producto.Cantidad) + (previo[codigo] || 0);
            if (p.cantidad > disponible) {
                return { ok: false, error: 'Stock insuficiente de "' + p.producto.Producto + '": pides ' + p.cantidad + ' y hay ' + disponible };
            }
        }
    }
    if (tipo === 'INGRESO') {
        const prefijos = localGet('Categorias').map(c => String(c.Prefijo));
        const porNombre = {};
        Object.keys(inventario).forEach(c => { porNombre[String(inventario[c].Producto).trim().toLowerCase()] = inventario[c]; });
        const nuevosPorNombre = {};
        for (const it of items) {
            const nombre = String(it.Material || '').trim();
            if (!nombre) continue;
            const cant = Number(it.Cantidad);
            if (!(cant > 0)) return { ok: false, error: 'Escribe una cantidad válida para "' + nombre + '"' };
            const prod = (it.Codigo && inventario[String(it.Codigo)]) || porNombre[nombre.toLowerCase()];
            if (prod) {
                if (!plan[prod.Codigo]) plan[prod.Codigo] = { producto: prod, cantidad: 0 };
                plan[prod.Codigo].cantidad += cant;
            } else if (nuevosPorNombre[nombre.toLowerCase()]) {
                nuevosPorNombre[nombre.toLowerCase()].cantidad += cant;
            } else {
                const prefijo = String(it.Categoria || '').trim().toUpperCase();
                if (!prefijos.includes(prefijo)) return { ok: false, error: '"' + nombre + '" es un material nuevo: elige su categoría' };
                const nuevo = { producto: nombre, categoria: prefijo, unidad: String(it.Unidad || 'Unidad').trim() || 'Unidad', cantidad: cant };
                nuevosPorNombre[nombre.toLowerCase()] = nuevo;
                nuevos.push(nuevo);
            }
        }
        // Al corregir un Ingreso no se puede quitar stock que ya salió de bodega
        const codigos = Object.keys(plan).concat(Object.keys(previo).filter(c => !(c in plan)));
        for (const codigo of codigos) {
            const prod = inventario[codigo];
            if (!prod) continue;
            const queda = Number(prod.Cantidad) + (plan[codigo] ? plan[codigo].cantidad : 0) - (previo[codigo] || 0);
            if (queda < 0) {
                return { ok: false, error: 'No se puede corregir el Ingreso: de "' + prod.Producto + '" ya salió parte del stock (hay ' + prod.Cantidad + ')' };
            }
        }
    }

    // 1b) Ingreso: se crean los productos nuevos para conocer su código
    const inv = lsGet('Inventario');
    const creados = [];
    nuevos.forEach(n => {
        n.codigo = siguienteCodigo(inv, n.categoria);
        inv.push({ Codigo: n.codigo, Producto: n.producto, Categoria: n.categoria, Unidad: n.unidad, Cantidad: n.cantidad, StockMinimo: '' });
        registrarMovimiento('INGRESO', n.codigo, n.producto, n.cantidad, ref, editando ? 'Corrección ' + ref : (d.Proveedor || 'Bodega'), d.RecibidoPor || 'Bodega');
        creados.push({ codigo: n.codigo, producto: n.producto });
    });
    const codigoDe = it => {
        const nombre = String(it.Material || '').trim().toLowerCase();
        const n = nuevos.find(x => x.producto.toLowerCase() === nombre);
        return n ? n.codigo : (it.Codigo || '');
    };

    // 2) Guardar el documento y sus ítems
    const personal = Array.isArray(d.Personal) ? d.Personal.join('; ') : (d.Personal || '');
    let docId;
    if (editando) {
        COLUMNAS_DOCUMENTO.forEach(col => {
            if (['ID', 'Tipo', 'Numero', 'FechaCreacion'].includes(col)) return;
            existente[col] = col === 'Personal' ? personal : (d[col] !== undefined ? d[col] : '');
        });
        docId = existente.ID;
        lsSet('Documentos', docs);
        lsSet('DocumentosItems', lsGet('DocumentosItems').filter(i => String(i.DocumentoID) !== String(docId)));
    } else {
        const fila = {};
        COLUMNAS_DOCUMENTO.forEach(col => { fila[col] = d[col] !== undefined ? d[col] : ''; });
        fila.ID = siguienteId(docs);
        fila.Tipo = tipo;
        fila.Numero = numero;
        fila.FechaCreacion = ahoraLocal();
        fila.Personal = personal;
        docId = fila.ID;
        docs.push(fila);
        lsSet('Documentos', docs);
    }
    items.forEach(it => {
        lsAgregar('DocumentosItems', {
            DocumentoID: docId, Codigo: codigoDe(it), Material: it.Material || '', Herramienta: it.Herramienta || '',
            Cantidad: it.Cantidad === '' ? '' : it.Cantidad, Unidad: it.Unidad || ''
        });
    });

    // 3) Ajuste del inventario: solo la diferencia entre lo que el documento ya había movido y lo que mueve ahora
    const descuentos = [];
    const codigosAfectados = Object.keys(previo).concat(Object.keys(plan).filter(c => !(c in previo)));
    codigosAfectados.forEach(codigo => {
        const prod = inv.find(x => String(x.Codigo) === codigo);
        if (!prod) return;
        const diferencia = (plan[codigo] ? plan[codigo].cantidad : 0) - (previo[codigo] || 0);
        const delta = tipo === 'INGRESO' ? diferencia : -diferencia;   // + sube el stock, - lo baja
        if (delta === 0) return;
        prod.Cantidad = Number(prod.Cantidad) + delta;
        const destino = editando ? 'Corrección ' + ref : (tipo === 'INGRESO' ? (d.Proveedor || 'Bodega') : (d.OrdenRelacionada || ''));
        registrarMovimiento(delta > 0 ? 'INGRESO' : 'EGRESO', codigo, prod.Producto, Math.abs(delta), ref, destino, d.RecibidoPor || 'Bodega');
        if (tipo === 'EGRESO' && plan[codigo]) descuentos.push({ producto: prod.Producto, nueva: prod.Cantidad, minimo: tieneMinimo(prod) ? Number(prod.StockMinimo) : null });
    });
    lsSet('Inventario', inv);


    return { ok: true, numero: numero, descuentos: descuentos, noDescontados: noDescontados, creados: creados };
}

function localEditarTelefono(body) {
    const datos = lsGet('Trabajadores');
    const t = datos.find(x => String(x.ID) === String(body.id));
    if (!t) return { ok: false, error: 'Trabajador no encontrado' };
    t.Telefono = String((body.valores || {}).Telefono || '').replace(/\D/g, '');
    lsSet('Trabajadores', datos);
    return { ok: true };
}

function localEditar(body) {
    if (body.hoja === 'Trabajadores') return localEditarTelefono(body);
    if (body.hoja !== 'Inventario') return { ok: false, error: 'Solo se puede editar el Inventario o el teléfono de un trabajador' };
    const datos = lsGet('Inventario');
    const prod = datos.find(p => String(p.Codigo) === String(body.id));
    if (!prod) return { ok: false, error: 'Producto no encontrado' };
    const nombre = String(body.valores.Producto || '').trim();
    const unidad = String(body.valores.Unidad || '').trim() || 'Unidad';
    if (!nombre) return { ok: false, error: 'El nombre no puede quedar vacío' };
    const otro = datos.find(p => String(p.Codigo) !== String(body.id) && String(p.Producto).trim().toLowerCase() === nombre.toLowerCase());
    if (otro) return { ok: false, error: 'Ya existe otro producto con ese nombre (' + otro.Codigo + ')' };
    prod.Producto = nombre;
    prod.Unidad = unidad;
    lsSet('Inventario', datos);
    return { ok: true };
}

// COMUNICACIÓN CON BACKEND (AUTO)
function modoLocal() {
    return URL_SCRIPT === 'PENDIENTE';
}

// Listas que, si la hoja falla o está vacía, se reemplazan por las de por defecto
// (así los desplegables de categoría y unidad nunca quedan vacíos).
function respaldoListas(hoja) {
    if (hoja === 'Categorias') return CATEGORIAS_DEFECTO;
    if (hoja === 'Unidades') return UNIDADES_DEFECTO.map(u => ({ Unidad: u }));
    return null;
}

// Un mismo aviso de error no se repite más de una vez cada 8 segundos
const _avisosRecientes = {};
function toastUnico(mensaje, tipo) {
    const ahora = Date.now();
    if (_avisosRecientes[mensaje] && ahora - _avisosRecientes[mensaje] < 8000) return;
    _avisosRecientes[mensaje] = ahora;
    toast(mensaje, tipo);
}

async function apiGet(hoja) {
    if (modoLocal()) {
        return localGet(hoja);
    }
    const respaldo = respaldoListas(hoja);
    try {
        const resp = await fetch(`${URL_SCRIPT}?hoja=${encodeURIComponent(hoja)}&token=${encodeURIComponent(TOKEN)}`);
        const datos = await resp.json();
        if (!Array.isArray(datos)) {
            const msg = datos.error === 'Hoja desconocida'
                ? `El script de Google no conoce la hoja "${hoja}": es una versión antigua (ver el cartel de arriba).`
                : (datos.error || 'La hoja devolvió una respuesta inesperada');
            toastUnico(msg, 'error');
            return respaldo || [];
        }
        return (respaldo && datos.length === 0) ? respaldo : datos;
    } catch (e) {
        toastUnico('No se pudo conectar con la base de datos', 'error');
        return respaldo || [];
    }
}

async function apiPost(datos) {
    if (modoLocal()) {
        return localPost(datos);
    }
    try {
        // Sin cabecera Content-Type: el navegador manda text/plain y así Apps Script no pide permiso previo (CORS)
        const resp = await fetch(URL_SCRIPT, {
            method: 'POST',
            body: JSON.stringify({ ...datos, token: TOKEN })
        });
        return await resp.json();
    } catch (e) {
        return { ok: false, error: 'No se pudo conectar con la base de datos' };
    }
}

// Cartel de estado de la conexión (arriba de la página)
function mostrarEstado(texto, tipo) {
    const aviso = document.getElementById('avisoModo');
    if (!aviso) return;
    const colores = {
        ok: ['#ecfdf5', '#16a34a', '#166534'],
        alerta: ['#fff7ed', '#ea580c', '#9a3412'],
        error: ['#fdecea', '#c0392b', '#922b21']
    }[tipo];
    aviso.style.display = 'block';
    aviso.style.background = colores[0];
    aviso.style.borderColor = colores[1];
    aviso.style.color = colores[2];
    aviso.textContent = texto;
}

// ¿El Code.gs desplegado tiene UltraMsg configurado? (lo dice el ping). Si no, WhatsApp usa solo el enlace wa.me.
let ultramsgDisponible = false;

// Comprueba la conexión con Google Sheets y avisa de lo que falte (clave, versión del script, hojas)
async function probarConexion() {
    if (modoLocal()) {
        return mostrarEstado('Modo local: los datos se guardan solo en este navegador y no se comparten con otras personas ni dispositivos.', 'alerta');
    }
    try {
        const resp = await fetch(`${URL_SCRIPT}?ping=1&token=${encodeURIComponent(TOKEN)}`);
        const r = await resp.json();
        if (r.error && r.error.startsWith('No autorizado')) {
            return mostrarEstado('Conexión rechazada: la clave TOKEN de web.js no es igual a la de Code.gs.', 'error');
        }
        // Un script viejo no entiende "ping" y contesta "Hoja desconocida" (o no manda versión)
        if (r.error === 'Hoja desconocida' || r.version === undefined) {
            return mostrarEstado('La URL de URL_SCRIPT responde con un Code.gs ANTIGUO (sin "ping"). Guardar el código en Apps Script no basta: ve a Implementar → Administrar implementaciones → ✎ Editar → Versión: «Nueva versión» → Implementar, y comprueba que la URL /exec de web.js sea la de ESA implementación.', 'alerta');
        }
        if (String(r.version) !== VERSION_SCRIPT_ESPERADA) {
            return mostrarEstado(`El script de Google es la versión ${r.version} y la página espera la ${VERSION_SCRIPT_ESPERADA}. En Apps Script: Implementar → Administrar implementaciones → Editar → Nueva versión → Implementar.`, 'alerta');
        }
        if (r.faltan && r.faltan.length) {
            return mostrarEstado('Faltan hojas en el Excel: ' + r.faltan.join(', ') + '. En Apps Script ejecuta configurarHojas.', 'alerta');
        }
        if (r.faltanColumnas && r.faltanColumnas.length) {
            return mostrarEstado('Faltan columnas en el Excel: ' + r.faltanColumnas.join(', ') + '. En Apps Script ejecuta configurarHojas.', 'alerta');
        }
        ultramsgDisponible = !!r.ultramsg;
        mostrarEstado('Conectado a Google Sheets ✔ Los datos se guardan en la hoja de cálculo.' +
            (ultramsgDisponible ? ' WhatsApp automático (UltraMsg) activo.' : ''), 'ok');
        if (typeof cargarAsignaciones === 'function' && document.getElementById('horarios').style.display === 'block') cargarAsignaciones();
    } catch (e) {
        mostrarEstado('No se pudo conectar con Google Sheets. Revisa la URL de URL_SCRIPT y que el acceso sea "Cualquier usuario".', 'error');
    }
}

// INICIALIZACIÓN
window.addEventListener('DOMContentLoaded', () => {
    sembrarDatosLocales();
    mostrar('inicio');
    initDocumentos();
    cambiarTipoDoc();
    probarConexion();
});