let trabajadoresCache = [];

const NUEVO_TRABAJADOR = '__nuevo__';

function esPredeterminado(t) {
    return String(t.Predeterminado || '').toUpperCase() === 'SI';
}

function nombreTrabajador(id) {
    const t = trabajadoresCache.find(x => String(x.ID) === String(id));
    return t ? t.Nombre : `(ID ${id})`;
}

// Opciones de un desplegable de trabajadores: primero los predeterminados, después el resto
function opcionesTrabajadores(conNuevo) {
    const fijos = trabajadoresCache.filter(esPredeterminado);
    const otros = trabajadoresCache.filter(t => !esPredeterminado(t));
    const op = t => `<option value="${esc(t.ID)}">${esc(t.Nombre)}</option>`;
    let html = '<option value="">-- Selecciona un trabajador --</option>';
    if (fijos.length) html += `<optgroup label="Personal predeterminado">${fijos.map(op).join('')}</optgroup>`;
    if (otros.length) html += `<optgroup label="Otros trabajadores">${otros.map(op).join('')}</optgroup>`;
    if (conNuevo) html += `<option value="${NUEVO_TRABAJADOR}">➕ Trabajador nuevo...</option>`;
    return html;
}

// Llena el desplegable de "Asignar tarea"
function llenarSelectTrabajadores() {
    const sel = document.getElementById('trabajadorId');
    const actual = sel.value;
    sel.innerHTML = opcionesTrabajadores(true);
    sel.value = actual; // conserva la selección si sigue existiendo
    cambiarTrabajadorAsig();
}

// Muestra los campos de "trabajador nuevo" solo cuando se elige esa opción
function cambiarTrabajadorAsig() {
    const sel = document.getElementById('trabajadorId');
    document.getElementById('bloqueTrabajadorNuevo').style.display = (sel.value === NUEVO_TRABAJADOR) ? 'block' : 'none';
    // El botón de quitar solo aparece cuando hay un trabajador real elegido
    const real = sel.value && sel.value !== NUEVO_TRABAJADOR;
    document.getElementById('btnQuitarTrab').style.display = real ? 'inline-block' : 'none';
    document.getElementById('btnTelTrab').style.display = real ? 'inline-block' : 'none';
}

async function cargarTrabajadores() {
    trabajadoresCache = await apiGet('Trabajadores');
    llenarSelectTrabajadores();
}

// Crea un trabajador y devuelve su ID (o null si falló)
async function crearTrabajador(nombre, telefono, predeterminado) {
    const res = await apiPost({
        accion: 'agregar',
        hoja: 'Trabajadores',
        valores: [nombre, telefono, predeterminado ? 'SI' : 'NO']
    });
    if (!res || !res.ok) {
        toast((res && res.error) || 'No se pudo agregar el trabajador', 'error');
        return null;
    }
    return res.id;
}

async function quitarTrabajadorElegido() {
    const id = document.getElementById('trabajadorId').value;
    if (!id || id === NUEVO_TRABAJADOR) return;
    const tiene = (await apiGet('Asignaciones')).some(a => String(a.TrabajadorID) === String(id));
    const aviso = tiene ? '\n\nOJO: tiene asignaciones registradas; seguirán apareciendo como (ID ' + id + ').' : '';
    if (!confirm('¿Quitar a ' + nombreTrabajador(id) + ' de la lista?' + aviso)) return;

    const res = await apiPost({ accion: 'quitar', hoja: 'Trabajadores', id });
    if (res && res.ok) {
        toast('Trabajador quitado', 'ok');
        document.getElementById('trabajadorId').value = '';
        await cargarTrabajadores();
        cargarAsignaciones();
    } else {
        toast((res && res.error) || 'No se pudo quitar', 'error');
    }
}

// ASIGNACIONES 
async function cargarAsignaciones() {
    const datos = await apiGet('Asignaciones');
    const div = document.getElementById('listaAsignaciones');
    if (!datos.length) {
        div.innerHTML = '<p>Sin asignaciones registradas.</p>';
        return;
    }

    // Más recientes primero
    const ordenadas = [...datos].reverse();

    div.innerHTML = `
        <table>
            <thead>
                <tr>
                    <th>ID</th>
                    <th>Trabajador</th>
                    <th>Tarea</th>
                    <th>Dirección</th>
                    <th>Piso</th>
                    <th>Fecha</th>
                    <th>Hora</th>
                    <th></th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                ${ordenadas.map(a => `
                    <tr>
                        <td>${esc(a.ID)}</td>
                        <td>${esc(nombreTrabajador(a.TrabajadorID))}</td>
                        <td>${esc(a.Tarea)}</td>
                        <td>${esc(a.Direccion)}</td>
                        <td>${esc(a.Piso)}</td>
                        <td>${esc(a.Fecha)}</td>
                        <td>${esc(a.HoraInicio)}</td>
                        <td>
                            ${ultramsgDisponible ? `<button class="mini" title="Se envía solo, sin abrir WhatsApp" onclick="enviarWhatsAppAuto('${esc(a.ID)}')">Enviar auto</button>` : ''}
                            <button class="mini" title="Abre WhatsApp con el mensaje escrito" onclick="enviarWhatsApp('${esc(a.ID)}')">WhatsApp</button>
                        </td>
                        <td><button class="peligro" onclick="eliminarAsignacion('${esc(a.ID)}')">Eliminar</button></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

async function eliminarAsignacion(id) {
    if (!confirm('¿Eliminar la asignación ' + id + '? (por ejemplo, si quedó duplicada)')) return;
    const res = await apiPost({ accion: 'quitar', hoja: 'Asignaciones', id });
    if (res && res.ok) {
        toast('Asignación eliminada', 'ok');
        cargarAsignaciones();
    } else {
        toast((res && res.error) || 'No se pudo eliminar', 'error');
    }
}

let guardandoAsignacion = false;

async function agregarAsignacion() {
    if (guardandoAsignacion) return;
    let trabajadorId = document.getElementById('trabajadorId').value;
    const tarea = document.getElementById('tarea').value.trim();
    const direccion = document.getElementById('direccionAsig').value.trim();
    const piso = document.getElementById('pisoAsig').value.trim();
    const fecha = document.getElementById('fechaAsig').value;
    const inicio = document.getElementById('horaInicioAsig').value;
    const nuevo = trabajadorId === NUEVO_TRABAJADOR;
    const nombreNuevo = document.getElementById('nombreNuevoAsig').value.trim();

    if (!trabajadorId || (nuevo && !nombreNuevo)) return toast('Selecciona un trabajador (o escribe el nombre del nuevo)', 'error');
    if (!tarea || !fecha || !inicio) return toast('Completa la tarea, el día y la hora', 'error');

    guardandoAsignacion = true;
    try {
        // Trabajador nuevo: se crea primero (queda disponible en el desplegable para la próxima vez)
        if (nuevo) {
            const existente = trabajadoresCache.find(t => t.Nombre.trim().toLowerCase() === nombreNuevo.toLowerCase());
            trabajadorId = existente
                ? existente.ID
                : await crearTrabajador(nombreNuevo, telefonoValido(document.getElementById('telNuevoAsig').value) || '', document.getElementById('predNuevoAsig').checked);
            if (trabajadorId === null) return;
        }

        // Verificar solapamiento con asignaciones existentes
        const existentes = await apiGet('Asignaciones');
        const choque = existentes.some(a =>
            String(a.TrabajadorID) === String(trabajadorId) &&
            a.Fecha === fecha &&
            a.HoraInicio === inicio
        );
        if (choque) {
            return toast('Ese trabajador ya tiene una tarea en ese horario', 'alerta');
        }

        const res = await apiPost({
            accion: 'agregar',
            hoja: 'Asignaciones',
            valores: [trabajadorId, tarea, direccion, piso, fecha, inicio, '']
        });
        if (!res || !res.ok) {
            return toast((res && res.error) || 'No se pudo registrar la asignación', 'error');
        }

        ['tarea', 'direccionAsig', 'pisoAsig', 'fechaAsig', 'horaInicioAsig', 'nombreNuevoAsig', 'telNuevoAsig'].forEach(id => {
            document.getElementById(id).value = '';
        });
        document.getElementById('predNuevoAsig').checked = false;
        document.getElementById('trabajadorId').value = '';

        toast('Asignación registrada con el ID ' + res.id, 'ok');
        await cargarTrabajadores();
        cargarAsignaciones();
    } finally {
        guardandoAsignacion = false;
    }
}

const CODIGO_PAIS = '593';   

// Devuelve el número solo con dígitos y con código de país (593...), o '' si no es válido
function telefonoValido(texto) {
    let n = String(texto || '').replace(/\D/g, '');
    if (!n) return '';
    if (n.startsWith('00')) n = n.slice(2);
    if (n.startsWith('0') && n.length === 10) n = CODIGO_PAIS + n.slice(1);   // 0991234567 -> 593991234567
    else if (n.length === 9 && n.startsWith('9')) n = CODIGO_PAIS + n;        // 991234567  -> 593991234567
    return (n.length >= 11 && n.length <= 15) ? n : '';
}

// Pide y guarda el número de un trabajador. Devuelve el número guardado o '' si se cancela o no es válido.
async function pedirTelefono(id) {
    const t = trabajadoresCache.find(x => String(x.ID) === String(id));
    if (!t) return '';
    const respuesta = prompt(`Número de WhatsApp de ${t.Nombre}\nEjemplo: 0991234567`, t.Telefono || '');
    if (respuesta === null) return '';
    const tel = telefonoValido(respuesta);
    if (!tel) {
        toast('Número no válido. Escribe, por ejemplo, 0991234567', 'error');
        return '';
    }
    const res = await apiPost({ accion: 'editar', hoja: 'Trabajadores', id, valores: { Telefono: tel } });
    if (!res || !res.ok) {
        toast((res && res.error) || 'No se pudo guardar el número', 'error');
        return '';
    }
    t.Telefono = tel;
    toast('Número guardado', 'ok');
    return tel;
}

function cambiarTelefonoElegido() {
    const id = document.getElementById('trabajadorId').value;
    if (id && id !== NUEVO_TRABAJADOR) pedirTelefono(id);
}

function textoWhatsApp(a) {
    const horas = a.HoraInicio || '';
    const remitente = document.getElementById('remitenteWA').value.trim();
    return [
        `Hola ${nombreTrabajador(a.TrabajadorID)}, se te asignó este trabajo:`,
        `• Tarea: ${a.Tarea}`,
        `• Dirección: ${a.Direccion || '-'}`,
        `• Piso: ${a.Piso || '-'}`,
        `• Día: ${a.Fecha}`,
        `• Hora: ${horas}`,
        ...(remitente ? [`Remitente: ${remitente}`] : []),
        `(Asignación N° ${a.ID})`
    ].join('\n');
}

// Remitente del mensaje de WhatsApp: se escribe una vez y el navegador lo recuerda
const CLAVE_REMITENTE = 'remitenteWhatsApp';

function guardarRemitente() {
    try { localStorage.setItem(CLAVE_REMITENTE, document.getElementById('remitenteWA').value.trim()); } catch (e) { /* sin almacenamiento: no se recuerda */ }
}

function cargarRemitente() {
    try {
        const guardado = localStorage.getItem(CLAVE_REMITENTE);
        if (guardado) document.getElementById('remitenteWA').value = guardado;
    } catch (e) { /* sin almacenamiento */ }
}
cargarRemitente();

async function enviarWhatsApp(idAsignacion) {
    const a = (await apiGet('Asignaciones')).find(x => String(x.ID) === String(idAsignacion));
    if (!a) return toast('No se encontró la asignación', 'error');

    const t = trabajadoresCache.find(x => String(x.ID) === String(a.TrabajadorID));
    if (!t) return toast('El trabajador de esta asignación ya no existe', 'error');

    const tel = telefonoValido(t.Telefono) || await pedirTelefono(t.ID);
    if (!tel) return;

    // (con 'noopener' window.open siempre devuelve null y no se podría saber si el navegador la bloqueó)
    const ventana = window.open(`https://wa.me/${tel}?text=${encodeURIComponent(textoWhatsApp(a))}`, '_blank');
    if (ventana) ventana.opener = null;
    else return toast('El navegador bloqueó la ventana de WhatsApp. Permite las ventanas emergentes para esta página.', 'alerta');
}

// Envío AUTOMÁTICO con UltraMsg (lo hace Code.gs: la clave nunca está en la página).
// Si UltraMsg no está configurado o falla, se ofrece abrir WhatsApp con el enlace wa.me para no frenar el trabajo.
async function enviarWhatsAppAuto(idAsignacion) {
    const a = (await apiGet('Asignaciones')).find(x => String(x.ID) === String(idAsignacion));
    if (!a) return toast('No se encontró la asignación', 'error');
    const t = trabajadoresCache.find(x => String(x.ID) === String(a.TrabajadorID));
    if (!t) return toast('El trabajador de esta asignación ya no existe', 'error');

    const tel = telefonoValido(t.Telefono) || await pedirTelefono(t.ID);
    if (!tel) return;
    if (!confirm('¿Enviar ahora por WhatsApp a ' + t.Nombre + '?')) return;

    const res = await apiPost({
        accion: 'whatsapp', hoja: 'Asignaciones',
        telefono: tel, mensaje: textoWhatsApp(a), referencia: String(a.ID), nombre: t.Nombre
    });
    if (res && res.ok) return toast('Mensaje enviado a ' + t.Nombre + ' por WhatsApp', 'ok');

    toast((res && res.error) || 'No se pudo enviar por UltraMsg', 'error');
    if (confirm('No se pudo enviar automáticamente.\n¿Abrir WhatsApp para enviarlo a mano?')) enviarWhatsApp(idAsignacion);
}