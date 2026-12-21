export type GuideRoleKey = "HOSPITAL" | "LIQUIDADOR" | "AUDITOR" | "ADMIN";

export interface GuideStepItem {
  id: string;
  number: number;
  title: string;
  summary: string;
  bullets: string[];
  tip?: string;
  shortcutLabel?: string;
  shortcutHref?: string;
}

export interface GuideRuleItem {
  title: string;
  description: string;
  severity: "warning" | "info";
}

export interface GuideFaqItem {
  question: string;
  answer: string;
}

export interface RoleGuideDefinition {
  key: GuideRoleKey;
  roleLabel: string;
  shortLabel: string;
  badgeClasses: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  headline: string;
  intro: string;
  flowSteps: string[];
  steps: GuideStepItem[];
  rules: GuideRuleItem[];
  faqs: GuideFaqItem[];
  quickLinks: Array<{ label: string; href: string }>;
}

export const ROLE_GUIDE_ORDER: GuideRoleKey[] = [
  "HOSPITAL",
  "LIQUIDADOR",
  "AUDITOR",
  "ADMIN",
];

export const ROLE_GUIDES: Record<GuideRoleKey, RoleGuideDefinition> = {
  HOSPITAL: {
    key: "HOSPITAL",
    roleLabel: "Hospital / CAPS",
    shortLabel: "Hospitales",
    badgeClasses:
      "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/25",
    accentBg: "bg-orange-500/10",
    accentText: "text-orange-600 dark:text-orange-400",
    accentBorder: "border-orange-500/30",
    headline: "Guía de Uso — Portal del Hospital / CAPS",
    intro:
      "Consultá únicamente las liquidaciones asignadas a tu establecimiento, revisá débitos y adjuntos enviados por la UEP, distribuí el Neto a Distribuir entre el personal de tu nómina SISPER y finalizá la carga.",
    flowSteps: [
      "Recibir aviso (Correo / Campana)",
      "Abrir Liquidación",
      "Revisar Neto y Adjuntos",
      "Cargar Agentes (Manual o Excel)",
      "Guardar Borrador",
      "Finalizar Distribución",
    ],
    quickLinks: [
      { label: "Ir al Portal del Hospital", href: "/dashboard/hospital-portal" },
      { label: "Ver Nómina de Agentes", href: "/dashboard/agents" },
    ],
    steps: [
      {
        id: "hosp-login",
        number: 1,
        title: "Ingresar al sistema y revisar notificaciones",
        summary:
          "Accedé con el correo y contraseña asignados a tu establecimiento. El sistema te dirige automáticamente al Portal del Hospital.",
        bullets: [
          "Cada vez que la UEP notifica una liquidación, recibís un correo en la casilla institucional y una alerta en la campana superior derecha.",
          "Por seguridad y aislamiento por CUIT, solo visualizás las liquidaciones y montos correspondientes a tu establecimiento.",
        ],
        shortcutLabel: "Abrir Portal del Hospital",
        shortcutHref: "/dashboard/hospital-portal",
      },
      {
        id: "hosp-open",
        number: 2,
        title: "Abrir la liquidación y revisar montos y adjuntos",
        summary:
          "Seleccioná una liquidación pendiente desde el listado para ver el detalle de tus comprobantes y el monto disponible.",
        bullets: [
          "Podés filtrar el listado por Obra Social, N° de Liquidación (ej. LIQ-829/26), factura o período.",
          "Verificá tu Neto a Distribuir en la cabecera de la planilla.",
          "Si la Obra Social aplicó débitos o aclaraciones, descargá los archivos adjuntos (PDF, Excel o imágenes) en la sección de comprobantes.",
        ],
      },
      {
        id: "hosp-load-agents",
        number: 3,
        title: "Cargar la distribución del personal (Manual o Excel)",
        summary:
          "Asigná Honorarios Médicos o Sobreasignación al Personal a los agentes de tu nómina SISPER vigente.",
        bullets: [
          "Opción A — Carga manual: buscá por Apellido y Nombre, DNI o CUIL en el buscador de agentes, agregá a la persona e ingresá el importe en Honorarios o en Sobreasignación.",
          "Opción B — Carga masiva (Excel / Pegar): hacé clic en Importar desde Excel / Pegar. Podés descargar la plantilla oficial o pegar directo desde Excel con 3 columnas ([DNI/CUIL | Concepto | Importe] o [DNI/CUIL | Honorarios | Sobreasignación]).",
          "En la carga masiva el sistema valida cada DNI/CUIL contra el padrón SISPER y te permite elegir Agregar/Sumar o Reemplazar la planilla actual.",
        ],
        tip: "Recordá que cada agente puede cobrar Honorarios o Sobreasignación, nunca ambos conceptos en la misma liquidación.",
      },
      {
        id: "hosp-draft",
        number: 4,
        title: "Guardar avances en borrador",
        summary:
          "Mientras completás la carga, guardá tu progreso todas las veces que necesites.",
        bullets: [
          "Presioná Guardar Personal para guardar los importes cargados sin cerrar todavía la liquidación.",
          "Mientras no presiones Finalizar Distribución, podés volver a entrar, corregir montos o agregar/quitar agentes libremente.",
        ],
      },
      {
        id: "hosp-finalize",
        number: 5,
        title: "Finalizar Distribución (el saldo queda en Gastos)",
        summary:
          "No es obligatorio distribuir el 100% del Neto a personal: el remanente se asigna automáticamente a Gastos del establecimiento.",
        bullets: [
          "Cuando la nómina esté completa y controlada, presioná Finalizar Distribución.",
          "Tu establecimiento pasa a estado Distribuido, los montos quedan confirmados y el saldo restante se informa automáticamente a Tesorería como Gastos Disponible.",
          "La UEP recibe notificación automática cuando todos los hospitales finalizan.",
        ],
        tip: "También podés descargar tu planilla en Excel desde el botón Descargar Excel en la cabecera para archivo interno del hospital.",
      },
      {
        id: "hosp-rectify",
        number: 6,
        title: "Solicitar Rectificación (si necesitás corregir después de finalizar)",
        summary:
          "Si detectás un error luego de haber finalizado, podés pedir autorización a la UEP sin perder tu carga previa.",
        bullets: [
          "Ingresá a la liquidación finalizada y hacé clic en Solicitar Rectificación.",
          "Escribí brevemente el motivo del cambio y enviá la solicitud.",
          "El Administrador de la UEP recibirá la alerta. Cuando la autorice (recibirás un correo y un aviso en la campana), la edición se habilitará nuevamente para que corrijas y vuelvas a finalizar.",
        ],
      },
      {
        id: "hosp-agents",
        number: 7,
        title: "Consultar la nómina SISPER del establecimiento",
        summary:
          "Verificá qué profesionales y personal figuran activos en la nómina oficial vigente.",
        bullets: [
          "Ingresá a Agentes desde el menú lateral para buscar por DNI, CUIL o apellido.",
          "Si un agente no aparece en el listado, comunicate con la UEP para verificar su inclusión en la próxima importación SISPER.",
        ],
        shortcutLabel: "Consultar Agentes",
        shortcutHref: "/dashboard/agents",
      },
    ],
    rules: [
      {
        title: "Honorarios o Sobreasignación (nunca ambos)",
        description:
          "Cada profesional solo puede percibir un concepto por liquidación. El sistema bloquea automáticamente cargar ambos montos al mismo agente, tanto manualmente como en importaciones desde Excel.",
        severity: "warning",
      },
      {
        title: "Tope máximo = Neto a Distribuir",
        description:
          "La suma total de Honorarios + Sobreasignaciones nunca puede superar el Neto a Distribuir asignado a tu establecimiento.",
        severity: "warning",
      },
      {
        title: "Cálculo automático de Gastos",
        description:
          "Todo importe del Neto que no se asigne a agentes queda automáticamente como Gastos Disponible del hospital (Gastos = Neto - Personal Asignado).",
        severity: "info",
      },
    ],
    faqs: [
      {
        question: "¿Por qué no encuentro a un médico o agente en el buscador?",
        answer:
          "El portal muestra únicamente a los agentes presentes en la nómina SISPER vigente perteneciente a tu establecimiento. Si falta alguien, contactá a la UEP para revisar su alta en el próximo archivo mensual de SISPER.",
      },
      {
        question: "¿Tengo que distribuir el 100% del dinero en personal?",
        answer:
          "No. Podés distribuir el porcentaje que corresponda a Honorarios y Sobreasignaciones y luego presionar Finalizar Distribución. El dinero restante queda automáticamente registrado como Gastos Disponible para tu hospital.",
      },
      {
        question: "¿Qué pasa si me equivoqué y ya presioné Finalizar Distribución?",
        answer:
          "Usá el botón Solicitar Rectificación dentro de esa liquidación e indicá el motivo. Un Administrador de la UEP la autorizará y te llegará un aviso por correo y en la campana para volver a editar.",
      },
      {
        question: "¿Puedo descargar un comprobante de la distribución que cargué?",
        answer:
          "Sí. Dentro de cada liquidación tenés el botón Descargar Excel, que genera el archivo con el detalle de tus comprobantes y los agentes cargados.",
      },
    ],
  },

  LIQUIDADOR: {
    key: "LIQUIDADOR",
    roleLabel: "Liquidador UEP",
    shortLabel: "Liquidador",
    badgeClasses:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    accentBg: "bg-emerald-500/10",
    accentText: "text-emerald-600 dark:text-emerald-400",
    accentBorder: "border-emerald-500/30",
    headline: "Guía de Uso — Operador Liquidador UEP",
    intro:
      "Generá liquidaciones desde los Recibos de Cobro (RC) del ERP, administrá débitos, créditos, gastos administrativos y documentación, notificá a los hospitales, seguí la carga y consolidá lotes mensuales.",
    flowSteps: [
      "Recibo RC con IdLiquidacion",
      "Calcular Liquidación",
      "Ajustar Planilla y Adjuntos",
      "Notificar a Hospitales",
      "Seguimiento de Carga",
      "Consolidación y Cierre",
    ],
    quickLinks: [
      { label: "Ir al Dashboard", href: "/dashboard" },
      { label: "Ir a Liquidaciones", href: "/dashboard/liquidations" },
      { label: "Ir a Consolidación", href: "/dashboard/consolidation" },
    ],
    steps: [
      {
        id: "liq-calc",
        number: 1,
        title: "Generar liquidación desde Recibos Pendientes",
        summary:
          "En Liquidaciones, la tarjeta verde muestra los Recibos de Cobro (RC) importados del ERP pendientes de liquidar.",
        bullets: [
          "Buscá por Obra Social, N° de recibo o N° de liquidación (ej. LIQ-829/26).",
          "Requisito obligatorio: el comprobante debe tener cargado el campo IdLiquidacion en Cbtes (ERP). Si aparece la advertencia 'Sin N° Liq. en Cbtes', la creación queda bloqueada hasta cargarlo en el ERP.",
          "Presioná Calcular Liquidación para crear la planilla vinculando automáticamente las facturas aplicadas y compras de hospitales.",
        ],
        shortcutLabel: "Ir a Liquidaciones",
        shortcutHref: "/dashboard/liquidations",
      },
      {
        id: "liq-assign",
        number: 2,
        title: "Asignarte una liquidación",
        summary:
          "Coordiná el trabajo en equipo tomando la titularidad de las liquidaciones que estés procesando.",
        bullets: [
          "Usá el botón Asignarme en la tabla o dentro del detalle de la liquidación para registrar tu usuario como responsable.",
          "Podés liberarla con Desasignarme en cualquier momento mientras siga pendiente.",
        ],
      },
      {
        id: "liq-edit",
        number: 3,
        title: "Cargar y ajustar la Planilla de Liquidación y Débitos",
        summary:
          "Verificá los hospitales incluidos, ajustá conceptos y controlá que el Bruto cuadre con el Recibo cobrado.",
        bullets: [
          "Circuito habitual (Compras ERP): los renglones vienen cargados y podés actualizarlos con Sincronizar ERP.",
          "IOSCOR / PAMI / planillas externas: usá Importar Hospitales (Excel / Pegar). Acepta cualquier formato de período y valida cada CUIT contra PROVEEDORES.",
          "RGA (Recupero / Seguros): abrí el Asistente RGA (ERP) para vincular legajos desde CbtesItems y aplicar Honorarios Jurídicos RGA (incluye guía paso a paso en el mismo modal).",
          "Editá Total Fact., Créditos, Débitos, Ajustes O.S. (admite negativos), Pend. Cobro, Pagos Parc. Ant., GA (%) global o individual y Adelantos. Las columnas se ensanchan automáticamente al cargar números grandes.",
          "Completá N° de Expediente, Norma Legal, Observaciones y subí los adjuntos de débitos (PDF, Excel o imágenes hasta 15 MB con arrastrar y soltar). Luego presioná Guardar Cambios.",
        ],
      },
      {
        id: "liq-notify",
        number: 4,
        title: "Notificar a los Hospitales",
        summary:
          "Una vez guardada y verificada la liquidación, habilitala para que cada efector realice su distribución.",
        bullets: [
          "Presioná Notificar Hospitales, revisá la lista de correos institucionales destinatarios, el asunto y el cuerpo del mensaje.",
          "El sistema envía los correos automáticamente, genera notificaciones in-app y guarda toda la evidencia en la Auditoría de Notificaciones.",
          "Desde ese momento la liquidación se suma automáticamente al Excel de Resumen General de Liquidaciones.",
        ],
      },
      {
        id: "liq-track",
        number: 5,
        title: "Seguir el estado de carga de cada hospital",
        summary:
          "Monitoreá qué hospitales ya cargaron su distribución y contactá rápidamente a los demorados.",
        bullets: [
          "En el listado de Liquidaciones, hacé clic en el indicador de progreso para abrir el modal Estado de Carga por Hospital.",
          "Verás el estado por establecimiento (Pendiente, En Carga o Distribuido), sus montos y la columna Contacto con mail y teléfono directo.",
        ],
      },
      {
        id: "liq-consolidate",
        number: 6,
        title: "Consolidación, reportes oficiales, envío a SISPER y cierre",
        summary:
          "Cuando todos los hospitales finalizan, la liquidación pasa a DISTRIBUIDA y se traslada automáticamente a Consolidación.",
        bullets: [
          "En Consolidación → Bandeja en Curso, tildá las liquidaciones del corte mensual y configurá Mes Sueldo SISPER, Año y Nombre del Lote.",
          "Descargá en borrador o definitivo: Consolidado TGP (6 Hojas), Planilla SISPER Unificada (2 columnas limpias: DNI | MONTO) y Reporte Tesorería (Gastos).",
          "Usá Enviar Nómina a SISPER por Correo para remitir la planilla de 2 columnas adjunta ingresando el correo destinatario en el modal.",
          "Presioná Cerrar Lote para pasar las liquidaciones a CERRADA y archivar el lote en Historial y Anual (desde donde siempre podrás re-descargar reportes o abrir el detalle de cualquier liquidación cerrada).",
        ],
        shortcutLabel: "Ir a Consolidación",
        shortcutHref: "/dashboard/consolidation",
      },
    ],
    rules: [
      {
        title: "IdLiquidacion obligatorio en Cbtes",
        description:
          "El código oficial de liquidación (ej. LIQ-829/26) proviene de Cbtes.IdLiquidacion. Sin ese dato cargado en el ERP no se puede generar la liquidación.",
        severity: "warning",
      },
      {
        title: "Edición luego de notificar",
        description:
          "Una vez notificada a los hospitales, la planilla queda bloqueada para el Liquidador (solo un Administrador puede emitir rectificaciones posteriores).",
        severity: "info",
      },
      {
        title: "Límite de adjuntos (15 MB)",
        description:
          "Cada archivo de débitos (PDF, Excel o imagen) admite hasta 15 MB. Si un escaneo supera ese peso, comprimilo antes de subirlo.",
        severity: "info",
      },
    ],
    faqs: [
      {
        question: "¿Por qué desapareció una liquidación del listado de Liquidaciones?",
        answer:
          "Cuando todos los hospitales finalizan su carga y la liquidación pasa a estado DISTRIBUIDA (o luego CERRADA), sale automáticamente de Liquidaciones y pasa al módulo de Consolidación. Siempre podés abrir su detalle completo desde Consolidación.",
      },
      {
        question: "¿Cómo cargo un Excel de IOSCOR o PAMI si las fechas de período vienen en otro formato?",
        answer:
          "El importador detecta automáticamente más de 60 formatos de período (fechas nativas de Excel, oct-25, Abril 2026, 04/26, 202604, columnas separadas Mes/Año) y los normaliza a MM/YYYY en la vista previa.",
      },
      {
        question: "¿Cómo envío la nómina a SISPER si todavía no está configurada la casilla fija?",
        answer:
          "En Consolidación (tanto en Bandeja en Curso como en cada lote de Historial), usá el botón Enviar Nómina a SISPER por Correo e ingresá manualmente el o los correos destinatarios separados por coma.",
      },
    ],
  },

  AUDITOR: {
    key: "AUDITOR",
    roleLabel: "Auditor / Contable",
    shortLabel: "Auditor",
    badgeClasses:
      "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25",
    accentBg: "bg-blue-500/10",
    accentText: "text-blue-600 dark:text-blue-400",
    accentBorder: "border-blue-500/30",
    headline: "Guía de Uso — Auditor / Contable (Solo Lectura)",
    intro:
      "Consultá el estado completo de las liquidaciones activas, distribuidas y cerradas, auditá adjuntos, notificaciones y rectificaciones, y descargá todos los reportes oficiales y acumulados anuales.",
    flowSteps: [
      "Dashboard General",
      "Consulta de Liquidaciones",
      "Auditoría de Detalle y Adjuntos",
      "Consolidación y Reportes TGP",
      "Historial y Acumulado Anual",
    ],
    quickLinks: [
      { label: "Ir al Dashboard", href: "/dashboard" },
      { label: "Consultar Liquidaciones", href: "/dashboard/liquidations" },
      { label: "Ir a Consolidación y Reportes", href: "/dashboard/consolidation" },
    ],
    steps: [
      {
        id: "aud-dash",
        number: 1,
        title: "Panel principal (Dashboard)",
        summary:
          "Obtené una vista ejecutiva del estado del sistema y las últimas liquidaciones registradas.",
        bullets: [
          "Visualizá totales de hospitales activos, agentes SISPER, facturas de venta (FC) y liquidaciones registradas.",
          "La tabla principal muestra directamente las Liquidaciones Recientes con enlace rápido al detalle (no muestra recibos pendientes).",
        ],
        shortcutLabel: "Ir al Dashboard",
        shortcutHref: "/dashboard",
      },
      {
        id: "aud-liq",
        number: 2,
        title: "Consultar Liquidaciones en Curso y Progreso",
        summary:
          "Revisá todas las liquidaciones en elaboración o en proceso de distribución por los hospitales.",
        bullets: [
          "Buscá por Obra Social, N° de Liquidación, FC, recibo o expediente.",
          "Usá el botón de progreso por hospital para ver el Estado de Carga por Hospital junto con el mail y teléfono de contacto de cada efector.",
          "Descargá el Resumen General de Liquidaciones (Excel) con todas las liquidaciones notificadas.",
        ],
        shortcutLabel: "Ver Liquidaciones",
        shortcutHref: "/dashboard/liquidations",
      },
      {
        id: "aud-detail",
        number: 3,
        title: "Auditar el detalle completo de una liquidación",
        summary:
          "Abrí cualquier liquidación (en curso, distribuida o cerrada) en modo lectura seguro.",
        bullets: [
          "Controlá todos los importes (Facturado, Débitos, Créditos, Ajustes, Bruto, GA, Adelantos, Neto) y la nómina de personal asignada por cada hospital.",
          "Visualizá y descargá los comprobantes de débitos adjuntos y el Excel oficial individual de la liquidación.",
          "Consultá el modal de Auditoría (Avisos y Correos + Rectificaciones) para verificar trazabilidad de envíos y autorizaciones.",
        ],
      },
      {
        id: "aud-cons",
        number: 4,
        title: "Descargar Reportes Consolidados e Historial Anual",
        summary:
          "Accedé a la bandeja de liquidaciones distribuidas y a todos los lotes cerrados por año fiscal.",
        bullets: [
          "En Bandeja en Curso podés descargar borradores de Consolidado TGP (6 Hojas), Planilla SISPER (DNI | MONTO) y Reporte Tesorería (Gastos).",
          "En Historial y Anual filtrá por Año Fiscal, descargá el Acumulado Anual o desplegá Ver liquidaciones en cualquier lote cerrado para abrir el detalle completo de cada liquidación.",
        ],
        shortcutLabel: "Ir a Consolidación",
        shortcutHref: "/dashboard/consolidation",
      },
    ],
    rules: [
      {
        title: "Perfil estrictamente de solo lectura",
        description:
          "El rol Auditor / Contable tiene permisos completos de consulta y descarga de reportes, pero no puede crear, modificar, notificar, cerrar lotes ni enviar correos externos.",
        severity: "info",
      },
      {
        title: "Acceso permanente al historial",
        description:
          "Incluso después de cerrarse un lote mensual, toda liquidación cerrada sigue disponible en Consolidación → Historial y Anual para auditar su detalle completo.",
        severity: "info",
      },
    ],
    faqs: [
      {
        question: "¿Por qué no veo la sección verde de Recibos Pendientes en Liquidaciones?",
        answer:
          "Por diseño de permisos, el perfil Auditor / Contable trabaja sobre liquidaciones ya generadas y reportes consolidados, sin visualizar ni procesar recibos pendientes del ERP.",
      },
      {
        question: "¿Puedo descargar todos los Excel de Consolidación siendo Auditor?",
        answer:
          "Sí. Podés descargar el Consolidado TGP (6 Hojas), la Planilla SISPER Unificada, el Reporte de Tesorería, el Resumen General de Liquidaciones y el Acumulado Anual tanto en borrador como en lotes históricos cerrados.",
      },
    ],
  },

  ADMIN: {
    key: "ADMIN",
    roleLabel: "Administrador General",
    shortLabel: "Administrador",
    badgeClasses:
      "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/25",
    accentBg: "bg-purple-500/10",
    accentText: "text-purple-600 dark:text-purple-400",
    accentBorder: "border-purple-500/30",
    headline: "Guía de Uso — Administrador General UEP",
    intro:
      "Además de operar todo el ciclo de Liquidaciones y Consolidación, el Administrador gestiona usuarios, hospitales, importación mensual de nómina SISPER y la autorización bilateral de rectificaciones.",
    flowSteps: [
      "Configurar Hospitales y Usuarios",
      "Importar Nómina SISPER Mensual",
      "Supervisar Liquidaciones",
      "Autorizar / Emitir Rectificaciones",
      "Consolidar, Enviar SISPER y Cerrar Lote",
    ],
    quickLinks: [
      { label: "Usuarios", href: "/dashboard/users" },
      { label: "Hospitales", href: "/dashboard/hospitals" },
      { label: "Agentes SISPER", href: "/dashboard/agents" },
      { label: "Liquidaciones", href: "/dashboard/liquidations" },
      { label: "Consolidación", href: "/dashboard/consolidation" },
    ],
    steps: [
      {
        id: "adm-rect",
        number: 1,
        title: "Gestionar Rectificaciones (Hospitales y UEP)",
        summary:
          "Controlá de forma bilateral cualquier corrección posterior a la notificación o finalización.",
        bullets: [
          "Solicitudes de Hospitales: cuando un hospital pide rectificar una liquidación finalizada, recibís una alerta exclusiva de Administrador en la campana.",
          "Ingresá a la liquidación para Autorizar (rehabilita la edición al hospital y le envía correo automático) o Rechazar (con observación explicativa por correo).",
          "Rectificaciones desde UEP: como Administrador podés editar una liquidación ya notificada y volver a notificarla como Rectificación; todo queda trazado en el modal de Auditoría (pestaña Rectificaciones).",
        ],
        shortcutLabel: "Ir a Liquidaciones",
        shortcutHref: "/dashboard/liquidations",
      },
      {
        id: "adm-hospitals",
        number: 2,
        title: "Administrar Hospitales / CAPS (EMPRESAS)",
        summary:
          "Mantené actualizado el padrón de efectores, su vinculación por CUIT con el ERP y sus datos de contacto.",
        bullets: [
          "Desde Configuración → Hospitales podés crear, editar o dar de baja lógica / reactivar establecimientos.",
          "El CUIT es obligatorio y debe coincidir exactamente con un registro de PROVEEDORES (ERP) (usá el buscador ERP integrado en el modal).",
          "Cargá siempre el Correo Corporativo (destino de notificaciones) y el Teléfono de Contacto (visible en el seguimiento de carga).",
        ],
        shortcutLabel: "Gestionar Hospitales",
        shortcutHref: "/dashboard/hospitals",
      },
      {
        id: "adm-users",
        number: 3,
        title: "Administrar Usuarios y Roles",
        summary:
          "Creá cuentas de acceso para operadores UEP y referentes de hospitales con aislamiento seguro.",
        bullets: [
          "Desde Configuración → Usuarios creá, editá o desactivá cuentas sin borrar datos históricos.",
          "Asigná el rol correspondiente (Administrador, Auditor / Contable, Liquidador o Hospital / CAPS).",
          "Para usuarios de Hospital, seleccioná su establecimiento: el sistema vincula automáticamente el CUIT del efector para aislar sus datos.",
        ],
        shortcutLabel: "Gestionar Usuarios",
        shortcutHref: "/dashboard/users",
      },
      {
        id: "adm-sisper",
        number: 4,
        title: "Importar la Nómina Mensual SISPER (Agentes)",
        summary:
          "Mantené actualizado el padrón oficial de agentes para que los hospitales puedan distribuir cada mes.",
        bullets: [
          "Desde Configuración → Agentes subí el archivo Excel mensual de SISPER.",
          "El sistema procesa la carga de forma atómica y actualiza automáticamente el indicador de Período Activo en la barra superior.",
          "El semáforo superior te avisa si la nómina está Vigente (verde), en Período anterior / 1 mes de gracia (amarillo) o Vencida (rojo).",
        ],
        shortcutLabel: "Ir a Agentes SISPER",
        shortcutHref: "/dashboard/agents",
      },
      {
        id: "adm-full-cycle",
        number: 5,
        title: "Operación completa de Liquidaciones y Consolidación",
        summary:
          "Disponés de todas las herramientas de Liquidador para calcular, notificar, consolidar, enviar nóminas a SISPER y cerrar lotes.",
        bullets: [
          "Usá las pestañas superiores de esta misma Guía de Uso para consultar o imprimir en PDF las instrucciones de Hospitales, Liquidadores o Auditores durante las capacitaciones.",
        ],
        shortcutLabel: "Ir a Consolidación",
        shortcutHref: "/dashboard/consolidation",
      },
    ],
    rules: [
      {
        title: "Vinculación estricta por CUIT",
        description:
          "Hospitales (EMPRESAS) y Proveedores (PROVEEDORES del ERP) se vinculan siempre por CUIT de 11 dígitos. Nunca se asume coincidencia por número de ID.",
        severity: "warning",
      },
      {
        title: "Integridad histórica (sin borrados destructivos)",
        description:
          "Hospitales y usuarios se desactivan de forma lógica (baja lógica) y los adjuntos eliminados conservan auditoría, preservando el historial de liquidaciones.",
        severity: "info",
      },
    ],
    faqs: [
      {
        question: "¿Cómo preparo material para capacitar a un hospital nuevo?",
        answer:
          "Seleccioná la pestaña 'Hospitales' arriba en esta pantalla y presioná 'Imprimir / Guardar PDF'. Vas a obtener un instructivo limpio listo para compartir o proyectar.",
      },
      {
        question: "¿Cómo vuelvo a habilitar un hospital que ya finalizó su carga?",
        answer:
          "El hospital debe presionar 'Solicitar Rectificación' dentro de su liquidación. Te llegará un aviso en la campana; al abrir la liquidación presionás 'Autorizar' y el hospital podrá editar y volver a finalizar.",
      },
    ],
  },
};
