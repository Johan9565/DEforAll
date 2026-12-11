# @deforall/custom-doc-editor

Editor de documentos tipado sobre [TipTap](https://tiptap.dev) con paginación virtual por medición de líneas, lista para Livewire, Vue u otros frameworks.

## Requisitos

- Node.js 18+
- TipTap v2 como peer dependency (instalado en el consumidor o vía `devDependencies` del sandbox)
- `pagedjs` se instala como dependency para la vista previa de impresión heredada

## Desarrollo local

```bash
npm install
npm run dev
```

Abre la URL de Vite (normalmente `http://localhost:5173`). El sandbox monta el editor y la vista paginada.

```bash
npm run build
```

Genera en `dist/`:

- `custom-doc-editor.es.js` — ESM
- `custom-doc-editor.umd.js` — UMD (`CustomDocEditor` global)
- `custom-doc-editor.css` — estilos de hoja + toolbar + reglas + impresión
- `index.d.ts` — tipos TypeScript

```bash
npm run test:e2e
```

Ejecuta la suite de regresión de paginación (Playwright): párrafos más altos
que una hoja, saltos de página finales, alternar paginación y persistencia de
tablas partidas.

## Demo de oficio municipal (prueba de fidelidad)

El sandbox incluye una réplica del oficio **MBJ/21/03/93/2026** de la Contraloría
Municipal de Benito Juárez, tomado de un PDF escaneado real:

- `/?doc=oficio` — una hoja: membrete institucional, tabla de metadatos,
  cuerpo, bloque de firmas y pie «Hoja 1 de 1».
- `/?doc=oficio-stress` — la misma hoja 1 más un anexo de 60 filas para probar
  división de tablas, cabecera repetida y cierre entre páginas.
- `/?doc=oficio&view=1` y `/?doc=oficio-stress&view=1` — vista móvil de solo lectura.

La réplica usa la API nativa: `initialContent`, `margins`,
`headerFooter.headerImage` y `pageNumberFormat: 'hoja_x_of_y'`. El membrete se
extrajo del PDF original y se imprime como `<img>` en el margen superior de
cada hoja.

### Limitaciones observadas al igualar el PDF

- La API de encabezado/pie era solo texto; se añadió `headerImage`/`footerImage`
  (con ancho, alto y alineación) para los membretes institucionales.
- TipTap descarta el CSS de párrafo que no corresponde a una extensión:
  `margin`, `width`, `border`, `letter-spacing` y `font-size` a nivel de `<p>`
  no sobreviven. El espaciado del oficio se resolvió con párrafos vacíos de
  `line-height` y con tablas sin bordes.
- El modelo de tablas usa anchos de columna en píxeles. Un `<col style="width:16%">`
  se interpreta como `16px`; hay que declarar los anchos en píxeles.
- La tabla añade un borde exterior gris de 1px; se neutraliza con CSS cuando el
  diseño solo necesita bordes de celda.
- El pie nativo es una sola fila flex. Para el pie de dos líneas del municipio
  se usó `footerLeft` con salto de línea y `white-space: pre-line`; no hay
  control independiente de la altura de cada línea.
- La cinta de formato lee las marcas `textStyle`, no el CSS del contenedor: el
  cuerpo puede verse en Arial 10.5pt por CSS mientras la cinta muestra el
  formato por defecto.
- El PDF original es una imagen escaneada (productor `mlkit`), sin texto
  seleccionable. La réplica sí genera texto vectorial seleccionable.

## Uso

### ESM (Vue, bundlers, Livewire + Vite)

```ts
import { DocumentEditor } from '@deforall/custom-doc-editor';
import '@deforall/custom-doc-editor/styles';

const editor = new DocumentEditor({
  element: document.getElementById('editor')!,
  pageSize: 'letter', // o 'a4'
  toolbar: true,
  pagination: true, // default: flujo editable con hojas virtuales
  initialContent: '<p>Hola</p>',
  onUpdate: ({ html, json }) => {
    // sincroniza con Livewire / store
  },
  onPaginated: ({ pageCount }) => {
    console.log(pageCount);
  },
});

editor.getHTML();
editor.getPageCount();
editor.refreshPagination(); // recalcula en el siguiente frame
editor.destroy();
```

### UMD (script clásico)

```html
<link rel="stylesheet" href="/vendor/custom-doc-editor.css" />
<script src="/path/to/tiptap-globals.js"></script>
<script src="/vendor/custom-doc-editor.umd.js"></script>
<script>
  const { DocumentEditor } = CustomDocEditor;
  const editor = new DocumentEditor({
    element: document.getElementById('editor'),
  });
</script>
```

> En UMD, TipTap queda externalizado: el host debe exponer los globals configurados en `vite.config.ts`, o preferir el build ESM.

## Paginación — hojas virtuales y medición por líneas

Con `pagination: true` (default):

1. **Un solo árbol ProseMirror** — el cursor, la selección y el historial nunca se rompen al cruzar páginas.
2. **Medición por líneas reales** — cada párrafo, elemento de lista y cita se mide con sus líneas visuales. Los párrafos largos se parten por línea, no por bloque completo. El corte se calcula mapeando el inicio de cada línea a una posición del documento (`posAtDOM`), así que no depende del scroll ni del viewport.
3. **Spacers de página** — los saltos se materializan como decoraciones no editables: bloque entre bloques y `span` inline dentro de párrafos/listas, de modo que el contenido continúa exactamente en el borde superior de la siguiente hoja.
4. **Medición natural** — antes de medir, el motor oculta temporalmente todos los spacers. Así el cálculo nunca se alimenta de sus propias alturas y deja de oscilar al escribir o borrar.
5. **Saltos explícitos** — el nodo `pageBreak` (botón o `Ctrl+Enter`) fuerza la hoja siguiente sin consumir altura.
6. **Tablas atómicas** — las tablas más altas que el área útil se dividen por filas completas en tablas de continuación (mismo `tableId`, cabecera repetida). Nunca atraviesan el margen inferior.
7. **Imágenes seguras** — ancho/alto se limitan al área imprimible; una imagen más grande que la hoja se escala proporcionalmente.
8. **Impresión** — `@media print` elimina la UI, colapsa la separación entre hojas y conserva encabezados, pies y saltos. El PDF se genera con la misma geometría que la vista de edición.

Desactiva la paginación con `pagination: false` (vista web continua) o desde **Vista → Diseño web**.

## Imágenes

- Inserción desde archivo, arrastrar y soltar, y pegado desde el portapapeles.
- Optimización automática a WebP y escalado al área imprimible.
- Handles de redimensionado proporcional (8 direcciones) con límites de página.
- Alineación izquierda/centro/derecha y ajuste con texto (en línea, flotar izquierda/derecha).
- Barra flotante contextual: editar (Filerobot), recortar, filtros, alinear, optimizar y eliminar.
- La pestaña contextual **Formato de imagen** aparece al seleccionar una imagen.

## Tablas

- Edición directa: un clic entra en la celda, `Tab` / `Shift+Tab` recorren la tabla (y añaden una fila al final) y el contenido se confirma al salir de la celda.
- Si al confirmar la tabla ya no cabe en la hoja, el corte se calcula en la misma transacción: deshacer revierte la edición y el corte juntos, sin perder el historial ni duplicar filas.
- Redimensionado directo de columnas y filas: las guías aparecen al pasar el ratón y se arrastra el borde, sin tener que seleccionar la tabla. El ancho se sincroniza en todos los fragmentos.
- El encabezado repetido se puede editar desde cualquier hoja; el cambio se aplica a todas las continuaciones en el mismo paso de deshacer.
- Tabla bloque por defecto, con opción de flotar a izquierda/derecha mientras quepa en una página.
- Estilos, bordes, sombreado, fórmulas y cabecera repetida.
- División automática entre páginas por filas completas, con continuación identificada y cabecera repetida.
- Las tablas que ocupan varias páginas pasan a flujo de bloque para que los saltos y márgenes sean fiables.
- Si una sola fila supera la altura de la hoja, su contenido se reparte en filas de continuación para no invadir encabezado, pie ni márgenes.

## API

| Método / opción | Descripción |
| --- | --- |
| `element` | Contenedor host (se convierte en `.cde-workspace`) |
| `pageSize` | `'letter'` (default) o `'a4'` |
| `toolbar` | `true` (default) muestra la barra de formato |
| `pagination` | `true` (default) activa las hojas virtuales; `false` = vista web continua |
| `initialContent` | HTML string o JSON TipTap |
| `headerFooter.headerImage` / `footerImage` | Membrete (URL/data URI) repetido en el margen de cada hoja; admite `headerImageWidth`, `headerImageHeight` y `headerImageAlign`. |
| `headerFooter.pageNumberFormat` | `page_x`, `page_x_of_y`, `hoja_x`, `hoja_x_of_y`, `simple` o `none`. |
| `extensions` | Extensiones TipTap adicionales |
| `onUpdate` | Callback `{ html, json, pages, pageCount }`. Solo se dispara con cambios de contenido: el recálculo de hojas y el troceado de tablas no lo emiten. |
| `onPaginated` | Callback `{ pageCount }` tras recalcular hojas |
| `onLayoutWarning` | Callback `{ passes, pageCount }` si la paginación no converge dentro del límite de pasadas. |
| `getHTML()` / `getJSON()` | Lectura del documento. Las tablas partidas por la paginación se fusionan antes de serializar, así que el resultado es el documento lógico. |
| `getSourceJSON()` | Alias explícito de `getJSON()` sin artefactos de paginación. |
| `getPageCount()` | Número de páginas actuales |
| `getCharacterCount()` / `getWordCount()` | Contadores del documento |
| `setPagination(enabled)` | Alterna hojas virtuales ↔ flujo web continuo |
| `refreshPagination()` | Recalcula hojas en vivo |
| `setContent(content)` | Reemplaza el contenido |
| `getImageInsertLimits()` | Área imprimible máxima para una imagen en la hoja activa |
| `insertImageFiles(files, pos?)` | Optimiza, limita a la hoja e inserta archivos |
| `insertImageSource(src, alt?)` | Inserta una URL/data URI limitada a la hoja |
| `focus()` / `isEmpty()` / `destroy()` | Control del ciclo de vida |
| `getEditor()` | Instancia TipTap subyacente |
| `getToolbar()` | Instancia de `Toolbar` o `null` |

### Toolbar

Cinta tipo Word con pestañas Inicio, Insertar, Tabla, Disposición de página, Opciones del documento y Vista. Incluye historial, fuentes y tamaños en puntos, colores, resaltado, títulos, cita/código/HR, listas (incl. tareas), alineación, interlineado, sangría, enlace, imágenes, tablas, encabezado/pie y números de página. Muestra palabras/caracteres y páginas. Se oculta al imprimir.

Atajos principales: `Ctrl+B/I/U`, `Ctrl+Z`, `Ctrl+Y` / `Ctrl+Shift+Z`, `Ctrl+K` (vínculo), `Ctrl+Enter` (salto de página) y `Ctrl+P` (imprimir).

### Extensiones TipTap (open source)

Incluidas de forma gratuita (sin TipTap Pro):

- StarterKit (negrita, cursiva, tachado, código, headings, listas, cita, code block, HR, historial…)
- Underline, TextAlign, Table (+ row/cell/header)
- Link, Image, Placeholder, CharacterCount
- TextStyle, Color, FontFamily, Highlight
- Subscript, Superscript
- TaskList / TaskItem
- Typography

**No incluidas** (requieren TipTap Pro o setup extra): Collaboration, Mentions UI, AI, Comments, etc.

## Estructura

```
src/
├── extensions/
│   ├── index.ts
│   ├── PagePagination.ts      # Plugin ProseMirror + hojas virtuales
│   ├── paginationEngine.ts    # Medición por líneas + saltos
│   ├── tablePagination.ts     # División de tablas por filas
│   ├── pageMetrics.ts
│   └── customImage/           # Nodo imagen + resize/alineación/ajuste
├── styles/
│   ├── document.css
│   ├── toolbar.css
│   ├── image-widget.css
│   └── context-menu.css
├── DocumentEditor.ts
├── Pagination.ts              # PrintPreview (Paged.js)
├── Toolbar.ts
├── types.ts
├── index.ts
└── main.ts
```

## Próximos pasos

- Extensión “Cuadro de Clasificación”
- Integración de ejemplo Laravel / Livewire
