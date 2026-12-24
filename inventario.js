// Listas en memoria: la tabla se filtra desde aquí sin volver a pedir los datos en cada tecla
let productosCache = [];
let categoriasCache = [];
let unidadesCache = [];

function nombreCategoria(prefijo) {
    const c = categoriasCache.find(x => String(x.Prefijo) === String(prefijo));
    return c ? c.Nombre : (prefijo || '');
}

// Llena el desplegable de categorías del filtro
function llenarCategorias() {
    const opciones = categoriasCache.map(c => `<option value="${esc(c.Prefijo)}">${esc(c.Nombre)} (${esc(c.Prefijo)})</option>`).join('');
    const filtro = document.getElementById('filtroCat');
    const valorFiltro = filtro.value;
    filtro.innerHTML = '<option value="">Todas las categorías</option>' + opciones;
    filtro.value = valorFiltro;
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

// Productos que pasan el buscador y los filtros de arriba (los usan la tabla y el reporte PDF)
function productosFiltrados() {
    const texto = document.getElementById('buscarInv').value.trim().toLowerCase();
    const cat = document.getElementById('filtroCat').value;
    const estado = document.getElementById('filtroEstado').value;

    return productosCache.filter(p => {
        if (texto && !(String(p.Producto).toLowerCase().includes(texto) || String(p.Codigo).toLowerCase().includes(texto))) return false;
        if (cat && String(p.Categoria) !== cat) return false;
        if (estado === 'alerta' && !enAlerta(p)) return false;
        if (estado === 'agotado' && Number(p.Cantidad) > 0) return false;
        if (estado === 'conStock' && !(Number(p.Cantidad) > 0)) return false;
        if (estado === 'sinminimo' && tieneMinimo(p)) return false;
        return true;
    });
}

// Reporte PDF: lo que hay en stock y lo que no, respetando el buscador y los filtros
function descargarReporteStock() {
    if (!window.jspdf) {
        return toast('No cargó la librería del PDF. Revisa tu conexión a internet y recarga la página.', 'error');
    }
    const lista = productosFiltrados();
    if (!lista.length) return toast('No hay productos para el reporte con ese buscador o filtro', 'alerta');

    const filtros = [];
    const texto = document.getElementById('buscarInv').value.trim();
    const cat = document.getElementById('filtroCat').value;
    const selEstado = document.getElementById('filtroEstado');
    if (texto) filtros.push(`Búsqueda: "${texto}"`);
    if (cat) filtros.push(`Categoría: ${nombreCategoria(cat)}`);
    if (selEstado.value) filtros.push(`Estado: ${selEstado.options[selEstado.selectedIndex].text}`);

    const ahora = new Date();
    const dos = n => String(n).padStart(2, '0');
    const fecha = `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
    const hora = `${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`;

    crearPDFStock(lista, { fecha, hora, filtros: filtros.join('  |  ') || 'Todos los productos', categoria: nombreCategoria }).save(`reporte_stock_${fecha}.pdf`);
    toast('Reporte de stock descargado', 'ok');
}

function dibujarTabla() {
    const lista = productosFiltrados();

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
                                <button title="Corregir la cantidad con un motivo (conteo físico, pérdida, error)" onclick="ajustar('${c}')">Ajustar</button>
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

// Ajuste de stock: pide la cantidad REAL contada y el motivo (obligatorio). Queda en Movimientos como AJUSTE.
// Para subir stock por una compra o entrega se usa un Ingreso, no un ajuste.
async function ajustar(codigo) {
    const prod = productosCache.find(p => String(p.Codigo) === String(codigo));
    if (!prod) return;

    const real = prompt(`Ajustar el stock de "${prod.Producto}".\nEn el sistema hay ${prod.Cantidad} ${unidadDe(prod)}.\n¿Cuántos hay REALMENTE?`, prod.Cantidad);
    if (real === null) return;
    const cantidad = real.trim();
    if (cantidad === '' || isNaN(Number(cantidad)) || Number(cantidad) < 0) {
        return toast('Escribe un número mayor o igual a 0', 'error');
    }
    const motivo = prompt('Motivo del ajuste (obligatorio). Por ejemplo: conteo físico, material dañado, error de registro:');
    if (motivo === null) return;
    if (!motivo.trim()) return toast('El motivo es obligatorio para ajustar el stock', 'error');

    const res = await apiPost({ accion: 'ajustar', hoja: 'Inventario', id: codigo, cantidad: Number(cantidad), motivo: motivo.trim() });
    if (res && res.ok) {
        toast(`Stock ajustado: ${res.anterior} → ${res.nueva}. Quedó registrado en Movimientos`, 'ok');
        cargarInventario();
    } else {
        toast((res && res.error) || 'No se pudo ajustar el stock', 'error');
    }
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
        toast((res && res.error) || 'No se pudo eliminar', 'error');
    }
}

// MOVIMIENTOS (ingresos, egresos y ajustes de stock)
async function cargarMovimientos() {
    const datos = await apiGet('Movimientos');
    const div = document.getElementById('listaMovimientos');

    if (!datos.length) {
        div.innerHTML = '<p>No hay movimientos registrados.</p>';
        return;
    }

    // Los más recientes primero (se dibujan solo los últimos 300 para que la página no se ponga lenta)
    const MAX_MOV = 300;
    const ordenados = [...datos].reverse().slice(0, MAX_MOV);
    const aviso = datos.length > MAX_MOV ? `<p style="font-size:13px; color:#6b7280;">Mostrando los ${MAX_MOV} movimientos más recientes de ${datos.length}. Todos están en la hoja Movimientos del Excel.</p>` : '';

    div.innerHTML = aviso + `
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
                        <td><b style="color:${{ INGRESO: '#27ae60', AJUSTE: '#d97706' }[m.Tipo] || '#c0392b'};">${esc(m.Tipo)}</b></td>
                        <td>${esc(m.Codigo)}</td>
                        <td>${esc(m.Producto)}</td>
                        <td>${m.Tipo === 'AJUSTE' && Number(m.Cantidad) > 0 ? '+' : ''}${esc(m.Cantidad)}</td>
                        <td>${esc(m.Documento)}</td>
                        <td>${esc(m.Destino_Orden)}</td>
                        <td>${esc(m.Responsable)}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}
