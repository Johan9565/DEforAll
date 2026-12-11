/**
 * Documento maestro de 50 páginas.
 * Cada página está separada por un salto explícito; el contenido de cada una
 * está dimensionado para no desbordar el área útil de una hoja Letter.
 */

const BREAK = '<div data-type="page-break"></div>';

const fontFamily = (label: string, family: string, text: string) =>
  `<span style="font-family:${family};">${text || label}</span>`;

const swatch = (color: string, label: string) =>
  `<span style="display:inline-block;min-width:1rem;height:1rem;vertical-align:middle;background:${color};border:1px solid #cbd5e1;border-radius:3px;margin:0 4px 0 0;"></span>${label}`;

const imageCard = (
  title: string,
  subtitle: string,
  color1: string,
  color2: string,
  width = 420,
  height = 220,
  align: 'left' | 'center' | 'right' = 'center',
  wrap: 'none' | 'left' | 'right' = 'none',
  filter = 'none',
) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color1}"/><stop offset="1" stop-color="${color2}"/></linearGradient></defs>
    <rect width="${width}" height="${height}" rx="18" fill="url(#g)"/>
    <circle cx="${width * 0.82}" cy="${height * 0.22}" r="${height * 0.16}" fill="#ffffff" opacity="0.18"/>
    <circle cx="${width * 0.68}" cy="${height * 0.68}" r="${height * 0.22}" fill="#ffffff" opacity="0.1"/>
    <path d="M 0 ${height * 0.78} Q ${width * 0.28} ${height * 0.52} ${width * 0.55} ${height * 0.72} T ${width} ${height * 0.55} L ${width} ${height} L 0 ${height} Z" fill="#ffffff" opacity="0.14"/>
    <text x="${width * 0.07}" y="${height * 0.45}" fill="#ffffff" font-family="system-ui, sans-serif" font-size="${Math.round(height * 0.09)}" font-weight="800">${title}</text>
    <text x="${width * 0.07}" y="${height * 0.56}" fill="#ffffff" opacity="0.82" font-family="system-ui, sans-serif" font-size="${Math.round(height * 0.042)}">${subtitle}</text>
  </svg>`;
  return `<img src="data:image/svg+xml;utf8,${encodeURIComponent(svg)}" alt="${title}" title="${title} · ${subtitle}" width="${width}" height="${height}" data-align="${align}" data-wrap="${wrap}" data-filter="${filter}" />`;
};

const shape = (
  id: string,
  label: string,
  fill: string,
  stroke = '#1e40af',
  width = 210,
  height = 112,
  textColor = '#ffffff',
) =>
  `<div data-type="shape" data-shape-id="${id}" data-width="${width}" data-height="${height}" data-fill="${fill}" data-stroke="${stroke}" data-stroke-width="2" data-text="${label}" data-text-color="${textColor}"></div>`;

const chart = (
  type: string,
  title: string,
  data: { label: string; value: number }[],
  palette = 'blue',
  width = 520,
  height = 235,
) =>
  `<div data-type="chart" data-chart-type="${type}" data-title="${title}" data-chart-data='${JSON.stringify(data)}' data-palette-id="${palette}" data-show-legend="true" data-show-labels="true" data-width="${width}" data-height="${height}"></div>`;

const smartArt = (
  template: string,
  items: { id: string; title: string; desc: string }[],
  palette = 'blue',
  width = 500,
  height = 205,
) =>
  `<div data-type="smartart" data-template-id="${template}" data-sa-items='${JSON.stringify(items)}' data-palette-id="${palette}" data-width="${width}" data-height="${height}"></div>`;

const icon = (label: string, color: string) =>
  `<img src="data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
      <rect x="2" y="2" width="60" height="60" rx="16" fill="${color}1a" stroke="${color}55" stroke-width="2"/>
      <circle cx="32" cy="32" r="14" fill="none" stroke="${color}" stroke-width="3"/>
      <path d="M32 24v16M24 32h16" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  )}" alt="${label}" title="${label}" width="64" height="64" data-align="center" data-wrap="none" />`;

const table = (options: {
  headers: string[];
  rows: string[][];
  style?: string;
  wrap?: 'none' | 'left' | 'right';
  banded?: boolean;
  fontSize?: number;
  caption?: string;
}) => {
  const style = options.style ?? 'grid';
  const wrap = options.wrap ?? 'none';
  const banded = options.banded !== false;
  const head = options.headers
    .map(
      (h) =>
        `<th style="border:1px solid #cbd5e1;padding:7px 9px;text-align:left;font-weight:700;">${h}</th>`,
    )
    .join('');
  const body = options.rows
    .map(
      (row, r) =>
        `<tr style="background:${banded && r % 2 === 1 ? '#f8fafc' : '#ffffff'};">${row
          .map(
            (cell) =>
              `<td style="border:1px solid #cbd5e1;padding:6px 9px;vertical-align:top;">${cell}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('');
  return `${options.caption ? `<p style="margin:0 0 4px;font-size:11px;color:#64748b;"><em>${options.caption}</em></p>` : ''}<table data-table-style="${style}" data-wrap="${wrap}" data-banded="${banded}" style="width:100%;border-collapse:collapse;margin:8px 0;font-size:${options.fontSize ?? 12}px;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
};

const pageTitle = (number: number, title: string, subtitle?: string) =>
  `<p style="margin:0 0 2px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#64748b;">HOJA ${String(
    number,
  ).padStart(2, '0')} · DOCUMENTO MAESTRO DE 50 PÁGINAS</p><h2 style="margin:0 0 10px;color:#1e3a8a;font-size:22px;line-height:1.15;">${title}</h2>${
    subtitle
      ? `<p style="margin:0 0 10px;color:#475569;font-size:12px;">${subtitle}</p>`
      : ''
  }`;

const lead = (text: string) =>
  `<p style="text-align:justify;line-height:1.6;margin:0 0 10px;">${text}</p>`;

const note = (text: string) =>
  `<p style="margin:10px 0 0;padding:8px 10px;border-left:3px solid #2563eb;background:#f8fafc;color:#334155;font-size:11px;">${text}</p>`;

const pages: string[] = [];

/* 01 — Portada */
pages.push(`
  <p style="margin:0;color:#2563eb;font-size:11px;font-weight:700;letter-spacing:.16em;">DEforAll · EDITOR DE DOCUMENTOS</p>
  <h1 style="margin:8px 0 6px;text-align:center;color:#0f172a;font-size:38px;line-height:1.1;">DOCUMENTO MAESTRO<br><span style="color:#1d4ed8;">50 PÁGINAS</span></h1>
  <p style="text-align:center;color:#475569;font-size:14px;margin:0 0 22px;"><em>Todas las herramientas, estilos, medios y controles de página en un solo documento</em></p>
  <p style="text-align:center;margin:0 0 18px;"><strong>Header</strong> · <strong>Footer</strong> · <strong>Paginación</strong> · <strong>Tablas</strong> · <strong>Imágenes</strong> · <strong>Gráficos</strong> · <strong>SmartArt</strong></p>
  <table style="width:100%;border-collapse:collapse;font-size:12px;">
    <tr><td style="padding:10px;border:1px solid #cbd5e1;background:#eff6ff;width:34%;"><strong>Formato</strong></td><td style="padding:10px;border:1px solid #cbd5e1;">Tipografía, tamaños, colores, resaltados, alineación, interlineado, sangrías, listas y estilos.</td></tr>
    <tr><td style="padding:10px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Contenido</strong></td><td style="padding:10px;border:1px solid #cbd5e1;">Tablas, imágenes, formas, iconos, ilustraciones, gráficos y SmartArt editables.</td></tr>
    <tr><td style="padding:10px;border:1px solid #cbd5e1;background:#eff6ff;"><strong>Documento</strong></td><td style="padding:10px;border:1px solid #cbd5e1;">Encabezado, pie, numeración, saltos, márgenes, impresión y exportación PDF.</td></tr>
  </table>
  ${note('Cada hoja de este documento usa el encabezado y el pie configurados; el pie derecho muestra el número de página sobre el total.')}
`);

/* 02 — Familias tipográficas */
pages.push(`
  ${pageTitle(2, 'Familias tipográficas', 'Las fuentes disponibles en la barra de formato, aplicadas al mismo texto.')}
  <ul style="margin:8px 0 0;padding-left:20px;line-height:1.9;">
    <li>${fontFamily('Times New Roman', "'Times New Roman', Times, serif", 'Times New Roman · elegancia editorial')}</li>
    <li>${fontFamily('Arial', 'Arial, sans-serif', 'Arial · claridad corporativa')}</li>
    <li>${fontFamily('Calibri', 'Calibri, "Segoe UI", sans-serif', 'Calibri · interfaz moderna')}</li>
    <li>${fontFamily('Cambria', 'Cambria, Georgia, serif', 'Cambria · lectura de informe')}</li>
    <li>${fontFamily('Georgia', 'Georgia, serif', 'Georgia · párrafo de revista')}</li>
    <li>${fontFamily('Garamond', 'Garamond, "Times New Roman", serif', 'Garamond · libro impreso')}</li>
    <li>${fontFamily('Verdana', 'Verdana, Geneva, sans-serif', 'Verdana · pantalla de alta legibilidad')}</li>
    <li>${fontFamily('Tahoma', 'Tahoma, Geneva, sans-serif', 'Tahoma · nota técnica')}</li>
    <li>${fontFamily('Trebuchet MS', '"Trebuchet MS", Arial, sans-serif', 'Trebuchet MS · presentación')}</li>
    <li>${fontFamily('Courier New', '"Courier New", monospace', 'Courier New · código y expedientes')}</li>
    <li>${fontFamily('Consolas', 'Consolas, "Courier New", monospace', 'Consolas · desarrollo')}</li>
  </ul>
  ${note('La barra de herramientas aplica la fuente sobre la selección; este documento usa la misma configuración de texto enriquecido.')}
`);

/* 03 — Tamaños y estilos */
pages.push(`
  ${pageTitle(3, 'Tamaños, marcas y estilos', 'Todas las variantes tipográficas y marcas de texto.')}
  <p style="line-height:1.6;margin:0 0 8px;">${[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72]
    .map((s) => `<span style="font-size:${s}pt;margin-right:10px;">${s}</span>`)
    .join('')}</p>
  <p style="line-height:1.7;margin:0 0 6px;"><strong>Negrita</strong> · <em>Cursiva</em> · <u>Subrayado</u> · <s>Tachado</s> · <code style="font-family:Consolas,monospace;">código en línea</code> · H<sub>2</sub>O · x<sup>2</sup> · <mark style="background:#fef08a;">resaltado</mark></p>
  <p style="line-height:1.7;margin:0 0 6px;"><span style="color:#dc2626;font-weight:700;">Rojo</span> · <span style="color:#059669;">Verde</span> · <span style="color:#2563eb;">Azul</span> · <span style="color:#7c3aed;">Púrpura</span> · <span style="color:#d97706;">Ámbar</span> · <span style="background:#111827;color:#f8fafc;padding:1px 4px;">Invertido</span></p>
  <h3 style="margin:12px 0 2px;font-size:16px;">Título de nivel 3</h3>
  <h4 style="margin:0 0 8px;font-size:14px;color:#334155;">Título de nivel 4</h4>
  ${note('Se aplicaron negrita, cursiva, subrayado, tachado, código, subíndice, superíndice, tamaño, color y resaltado sin abandonar el flujo del documento.')}
`);

/* 04 — Colores e interlineado */
pages.push(`
  ${pageTitle(4, 'Colores, resaltados e interlineado', 'Ritmo vertical y jerarquía cromática.')}
  <p style="line-height:1.0;margin:0 0 6px;background:#eff6ff;padding:6px;">Interlineado 1.0 · texto compacto para notas y pies.</p>
  <p style="line-height:1.15;margin:0 0 6px;background:#f0fdf4;padding:6px;">Interlineado 1.15 · comentarios y referencias.</p>
  <p style="line-height:1.5;margin:0 0 6px;background:#fefce8;padding:6px;">Interlineado 1.5 · lectura estándar de párrafos.</p>
  <p style="line-height:1.7;margin:0 0 6px;background:#fef2f2;padding:6px;">Interlineado 1.7 · documentos de trabajo.</p>
  <p style="line-height:2.0;margin:0 0 10px;background:#f5f3ff;padding:6px;">Interlineado 2.0 · revisión y corrección.</p>
  <p style="margin:0;">${swatch('#dc2626', 'Rojo')} ${swatch('#ea580c', 'Naranja')} ${swatch('#eab308', 'Amarillo')} ${swatch('#059669', 'Verde')} ${swatch('#2563eb', 'Azul')} ${swatch('#7c3aed', 'Violeta')}</p>
  ${note('La paleta de color y el resaltado están disponibles tanto en la cinta como en el menú contextual.')}
`);

/* 05 — Alineación */
pages.push(`
  ${pageTitle(5, 'Alineación, justificación y retorno', 'Los cinco controles de párrafo.')}
  <p style="text-align:left;margin:0 0 8px;">Izquierda: texto alineado al margen izquierdo, ideal para listas y asuntos de referencia.</p>
  <p style="text-align:center;margin:0 0 8px;font-weight:600;">Centrado: titulares, portadas y notas destacadas.</p>
  <p style="text-align:right;margin:0 0 8px;">Derecha: firmas, fechas y datos de cierre.</p>
  <p style="text-align:justify;margin:0 0 8px;line-height:1.7;">Justificado: este párrafo distribuye el espacio entre palabras para que ambos bordes coincidan. Es el modo habitual en informes formales, manuales y documentos extensos. El motor de paginación mide cada línea visual y evita que el bloque se desborde aunque cambie la alineación.</p>
  <p style="text-align:justify;margin:0 0 8px;direction:rtl;unicode-bidi:embed;">Texto en dirección derecha a izquierda para comprobar el retorno de carro y los límites del área útil.</p>
  ${note('La alineación no altera los márgenes físicos de la hoja: solo distribuye el contenido dentro del área útil.')}
`);

/* 06 — Sangrías y jerarquía */
pages.push(`
  ${pageTitle(6, 'Sangrías y jerarquía de títulos', 'Niveles de sangría y encabezados H1–H4.')}
  <h1 style="font-size:24px;margin:0 0 6px;">Encabezado H1</h1>
  <h2 style="font-size:20px;margin:0 0 6px;">Encabezado H2</h2>
  <h3 style="font-size:17px;margin:0 0 6px;">Encabezado H3</h3>
  <h4 style="font-size:14px;margin:0 0 10px;color:#475569;">Encabezado H4</h4>
  <p data-indent="1" style="margin:0 0 4px;">Sangría 1 · nota subordinada al título anterior.</p>
  <p data-indent="2" style="margin:0 0 4px;">Sangría 2 · segundo nivel de detalle.</p>
  <p data-indent="3" style="margin:0 0 4px;">Sangría 3 · tercer nivel de detalle.</p>
  <p data-indent="4" style="margin:0 0 4px;">Sangría 4 · cuarto nivel de detalle.</p>
  <p data-indent="6" style="margin:0 0 4px;">Sangría 6 · bloque de referencia.</p>
  <p data-indent="8" style="margin:0 0 8px;">Sangría 8 · límite máximo del editor.</p>
  ${note('Cada nivel se representa con margen izquierdo y se conserva al exportar o imprimir.')}
`);

/* 07 — Listas */
pages.push(`
  ${pageTitle(7, 'Listas desordenadas y ordenadas', 'Viñetas, numeración y listas anidadas.')}
  <ul style="margin:0 0 8px;padding-left:20px;line-height:1.8;">
    <li>Elemento simple de lista.</li>
    <li>Elemento con <strong>negrita</strong>, <em>cursiva</em> y <code>código</code>.</li>
    <li>Elemento con <span style="color:#2563eb;">color</span> y <mark style="background:#bbf7d0;">resaltado</mark>.
      <ul style="margin:4px 0;padding-left:18px;"><li>Sub-elemento anidado A.</li><li>Sub-elemento anidado B.</li></ul>
    </li>
  </ul>
  <ol style="margin:0 0 8px;padding-left:20px;line-height:1.8;">
    <li>Primer paso del procedimiento.</li>
    <li>Segundo paso con validación.</li>
    <li>Tercer paso con cierre y firma.</li>
  </ol>
  ${note('La numeración continúa al cruzar páginas; el motor de paginación inserta el salto sin perder la secuencia.')}
`);

/* 08 — Tareas */
pages.push(`
  ${pageTitle(8, 'Listas de tareas y anidación', 'Elementos marcados y pendientes.')}
  <ul data-type="taskList" style="margin:0 0 8px;padding-left:4px;">
    <li data-type="taskItem" data-checked="true">Revisar ortografía y gramática.</li>
    <li data-type="taskItem" data-checked="true">Validar tablas, fórmulas y totales.</li>
    <li data-type="taskItem" data-checked="false">Comprobar el encabezado y el pie en todas las hojas.</li>
    <li data-type="taskItem" data-checked="false">Exportar a PDF y revisar la paginación.</li>
  </ul>
  <ul style="margin:0 0 8px;padding-left:20px;line-height:1.7;">
    <li>Checklist de producción.
      <ul style="padding-left:18px;"><li>Contenido aprobado.</li><li>Diseño revisado.</li><li>Distribución autorizada.</li></ul>
    </li>
  </ul>
  ${note('Las tareas aceptan formato enriquecido y conservan su estado al navegar entre páginas.')}
`);

/* 09 — Cita, código y separador */
pages.push(`
  ${pageTitle(9, 'Citas, código y separadores', 'Bloques de contenido especiales.')}
  <blockquote style="border-left:4px solid #2563eb;background:#f8fafc;padding:10px 14px;margin:0 0 10px;color:#334155;">
    «La paginación no debe ser un accidente: es la promesa de que cada hoja respetará el contenido y los márgenes.»
    <br><strong style="font-style:normal;font-size:11px;">— Guía de composición editorial</strong>
  </blockquote>
  <hr style="border:0;border-top:1px solid #cbd5e1;margin:12px 0;" />
  <pre style="background:#0f172a;color:#f8fafc;padding:10px 12px;border-radius:6px;font-family:Consolas,monospace;font-size:11px;line-height:1.45;white-space:pre-wrap;"><code>function paginar(hoja) {
  const margenes = hoja.margins;
  const cuerpo = hoja.height - margenes.top - margenes.bottom;
  return contenido.filter((bloque) =&gt; bloque.height &lt;= cuerpo);
}</code></pre>
  ${note('El bloque de código conserva espacios y saltos de línea; el separador horizontal es un nodo independiente.')}
`);

/* 10 — Enlaces */
pages.push(`
  ${pageTitle(10, 'Vínculos y texto combinado', 'Enlaces, formato y referencias.')}
  <p style="line-height:1.8;margin:0 0 8px;">
    Consulta la <a href="https://www.example.com" class="cde-link">documentación de Example.com</a>, el
    <a href="https://github.com" class="cde-link">repositorio en GitHub</a> y la
    <a href="https://developer.mozilla.org" class="cde-link">referencia de MDN Web Docs</a>.
  </p>
  <p style="line-height:1.8;margin:0 0 8px;">
    Este párrafo combina <strong>negrita</strong>, <em>cursiva</em>, <u>subrayado</u>,
    <span style="color:#2563eb;">color azul</span> y un <a href="https://www.w3.org" class="cde-link">vínculo a W3C</a>
    dentro de una misma línea.
  </p>
  ${note('Ctrl+K abre el diálogo de vínculos; los enlaces mantienen rel="noopener noreferrer".')}
`);

/* 11–19 — Tablas */
pages.push(`
  ${pageTitle(11, 'Tabla con rejilla y celdas alternas', 'Estilo grid · cabecera · bandas · alineación.')}
  ${table({
    style: 'grid',
    headers: ['Unidad', 'Responsable', 'Presupuesto', 'Estado'],
    rows: [
      ['Ingeniería', 'Ana García', '€125.000', '<span style="color:#059669;font-weight:700;">Activo</span>'],
      ['Marketing', 'Carlos López', '€89.500', '<span style="color:#d97706;font-weight:700;">En curso</span>'],
      ['Finanzas', 'María Rodríguez', '€210.000', '<span style="color:#059669;font-weight:700;">Activo</span>'],
      ['Operaciones', 'Juan Martínez', '€67.200', '<span style="color:#dc2626;font-weight:700;">Retrasado</span>'],
      ['Recursos Humanos', 'Laura Sánchez', '€45.800', '<span style="color:#059669;font-weight:700;">Activo</span>'],
    ],
  })}
  ${note('La tabla es un nodo atómico editable; las filas se adaptan y nunca atraviesan el pie de página.')}
`);

pages.push(`
  ${pageTitle(12, 'Tabla con fórmulas y totales', 'Estilo grid-strong · suma por filas.')}
  ${table({
    style: 'grid-strong',
    headers: ['Trimestre', 'Ingresos', 'Costes', 'Margen'],
    rows: [
      ['Q1', '1.420', '820', '600'],
      ['Q2', '1.680', '910', '770'],
      ['Q3', '1.950', '1.020', '930'],
      ['Q4', '2.340', '1.180', '<span data-formula="=SUM(LEFT)">1.160</span>'],
      ['Total', '<span data-formula="=SUM(ABOVE)">7.390</span>', '<span data-formula="=SUM(ABOVE)">3.930</span>', '<span data-formula="=SUM(ABOVE)">3.460</span>'],
    ],
    caption: 'Valores de demostración; las celdas admiten fórmulas de suma y actualización.',
  })}
`);

pages.push(`
  ${pageTitle(13, 'Tabla azul con alineaciones', 'Estilo blue · importes centrados y estados.')}
  ${table({
    style: 'blue',
    headers: ['Proyecto', 'Avance', 'Prioridad', 'Cierre'],
    rows: [
      ['Portal de clientes', '<span style="text-align:center;display:block;">75%</span>', 'Alta', '15/12/2026'],
      ['Migración cloud', '<span style="text-align:center;display:block;">100%</span>', 'Alta', '30/09/2026'],
      ['Catálogo interno', '<span style="text-align:center;display:block;">40%</span>', 'Media', '20/01/2027'],
      ['Auditoría de datos', '<span style="text-align:center;display:block;">90%</span>', 'Alta', '05/11/2026'],
    ],
  })}
  ${note('El sombreado de cabecera y las bandas alternas se controlan desde la pestaña Tabla.')}
`);

pages.push(`
  ${pageTitle(14, 'Tabla esmeralda compacta', 'Estilo emerald · fuente de 11 px.')}
  ${table({
    style: 'emerald',
    fontSize: 11,
    headers: ['Código', 'Concepto', 'Importe', 'IVA', 'Total'],
    rows: [
      ['001', 'Licencia anual', '1.200,00', '252,00', '1.452,00'],
      ['002', 'Soporte prioritario', '480,00', '100,80', '580,80'],
      ['003', 'Formación', '350,00', '73,50', '423,50'],
      ['004', 'Auditoría', '900,00', '189,00', '1.089,00'],
      ['005', 'Implantación', '2.400,00', '504,00', '2.904,00'],
    ],
  })}
  ${note('La tabla compacta permite incluir más filas sin perder legibilidad.')}
`);

pages.push(`
  ${pageTitle(15, 'Tabla violeta sin bandas', 'Estilo violet · banded=false.')}
  ${table({
    style: 'violet',
    banded: false,
    headers: ['Área', 'Indicador', 'Objetivo', 'Resultado'],
    rows: [
      ['Calidad', 'Incidencias', '≤ 5', '3'],
      ['Entrega', 'Cumplimiento', '≥ 95%', '98%'],
      ['Soporte', 'Tiempo medio', '≤ 2 h', '1,4 h'],
      ['Seguridad', 'Parches', '100%', '100%'],
    ],
  })}
`);

pages.push(`
  ${pageTitle(16, 'Tabla sin formato base', 'Estilo plain · bordes y fondo personalizados.')}
  ${table({
    style: 'plain',
    banded: false,
    headers: ['Elemento', 'Descripción', 'Cantidad'],
    rows: [
      ['Hoja', 'Papel bond 90 g', '50'],
      ['Tinta', 'Negro mate', '4 cartuchos'],
      ['Grapas', 'Acero 8 mm', '2 cajas'],
      ['Carpeta', 'Anillas A4', '1'],
    ],
  })}
  ${note('La tabla sin formato permite aplicar bordes, color y tipografía celda a celda.')}
`);

pages.push(`
  ${pageTitle(17, 'Celdas combinadas', 'Rowspan y colspan dentro de una tabla editable.')}
  <table data-table-style="grid" data-banded="true" style="width:100%;border-collapse:collapse;font-size:12px;">
    <thead><tr><th rowspan="2" style="border:1px solid #cbd5e1;padding:8px;">Región</th><th colspan="2" style="border:1px solid #cbd5e1;padding:8px;text-align:center;">Ventas 2026</th><th rowspan="2" style="border:1px solid #cbd5e1;padding:8px;">Estado</th></tr><tr><th style="border:1px solid #cbd5e1;padding:8px;">Semestre 1</th><th style="border:1px solid #cbd5e1;padding:8px;">Semestre 2</th></tr></thead>
    <tbody><tr><td rowspan="2" style="border:1px solid #cbd5e1;padding:8px;">Norte</td><td style="border:1px solid #cbd5e1;padding:8px;">120.000</td><td style="border:1px solid #cbd5e1;padding:8px;">145.000</td><td style="border:1px solid #cbd5e1;padding:8px;">Activo</td></tr><tr><td style="border:1px solid #cbd5e1;padding:8px;">130.000</td><td style="border:1px solid #cbd5e1;padding:8px;">150.000</td><td style="border:1px solid #cbd5e1;padding:8px;">Activo</td></tr><tr><td style="border:1px solid #cbd5e1;padding:8px;">Sur</td><td style="border:1px solid #cbd5e1;padding:8px;">98.000</td><td style="border:1px solid #cbd5e1;padding:8px;">112.000</td><td style="border:1px solid #cbd5e1;padding:8px;">Revisión</td></tr></tbody>
  </table>
  ${note('Las celdas combinadas se conservan al redimensionar columnas o dividir la tabla entre páginas.')}
`);

pages.push(`
  ${pageTitle(18, 'Tabla flotante a la izquierda', 'Ajuste de texto alrededor de la tabla.')}
  <p style="margin:0 0 8px;"><strong>Lectura en columnas:</strong> la tabla se alinea a la izquierda y el texto rodea su caja sin invadir el margen derecho.</p>
  ${table({
    style: 'blue',
    wrap: 'left',
    headers: ['Hito', 'Fecha'],
    rows: [['Kickoff', '12/01'], ['Diseño', '26/02'], ['Build', '18/04'], ['QA', '30/05'], ['Salida', '15/06']],
  })}
  <p style="line-height:1.7;margin:10px 0 0;">El texto continúa junto a la tabla y después fluye por debajo. La caja mantiene un margen de separación y se desplaza a la hoja siguiente si no cabe completa.</p>
  ${note('Las tablas flotantes cortas mantienen el ajuste; si una tabla flotante se divide entre páginas, pasa automáticamente a flujo de bloque para proteger los márgenes.')}
`);

pages.push(`
  ${pageTitle(19, 'Tabla flotante a la derecha', 'Ajuste cuadrado con alineación derecha.')}
  <p style="margin:0 0 8px;"><strong>Resumen visual:</strong> una tabla compacta a la derecha acompaña a la explicación sin romper la lectura.</p>
  ${table({
    style: 'emerald',
    wrap: 'right',
    headers: ['KPI', 'Valor'],
    rows: [['Uptime', '99,98%'], ['Latencia', '24 ms'], ['Errores', '0,02%'], ['SLA', 'Cumplido']],
  })}
  <p style="line-height:1.7;margin:10px 0 0;">El ajuste a la derecha es útil para métricas, resúmenes y notas laterales. La tabla conserva su cabecera y su estilo al imprimir.</p>
`);

pages.push(`
  ${pageTitle(20, 'Tabla densa de control', 'Doce filas para comprobar el flujo vertical.')}
  ${table({
    style: 'grid-strong',
    fontSize: 11,
    headers: ['N.º', 'Tarea', 'Responsable', 'Estado'],
    rows: Array.from({ length: 12 }, (_, i) => [
      String(i + 1).padStart(2, '0'),
      `Actividad de control ${i + 1}`,
      ['Ana', 'Carlos', 'María', 'Juan'][i % 4],
      i % 3 === 0 ? 'Pendiente' : i % 3 === 1 ? 'En curso' : 'Completada',
    ]),
  })}
`);

/* 21–27 — Imágenes */
pages.push(`
  ${pageTitle(21, 'Imagen centrada', 'Imagen de bloque con título y texto alternativo.')}
  ${imageCard('Tarjeta visual', 'Gradiente azul · 420 × 220', '#2563eb', '#0ea5e9', 420, 220, 'center')}
  <p style="text-align:center;color:#64748b;font-size:11px;margin:2px 0 0;"><em>Figura 21.1 · Imagen centrada con ancho y alto explícitos.</em></p>
  ${note('La imagen conserva proporción y se escala al área imprimible si el ancho disponible es menor.')}
`);

pages.push(`
  ${pageTitle(22, 'Imagen grande con filtro sepia', 'Control de tamaño y filtros artísticos.')}
  ${imageCard('Archivo histórico', 'Sepia · 440 × 230', '#92400e', '#f59e0b', 440, 230, 'center', 'none', 'sepia')}
  <p style="line-height:1.7;margin:8px 0 0;">Los filtros de imagen se aplican en el nodo y se conservan al exportar. Se puede cambiar el filtro sin volver a cargar el archivo original.</p>
`);

pages.push(`
  ${pageTitle(23, 'Imagen flotante izquierda', 'Ajuste con texto y filtro vintage.')}
  ${imageCard('Informe', 'Flotante izquierda · 260 × 160', '#0f766e', '#14b8a6', 260, 160, 'left', 'left', 'vintage')}
  <p style="line-height:1.7;margin:0 0 8px;">Este texto rodea la imagen por la derecha. La imagen permanece anclada al flujo del párrafo y no invade el margen izquierdo; el espacio entre ambos se mantiene estable al cambiar el tamaño.</p>
  <p style="line-height:1.7;margin:0;">El ajuste de texto es útil para ilustrar notas, biografías y fichas de producto. Si la imagen no cabe en la hoja, el motor la desplaza sin romper la línea de lectura.</p>
`);

pages.push(`
  ${pageTitle(24, 'Imagen flotante derecha', 'Ajuste derecho y alto contraste.')}
  ${imageCard('Rendimiento', 'Flotante derecha · 240 × 150', '#7c3aed', '#c026d3', 240, 150, 'right', 'right', 'contrast')}
  <p style="line-height:1.7;margin:0 0 8px;">La imagen se alinea a la derecha y el texto ocupa el espacio restante. El filtro de alto contraste mejora la visibilidad de diagramas y capturas.</p>
  <p style="line-height:1.7;margin:0;">Los controles de imagen permiten editar, recortar, filtrar, alinear, ajustar con texto, redimensionar y optimizar sin salir del documento.</p>
`);

pages.push(`
  ${pageTitle(25, 'Galería con filtros', 'Blanco y negro, frío y negativo.')}
  ${imageCard('Blanco y negro', 'Filtro grayscale', '#1e293b', '#64748b', 300, 150, 'center', 'none', 'grayscale')}
  ${imageCard('Tono frío', 'Filtro cool', '#0e7490', '#22d3ee', 300, 150, 'center', 'none', 'cool')}
  ${imageCard('Negativo', 'Filtro invert', '#f59e0b', '#7c2d12', 300, 150, 'center', 'none', 'invert')}
`);

pages.push(`
  ${pageTitle(26, 'Imagen con borde y sombra', 'Filtro luminoso · presentación.')}
  <div style="padding:10px;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 8px 20px -14px rgba(15,23,42,.45);background:#ffffff;">
    ${imageCard('Presentación', 'Filtro bright · 460 × 210', '#0369a1', '#38bdf8', 460, 210, 'center', 'none', 'bright')}
  </div>
  <p style="text-align:center;font-size:11px;color:#64748b;margin:6px 0 0;"><em>Figura 26.1 · Imagen dentro de una tarjeta editorial.</em></p>
`);

pages.push(`
  ${pageTitle(27, 'Ilustración de diagrama', 'Filtro normal · narrativa visual.')}
  ${imageCard('Flujo de trabajo', 'Descubrir · Diseñar · Construir · Medir', '#1e3a8a', '#4f46e5', 460, 220, 'center')}
  <p style="line-height:1.7;margin:8px 0 0;">Las ilustraciones vectoriales mantienen nitidez en pantalla, PDF y zoom. El ancho se limita al área útil de la hoja.</p>
`);

/* 28–31 — Formas */
pages.push(`
  ${pageTitle(28, 'Formas básicas editables', 'Rectángulo, redondeado, círculo y triángulo.')}
  <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;">
    ${shape('rect', 'Rectángulo', '#2563eb')}
    ${shape('rounded-rect', 'Redondeado', '#0f766e')}
    ${shape('circle', 'Círculo', '#7c3aed')}
    ${shape('triangle', 'Triángulo', '#d97706')}
  </div>
  ${note('Doble clic en una forma abre el editor de forma para cambiar relleno, borde, texto y tamaño.')}
`);

pages.push(`
  ${pageTitle(29, 'Flechas y conectores', 'Dirección, flujo y secuencia.')}
  <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;">
    ${shape('arrow-right', 'Siguiente', '#2563eb')}
    ${shape('chevron-right', 'Etapa', '#059669')}
    ${shape('double-arrow', 'Intercambio', '#7c3aed')}
  </div>
  ${note('Las flechas se escalan con el nodo y conservan el texto centrado.')}
`);

pages.push(`
  ${pageTitle(30, 'Bocadillos y llamadas', 'Anotaciones visuales.')}
  <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;">
    ${shape('callout-round', 'Nota clave', '#0e7490')}
    ${shape('callout-think', 'Idea', '#9333ea')}
  </div>
  ${note('Los bocadillos sirven para destacar decisiones, avisos y preguntas abiertas.')}
`);

pages.push(`
  ${pageTitle(31, 'Diagrama de flujo', 'Proceso, decisión y datos.')}
  <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;">
    ${shape('flow-process', 'Procesar', '#2563eb')}
    ${shape('flow-decision', '¿Cumple?', '#dc2626')}
    ${shape('flow-data', 'Entrada', '#059669')}
  </div>
  ${note('Los nodos de flujo son editables de forma individual y se pueden reordenar en el documento.')}
`);

/* 32–33 — Iconos e ilustración */
pages.push(`
  ${pageTitle(32, 'Iconos vectoriales', 'Biblioteca de iconos con color y tamaño.')}
  <div style="display:flex;flex-wrap:wrap;gap:16px;justify-content:center;align-items:center;padding:10px 0;">
    ${icon('Documento', '#2563eb')}
    ${icon('Datos', '#059669')}
    ${icon('Seguridad', '#dc2626')}
    ${icon('Personas', '#d97706')}
    ${icon('Tiempo', '#7c3aed')}
    ${icon('Nube', '#0891b2')}
  </div>
  ${note('Los iconos se insertan como SVG vectorial y se pueden recolorear desde el selector de iconos.')}
`);

pages.push(`
  ${pageTitle(33, 'Ilustración vectorial grande', 'Composición editorial.')}
  ${imageCard('Trabajo en equipo', 'Ilustración vectorial · 480 × 230', '#4f46e5', '#a855f7', 480, 230, 'center')}
  <p style="line-height:1.7;margin:8px 0 0;">La composición mantiene los márgenes, se centra y reduce su tamaño si la hoja cambia de orientación.</p>
`);

/* 34–40 — Gráficos */
pages.push(`
  ${pageTitle(34, 'Gráficos de columnas y barras', 'Comparación de categorías.')}
  ${chart('column', 'Ingresos trimestrales', [{ label: 'Q1', value: 45 }, { label: 'Q2', value: 72 }, { label: 'Q3', value: 89 }, { label: 'Q4', value: 110 }], 'blue', 500, 250)}
  ${chart('bar', 'Satisfacción por área', [{ label: 'Producto', value: 88 }, { label: 'Soporte', value: 94 }, { label: 'Ventas', value: 79 }, { label: 'Éxito', value: 91 }], 'emerald', 500, 220)}
`);

pages.push(`
  ${pageTitle(35, 'Gráficos de líneas y área', 'Evolución temporal.')}
  ${chart('line', 'Tráfico mensual', [{ label: 'Ene', value: 45 }, { label: 'Feb', value: 52 }, { label: 'Mar', value: 68 }, { label: 'Abr', value: 75 }, { label: 'May', value: 82 }, { label: 'Jun', value: 91 }], 'warm', 500, 250)}
  ${chart('area', 'Conversión acumulada', [{ label: 'Ene', value: 12 }, { label: 'Feb', value: 18 }, { label: 'Mar', value: 24 }, { label: 'Abr', value: 31 }, { label: 'May', value: 39 }], 'purple', 500, 220)}
`);

pages.push(`
  ${pageTitle(36, 'Gráficos circulares y de dona', 'Participación y proporción.')}
  ${chart('pie', 'Cuota por canal', [{ label: 'Web', value: 42 }, { label: 'Email', value: 27 }, { label: 'Social', value: 18 }, { label: 'Directo', value: 13 }], 'corporate', 500, 250)}
  ${chart('donut', 'Uso de almacenamiento', [{ label: 'Documentos', value: 45 }, { label: 'Imágenes', value: 30 }, { label: 'Vídeo', value: 25 }], 'blue', 500, 220)}
`);

pages.push(`
  ${pageTitle(37, 'Gráficos de rosa y dispersión', 'Distribución y correlación.')}
  ${chart('rose', 'Categorías de producto', [{ label: 'A', value: 20 }, { label: 'B', value: 35 }, { label: 'C', value: 25 }, { label: 'D', value: 20 }], 'emerald', 500, 250)}
  ${chart('scatter', 'Correlación esfuerzo/impacto', [{ label: 'P1', value: 12 }, { label: 'P2', value: 28 }, { label: 'P3', value: 41 }, { label: 'P4', value: 57 }, { label: 'P5', value: 73 }], 'slate', 500, 220)}
`);

pages.push(`
  ${pageTitle(38, 'Gráficos radial y embudo', 'Perfil y conversión.')}
  ${chart('radar', 'Competencias del equipo', [{ label: 'Análisis', value: 85 }, { label: 'Diseño', value: 72 }, { label: 'Código', value: 94 }, { label: 'Comunicación', value: 80 }, { label: 'Gestión', value: 76 }], 'purple', 500, 250)}
  ${chart('funnel', 'Embudo comercial', [{ label: 'Visitas', value: 1000 }, { label: 'Leads', value: 420 }, { label: 'Oportunidades', value: 180 }, { label: 'Cierres', value: 64 }], 'warm', 500, 220)}
`);

pages.push(`
  ${pageTitle(39, 'Indicador y mapa de árbol', 'Estado y composición jerárquica.')}
  ${chart('gauge', 'Cumplimiento global', [{ label: 'Objetivo', value: 87 }], 'emerald', 500, 250)}
  ${chart('treemap', 'Distribución de presupuesto', [{ label: 'Operaciones', value: 35 }, { label: 'Tecnología', value: 28 }, { label: 'Marketing', value: 20 }, { label: 'Personas', value: 17 }], 'blue', 500, 220)}
`);

pages.push(`
  ${pageTitle(40, 'Series múltiples y apiladas', 'Comparativas avanzadas.')}
  ${chart('multiLine', 'Comparativa anual', [{ label: 'Ene', value: 32 }, { label: 'Feb', value: 41 }, { label: 'Mar', value: 55 }, { label: 'Abr', value: 61 }, { label: 'May', value: 70 }], 'corporate', 500, 250)}
  ${chart('stacked', 'Composición de ingresos', [{ label: 'Q1', value: 42 }, { label: 'Q2', value: 55 }, { label: 'Q3', value: 63 }, { label: 'Q4', value: 78 }], 'slate', 500, 220)}
`);

/* 41–44 — SmartArt */
pages.push(`
  ${pageTitle(41, 'SmartArt de proceso y cronología', 'Plantillas editables.')}
  ${smartArt('chevron-process', [{ id: '1', title: 'Planificar', desc: 'Alcance y objetivos' }, { id: '2', title: 'Diseñar', desc: 'Experiencia y sistema' }, { id: '3', title: 'Construir', desc: 'Implementación' }, { id: '4', title: 'Entregar', desc: 'Validación y salida' }], 'blue')}
  ${smartArt('timeline-process', [{ id: '1', title: '2024', desc: 'Fundación' }, { id: '2', title: '2025', desc: 'Expansión' }, { id: '3', title: '2026', desc: 'Consolidación' }], 'emerald')}
`);

pages.push(`
  ${pageTitle(42, 'SmartArt de jerarquía y ciclo', 'Estructura organizativa y mejora continua.')}
  ${smartArt('hierarchy-org', [{ id: '1', title: 'Dirección', desc: 'Estrategia' }, { id: '2', title: 'Producto', desc: 'Diseño' }, { id: '3', title: 'Tecnología', desc: 'Plataforma' }, { id: '4', title: 'Operaciones', desc: 'Servicio' }], 'purple')}
  ${smartArt('circular-cycle', [{ id: '1', title: 'Plan', desc: 'Definir' }, { id: '2', title: 'Hacer', desc: 'Ejecutar' }, { id: '3', title: 'Verificar', desc: 'Medir' }, { id: '4', title: 'Actuar', desc: 'Mejorar' }], 'warm')}
`);

pages.push(`
  ${pageTitle(43, 'SmartArt de pirámide y lista', 'Prioridades y pasos.')}
  ${smartArt('stepped-pyramid', [{ id: '1', title: 'Visión', desc: 'Propósito' }, { id: '2', title: 'Estrategia', desc: 'Foco' }, { id: '3', title: 'Ejecución', desc: 'Acción' }], 'corporate')}
  ${smartArt('process-list', [{ id: '1', title: 'Solicitud', desc: 'Recepción' }, { id: '2', title: 'Revisión', desc: 'Análisis' }, { id: '3', title: 'Aprobación', desc: 'Decisión' }, { id: '4', title: 'Cierre', desc: 'Registro' }], 'slate')}
`);

pages.push(`
  ${pageTitle(44, 'SmartArt de embudo y matriz', 'Conversión y priorización.')}
  ${smartArt('horizontal-funnel', [{ id: '1', title: 'Captación', desc: 'Alcance' }, { id: '2', title: 'Interés', desc: 'Contacto' }, { id: '3', title: 'Decisión', desc: 'Propuesta' }, { id: '4', title: 'Cierre', desc: 'Cliente' }], 'emerald')}
  ${smartArt('matrix-2x2', [{ id: '1', title: 'Alto impacto', desc: 'Prioridad' }, { id: '2', title: 'Rápido', desc: 'Quick win' }, { id: '3', title: 'Planificar', desc: 'Medio plazo' }, { id: '4', title: 'Descartar', desc: 'Bajo valor' }], 'blue')}
`);

/* 45–50 — Mixtas y cierre */
pages.push(`
  ${pageTitle(45, 'Página mixta de producción', 'Texto, medios y tabla en una misma hoja.')}
  ${lead('La composición mixta combina un titular, un párrafo de contexto, una imagen y una tabla de seguimiento. El objetivo es comprobar que la suma de bloques heterogéneos sigue respetando el área útil.')}
  ${table({
    style: 'grid',
    headers: ['Fase', 'Propietario', 'Estado'],
    rows: [['Contenido', 'Redacción', 'Aprobado'], ['Diseño', 'Editorial', 'En curso'], ['Publicación', 'Operaciones', 'Pendiente']],
  })}
  ${imageCard('Producción', 'Miniatura de control · 300 × 120', '#0f766e', '#22c55e', 300, 120, 'center')}
`);

pages.push(`
  ${pageTitle(46, 'Cita, código y formas', 'Bloques especiales combinados.')}
  <blockquote style="border-left:4px solid #7c3aed;background:#faf5ff;padding:9px 12px;margin:0 0 8px;color:#4c1d95;">«Un documento bien paginado se lee sin esfuerzo y se imprime sin sorpresas.»</blockquote>
  <pre style="background:#1e293b;color:#e2e8f0;padding:8px 10px;border-radius:6px;font-family:Consolas,monospace;font-size:10px;line-height:1.4;white-space:pre-wrap;"><code>const hoja = paginar(contenido);
render(hoja.header, hoja.footer, hoja.blocks);</code></pre>
  <div style="display:flex;gap:8px;justify-content:center;margin-top:8px;">${shape('rect', 'Entrada', '#2563eb', '#1e40af', 180, 100)}${shape('arrow-right', 'Salida', '#059669', '#047857', 180, 100)}</div>
`);

pages.push(`
  ${pageTitle(47, 'Atajos y herramientas', 'Referencia rápida del editor.')}
  <table style="width:100%;border-collapse:collapse;font-size:11px;">
    <thead><tr><th style="border:1px solid #cbd5e1;background:#eff6ff;padding:7px;text-align:left;">Atajo</th><th style="border:1px solid #cbd5e1;background:#eff6ff;padding:7px;text-align:left;">Acción</th></tr></thead>
    <tbody>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+B</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Negrita</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+I</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Cursiva</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+U</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Subrayado</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+K</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Insertar o editar vínculo</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+Enter</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Salto de página explícito</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+P</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Imprimir o exportar PDF</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+Z</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Deshacer</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;"><code>Ctrl+Y</code></td><td style="border:1px solid #cbd5e1;padding:6px;">Rehacer</td></tr>
    </tbody>
  </table>
  ${note('La barra incluye historial, portapapeles, fuentes, estilos, edición, inserción, tabla, imagen, disposición, opciones y vista.')}
`);

pages.push(`
  ${pageTitle(48, 'Controles de página y documento', 'Opciones que afectan a la composición.')}
  <table style="width:100%;border-collapse:collapse;font-size:11px;">
    <thead><tr><th style="border:1px solid #cbd5e1;background:#f8fafc;padding:7px;text-align:left;">Control</th><th style="border:1px solid #cbd5e1;background:#f8fafc;padding:7px;text-align:left;">Uso en este documento</th></tr></thead>
    <tbody>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Tamaño</td><td style="border:1px solid #cbd5e1;padding:6px;">Carta (Letter) de 8,5 × 11 pulgadas.</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Orientación</td><td style="border:1px solid #cbd5e1;padding:6px;">Vertical, con área útil de 6,5 × 9 pulgadas.</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Márgenes</td><td style="border:1px solid #cbd5e1;padding:6px;">1 pulgada por los cuatro lados.</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Reglas</td><td style="border:1px solid #cbd5e1;padding:6px;">Visibles en el editor de escritorio; ocultas en la vista móvil.</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Encabezado/pie</td><td style="border:1px solid #cbd5e1;padding:6px;">Activos en las 50 hojas, con línea divisoria y paginación.</td></tr>
      <tr><td style="border:1px solid #cbd5e1;padding:6px;">Impresión</td><td style="border:1px solid #cbd5e1;padding:6px;">El PDF conserva saltos, márgenes, cabeceras y numeración.</td></tr>
    </tbody>
  </table>
`);

pages.push(`
  ${pageTitle(49, 'Checklist final', 'Verificación integral antes de entregar.')}
  <ul data-type="taskList" style="margin:0 0 8px;padding-left:4px;">
    <li data-type="taskItem" data-checked="true">Tipografía, tamaños, colores y estilos aplicados.</li>
    <li data-type="taskItem" data-checked="true">Alineación, interlineado y sangrías comprobados.</li>
    <li data-type="taskItem" data-checked="true">Listas, tareas, citas, código y enlaces incluidos.</li>
    <li data-type="taskItem" data-checked="true">Tablas, fórmulas y celdas combinadas revisadas.</li>
    <li data-type="taskItem" data-checked="true">Imágenes, formas, iconos y filtros validados.</li>
    <li data-type="taskItem" data-checked="true">Gráficos y SmartArt renderizados.</li>
    <li data-type="taskItem" data-checked="true">Encabezado, pie, numeración y márgenes correctos.</li>
    <li data-type="taskItem" data-checked="true">Cincuenta hojas verificadas.</li>
    <li data-type="taskItem" data-checked="false">Firma final del responsable de publicación.</li>
  </ul>
  ${note('Este checklist está pensado para copiarse en la pestaña de tareas y reutilizarse en nuevos documentos.')}
`);

pages.push(`
  ${pageTitle(50, 'Cierre del documento', 'Fin de la demostración integral.')}
  <p style="text-align:center;font-size:18px;color:#1e3a8a;font-weight:700;margin:20px 0 8px;">50 hojas · todas las herramientas · paginación verificada</p>
  <p style="text-align:center;color:#475569;margin:0 0 18px;">Header, footer y numeración activos en cada hoja.</p>
  <div style="margin-top:22px;padding-top:14px;border-top:1px dashed #94a3b8;display:flex;justify-content:space-between;gap:20px;font-size:11px;color:#475569;">
    <div><p style="margin:0;font-weight:700;color:#0f172a;">Equipo de Producto Editorial</p><p style="margin:2px 0 0;">Documento maestro de demostración</p><p style="margin:2px 0 0;color:#94a3b8;">Verificado en pantalla, móvil y PDF</p></div>
    <div style="text-align:right;"><p style="margin:0;font-weight:700;color:#0f172a;">DEforAll</p><p style="margin:2px 0 0;">Editor de documentos</p><p style="margin:2px 0 0;color:#94a3b8;">Edición 2026</p></div>
  </div>
  <p style="text-align:center;margin-top:24px;color:#94a3b8;font-size:10px;">— Fin del documento de 50 páginas —</p>
`);

if (pages.length !== 50) {
  throw new Error(`El documento debe tener 50 páginas, configuradas: ${pages.length}`);
}

export const FIFTY_PAGE_DOCUMENT = pages
  .map((content, index) => `${index === 0 ? '' : BREAK}\n<!-- Hoja ${index + 1} -->\n${content}`)
  .join('\n');
