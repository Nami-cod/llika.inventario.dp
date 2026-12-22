// DIBUJO DEL PDF (vectorial: el texto queda nítido a cualquier zoom)
// Medidas en milímetros sobre hoja A4 (210 x 297).
// jsPDF dibuja con: pdf.text(), pdf.rect(), pdf.line(), pdf.addImage()
const A4_ANCHO = 210;
const A4_ALTO = 297;
const MARGEN = 8;
const ANCHO_UTIL = A4_ANCHO - 2 * MARGEN;   // 194 mm
const LINEA = 3.6;                          // alto de una línea de texto de 8 pt

const ESPECIALIDADES_EGRESO = ['ELECTRICO', 'SANITARIO', 'OBRA CIVIL', 'CARPINTERIA', 'HERRAJES VIDRERIA', 'PANELERIA'];
const OPCIONES_OBRA = ['ELECTRICO', 'SANITARIO', 'OBRA CIVIL', 'CARPINTERIA', 'VIDRERIA', 'PANELERIA'];
const OPCIONES_MANT = ['EMERGENCIA', 'CORRECTIVO', 'PREVENTIVO', 'PREDICTIVO'];
const OPCIONES_ESTADO = ['CONCLUIDO', 'PENDIENTE', 'EN PROCESO', 'SUSPENDIDO'];

// Las fuentes básicas del PDF solo traen letras latinas (con tildes y ñ); lo demás se cambia por "?"
function limpiar(texto) {
    return String(texto ?? '').replace(/\s+/g, ' ').trim().replace(/[^\u0020-\u007E\u00A0-\u00FF]/g, '?');
}

function fuente(pdf, estilo, pt) {
    pdf.setFont('helvetica', estilo);
    pdf.setFontSize(pt);
}

function lineasDe(pdf, texto, anchoMax) {
    const t = limpiar(texto);
    return t ? pdf.splitTextToSize(t, anchoMax) : [''];
}

// Texto simple. alinear: 'left' | 'center' | 'right'. La y es el CENTRO vertical de la línea.
function escribir(pdf, texto, x, y, alinear = 'left') {
    pdf.text(limpiar(texto), x, y, { align: alinear, baseline: 'middle' });
}

// Rectángulo con borde negro fino y relleno opcional
function caja(pdf, x, y, w, h, relleno) {
    pdf.setDrawColor(0);
    pdf.setLineWidth(0.2);
    if (relleno) {
        pdf.setFillColor(relleno);
        pdf.rect(x, y, w, h, 'FD');
    } else {
        pdf.rect(x, y, w, h);
    }
}

// Varias líneas de texto centradas verticalmente dentro de una celda
function textoEnCelda(pdf, lineas, x, y, w, h, alinear = 'left') {
    const total = lineas.length * LINEA;
    const y0 = y + (h - total) / 2 + LINEA / 2;
    const tx = alinear === 'center' ? x + w / 2 : (alinear === 'right' ? x + w - 1.5 : x + 1.5);
    lineas.forEach((l, i) => pdf.text(l, tx, y0 + i * LINEA, { align: alinear, baseline: 'middle' }));
}

function casilla(pdf, x, y, marcada) {
    const t = 3;
    pdf.setDrawColor(0);
    pdf.setLineWidth(0.2);
    pdf.rect(x, y, t, t);
    if (marcada) {
        fuente(pdf, 'bold', 8);
        pdf.text('X', x + t / 2, y + t / 2 + 0.1, { align: 'center', baseline: 'middle' });
    }
}

// "ETIQUETA: valor" (etiqueta en negrita). Si el valor está vacío dibuja una línea para escribir a mano.
// Devuelve cuántas líneas ocupó.
function campo(pdf, etiqueta, valor, x, y, anchoMax, pt = 9) {
    fuente(pdf, 'bold', pt);
    escribir(pdf, etiqueta, x, y);
    const wEtiqueta = pdf.getTextWidth(limpiar(etiqueta) + ' ');
    const xv = x + wEtiqueta;
    const disponible = anchoMax - wEtiqueta;
    fuente(pdf, 'normal', pt);
    if (!limpiar(valor)) {
        pdf.setDrawColor(0);
        pdf.setLineWidth(0.2);
        pdf.line(xv, y + 1.6, x + anchoMax - 2, y + 1.6);
        return 1;
    }
    const lineas = lineasDe(pdf, valor, disponible);
    lineas.forEach((l, i) => pdf.text(l, xv, y + i * 4.2, { baseline: 'middle' }));
    return lineas.length;
}

// Calcula las líneas y el alto de cada fila de ítems según el texto que tengan
function medirItems(pdf, items, anchoMaterial, anchoHerramienta) {
    fuente(pdf, 'normal', 8);
    return items.map(it => {
        const l1 = lineasDe(pdf, it.Material, anchoMaterial - 3);
        const l2 = lineasDe(pdf, it.Herramienta, anchoHerramienta - 3);
        const n = Math.max(l1.length, l2.length, 1);
        return { l1, l2, h: Math.max(5.2, n * LINEA + 1.8) };
    });
}

// 1) EGRESO DE BODEGA (una sola copia)
// d = datos del documento (mismos nombres que las columnas de la hoja Documentos)
const EGRESO_PAD = 4;
const EGRESO_FIJO = EGRESO_PAD + 7 + 20 + 3 + 5.5 + 3 + 5.5 + 6 * 4.6 + 4 + 18 + EGRESO_PAD; // alto sin las filas de ítems

function medirEgreso(pdf, items, d) {
    const anchoInterno = ANCHO_UTIL - 2 * EGRESO_PAD;
    // Si la dirección es larga ocupa varias líneas y el bloque debe crecer
    const mitad = anchoInterno * 0.55;
    fuente(pdf, 'bold', 9);
    const wEtiqueta = pdf.getTextWidth('DIRECCION: ');
    fuente(pdf, 'normal', 9);
    const extraDir = (lineasDe(pdf, d.Direccion, mitad - wEtiqueta).length - 1) * 4.2;
    const colMat = (anchoInterno - 12 - 18 - 20 - 18) / 2;
    const filas = medirItems(pdf, items, colMat, colMat);
    const altoFilas = filas.length ? filas.reduce((s, f) => s + f.h, 0) : 5.2;
    return { filas, colMat, extraDir, alto: EGRESO_FIJO + extraDir + altoFilas };
}

function dibujarEgreso(pdf, x, y, d, items, medida) {
    const w = ANCHO_UTIL;
    const xi = x + EGRESO_PAD;
    const wi = w - 2 * EGRESO_PAD;
    caja(pdf, x, y, w, medida.alto);
    let cy = y + EGRESO_PAD;

    fuente(pdf, 'bold', 11);
    escribir(pdf, 'EGRESOS DE BODEGA', x + w / 2, cy + 3.5, 'center');
    cy += 7;

    // Datos de cabecera en dos columnas
    const mitad = wi * 0.55;
    campo(pdf, 'EGRESOS DE BODEGA N°', d.Numero, xi, cy + 2.5, mitad);
    campo(pdf, 'FECHA:', d.Fecha, xi + mitad, cy + 2.5, wi - mitad);
    campo(pdf, 'HORA:', d.HoraInicio, xi, cy + 7.5, wi);
    campo(pdf, 'DIRECCION:', d.Direccion, xi, cy + 12.5, mitad);
    campo(pdf, 'PISO:', d.Piso, xi + mitad, cy + 12.5, wi - mitad);
    campo(pdf, 'ORDEN DE TRABAJO RELACIONADA:', d.OrdenRelacionada, xi, cy + 17.5 + medida.extraDir, wi);
    cy += 20 + 3 + medida.extraDir;

    // Tabla de ítems: solo tantas filas como ítems llenados
    const cols = [12, 18, medida.colMat, medida.colMat, 20, 18];
    const titulos = ['ITEM', 'CODIGO', 'MATERIAL', 'HERRAMIENTAS', 'CANTIDAD', 'UNIDAD'];
    let cx = xi;
    fuente(pdf, 'bold', 8);
    cols.forEach((cw, i) => {
        caja(pdf, cx, cy, cw, 5.5, '#eeeeee');
        escribir(pdf, titulos[i], cx + cw / 2, cy + 2.75, 'center');
        cx += cw;
    });
    cy += 5.5;

    fuente(pdf, 'normal', 8);
    if (!items.length) {
        cx = xi;
        cols.forEach(cw => { caja(pdf, cx, cy, cw, 5.2); cx += cw; });
        cy += 5.2;
    }
    items.forEach((it, i) => {
        const f = medida.filas[i];
        cx = xi;
        cols.forEach(cw => { caja(pdf, cx, cy, cw, f.h); cx += cw; });
        textoEnCelda(pdf, [String(i + 1)], xi, cy, cols[0], f.h, 'center');
        textoEnCelda(pdf, [limpiar(it.Codigo)], xi + cols[0], cy, cols[1], f.h, 'center');
        textoEnCelda(pdf, f.l1, xi + cols[0] + cols[1], cy, cols[2], f.h);
        textoEnCelda(pdf, f.l2, xi + cols[0] + cols[1] + cols[2], cy, cols[3], f.h);
        textoEnCelda(pdf, [limpiar(it.Cantidad)], xi + cols[0] + cols[1] + cols[2] + cols[3], cy, cols[4], f.h, 'center');
        textoEnCelda(pdf, [limpiar(it.Unidad)], xi + cols[0] + cols[1] + cols[2] + cols[3] + cols[4], cy, cols[5], f.h, 'center');
        cy += f.h;
    });
    cy += 3;

    // Matriz Rehabilitación / Remodelación
    const mw = wi / 2;
    fuente(pdf, 'bold', 8);
    caja(pdf, xi, cy, mw, 5.5, '#eeeeee');
    caja(pdf, xi + mw, cy, mw, 5.5, '#eeeeee');
    escribir(pdf, 'REHABILITACIÓN', xi + mw / 2, cy + 2.75, 'center');
    escribir(pdf, 'REMODELACION', xi + mw + mw / 2, cy + 2.75, 'center');
    cy += 5.5;
    ESPECIALIDADES_EGRESO.forEach(op => {
        const marcaA = d.TipoObra === 'REHABILITACIÓN' && d.Especialidad === op;
        const marcaB = d.TipoObra === 'REMODELACION' && d.Especialidad === op;
        caja(pdf, xi, cy, 8, 4.6);
        caja(pdf, xi + 8, cy, mw - 8, 4.6);
        caja(pdf, xi + mw, cy, 8, 4.6);
        caja(pdf, xi + mw + 8, cy, mw - 8, 4.6);
        fuente(pdf, 'bold', 8);
        if (marcaA) escribir(pdf, 'X', xi + 4, cy + 2.3, 'center');
        if (marcaB) escribir(pdf, 'X', xi + mw + 4, cy + 2.3, 'center');
        fuente(pdf, 'normal', 8);
        escribir(pdf, op, xi + 10, cy + 2.3);
        escribir(pdf, op, xi + mw + 10, cy + 2.3);
        cy += 4.6;
    });
    cy += 4;

    // Firmas
    fuente(pdf, 'bold', 8);
    escribir(pdf, 'ENTREGA POR', xi + wi * 0.25, cy + 1, 'center');
    escribir(pdf, 'RECIBIDO POR', xi + wi * 0.75, cy + 1, 'center');
    fuente(pdf, 'normal', 8);
    escribir(pdf, ENTREGA_POR, xi + wi * 0.25, cy + 8, 'center');
    if (limpiar(d.RecibidoPor)) {
        escribir(pdf, d.RecibidoPor, xi + wi * 0.75, cy + 8, 'center');
    } else {
        pdf.setDrawColor(0);
        pdf.setLineWidth(0.2);
        pdf.line(xi + wi * 0.55, cy + 9, xi + wi * 0.95, cy + 9);
    }
    fuente(pdf, 'bold', 8);
    escribir(pdf, 'NOMBRE:', xi + wi * 0.25, cy + 13, 'center');
    escribir(pdf, 'NOMBRE:', xi + wi * 0.75, cy + 13, 'center');
}

function crearPDFEgreso(d, items) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const medida = medirEgreso(pdf, items, d);
    dibujarEgreso(pdf, MARGEN, MARGEN, d, items, medida);
    return pdf;
}

// 2) ORDEN DE TRABAJO
function crearPDFOrden(d, items, capturas = []) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const personal = Array.isArray(d.Personal) ? d.Personal : String(d.Personal || '').split(';').map(x => x.trim()).filter(Boolean);

    const W = ANCHO_UTIL;
    const limite = A4_ALTO - MARGEN;   // hasta aquí se puede escribir (la orden ya no lleva encabezado ni pie)
    let y = MARGEN;

    const asegurarEspacio = (alto, alRepetir) => {
        if (y + alto <= limite) return;
        pdf.addPage();
        y = MARGEN;
        if (alRepetir) alRepetir();
    };

    // Título
    fuente(pdf, 'bold', 12);
    escribir(pdf, 'ORDEN DE TRABAJO', MARGEN + W / 2, y + 3, 'center');
    y += 8;

    // Datos de cabecera
    campo(pdf, 'N° ORDEN:', d.Numero, MARGEN, y + 2.5, W);
    y += 5.5;
    campo(pdf, 'FECHA DE SOLICITUD:', d.FechaSolicitud, MARGEN, y + 2.5, W * 0.5);
    campo(pdf, 'FECHA DE CULMINACION:', d.FechaCulminacion, MARGEN + W * 0.5, y + 2.5, W * 0.5);
    y += 5.5;
    campo(pdf, 'HORA:', d.HoraInicio, MARGEN, y + 2.5, W);
    y += 5.5;
    fuente(pdf, 'normal', 9);
    const lineasDir = campo(pdf, 'DIRECCION:', d.Direccion, MARGEN, y + 2.5, W * 0.7 - 3);
    campo(pdf, 'PISO:', d.Piso, MARGEN + W * 0.7, y + 2.5, W * 0.3);
    y += Math.max(5.5, lineasDir * 4.2 + 1.5) + 2;

    // Matriz de selección
    const cw = [W * 0.24, W * 0.24, W * 0.30, W * 0.22];
    const tit = ['REHABILITACIÓN', 'REMODELACION', 'TIPO DE MANTENIMIENTO', 'ESTADO'];
    const listas = [
        OPCIONES_OBRA.map(op => [op, d.TipoObra === 'REHABILITACIÓN' && d.Especialidad === op]),
        OPCIONES_OBRA.map(op => [op, d.TipoObra === 'REMODELACION' && d.Especialidad === op]),
        OPCIONES_MANT.map(op => [op, d.TipoMantenimiento === op]),
        OPCIONES_ESTADO.map(op => [op, d.Estado === op])
    ];
    let cx = MARGEN;
    fuente(pdf, 'bold', 8);
    cw.forEach((c, i) => {
        caja(pdf, cx, y, c, 5.5, '#eaeaea');
        escribir(pdf, tit[i], cx + c / 2, y + 2.75, 'center');
        cx += c;
    });
    y += 5.5;
    const altoMatriz = 6 * 4.4 + 2;
    cx = MARGEN;
    cw.forEach((c, i) => {
        caja(pdf, cx, y, c, altoMatriz);
        listas[i].forEach(([op, marcada], j) => {
            const fy = y + 1.5 + j * 4.4;
            casilla(pdf, cx + 2, fy, marcada);
            fuente(pdf, 'normal', 7.5);
            escribir(pdf, op, cx + 6.5, fy + 1.5);
        });
        cx += c;
    });
    y += altoMatriz + 4;

    // Materiales / herramientas: solo si hay ítems, y solo las filas necesarias
    if (items.length) {
        const cc = [W * 0.11, W * 0.30, W * 0.30, W * 0.15, W * 0.14];
        const ct = ['CODIGO', 'MATERIAL', 'HERRAMIENTAS', 'CANTIDAD', 'UNIDAD'];
        const encabezadoTabla = () => {
            let x = MARGEN;
            fuente(pdf, 'bold', 8);
            cc.forEach((c, i) => {
                caja(pdf, x, y, c, 5.5, '#eaeaea');
                escribir(pdf, ct[i], x + c / 2, y + 2.75, 'center');
                x += c;
            });
            y += 5.5;
        };
        const filas = medirItems(pdf, items, cc[1], cc[2]);
        asegurarEspacio(5.5 + filas[0].h);
        encabezadoTabla();
        items.forEach((it, i) => {
            const f = filas[i];
            asegurarEspacio(f.h, encabezadoTabla);
            let x = MARGEN;
            cc.forEach(c => { caja(pdf, x, y, c, f.h); x += c; });
            fuente(pdf, 'normal', 8);
            textoEnCelda(pdf, [limpiar(it.Codigo)], MARGEN, y, cc[0], f.h, 'center');
            textoEnCelda(pdf, f.l1, MARGEN + cc[0], y, cc[1], f.h);
            textoEnCelda(pdf, f.l2, MARGEN + cc[0] + cc[1], y, cc[2], f.h);
            textoEnCelda(pdf, [limpiar(it.Cantidad)], MARGEN + cc[0] + cc[1] + cc[2], y, cc[3], f.h, 'center');
            textoEnCelda(pdf, [limpiar(it.Unidad)], MARGEN + cc[0] + cc[1] + cc[2] + cc[3], y, cc[4], f.h, 'center');
            y += f.h;
        });
        y += 4;
    }

    // Personal asignado + firmas (siempre juntos en la misma hoja). Una fila por persona elegida.
    const filasPersonal = Math.max(personal.length, 1);
    const altoFirmas = 28;
    const cp = [W * 0.42, W * 0.16, W * 0.18, W * 0.24];
    const tp = ['NOMBRES', 'FIRMA', 'DESIGNACION', 'OBSERVACIONES'];
    const encabezadoPersonal = () => {
        fuente(pdf, 'bold', 9);
        escribir(pdf, 'PERSONAL ASIGNADO', MARGEN, y + 2);
        y += 5;
        let x = MARGEN;
        fuente(pdf, 'bold', 8);
        cp.forEach((c, i) => {
            caja(pdf, x, y, c, 5.5, '#eaeaea');
            escribir(pdf, tp[i], x + c / 2, y + 2.75, 'center');
            x += c;
        });
        y += 5.5;
    };
    asegurarEspacio(5 + 5.5 + 5.5 + altoFirmas);
    encabezadoPersonal();
    for (let i = 0; i < filasPersonal; i++) {
        // Si la lista es larga, la firma se pasa a la hoja siguiente junto con el resto de filas
        if (y + 5.5 + (i === filasPersonal - 1 ? altoFirmas : 0) > limite) {
            pdf.addPage();
            y = MARGEN;
            encabezadoPersonal();
        }
        let x = MARGEN;
        cp.forEach(c => { caja(pdf, x, y, c, 5.5); x += c; });
        fuente(pdf, 'normal', 7.5);
        if (personal[i]) escribir(pdf, personal[i], MARGEN + 1.5, y + 2.75);
        y += 5.5;
    }
    y += 5;

    fuente(pdf, 'bold', 8);
    escribir(pdf, 'RESPONSABLE DE DEPARTAMENTO', MARGEN + W * 0.25, y, 'center');
    escribir(pdf, 'SUPERVISADO POR', MARGEN + W * 0.75, y, 'center');
    y += 14;
    fuente(pdf, 'normal', 8);
    const mitadResp = W * 0.5 - 6;
    const lineaOVal = (etq, val, yy) => {
        fuente(pdf, 'bold', 8);
        escribir(pdf, etq, MARGEN + 4, yy);
        const xv = MARGEN + 4 + pdf.getTextWidth(etq + ' ');
        fuente(pdf, 'normal', 8);
        if (limpiar(val)) {
            escribir(pdf, val, xv, yy);
        } else {
            pdf.setDrawColor(0);
            pdf.setLineWidth(0.2);
            pdf.line(xv, yy + 1, MARGEN + mitadResp, yy + 1);
        }
    };
    lineaOVal('NOMBRE:', d.ResponsableNombre, y);
    lineaOVal('CARGO:', d.ResponsableCargo, y + 4.5);
    escribir(pdf, SUPERVISOR_NOMBRE, MARGEN + W * 0.75, y, 'center');
    escribir(pdf, SUPERVISOR_CARGO, MARGEN + W * 0.75, y + 4.5, 'center');

    dibujarAnexos(pdf, capturas, d.Numero);
    return pdf;
}

// Hojas finales con las capturas pegadas: 2 por hoja, ajustadas sin deformarse
function dibujarAnexos(pdf, capturas, numero) {
    if (!capturas || !capturas.length) return;
    const POR_HOJA = 2;
    const encabezado = 14;
    const hueco = 6;
    const altoCaja = (A4_ALTO - 2 * MARGEN - encabezado - hueco * (POR_HOJA - 1)) / POR_HOJA;
    capturas.forEach((c, i) => {
        if (i % POR_HOJA === 0) {
            pdf.addPage();
            fuente(pdf, 'bold', 12);
            escribir(pdf, `ANEXOS - CAPTURAS  (Orden N° ${numero || ''})`, MARGEN + ANCHO_UTIL / 2, MARGEN + 4, 'center');
        }
        const escala = Math.min(ANCHO_UTIL / c.w, altoCaja / c.h);
        const w = c.w * escala, h = c.h * escala;
        const x = MARGEN + (ANCHO_UTIL - w) / 2;
        const yCaja = MARGEN + encabezado + (i % POR_HOJA) * (altoCaja + hueco);
        pdf.addImage(c.data, 'JPEG', x, yCaja, w, h);
        pdf.setDrawColor(150);
        pdf.setLineWidth(0.2);
        pdf.rect(x, yCaja, w, h);
    });
}
