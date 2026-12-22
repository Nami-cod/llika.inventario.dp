// Listas en memoria: la tabla se filtra desde aquí sin volver a pedir los datos en cada tecla
let productosCache = [];
let categoriasCache = [];
let unidadesCache = [];

function nombreCategoria(prefijo) {
    const c = categoriasCache.find(x => String(x.Prefijo) === String(prefijo));
    return c ? c.Nombre : (prefijo || '');
}

// Llena los desplegables de categoría (filtro y formulario de agregar)
function llenarCategorias() {
    const opciones = categoriasCache.map(c => `<option value="${esc(c.Prefijo)}">${esc(c.Nombre)} (${esc(c.Prefijo)})</option>`).join('');

    const filtro = document.getElementById('filtroCat');
    const valorFiltro = filtro.value;
    filtro.innerHTML = '<option value="">Todas las categorías</option>' + opciones;
    filtro.value = valorFiltro;

    const nueva = document.getElementById('categoriaNueva');
    const valorNueva = nueva.value;
    nueva.innerHTML = '<option value="">-- Categoría del producto --</option>' + opciones;
    nueva.value = valorNueva;

    const unidad = document.getElementById('unidadNueva');
    const valorUnidad = unidad.value || 'Unidad';
    unidad.innerHTML = unidadesCache.map(u => `<option value="${esc(u.Unidad)}">${esc(u.Unidad)}</option>`).join('');
    unidad.value = valorUnidad;
}

async function cargarInventario() {
    const [datos, categorias, unidades] = await Promise.all([apiGet('Inventario'), apiGet('Categorias'), apiGet('Unidades')]);
    productosCache = datos;
    categoriasCache = categorias;
    unidadesCache = unidades;
    llenarCategorias();
    dibujarAlertas();
    dibujarTabla();
}

// Banner de alertas de stock + aviso de productos sin mínimo
function dibujarAlertas() {
    const alertas = productosCache.filter(enAlerta);
    const sinMinimo = productosCache.filter(p => !tieneMinimo(p)).length;
    const banner = document.getElementById('bannerAlertas');
    let html = '';

    if (alertas.length > 0) {
        const MAX = 8;
        const lista = alertas.slice(0, MAX).map(p => {
            const estado = Number(p.Cantidad) <= 0
                ? '<b>SIN STOCK (0)</b>'
                : `quedan <b>${esc(p.Cantidad)}</b> (mínimo ${esc(p.StockMinimo)})`;
            return `<li><b>${esc(p.Producto)}</b> <small>(${esc(p.Codigo)})</small>: ${estado}</li>`;
        }).join('');
        const mas = alertas.length > MAX
            ? `<li><a href="#" onclick="verSoloAlertas(); return false;">y ${alertas.length - MAX} más: ver todos</a></li>`
            : '';
        html += `
            <div style="background:#fdecea; border:1px solid #c0392b; color:#922b21; padding:10px 14px; border-radius:6px; margin-bottom:12px;">
                <strong>⚠ ALERTA DE STOCK (${alertas.length}):</strong>
                <ul style="margin:6px 0 0 18px; padding:0;">${lista}${mas}</ul>
            </div>`;
    }

    if (sinMinimo > 0) {
        html += `
            <div style="background:#fff7ed; border:1px solid #ea580c; color:#9a3412; padding:8px 14px; border-radius:6px; margin-bottom:12px; font-size:14px;">
                ${sinMinimo} producto(s) todavía no tienen <b>stock mínimo</b>: sin él el sistema no puede avisar cuando se acaben.
                <a href="#" onclick="verSinMinimo(); return false;">Ver cuáles</a> y usa ✎ para definirlo.
            </div>`;
    }
    banner.innerHTML = html;
}

function verSoloAlertas() {
    document.getElementById('filtroEstado').value = 'alerta';
    dibujarTabla();
}

function verSinMinimo() {
    document.getElementById('filtroEstado').value = 'sinminimo';
    dibujarTabla();
}

function filtrarInventario() {
    dibujarTabla();
}

function dibujarTabla() {
    const texto = document.getElementById('buscarInv').value.trim().toLowerCase();
    const cat = document.getElementById('filtroCat').value;
    const estado = document.getElementById('filtroEstado').value;

    const lista = productosCache.filter(p => {
        if (texto && !(String(p.Producto).toLowerCase().includes(texto) || String(p.Codigo).toLowerCase().includes(texto))) return false;
        if (cat && String(p.Categoria) !== cat) return false;
        if (estado === 'alerta' && !enAlerta(p)) return false;
        if (estado === 'agotado' && Number(p.Cantidad) > 0) return false;
        if (estado === 'conStock' && !(Number(p.Cantidad) > 0)) return false;
        if (estado === 'sinminimo' && tieneMinimo(p)) return false;
        return true;
    });

    document.getElementById('contadorInv').textContent = `Mostrando ${lista.length} de ${productosCache.length} productos`;

    const div = document.getElementById('listaInventario');
    if (!productosCache.length) {
        div.innerHTML = '<p>No hay productos registrados todavía.</p>';
        return;
    }
    if (!lista.length) {
        div.innerHTML = '<p>Ningún producto coincide con la búsqueda.</p>';
        return;
    }

    div.innerHTML = `
        <table>
            <thead>
                <tr>
                    <th>Código</th>
                    <th>Producto</th>
                    <th>Categoría</th>
                    <th>Cantidad</th>
                    <th>Unidad</th>
                    <th>Mínimo</th>
                    <th>Acciones</th>
                </tr>
            </thead>
            <tbody>
                ${lista.map(p => {
                    const cant = Number(p.Cantidad);
                    const alerta = enAlerta(p);
                    const estilo = alerta ? (cant <= 0 ? 'background:#f5b7b1;' : 'background:#fdecea;') : '';
                    const marca = alerta ? (cant <= 0 ? ' (AGOTADO)' : ' (BAJO)') : '';
                    const c = esc(p.Codigo);
                    return `
                        <tr style="${estilo}">
                            <td>${c}</td>
                            <td>${esc(p.Producto)}</td>
                            <td>${esc(nombreCategoria(p.Categoria))}</td>
                            <td><b>${cant}</b>${marca}</td>
                            <td>${esc(unidadDe(p))}</td>
                            <td>${tieneMinimo(p) ? esc(p.StockMinimo) : '<span style="color:#9ca3af;">—</span>'}
                                <button class="mini" title="Definir stock mínimo" onclick="editarMinimo('${c}')">✎</button></td>
                            <td>
                                <button onclick="ingresar('${c}')">+ Ingresar</button>
                                <button onclick="descontar('${c}')">− Descontar</button>
                                <button onclick="editarProducto('${c}')">Editar</button>
                                <button class="peligro" onclick="quitar('${c}')">Quitar</button>
                            </td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

async function agregarProducto() {
    const producto = document.getElementById('nuevoProducto').value.trim();
    const categoria = document.getElementById('categoriaNueva').value;
    const unidad = document.getElementById('unidadNueva').value || 'Unidad';
    const cantidad = Number(document.getElementById('cantidad').value);
    const minimoTexto = document.getElementById('stockMinimo').value;
    const minimo = minimoTexto === '' ? '' : Number(minimoTexto);

    if (!producto || !categoria || isNaN(cantidad) || cantidad <= 0) {
        return toast('Escribe el nombre, elige la categoría y una cantidad mayor a 0', 'error');
    }
    if (minimo !== '' && (isNaN(minimo) || minimo < 0)) {
        return toast('El stock mínimo no puede ser negativo', 'error');
    }

    const res = await apiPost({
        accion: 'agregar',
        hoja: 'Inventario',
        valores: [producto, categoria, unidad, cantidad, minimo]
    });

    if (res && res.ok) {
        document.getElementById('nuevoProducto').value = '';
        document.getElementById('categoriaNueva').value = '';
        document.getElementById('cantidad').value = '';
        document.getElementById('stockMinimo').value = '';
        toast(res.sumado
            ? `El producto ya existía (${res.id}): se sumó la cantidad`
            : `Producto agregado con el código ${res.id}` + (res.fila ? ` (guardado en la fila ${res.fila} de la hoja)` : ''), 'ok');
        cargarInventario();
    } else {
        toast((res && res.error) || 'Error al agregar producto', 'error');
    }
}

// Pide una cantidad al usuario (por defecto 1). Devuelve null si cancela o escribe algo inválido.
function pedirCantidad(texto) {
    const respuesta = prompt(texto, '1');
    if (respuesta === null) return null;
    const n = Number(respuesta);
    if (isNaN(n) || n <= 0) {
        toast('Escribe una cantidad mayor a 0', 'error');
        return null;
    }
    return n;
}

async function ingresar(codigo) {
    const prod = productosCache.find(p => String(p.Codigo) === String(codigo));
    const cantidad = pedirCantidad(`¿Cuánto ingresa a bodega? (en ${prod ? unidadDe(prod) : 'unidades'})`);
    if (cantidad === null) return;

    const res = await apiPost({ accion: 'ingresar', hoja: 'Inventario', id: codigo, cantidad });
    if (!res || !res.ok) {
        return toast((res && res.error) || 'No se pudo ingresar', 'error');
    }
    toast(`Ingreso registrado. Stock actual: ${res.nueva}`, 'ok');
    cargarInventario();
}

async function descontar(codigo) {
    const prod = productosCache.find(p => String(p.Codigo) === String(codigo));
    const cantidad = pedirCantidad(`¿Cuánto sale de bodega? (en ${prod ? unidadDe(prod) : 'unidades'})`);
    if (cantidad === null) return;

    const res = await apiPost({ accion: 'descontar', hoja: 'Inventario', id: codigo, cantidad });

    if (!res || !res.ok) {
        return toast((res && res.error) || 'No se pudo descontar', 'error');
    }

    if (res.nueva <= 0) {
        toast(`¡SIN STOCK! "${res.producto}" llegó a 0`, 'error');
    } else if (res.minimo !== null && res.minimo !== undefined && res.nueva <= res.minimo) {
        toast(`¡Stock bajo! "${res.producto}" quedan ${res.nueva} (mínimo ${res.minimo})`, 'alerta');
    } else {
        toast(`Stock actualizado: ${res.nueva}`, 'ok');
    }

    cargarInventario();
}

async function editarMinimo(codigo) {
    const prod = productosCache.find(p => String(p.Codigo) === String(codigo));
    if (!prod) return;

    const actual = tieneMinimo(prod) ? prod.StockMinimo : '';
    const respuesta = prompt(`Stock mínimo de "${prod.Producto}".\nEl sistema avisará cuando la cantidad llegue a este número.\n(Déjalo vacío para quitar la alerta)`, actual);
    if (respuesta === null) return;

    const texto = respuesta.trim();
    if (texto !== '' && (isNaN(Number(texto)) || Number(texto) < 0)) {
        return toast('Escribe un número mayor o igual a 0', 'error');
    }

    const res = await apiPost({ accion: 'minimo', hoja: 'Inventario', id: codigo, cantidad: texto });
    if (res && res.ok) {
        toast('Stock mínimo actualizado', 'ok');
        cargarInventario();
    } else {
        toast((res && res.error) || 'No se pudo guardar el mínimo', 'error');
    }
}

// Corrige el nombre y la unidad de un producto (el código y la categoría no cambian)
async function editarProducto(codigo) {
    const prod = productosCache.find(p => String(p.Codigo) === String(codigo));
    if (!prod) return;
    const nombre = prompt(`Nombre del producto (${codigo}):`, prod.Producto);
    if (nombre === null) return;
    const unidad = prompt(`Unidad de medida. Por ejemplo: ${unidadesCache.map(u => u.Unidad).slice(0, 6).join(', ')}`, unidadDe(prod));
    if (unidad === null) return;

    const res = await apiPost({ accion: 'editar', hoja: 'Inventario', id: codigo, valores: { Producto: nombre.trim(), Unidad: unidad.trim() } });
    if (res && res.ok) {
        toast('Producto actualizado', 'ok');
        cargarInventario();
    } else {
        toast((res && res.error) || 'No se pudo editar', 'error');
    }
}

async function quitar(codigo) {
    if (!confirm('¿Eliminar este producto del inventario? Esta acción no se puede deshacer.')) return;

    const res = await apiPost({ accion: 'quitar', hoja: 'Inventario', id: codigo });

    if (res && res.ok) {
        toast('Producto eliminado', 'ok');
        cargarInventario();
    } else {
        toast('No se pudo eliminar', 'error');
    }
}

// ==========================================
// MOVIMIENTOS (ingresos y egresos). Las demás acciones quedan en la hoja Historial de Google Sheets
// ==========================================
async function cargarMovimientos() {
    const datos = await apiGet('Movimientos');
    const div = document.getElementById('listaMovimientos');

    if (!datos.length) {
        div.innerHTML = '<p>No hay movimientos registrados.</p>';
        return;
    }

    // Los más recientes primero
    const ordenados = [...datos].reverse();

    div.innerHTML = `
        <table>
            <thead>
                <tr>
                    <th>ID</th>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Código</th>
                    <th>Producto</th>
                    <th>Cantidad</th>
                    <th>Documento</th>
                    <th>Destino / Orden</th>
                    <th>Responsable</th>
                </tr>
            </thead>
            <tbody>
                ${ordenados.map(m => `
                    <tr>
                        <td>${esc(m.ID)}</td>
                        <td>${esc(m.Fecha)}</td>
                        <td><b style="color:${m.Tipo === 'INGRESO' ? '#27ae60' : '#c0392b'};">${esc(m.Tipo)}</b></td>
                        <td>${esc(m.Codigo)}</td>
                        <td>${esc(m.Producto)}</td>
                        <td>${esc(m.Cantidad)}</td>
                        <td>${esc(m.Documento)}</td>
                        <td>${esc(m.Destino_Orden)}</td>
                        <td>${esc(m.Responsable)}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}
