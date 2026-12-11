/**
 * Réplica de prueba de un oficio real del sistema municipal de oficios.
 *
 * Referencia: MBJ/21/03/93/2026 — Contraloría Municipal, Municipio de Benito
 * Juárez, Quintana Roo. El membrete se toma del PDF escaneado original y se
 * usa como imagen nativa del encabezado (`headerImage`), de modo que se repite
 * en todas las hojas y se imprime como <img> (no como fondo CSS).
 *
 * El documento `OFICIO_DOCUMENT` replica la hoja 1 del oficio.
 * `OFICIO_STRESS_DOCUMENT` añade un anexo de 60 filas para probar la división
 * de tablas, la repetición de cabeceras y el cierre entre páginas.
 */

import oficioLetterhead from './assets/oficios/oficio-letterhead.png';

export { oficioLetterhead };

const CELL =
  'border:1px solid #111; padding:1px 2px; vertical-align:top; line-height:1.05;';
const LABEL = `${CELL} font-weight:700;`;
const VALUE = CELL;
const STRESS_CELL =
  'border:1px solid #111; padding:2px 4px; vertical-align:top; line-height:1.2;';
const STRESS_LABEL = `${STRESS_CELL} font-weight:700;`;

const metaTable = `
<table data-table-style="plain" data-wrap="none" style="width:100%; border-collapse:collapse; margin:0; font-family:Arial,Helvetica,sans-serif; font-size:8.5px; color:#111;">
  <colgroup>
    <col style="width:104px">
    <col style="width:104px">
    <col style="width:104px">
    <col style="width:104px">
    <col style="width:104px">
    <col style="width:104px">
  </colgroup>
  <tbody>
    <tr>
      <td style="${LABEL}">REFERENCIA:</td>
      <td colspan="3" style="${VALUE}">DIRECCIÓN DE AUDITORÍA</td>
      <td style="${LABEL}">Oficio No.</td>
      <td style="${VALUE}">MBJ/21/03/93/2026</td>
    </tr>
    <tr>
      <td style="${LABEL}">ASUNTO:</td>
      <td colspan="3" style="${VALUE}">SOLICITUD DE ACCESO</td>
      <td style="${LABEL}">EXP. No:</td>
      <td style="${VALUE}">N/A</td>
    </tr>
    <tr>
      <td colspan="4" style="${LABEL}">CLASIFICACIÓN DOCUMENTO</td>
      <td style="${LABEL}">Fundamento Legal:</td>
      <td style="${VALUE}">Art.3 Fracc. IX, XI, XII, XIV, y XV; Art. 13 LTAIPQROO</td>
    </tr>
    <tr>
      <td style="${LABEL}">Tipo Documento:</td>
      <td style="${VALUE}">OFICIO</td>
      <td style="${LABEL}">Unidad Administrativa:</td>
      <td style="${VALUE}">DIRECCIÓN DE AUDITORÍA</td>
      <td style="${LABEL}">Rúbrica del Titular:</td>
      <td style="${VALUE}">TOMAS FRANCISCO VILLANUEVA COURT</td>
    </tr>
    <tr>
      <td style="${LABEL}">Fecha de Clasificación:</td>
      <td style="${VALUE}">03/08/2026</td>
      <td style="${LABEL}">Ampliación Período de Reserva:</td>
      <td style="${VALUE}">N/A</td>
      <td style="${LABEL}">Fecha de Desclasificación:</td>
      <td style="${VALUE}">03/08/2026</td>
    </tr>
    <tr>
      <td style="${LABEL}">Pública:</td>
      <td style="${VALUE}">SI</td>
      <td style="${LABEL}">Reservada:</td>
      <td style="${VALUE}">NO</td>
      <td style="${LABEL}">Confidencial:</td>
      <td style="${VALUE}">NO</td>
    </tr>
    <tr>
      <td style="${LABEL}">Información Obligatoria:</td>
      <td style="${VALUE}">A todo el documento y anexos</td>
      <td style="${LABEL}">Período de Reserva:</td>
      <td style="${VALUE}">5 años</td>
      <td style="${LABEL}">Rúbrica del Titular de la UTAIP que Clasifica:</td>
      <td style="${VALUE}">TOMAS FRANCISCO VILLANUEVA COURT</td>
    </tr>
  </tbody>
</table>`;

const AUDIT_NAMES = [
  'Angélica Sánchez Canché',
  'Candelaria Leonor Pérez Ovando',
  'Cynthia Verónica Alejandri Sánchez',
  'Dalia María Graniel Tah',
  'Geremias Zavala Rodríguez',
  'Gloria Arlene Ortega Martín',
  'Jessica Janet Ortiz Fernández',
  'Jorge Luis Santillan Chán',
  'José Luis Azcorra Arceo',
  'Norma Elena Sánchez Carrillo',
  'Omar Luis García Amador',
];

const namesBlock = AUDIT_NAMES.map(
  (name) =>
    `<p style="margin:0; font-size:10.5pt; line-height:1.9; color:#111;">${name}</p>`,
).join('');

const oficioBody = `
  <p style="line-height:10px;">&nbsp;</p>
  ${metaTable}
  <p style="line-height:8px;">&nbsp;</p>
  <p style="text-align:center; font-weight:700; line-height:1.3; color:#111;">"2026, AÑO DE LA IDENTIDAD Y LA CULTURA"</p>
  <p style="line-height:14px;">&nbsp;</p>

  <p style="font-weight:700; line-height:1.25; color:#111;">
    RUBEN EDUARDO CUEVAS MORENO<br>
    JEFE DEL AREA DE SOPORTE TECNICO<br>
    PRESENTE.
  </p>
  <p style="line-height:14px;">&nbsp;</p>

  <p style="text-align:justify; line-height:1.65; color:#111;">
    Por este medio, le solicito de la manera más atenta su valioso apoyo a fin de proporcionar los usuarios y
    contraseñas para poder acceder al sistema de correspondencia digital para el siguiente personal de la
    Dirección de Auditoría:
  </p>
  <p style="line-height:10px;">&nbsp;</p>

  ${namesBlock}

  <p style="line-height:10px;">&nbsp;</p>
  <p style="line-height:1.65; color:#111;">
    Sin más por el momento, quedo a sus órdenes para cualquier aclaración al respecto.
  </p>

  <p style="line-height:22px;">&nbsp;</p>
  <p style="text-align:center; font-weight:700; line-height:1.3; color:#111;">ATENTAMENTE</p>
  <table data-table-style="plain" data-wrap="none" style="width:100%; border-collapse:collapse; margin:0; font-family:Arial,Helvetica,sans-serif; font-size:8px; color:#111;">
    <colgroup>
      <col style="width:192px">
      <col style="width:240px">
      <col style="width:192px">
    </colgroup>
    <tbody>
      <tr style="height:30px;">
        <td style="border:none; padding:0;"></td>
        <td style="border:none; border-bottom:1px solid #111; padding:0;"></td>
        <td style="border:none; padding:0;"></td>
      </tr>
    </tbody>
  </table>
  <p style="line-height:6px;">&nbsp;</p>
  <p style="text-align:center; font-weight:700; line-height:1.25; color:#111;">TOMAS FRANCISCO VILLANUEVA COURT</p>
  <p style="text-align:center; font-weight:700; line-height:1.25; color:#111;">DIRECTOR DE AUDITORÍA</p>
`;

export const OFICIO_DOCUMENT = oficioBody;

const STRESS_NAMES = [
  'Angélica Sánchez Canché',
  'Candelaria Leonor Pérez Ovando',
  'Cynthia Verónica Alejandri Sánchez',
  'Dalia María Graniel Tah',
  'Geremias Zavala Rodríguez',
  'Gloria Arlene Ortega Martín',
  'Jessica Janet Ortiz Fernández',
  'Jorge Luis Santillan Chán',
  'José Luis Azcorra Arceo',
  'Norma Elena Sánchez Carrillo',
  'Omar Luis García Amador',
  'María Fernanda Escalante Pacheco',
  'Luis Alberto Cobá Uc',
  'Ana Patricia Ku May',
  'Ricardo Emmanuel Poot Dzib',
  'Sandra Beatriz Canul Pool',
  'Miguel Ángel Tuz Chablé',
  'Karla Denisse Aguilar Sosa',
  'Felipe de Jesús Novelo Cauich',
  'Rosa Isela Verdejo Sánchez',
];

const STRESS_AREAS = [
  'Dirección de Auditoría',
  'Subdirección de Auditoría de Obra Pública',
  'Departamento de Auditoría Financiera',
  'Departamento de Auditoría de Sistemas',
  'Unidad de Transparencia',
  'Dirección de Recursos Humanos',
  'Tesorería Municipal',
  'Contraloría Municipal',
];

const STRESS_PROFILES = ['Administrador', 'Consulta', 'Captura', 'Validación', 'Supervisor'];
const STRESS_STATUS = ['Activo', 'Activo', 'Activo', 'Baja', 'Pendiente'];

const stressRows = Array.from({ length: 60 }, (_, index) => {
  const name = STRESS_NAMES[index % STRESS_NAMES.length]!;
  const area = STRESS_AREAS[index % STRESS_AREAS.length]!;
  const profile = STRESS_PROFILES[index % STRESS_PROFILES.length]!;
  const status = STRESS_STATUS[index % STRESS_STATUS.length]!;
  const user = `usuario.${String(index + 1).padStart(2, '0')}`;
  const longName = index % 9 === 0;
  const longArea = index % 7 === 0;
  return `<tr>
    <td style="${STRESS_CELL} text-align:center; font-size:10px;">${String(index + 1).padStart(2, '0')}</td>
    <td style="${STRESS_CELL} font-size:10px;">${name}${longName ? ' de la Cruz y Fernández' : ''}</td>
    <td style="${STRESS_CELL} font-size:10px;">${area}${longArea ? ' — Coordinación de Procesos Institucionales' : ''}</td>
    <td style="${STRESS_CELL} font-size:10px;">${user}</td>
    <td style="${STRESS_CELL} font-size:10px;">${profile}</td>
    <td style="${STRESS_CELL} font-size:10px;">${status}</td>
  </tr>`;
}).join('');

const stressTable = `
<table data-table-style="grid" data-banded="true" data-wrap="none" style="width:100%; border-collapse:collapse; margin:4px 0 0; font-family:Arial,Helvetica,sans-serif; font-size:10px; color:#111;">
  <colgroup>
    <col style="width:37px">
    <col style="width:175px">
    <col style="width:150px">
    <col style="width:100px">
    <col style="width:81px">
    <col style="width:81px">
  </colgroup>
  <thead>
    <tr>
      <th style="${STRESS_LABEL} background:#e5e7eb; text-align:center;">No.</th>
      <th style="${STRESS_LABEL} background:#e5e7eb;">Nombre del servidor público</th>
      <th style="${STRESS_LABEL} background:#e5e7eb;">Área de adscripción</th>
      <th style="${STRESS_LABEL} background:#e5e7eb;">Usuario</th>
      <th style="${STRESS_LABEL} background:#e5e7eb;">Perfil</th>
      <th style="${STRESS_LABEL} background:#e5e7eb;">Estado</th>
    </tr>
  </thead>
  <tbody>${stressRows}</tbody>
</table>`;

const annex = `
  <p style="margin:0 0 4px; font-size:9pt; font-weight:700; letter-spacing:0.12em; color:#374151;">ANEXO DE PRUEBA DE PAGINACIÓN</p>
  <h2 style="margin:0 0 6px; font-size:14pt; line-height:1.15; color:#111;">Relación de usuarios del sistema de correspondencia</h2>
  <p style="margin:0 0 10px; text-align:justify; font-size:9pt; line-height:1.45; color:#111;">
    Este anexo no forma parte del oficio original. Se añadió para someter el motor de paginación a una tabla
    larga, filas con texto de distinta longitud y un bloque de cierre que debe mantenerse unido. La tabla debe
    dividirse por filas completas y repetir su cabecera en cada hoja.
  </p>
  ${stressTable}
  <p style="margin:8px 0 0; font-size:9pt; line-height:1.4; color:#111;">
    Total de registros: <strong>60</strong>. Verificación de tabla dividida, cabecera repetida y cierre de anexo.
  </p>
  <table data-table-style="plain" data-wrap="none" style="width:100%; border-collapse:collapse; margin:22px 0 0; font-family:Arial,Helvetica,sans-serif; font-size:9pt; color:#111;">
    <tbody>
      <tr>
        <td style="width:50%; padding:6px 10px 0; border-top:1px solid #111; text-align:center; vertical-align:top;">
          Elaboró<br><strong>Nombre y firma</strong><br>Área de Sistemas
        </td>
        <td style="width:50%; padding:6px 10px 0; border-top:1px solid #111; text-align:center; vertical-align:top;">
          Revisó<br><strong>Nombre y firma</strong><br>Contraloría Municipal
        </td>
      </tr>
    </tbody>
  </table>`;

export const OFICIO_STRESS_DOCUMENT = `${oficioBody}
  <div data-type="page-break"></div>
  ${annex}`;
