/**
 * Utilidad centralizada para formatear y parsear el N° oficial de Liquidación
 * proveniente del campo `Cbtes.IdLiquidacion` (cargado en el ERP al emitir el Recibo).
 *
 * Formato oficial: `LIQ-<IdLiquidacion>/<AA>` (ej. `LIQ-15/26`, `LIQ-1/27`),
 * tomando el año de la fecha del Recibo (`Cbtes.Fecha`) con fallback a `periodAnio`.
 * Para liquidaciones históricas cuyo RC aún tiene `IdLiquidacion = NULL`,
 * se conserva el fallback seguro `LIQ-<id con 4 dígitos>` (ej. `LIQ-0046`).
 */

export interface LiquidationNumberInput {
  id?: number | null;
  idLiquidacion?: number | null;
  rcFecha?: Date | string | null;
  periodAnio?: number | null;
  rc?: {
    idLiquidacion?: number | null;
    fecha?: Date | string | null;
  } | null;
}

function resolveTwoDigitYear(
  rcFecha?: Date | string | null,
  periodAnio?: number | null
): string {
  if (rcFecha) {
    const dt = rcFecha instanceof Date ? rcFecha : new Date(rcFecha);
    if (!Number.isNaN(dt.getTime())) {
      // Usar UTC para evitar desfasaje de zona horaria en fechas medianoche UTC (ej. 01/01 00:00Z)
      return String(dt.getUTCFullYear()).slice(-2);
    }
  }
  if (typeof periodAnio === "number" && Number.isFinite(periodAnio) && periodAnio > 0) {
    return String(periodAnio).slice(-2);
  }
  return String(new Date().getFullYear()).slice(-2);
}

/**
 * Extrae el número de liquidación válido (> 0) de un RC o Liquidación.
 */
export function getValidIdLiquidacion(input?: LiquidationNumberInput | null): number | null {
  if (!input) return null;
  const raw = input.idLiquidacion ?? input.rc?.idLiquidacion;
  if (raw === null || raw === undefined) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Formatea el código oficial de una liquidación (ej. `LIQ-15/26`).
 * Si el RC no posee `IdLiquidacion`, cae en fallback al ID interno (`LIQ-0046`).
 */
export function formatLiquidationCode(input?: LiquidationNumberInput | null): string {
  if (!input) return "LIQ-0000";
  const erpNum = getValidIdLiquidacion(input);
  if (erpNum !== null) {
    const yy = resolveTwoDigitYear(input.rcFecha ?? input.rc?.fecha, input.periodAnio);
    return `LIQ-${erpNum}/${yy}`;
  }
  const fallbackId = Number(input.id ?? 0);
  return `LIQ-${String(Number.isFinite(fallbackId) ? fallbackId : 0).padStart(4, "0")}`;
}

/**
 * Formatea el código de liquidación de un Recibo pendiente (o `null` si aún no tiene `IdLiquidacion`).
 */
export function formatRcLiquidationCode(
  rc?: { idLiquidacion?: number | null; fecha?: Date | string | null } | null
): string | null {
  if (!rc) return null;
  const erpNum = getValidIdLiquidacion({ idLiquidacion: rc.idLiquidacion });
  if (erpNum === null) return null;
  const yy = resolveTwoDigitYear(rc.fecha, null);
  return `LIQ-${erpNum}/${yy}`;
}

/**
 * Convierte un código de liquidación a un fragmento seguro para nombres de archivo
 * (reemplaza `/` por `-`, ej. `LIQ-15/26` -> `LIQ-15-26`).
 */
export function formatLiquidationFileSlug(input?: LiquidationNumberInput | null): string {
  return formatLiquidationCode(input).replace(/[\\/:\s]+/g, "-");
}

/**
 * Parsea búsquedas de usuario como `LIQ-15/26`, `15/26`, `15/2026`, `LIQ-0015` o `15`.
 */
export function parseLiquidationSearchTerm(query: string): {
  num: number;
  fullYear?: number;
} | null {
  const trimmed = (query || "").trim();
  if (!trimmed) return null;

  // Coincidencia con patrón con barra: "LIQ-15/26", "15/26", "15/2026"
  const slashMatch = trimmed.match(/^(?:liq[-\s]*)?(\d+)\s*\/\s*(\d{2}|\d{4})$/i);
  if (slashMatch) {
    const num = parseInt(slashMatch[1], 10);
    const rawYear = parseInt(slashMatch[2], 10);
    if (!Number.isNaN(num) && num > 0 && !Number.isNaN(rawYear)) {
      const fullYear = slashMatch[2].length === 2 ? 2000 + rawYear : rawYear;
      return { num, fullYear };
    }
  }

  // Coincidencia con patrón numérico simple o "LIQ-15" / "LIQ-0015"
  const simpleMatch = trimmed.match(/^(?:liq[-\s]*)?(\d+)$/i);
  if (simpleMatch) {
    const num = parseInt(simpleMatch[1], 10);
    if (!Number.isNaN(num) && num > 0) {
      return { num };
    }
  }

  return null;
}
