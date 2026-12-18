import * as XLSX from "xlsx";
import { cleanCuit } from "@/lib/hospital-mapping";

export interface ParsedHospitalImportRow {
  rowNumber: number;
  rawIdentifier: string;
  normalizedCuit: string;
  parsedCodigoImedic: number | null;
  periodo: string;
  fcHospital: string;
  totalFacturado: number;
  creditos: number;
  debitos: number;
  ajustesOs: number;
  pendientesCobro: number;
  pagosParcialesAnteriores: number;
  gaPercent: number | null; // null => usa default global del modal
  ajusteRecupero: number;
  parseError?: string;
}

export interface HospitalImportParseResult {
  rows: ParsedHospitalImportRow[];
  hasHeader: boolean;
  detectedColumns: string[];
  skippedBlankRows: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Parsea importes en formato argentino ($ 1.234.567,89 o -12.345,50) o internacional (1234567.89).
 */
export function parseLocaleAmount(raw: unknown, allowNegative = false): number | null {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (!allowNegative && raw < 0) return null;
    return round2(raw);
  }

  let s = String(raw).trim();
  if (!s || s === "-" || s === "—") return 0;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/[$ARSars%\s]/g, "");
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }

  if (!s) return 0;

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    // El último separador define el decimal
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = s.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      s = `${parts[0]}.${parts[1]}`;
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasDot) {
    const parts = s.split(".");
    if (parts.length > 2) {
      s = s.replace(/\./g, "");
    } else if (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1) {
      // Ambiguo: "1.500" suele ser mil quinientos en planillas argentinas
      s = s.replace(/\./g, "");
    }
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  const signed = negative ? -Math.abs(num) : num;
  if (!allowNegative && signed < 0) return null;
  return round2(signed);
}

export function parseClipboardToMatrix(text: string): string[][] {
  const normalized = (text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const matrix: string[][] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    if (line.includes("\t")) {
      matrix.push(line.split("\t").map((c) => c.trim()));
    } else if (line.includes(";")) {
      matrix.push(line.split(";").map((c) => c.trim()));
    } else {
      // Fallback: CSV simple o 2+ espacios
      const byComma = line.split(",");
      if (byComma.length >= 2) {
        matrix.push(byComma.map((c) => c.trim()));
      } else {
        matrix.push(line.split(/\s{2,}/).map((c) => c.trim()));
      }
    }
  }

  return matrix;
}

export function parseSpreadsheetBufferToMatrix(buffer: ArrayBuffer): unknown[][] {
  const wb = XLSX.read(buffer, { type: "array", cellNF: true });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  const ref = ws["!ref"];
  if (!ref) return [];

  const range = XLSX.utils.decode_range(ref);
  const matrix: unknown[][] = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: unknown[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) {
        row.push("");
        continue;
      }

      // Preservar celdas con formato de fecha de Excel como Date UTC (evita números seriales crudos como 46113)
      if (cell.t === "d" && cell.v instanceof Date) {
        row.push(cell.v);
        continue;
      }
      if (
        cell.t === "n" &&
        typeof cell.v === "number" &&
        cell.z &&
        XLSX.SSF.is_date(String(cell.z))
      ) {
        // +0.25 compensa desfase horario UTC-3/-5 (ej. 21:00 del día anterior) y redondeos flotantes .99998
        const adjustedSerial = Math.floor(cell.v + 0.25);
        const parsed = XLSX.SSF.parse_date_code(adjustedSerial);
        if (parsed && parsed.y >= 1990 && parsed.y <= 2099 && parsed.m >= 1 && parsed.m <= 12) {
          row.push(new Date(Date.UTC(parsed.y, parsed.m - 1, Math.max(1, parsed.d || 1))));
          continue;
        }
      }

      row.push(cell.v ?? "");
    }
    matrix.push(row);
  }

  return matrix;
}

const MONTH_NAME_MAP: Record<string, number> = {
  ene: 1,
  enero: 1,
  jan: 1,
  january: 1,
  feb: 2,
  febr: 2,
  febrero: 2,
  february: 2,
  mar: 3,
  mzo: 3,
  marzo: 3,
  march: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  april: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  june: 6,
  jul: 7,
  julio: 7,
  july: 7,
  ago: 8,
  agto: 8,
  agosto: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  set: 9,
  septiembre: 9,
  setiembre: 9,
  september: 9,
  oct: 10,
  octubre: 10,
  october: 10,
  nov: 11,
  noviembre: 11,
  november: 11,
  dic: 12,
  diciembre: 12,
  dec: 12,
  december: 12,
};

const ROMAN_MONTH_MAP: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeYear(rawYear: number): number | null {
  if (!Number.isInteger(rawYear)) return null;
  if (rawYear >= 1990 && rawYear <= 2099) return rawYear;
  if (rawYear >= 0 && rawYear <= 79) return 2000 + rawYear;
  if (rawYear >= 80 && rawYear <= 99) return 1900 + rawYear;
  return null;
}

function extractFallbackYear(fallback: string): number {
  const m = String(fallback || "").match(/(19|20)\d{2}/);
  if (m) return parseInt(m[0], 10);
  return new Date().getFullYear();
}

function parseExplicitYear(rawYear: unknown): number | null {
  if (rawYear === null || rawYear === undefined) return null;
  const digits = String(rawYear).replace(/[^\d]/g, "");
  if (digits.length === 4 || digits.length === 2) {
    return normalizeYear(parseInt(digits, 10));
  }
  return null;
}

function formatMonthYear(month: number, year: number): string {
  return `${pad2(month)}/${year}`;
}

function parseMonthToken(token: string): number | null {
  const clean = token
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
  if (!clean) return null;
  if (MONTH_NAME_MAP[clean]) return MONTH_NAME_MAP[clean];
  if (/^\d{1,2}$/.test(clean)) {
    const n = parseInt(clean, 10);
    if (n >= 1 && n <= 12) return n;
  }
  return null;
}

function parseSinglePeriodToken(input: string, fallbackYear: number): { month: number; year: number } | null {
  const cleaned = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`´]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  // Quitar prefijos frecuentes en planillas de obras sociales (IOSCOR / PAMI)
  const stripped = cleaned
    .replace(/^(?:periodo|per\.?|mes|prestacion|prest\.?|fecha(?:\s+de)?\s+prestacion|f\.?\s*prest\.?)\s*[:\-]?\s*/i, "")
    .trim();

  const text = stripped || cleaned;

  // 1. Número compacto de 5 dígitos MYYYY (ej. 42026 => 04/2026 cuando Excel quita cero inicial)
  const mYyyyCompact = text.match(/^([1-9])(20\d{2})$/);
  if (mYyyyCompact) {
    const m = parseInt(mYyyyCompact[1], 10);
    const y = parseInt(mYyyyCompact[2], 10);
    if (m >= 1 && m <= 12 && y >= 2000 && y <= 2099) {
      return { month: m, year: y };
    }
  }

  // 2. Número serial de fecha de Excel como texto (ej. "46113" o "46081.875")
  if (/^\d{5}(?:[.,]\d+)?$/.test(text)) {
    const rawNum = Number(text.replace(",", "."));
    const serial = Math.floor(rawNum + 0.25);
    if (serial >= 20000 && serial <= 90000) {
      const parsed = XLSX.SSF.parse_date_code(serial);
      if (parsed && parsed.y >= 1990 && parsed.y <= 2099 && parsed.m >= 1 && parsed.m <= 12) {
        return { month: parsed.m, year: parsed.y };
      }
    }
  }

  // 3. Compactos de 8 dígitos: YYYYMMDD o DDMMYYYY
  if (/^\d{8}$/.test(text)) {
    const yFirst = parseInt(text.slice(0, 4), 10);
    const mMid = parseInt(text.slice(4, 6), 10);
    const dLast = parseInt(text.slice(6, 8), 10);
    if (yFirst >= 1990 && yFirst <= 2099 && mMid >= 1 && mMid <= 12 && dLast >= 1 && dLast <= 31) {
      return { month: mMid, year: yFirst };
    }
    const dFirst = parseInt(text.slice(0, 2), 10);
    const mMid2 = parseInt(text.slice(2, 4), 10);
    const yLast = parseInt(text.slice(4, 8), 10);
    if (yLast >= 1990 && yLast <= 2099 && mMid2 >= 1 && mMid2 <= 12 && dFirst >= 1 && dFirst <= 31) {
      return { month: mMid2, year: yLast };
    }
  }

  // 4. Compactos de 6 dígitos: YYYYMM (202604) o MMYYYY (042026)
  if (/^\d{6}$/.test(text)) {
    const yFirst = parseInt(text.slice(0, 4), 10);
    const mLast = parseInt(text.slice(4, 6), 10);
    if (yFirst >= 1990 && yFirst <= 2099 && mLast >= 1 && mLast <= 12) {
      return { month: mLast, year: yFirst };
    }
    const mFirst = parseInt(text.slice(0, 2), 10);
    const yLast = parseInt(text.slice(2, 6), 10);
    if (yLast >= 1990 && yLast <= 2099 && mFirst >= 1 && mFirst <= 12) {
      return { month: mFirst, year: yLast };
    }
  }

  // 5. Compacto de 4 dígitos MMYY (ej. "0426", excluyendo años puros como "2026" o "1999")
  if (/^\d{4}$/.test(text) && !/^(19|20)\d{2}$/.test(text)) {
    const mFirst = parseInt(text.slice(0, 2), 10);
    const yShort = parseInt(text.slice(2, 4), 10);
    if (mFirst >= 1 && mFirst <= 12) {
      const y = normalizeYear(yShort);
      if (y) return { month: mFirst, year: y };
    }
    const yShortFirst = parseInt(text.slice(0, 2), 10);
    const mLast = parseInt(text.slice(2, 4), 10);
    if (yShortFirst >= 20 && yShortFirst <= 49 && mLast >= 1 && mLast <= 12) {
      const y = normalizeYear(yShortFirst);
      if (y) return { month: mLast, year: y };
    }
  }

  // 6. Fecha ISO completa: YYYY-MM-DD / YYYY/MM/DD (con o sin hora)
  const isoFull = text.match(/(?:^|\b)((?:19|20)\d{2})[\-\/\.](\d{1,2})[\-\/\.](\d{1,2})(?:\b|t)/);
  if (isoFull) {
    const y = parseInt(isoFull[1], 10);
    const m = parseInt(isoFull[2], 10);
    const d = parseInt(isoFull[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { month: m, year: y };
    }
  }

  // 7. Fecha completa DD/MM/YYYY, DD-MM-YYYY o DD/MM/YY (orden argentino primero; fallback MM/DD/YYYY si m > 12)
  const dmyFull = text.match(/(?:^|\b)(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{2,4})(?:\b|$)/);
  if (dmyFull) {
    const p1 = parseInt(dmyFull[1], 10);
    const p2 = parseInt(dmyFull[2], 10);
    const y = normalizeYear(parseInt(dmyFull[3], 10));
    if (y) {
      if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
        return { month: p2, year: y };
      }
      if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
        return { month: p1, year: y };
      }
    }
  }

  // 8. Día + Mes texto + Año (ej. "01-oct-25", "15 de abril de 2026", "01/abr/2026")
  const dMonthY = text.match(
    /(?:^|\b)\d{1,2}\s*(?:de\s+|[\-\/\.\s]+)\s*([a-z]{3,12})\.?\s*(?:de\s+|del\s+|[\-\/\.\s]+)\s*(\d{2,4})(?:\b|$)/
  );
  if (dMonthY) {
    const m = MONTH_NAME_MAP[dMonthY[1]];
    const y = normalizeYear(parseInt(dMonthY[2], 10));
    if (m && y) return { month: m, year: y };
  }

  // 9. Mes texto + Año (ej. "oct-25", "oct 25", "oct/2025", "octubre de 2025", "abril año 2026", "oct25", "abr.26", "apr-26")
  const monthYear = text.match(
    /(?:^|\b)([a-z]{3,12})\.?\s*(?:de\s+|del\s+|ano\s+|anio\s+|[\-\/\.\s]*)\s*(\d{2,4})(?:\b|$)/
  );
  if (monthYear) {
    const m = MONTH_NAME_MAP[monthYear[1]];
    const y = normalizeYear(parseInt(monthYear[2], 10));
    if (m && y) return { month: m, year: y };
  }

  // 10. Año + Mes texto (ej. "2025-oct", "2025 oct", "2026/abril", "25-oct")
  const yearMonth = text.match(/(?:^|\b)(\d{2,4})\s*[\-\/\.\s]+\s*([a-z]{3,12})\.?(?:\b|$)/);
  if (yearMonth) {
    const rawY = parseInt(yearMonth[1], 10);
    const m = MONTH_NAME_MAP[yearMonth[2]];
    if (m) {
      if (rawY >= 1990 && rawY <= 2099) {
        return { month: m, year: rawY };
      }
      if (rawY >= 20 && rawY <= 49) {
        return { month: m, year: 2000 + rawY };
      }
    }
  }

  // 11. Mes en números romanos + Año (ej. "III/2026", "IV-26", "XII/2025")
  const romanMatch = text.match(/^(x?i{1,3}|iv|vi{0,3}|ix|x|xi|xii)\s*[\-\/\.\s]\s*(\d{2,4})$/);
  if (romanMatch) {
    const m = ROMAN_MONTH_MAP[romanMatch[1]];
    const y = normalizeYear(parseInt(romanMatch[2], 10));
    if (m && y) return { month: m, year: y };
  }

  // 12. YYYY-MM / YYYY/MM / YYYY.MM / YYYY MM (año de 4 dígitos primero)
  const yyyyMm = text.match(/(?:^|\b)((?:19|20)\d{2})\s*[\-\/\.\s]\s*(\d{1,2})(?:\b|$)/);
  if (yyyyMm) {
    const y = parseInt(yyyyMm[1], 10);
    const m = parseInt(yyyyMm[2], 10);
    if (m >= 1 && m <= 12) return { month: m, year: y };
  }

  // 13. MM/YYYY / M/YYYY / MM-YYYY / MM.YYYY / MM de YYYY / MM año YYYY (año de 4 dígitos segundo)
  const mmYyyy = text.match(/(?:^|\b)(\d{1,2})\s*(?:de\s+|del\s+|ano\s+|anio\s+|[\-\/\.\s])\s*((?:19|20)\d{2})(?:\b|$)/);
  if (mmYyyy) {
    const m = parseInt(mmYyyy[1], 10);
    const y = parseInt(mmYyyy[2], 10);
    if (m >= 1 && m <= 12) return { month: m, year: y };
  }

  // 14. MM/YY / M/YY / MM-YY / MM.YY / YY/MM (ej. "04/26", "4/26", "10-25", "26/04")
  const mmYy = text.match(/(?:^|\b)(\d{1,2})\s*[\-\/\.]\s*(\d{2})(?:\b|$)/);
  if (mmYy) {
    const p1 = parseInt(mmYy[1], 10);
    const p2 = parseInt(mmYy[2], 10);
    if (p1 >= 1 && p1 <= 12) {
      const y = normalizeYear(p2);
      if (y) return { month: p1, year: y };
    }
    if (p1 >= 20 && p1 <= 99 && p2 >= 1 && p2 <= 12) {
      const y = normalizeYear(p1);
      if (y) return { month: p2, year: y };
    }
  }

  // 15. "mes 04 ano 2026" o "mes 4 anio 26" (sobre texto original antes de quitar prefijo "mes")
  const mesAnoText = cleaned.match(/mes\s*(\d{1,2}|[a-z]{3,12})\s*(?:de\s+|del\s+|ano\s+|anio\s+|a\s+)?(\d{2,4})/);
  if (mesAnoText) {
    const m = parseMonthToken(mesAnoText[1]);
    const y = normalizeYear(parseInt(mesAnoText[2], 10));
    if (m && y) return { month: m, year: y };
  }

  // 16. Solo nombre de mes (ej. "Abril", "OCT", "MARZO") -> usa año de fallback o columna Año
  const onlyMonth = text.match(/^([a-z]{3,12})\.?$/);
  if (onlyMonth && MONTH_NAME_MAP[onlyMonth[1]]) {
    return { month: MONTH_NAME_MAP[onlyMonth[1]], year: fallbackYear };
  }

  // 17. Solo número de mes 1..12 (útil cuando la planilla trae columnas separadas Mes y Año)
  if (/^\d{1,2}$/.test(text)) {
    const m = parseInt(text, 10);
    if (m >= 1 && m <= 12) {
      return { month: m, year: fallbackYear };
    }
  }

  return null;
}

/**
 * Normaliza cualquier formato de período proveniente de Excel / CSV / Portapapeles (IOSCOR, PAMI, plantillas)
 * al formato estándar "MM/YYYY" (o "MM/YYYY - MM/YYYY" si es un rango de dos períodos).
 *
 * Contempla:
 * - Fechas nativas de Excel (Date y números seriales como 46113 / 45931)
 * - Nombres y abreviaturas de meses en español e inglés ("oct-25", "Abril 2026", "Apr-26", "set/25", "2026-mar")
 * - Formatos numéricos ("04/26", "4/2026", "04-2026", "2026-04", "26/04", "202604", "042026", "42026")
 * - Fechas completas ("01/04/2026", "2026-04-01", "15-abr-26")
 * - Columnas separadas de Mes + Año y rangos ("01/26 - 02/26", "ENE-FEB 2026")
 */
export function normalizePeriodValue(
  raw: unknown,
  fallback: string,
  explicitYear?: unknown
): string {
  const cleanFallback = String(fallback || "").trim();
  const explicitYearNum = parseExplicitYear(explicitYear);
  const fallbackYear = explicitYearNum ?? extractFallbackYear(cleanFallback);

  if (raw === null || raw === undefined) {
    return cleanFallback;
  }

  // Caso 1: Date nativo (emitido por parseSpreadsheetBufferToMatrix o librería XLSX)
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = raw.getUTCMonth() + 1;
    if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12) {
      return formatMonthYear(m, y);
    }
  }

  // Caso 2: Número crudo (serial de Excel, YYYYMM, MMYYYY, MYYYY o mes 1..12 con columna Año)
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return cleanFallback;
    const intVal = Math.floor(raw);

    // Mes numérico simple (1..12) combinado con columna Año o año del fallback
    if (intVal >= 1 && intVal <= 12 && raw === intVal) {
      return formatMonthYear(intVal, fallbackYear);
    }

    // MYYYY (5 dígitos donde Excel quitó cero inicial, ej. 42026 => 04/2026)
    const strInt = String(intVal);
    if (/^[1-9](20\d{2})$/.test(strInt)) {
      const m = parseInt(strInt[0], 10);
      const y = parseInt(strInt.slice(1), 10);
      if (m >= 1 && m <= 12 && y >= 2000 && y <= 2099) {
        return formatMonthYear(m, y);
      }
    }

    // Serial de Excel (ej. 45931 => 10/2025, 46113 => 04/2026; +0.25 compensa UTC-3)
    const adjustedSerial = Math.floor(raw + 0.25);
    if (adjustedSerial >= 20000 && adjustedSerial <= 90000) {
      const parsed = XLSX.SSF.parse_date_code(adjustedSerial);
      if (parsed && parsed.y >= 1990 && parsed.y <= 2099 && parsed.m >= 1 && parsed.m <= 12) {
        return formatMonthYear(parsed.m, parsed.y);
      }
    }

    // Delegar 6 u 8 dígitos (202604, 102025, 20260401) al parser textual
    const fromNumText = parseSinglePeriodToken(strInt, fallbackYear);
    if (fromNumText) {
      return formatMonthYear(fromNumText.month, fromNumText.year);
    }
    return cleanFallback;
  }

  const rawStr = String(raw).trim();
  if (!rawStr || rawStr === "-" || rawStr === "—" || rawStr === "/") {
    return cleanFallback;
  }

  const normStr = rawStr
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Caso 3: Rangos de 2 meses con nombres (ej. "ene-feb 2026", "enero a febrero 2026", "ene/feb 26")
  const monthRangeMatch = normStr.match(
    /^([a-z]{3,12})\.?\s*(?:\-|\/|a|al|y)\s*([a-z]{3,12})\.?\s*(?:de\s+|del\s+)?(\d{2,4})?$/
  );
  if (monthRangeMatch) {
    const m1 = MONTH_NAME_MAP[monthRangeMatch[1]];
    const m2 = MONTH_NAME_MAP[monthRangeMatch[2]];
    if (m1 && m2) {
      const y = monthRangeMatch[3]
        ? normalizeYear(parseInt(monthRangeMatch[3], 10)) ?? fallbackYear
        : fallbackYear;
      return m1 === m2 ? formatMonthYear(m1, y) : `${formatMonthYear(m1, y)} - ${formatMonthYear(m2, y)}`;
    }
  }

  // Caso 4: Rangos de 2 períodos explícitos (ej. "01/26 - 02/26", "01/2026 a 02/2026")
  const explicitRange = normStr.match(
    /^(\d{1,2}[\-\/\.]\d{2,4}|[a-z]{3,12}[\-\/\.\s]\d{2,4})\s*(?:\-|a|al|hasta)\s*(\d{1,2}[\-\/\.]\d{2,4}|[a-z]{3,12}[\-\/\.\s]\d{2,4})$/
  );
  if (explicitRange) {
    const p1 = parseSinglePeriodToken(explicitRange[1], fallbackYear);
    const p2 = parseSinglePeriodToken(explicitRange[2], fallbackYear);
    if (p1 && p2) {
      const s1 = formatMonthYear(p1.month, p1.year);
      const s2 = formatMonthYear(p2.month, p2.year);
      return s1 === s2 ? s1 : `${s1} - ${s2}`;
    }
  }

  // Caso 5: Período simple en cualquiera de los formatos soportados
  const parsed = parseSinglePeriodToken(rawStr, fallbackYear);
  if (parsed) {
    return formatMonthYear(parsed.month, parsed.year);
  }

  // Si no se pudo normalizar pero trae texto útil, conservarlo limpio
  return rawStr;
}

function normHeader(h: unknown): string {
  return String(h || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s%]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type ColKey =
  | "identifier"
  | "totalFacturado"
  | "creditos"
  | "debitos"
  | "ajustesOs"
  | "pendientesCobro"
  | "pagosParciales"
  | "gaPercent"
  | "ajusteRecupero"
  | "periodo"
  | "anio"
  | "fcHospital";

function matchHeaderToCol(h: string): ColKey | null {
  if (!h) return null;
  if (h.includes("cuit") || h.includes("imedic") || h.includes("cod prov") || h === "codigo" || h === "idproveedor") {
    return "identifier";
  }
  if (h.includes("facturado") || h === "importe" || h === "monto" || h.includes("total fact") || h === "bruto") {
    return "totalFacturado";
  }
  if (h.includes("comprobante") || h.includes("factura") || h === "fc" || h.includes("ref") || h.includes("legajo")) {
    return "fcHospital";
  }
  if (h.includes("credito")) return "creditos";
  if (h.includes("debito")) return "debitos";
  if (h.includes("ajuste") && (h.includes("os") || h.includes("o s") || h.includes("pami") || h.includes("capita") || !h.includes("recup"))) {
    return "ajustesOs";
  }
  if (h.includes("pend")) return "pendientesCobro";
  if (h.includes("parc") || h.includes("pagos ant") || h.includes("pago ant") || h.includes("anteriores")) {
    return "pagosParciales";
  }
  if (h === "ga" || h.includes("ga %") || h.includes("gasto admin") || h.includes("% ga")) return "gaPercent";
  if (h.includes("adelanto") || h.includes("recupero")) return "ajusteRecupero";
  if (
    h.includes("periodo") ||
    h === "per" ||
    h.startsWith("per ") ||
    h.includes("mes ano") ||
    h.includes("mes anio") ||
    h === "mes" ||
    h.includes("mes prest") ||
    h.includes("mes fact") ||
    h.includes("prestacion") ||
    h.includes("f prest") ||
    h.includes("fecha prest")
  ) {
    return "periodo";
  }
  if (h === "ano" || h === "anio" || h === "year" || h.includes("ano prest") || h.includes("anio prest")) {
    return "anio";
  }
  return null;
}

/**
 * Parsea una matriz (de portapapeles o Excel) en renglones de hospitales listos para validar contra PROVEEDORES.
 *
 * Orden por defecto (sin encabezados):
 *   Col 0: CUIT o Código iMedic (obligatorio)
 *   Col 1: Total Facturado (obligatorio)
 *   Col 2: Débitos (opcional)
 *   Col 3: Créditos (opcional)
 *   Col 4: Ajustes O.S. (opcional, admite negativos)
 *   Col 5: Comprobante / Ref (opcional)
 *   Col 6: Período (opcional)
 */
export function parseHospitalDetailsMatrix(
  matrix: unknown[][],
  defaultPeriodo: string
): HospitalImportParseResult {
  const nonEmptyRows: Array<{ rowNumber: number; cells: unknown[] }> = [];
  let skippedBlankRows = 0;

  matrix.forEach((rawRow, idx) => {
    const cells = Array.isArray(rawRow) ? rawRow : [];
    const hasData = cells.some((c) => String(c ?? "").trim() !== "");
    if (!hasData) {
      skippedBlankRows += 1;
      return;
    }
    nonEmptyRows.push({ rowNumber: idx + 1, cells });
  });

  if (nonEmptyRows.length === 0) {
    return { rows: [], hasHeader: false, detectedColumns: [], skippedBlankRows };
  }

  // Detectar fila de encabezados escaneando las primeras 10 filas no vacías
  // (contempla planillas de IOSCOR / PAMI que incluyen filas de título o encabezado institucional arriba)
  let headerRowIdx = -1;
  let bestMatches: (ColKey | null)[] = [];
  let bestRecognizedCount = 0;

  const scanLimit = Math.min(nonEmptyRows.length, 10);
  for (let i = 0; i < scanLimit; i++) {
    const rowNorm = nonEmptyRows[i].cells.map(normHeader);
    const matches = rowNorm.map(matchHeaderToCol);
    const recognizedCount = matches.filter(Boolean).length;
    if (recognizedCount >= 2 && recognizedCount > bestRecognizedCount) {
      bestRecognizedCount = recognizedCount;
      bestMatches = matches;
      headerRowIdx = i;
    }
  }

  const hasHeader = headerRowIdx >= 0;

  const colMap: Partial<Record<ColKey, number>> = {};
  if (hasHeader) {
    bestMatches.forEach((colKey, idx) => {
      if (colKey && colMap[colKey] === undefined) {
        colMap[colKey] = idx;
      }
    });
  } else {
    colMap.identifier = 0;
    colMap.totalFacturado = 1;
    colMap.debitos = 2;
    colMap.creditos = 3;
    colMap.ajustesOs = 4;
    colMap.fcHospital = 5;
    colMap.periodo = 6;
  }

  const dataRows = hasHeader ? nonEmptyRows.slice(headerRowIdx + 1) : nonEmptyRows;
  const rows: ParsedHospitalImportRow[] = [];

  for (const entry of dataRows) {
    const getCell = (key: ColKey) => {
      const idx = colMap[key];
      return idx !== undefined ? entry.cells[idx] : undefined;
    };

    const rawId = String(getCell("identifier") ?? "").trim();
    const cleanDigits = cleanCuit(rawId);

    // Ignorar filas de totales típicas copiadas al final desde Excel ("TOTAL", "SUBTOTAL")
    if (/^(total|subtotal|suma)/i.test(rawId)) {
      continue;
    }

    const normalizedCuit = cleanDigits.length === 11 ? cleanDigits : "";
    const parsedCodigoImedic =
      !normalizedCuit && /^\d{1,6}$/.test(cleanDigits) ? parseInt(cleanDigits, 10) : null;

    const totalFact = parseLocaleAmount(getCell("totalFacturado"), false);
    const creditos = parseLocaleAmount(getCell("creditos"), false);
    const debitos = parseLocaleAmount(getCell("debitos"), false);
    const ajustesOs = parseLocaleAmount(getCell("ajustesOs"), true);
    const pendientesCobro = parseLocaleAmount(getCell("pendientesCobro"), false);
    const pagosParciales = parseLocaleAmount(getCell("pagosParciales"), false);
    const ajusteRecupero = parseLocaleAmount(getCell("ajusteRecupero"), false);

    const rawGa = getCell("gaPercent");
    let gaPercent: number | null = null;
    if (rawGa !== undefined && String(rawGa).trim() !== "") {
      const parsedGa = parseLocaleAmount(rawGa, false);
      if (parsedGa !== null && parsedGa >= 0 && parsedGa <= 100) {
        gaPercent = parsedGa;
      }
    }

    const periodo = normalizePeriodValue(getCell("periodo"), defaultPeriodo, getCell("anio"));
    const fcHospital = String(getCell("fcHospital") ?? "").trim();

    let parseError: string | undefined;
    if (!rawId) {
      parseError = "Falta CUIT o Código iMedic del establecimiento.";
    } else if (!normalizedCuit && parsedCodigoImedic === null) {
      parseError = `Identificador "${rawId}" inválido (ingrese CUIT de 11 dígitos o Código iMedic numérico).`;
    } else if (totalFact === null || totalFact <= 0) {
      parseError = "El importe Facturado debe ser un número mayor a 0.";
    } else if (
      creditos === null ||
      debitos === null ||
      ajustesOs === null ||
      pendientesCobro === null ||
      pagosParciales === null ||
      ajusteRecupero === null
    ) {
      parseError = "Uno de los importes numéricos (débitos/créditos/ajustes) tiene formato inválido.";
    }

    rows.push({
      rowNumber: entry.rowNumber,
      rawIdentifier: rawId,
      normalizedCuit,
      parsedCodigoImedic,
      periodo,
      fcHospital,
      totalFacturado: totalFact ?? 0,
      creditos: creditos ?? 0,
      debitos: debitos ?? 0,
      ajustesOs: ajustesOs ?? 0,
      pendientesCobro: pendientesCobro ?? 0,
      pagosParcialesAnteriores: pagosParciales ?? 0,
      gaPercent,
      ajusteRecupero: ajusteRecupero ?? 0,
      parseError,
    });
  }

  return {
    rows,
    hasHeader,
    detectedColumns: Object.keys(colMap),
    skippedBlankRows,
  };
}

/**
 * Descarga una plantilla Excel (.xlsx) oficial para importar renglones de hospitales (PAMI / IOSCOR / Global).
 */
export function downloadHospitalDetailsTemplate(defaultPeriodo: string, circuitLabel = "Liquidacion") {
  const wb = XLSX.utils.book_new();

  const sampleData = [
    {
      "CUIT o Código iMedic": "33-62757551-9",
      "Total Facturado": 1500000.0,
      "Débitos": 25000.0,
      "Créditos": 0,
      "Ajustes O.S.": 0,
      "Pend. Cobro": 0,
      "Pagos Parc. Ant.": 0,
      "GA %": 6,
      "Adelantos": 0,
      "Comprobante / Ref": "CAPITA-01",
      "Período": defaultPeriodo || "06/2026",
    },
    {
      "CUIT o Código iMedic": "30-68795591-5",
      "Total Facturado": 845200.5,
      "Débitos": 0,
      "Créditos": 0,
      "Ajustes O.S.": -15000.0,
      "Pend. Cobro": 0,
      "Pagos Parc. Ant.": 0,
      "GA %": 6,
      "Adelantos": 0,
      "Comprobante / Ref": "CAPITA-02",
      "Período": defaultPeriodo || "06/2026",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  ws["!cols"] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 20 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Hospitales");

  const instructions = [
    ["INSTRUCCIONES DE CARGA MASIVA DE HOSPITALES (UEP MSP)"],
    [""],
    ["1. Complete la hoja 'Hospitales' con un renglón por establecimiento sanitario."],
    ["2. La columna 'CUIT o Código iMedic' valida estrictamente contra la tabla PROVEEDORES del ERP (aceptando CUIT de 11 dígitos con o sin guiones, o IDPROVEEDOR numérico)."],
    ["3. Columnas obligatorias: 'CUIT o Código iMedic' y 'Total Facturado'."],
    ["4. El resto de columnas son opcionales (si se dejan vacías se asume 0, y GA % toma 6% por defecto)."],
    ["5. 'Ajustes O.S.' admite valores negativos (ej. descuentos de cápita / anticipos PAMI) o positivos."],
    ["6. También puede copiar directamente sus columnas desde Excel y pegarlas en el importador sin subir archivo."],
  ];
  const wsInfo = XLSX.utils.aoa_to_sheet(instructions);
  wsInfo["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, "Instrucciones");

  const safeLabel = circuitLabel.replace(/[^a-zA-Z0-9_-]/g, "_");
  XLSX.writeFile(wb, `Plantilla_Hospitales_${safeLabel}.xlsx`);
}
