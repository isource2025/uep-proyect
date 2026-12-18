"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isUserAdmin, isUserHospital, isUserUepOperator } from "@/lib/constants";
import { cleanCuit } from "@/lib/hospital-mapping";
import {
  resolveHospitalRecipientsByCuits,
  resolveUserEmpresaId,
} from "@/lib/hospital-resolver";
import { formatLiquidationCode } from "@/lib/liquidation-number";
import { sendHospitalRectificationResolutionEmail } from "@/lib/email";
import type { LiquidationRectificationRequestItem } from "@/lib/notification-types";

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function serializeRequest(r: any): LiquidationRectificationRequestItem {
  const estadoRaw = String(r.estado || "PENDIENTE").toUpperCase();
  const estado: "PENDIENTE" | "APROBADA" | "RECHAZADA" | "EMITIDA_UEP" =
    estadoRaw === "APROBADA" ||
    estadoRaw === "RECHAZADA" ||
    estadoRaw === "EMITIDA_UEP"
      ? estadoRaw
      : "PENDIENTE";
  return {
    id: r.id,
    liquidationId: r.liquidationId,
    hospitalCuit: r.hospitalCuit,
    hospitalNombre: r.hospitalNombre,
    motivo: r.motivo,
    estado,
    solicitadoPorId: r.solicitadoPorId ?? null,
    solicitadoPorNombre: r.solicitadoPorNombre ?? null,
    solicitadoAt:
      r.solicitadoAt instanceof Date ? r.solicitadoAt.toISOString() : String(r.solicitadoAt),
    resueltoPorId: r.resueltoPorId ?? null,
    resueltoPorNombre: r.resueltoPorNombre ?? null,
    resueltoAt: r.resueltoAt
      ? r.resueltoAt instanceof Date
        ? r.resueltoAt.toISOString()
        : String(r.resueltoAt)
      : null,
    observacionAdmin: r.observacionAdmin ?? null,
  };
}

/**
 * Obtiene las solicitudes de rectificación de una liquidación.
 * - Hospital: solo las de su CUIT (fail-closed).
 * - Operadores UEP (Admin / Auditor / Liquidador): todas las de esa liquidación.
 */
export async function fetchLiquidationRectificationsAction(
  liquidationId: number
): Promise<{
  requests?: LiquidationRectificationRequestItem[];
  error?: string;
}> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return { error: "No autorizado." };

    const user = session.user as any;
    const parsedUserId = parseInt(String(user.id), 10);
    const isAdmin = isUserAdmin(user?.role);
    const resolvedEmpresaId = await resolveUserEmpresaId({
      id: !isNaN(parsedUserId) ? parsedUserId : 0,
      hospitalId: user.hospitalId,
      cuit: user.cuit,
    });
    const isHospitalUser =
      !isAdmin && isUserHospital(user?.role, resolvedEmpresaId ?? user?.hospitalId);

    if (isHospitalUser) {
      if (!resolvedEmpresaId) return { requests: [] };
      const empresa = await prisma.empresa.findUnique({
        where: { id: resolvedEmpresaId },
        select: { cuit: true },
      });
      const hospitalCuit = cleanCuit(empresa?.cuit);
      if (!hospitalCuit) return { requests: [] };

      const rows = await prisma.liquidacionRectificacion.findMany({
        where: {
          liquidationId,
          hospitalCuit,
        },
        orderBy: { solicitadoAt: "desc" },
      });
      return { requests: rows.map(serializeRequest) };
    }

    if (!isUserUepOperator(user?.role)) {
      return { error: "Sin permisos para consultar solicitudes de rectificación." };
    }

    const rows = await prisma.liquidacionRectificacion.findMany({
      where: { liquidationId },
      orderBy: { solicitadoAt: "desc" },
    });
    return { requests: rows.map(serializeRequest) };
  } catch (e: any) {
    console.error("Error fetching liquidation rectifications:", e);
    return { error: e?.message || "No se pudieron consultar las solicitudes de rectificación." };
  }
}

/**
 * Permite a un establecimiento sanitario (Hospital) solicitar autorización a los Administradores
 * para rectificar su distribución ya finalizada.
 */
export async function requestHospitalRectificationAction(
  liquidationId: number,
  motivo: string
): Promise<{
  success?: boolean;
  request?: LiquidationRectificationRequestItem;
  error?: string;
}> {
  try {
    const cleanMotivo = (motivo || "").trim();
    if (cleanMotivo.length < 5) {
      return {
        error: "Debe indicar el motivo de la solicitud de rectificación (al menos 5 caracteres).",
      };
    }

    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return { error: "No autorizado." };

    const user = session.user as any;
    const parsedUserId = parseInt(String(user.id), 10);
    const userId = !isNaN(parsedUserId) ? parsedUserId : null;
    const userName = String(user.name || user.email || "Usuario Hospital").trim().slice(0, 120);

    const isAdmin = isUserAdmin(user?.role);
    const resolvedEmpresaId = await resolveUserEmpresaId({
      id: userId ?? 0,
      hospitalId: user.hospitalId,
      cuit: user.cuit,
    });
    const isHospitalUser =
      !isAdmin && isUserHospital(user?.role, resolvedEmpresaId ?? user?.hospitalId);

    if (!isHospitalUser || !resolvedEmpresaId) {
      return {
        error: "Solo un establecimiento sanitario autenticado puede solicitar rectificación de su distribución.",
      };
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id: resolvedEmpresaId },
      select: { id: true, descripcion: true, cuit: true },
    });
    const hospitalCuit = cleanCuit(empresa?.cuit);
    if (!hospitalCuit) {
      return {
        error: "Su establecimiento no posee un CUIT válido configurado en EMPRESAS.",
      };
    }
    const hospitalNombre = (empresa?.descripcion || "Establecimiento Sanitario")
      .trim()
      .slice(0, 150);

    const liq = await prisma.liquidacion.findUnique({
      where: { id: liquidationId },
      include: {
        rc: {
          include: {
            cliente: { select: { nombre: true } },
          },
        },
        details: {
          include: {
            hospital: { select: { cuit: true, nombre: true } },
          },
        },
      },
    });

    if (!liq) return { error: "Liquidación no encontrada." };
    if (liq.status === "CERRADA" || liq.status === "CERRADO") {
      return {
        error: "Esta liquidación ya se encuentra CERRADA/CONSOLIDADA y no admite solicitudes de rectificación.",
      };
    }

    const myDetails = liq.details.filter(
      (d) => cleanCuit(d.cuit || d.hospital?.cuit) === hospitalCuit
    );
    if (myDetails.length === 0) {
      return { error: "Su establecimiento no posee comprobantes vinculados en esta liquidación." };
    }

    const isFinalized = myDetails.every((d) => Boolean(d.distribucionFinalizadaAt));
    if (!isFinalized) {
      return {
        error: "Su distribución todavía está abierta para edición; no necesita solicitar rectificación.",
      };
    }

    const existingPending = await prisma.liquidacionRectificacion.findFirst({
      where: {
        liquidationId,
        hospitalCuit,
        estado: "PENDIENTE",
      },
      select: { id: true },
    });
    if (existingPending) {
      return {
        error: "Ya existe una solicitud de rectificación pendiente de autorización para su establecimiento.",
      };
    }

    const liqCode = formatLiquidationCode({
      id: liq.id,
      rc: liq.rc,
      periodAnio: liq.periodAnio,
    });
    const obraSocial = (liq.rc?.cliente?.nombre || "Obra Social").trim();
    const truncatedMotivo = cleanMotivo.slice(0, 500);
    const notifMsg = `${liqCode} · ${hospitalNombre} (${obraSocial}) — Motivo: ${truncatedMotivo}`.slice(
      0,
      500
    );

    const created = await prisma.$transaction(async (tx) => {
      const reqRow = await tx.liquidacionRectificacion.create({
        data: {
          liquidationId,
          hospitalCuit,
          hospitalNombre,
          motivo: truncatedMotivo,
          estado: "PENDIENTE",
          solicitadoPorId: userId,
          solicitadoPorNombre: userName,
        },
      });

      await tx.notificacion.create({
        data: {
          liquidationId,
          tipo: "SOLICITUD_RECTIFICACION",
          audiencia: "ADMIN",
          targetCuit: hospitalCuit,
          titulo: "Solicitud de rectificación de hospital",
          mensaje: notifMsg,
          href: `/dashboard/liquidations/${liquidationId}`,
          emisorId: userId,
          emisorNombre: `${userName} (${hospitalNombre})`.slice(0, 120),
          emailEnviado: false,
        },
      });

      return reqRow;
    });

    revalidatePath(`/dashboard/liquidations/${liquidationId}`);
    revalidatePath("/dashboard/liquidations");
    revalidatePath("/dashboard/hospital-portal");

    return {
      success: true,
      request: serializeRequest(created),
    };
  } catch (e: any) {
    console.error("Error requesting hospital rectification:", e);
    return { error: e?.message || "No se pudo registrar la solicitud de rectificación." };
  }
}

/**
 * Permite a un Administrador General autorizar o rechazar una solicitud de rectificación
 * enviada por un hospital.
 * - Si APRUEBA: reabre únicamente los renglones de `LiquidacionDetalle` de ese hospital (por CUIT),
 *   vuelve la liquidación a `EN PROCESO` si estaba `DISTRIBUIDA`, crea notificación in-app y envía correo SMTP.
 * - Si RECHAZA: mantiene el estado `DISTRIBUIDO` del hospital, crea notificación in-app y envía correo SMTP.
 */
export async function resolveHospitalRectificationAction(
  requestId: string,
  decision: "APROBADA" | "RECHAZADA",
  observacionAdmin?: string
): Promise<{
  success?: boolean;
  request?: LiquidationRectificationRequestItem;
  newStatus?: string;
  emailSent?: boolean;
  emailWarning?: string;
  error?: string;
}> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return { error: "No autorizado." };

    const user = session.user as any;
    if (!isUserAdmin(user?.role)) {
      return {
        error: "Acceso denegado: solo un Administrador General puede autorizar o rechazar rectificaciones.",
      };
    }

    const parsedUserId = parseInt(String(user.id), 10);
    const adminId = !isNaN(parsedUserId) ? parsedUserId : null;
    const adminName = String(user.name || user.email || "Administrador UEP").trim().slice(0, 120);
    const cleanObs = (observacionAdmin || "").trim().slice(0, 500) || null;

    const existingReq = await prisma.liquidacionRectificacion.findUnique({
      where: { id: requestId },
      include: {
        liquidation: {
          include: {
            rc: {
              include: {
                cliente: { select: { nombre: true } },
              },
            },
          },
        },
      },
    });

    if (!existingReq) {
      return { error: "Solicitud de rectificación no encontrada." };
    }
    if (existingReq.estado !== "PENDIENTE") {
      return {
        error: `Esta solicitud ya fue resuelta previamente (${existingReq.estado}).`,
      };
    }

    const liq = existingReq.liquidation;
    if (!liq) return { error: "Liquidación asociada no encontrada." };
    if (liq.status === "CERRADA" || liq.status === "CERRADO") {
      return {
        error: "No se puede autorizar ni modificar una liquidación que ya se encuentra CERRADA/CONSOLIDADA.",
      };
    }

    const targetCuit = cleanCuit(existingReq.hospitalCuit);
    const approved = decision === "APROBADA";
    const liqCode = formatLiquidationCode({
      id: liq.id,
      rc: liq.rc,
      periodAnio: liq.periodAnio,
    });
    const obraSocial = (liq.rc?.cliente?.nombre || "Obra Social").trim();
    const periodLabel =
      liq.mesCarga?.trim() ||
      `${MONTH_NAMES[liq.periodMes - 1] || liq.periodMes} ${liq.periodAnio}`;

    const notifTitle = approved
      ? "Rectificación autorizada"
      : "Solicitud de rectificación rechazada";
    const notifMeta = approved
      ? cleanObs
        ? `Ya podés editar Honorarios y Sobreasignaciones y volver a finalizar · Obs.: ${cleanObs}`
        : "Ya podés editar Honorarios y Sobreasignaciones y volver a finalizar"
      : cleanObs
      ? `Rechazada por Administración · Motivo: ${cleanObs}`
      : "Rechazada por Administración. La distribución permanece finalizada.";
    const notifMessage = `${liqCode} · ${obraSocial} (${periodLabel}) — ${notifMeta}`.slice(0, 500);

    const txResult = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.liquidacionRectificacion.update({
        where: { id: requestId },
        data: {
          estado: decision,
          resueltoPorId: adminId,
          resueltoPorNombre: adminName,
          resueltoAt: new Date(),
          observacionAdmin: cleanObs,
        },
      });

      let nextLiqStatus = liq.status;

      if (approved && targetCuit) {
        const allDetails = await tx.liquidacionDetalle.findMany({
          where: { liquidationId: liq.id },
          select: {
            id: true,
            cuit: true,
            hospital: { select: { cuit: true } },
          },
        });
        const hospitalDetailIds = allDetails
          .filter((d) => cleanCuit(d.cuit || d.hospital?.cuit) === targetCuit)
          .map((d) => d.id);

        if (hospitalDetailIds.length > 0) {
          await tx.liquidacionDetalle.updateMany({
            where: { id: { in: hospitalDetailIds } },
            data: {
              distribucionFinalizadaAt: null,
              distribucionFinalizadaPorId: null,
            },
          });
        }

        if (liq.status === "DISTRIBUIDA" || liq.status === "DISTRIBUIDO") {
          nextLiqStatus = "EN PROCESO";
          await tx.liquidacion.update({
            where: { id: liq.id },
            data: { status: nextLiqStatus },
          });
        }
      }

      const notif = await tx.notificacion.create({
        data: {
          liquidationId: liq.id,
          tipo: approved ? "RECTIFICACION_AUTORIZADA" : "RECTIFICACION_RECHAZADA",
          audiencia: "HOSPITAL",
          targetCuit: targetCuit || null,
          titulo: notifTitle,
          mensaje: notifMessage,
          href: `/dashboard/liquidations/${liq.id}`,
          emisorId: adminId,
          emisorNombre: adminName,
          emailEnviado: false,
        },
        select: { id: true },
      });

      return { updatedReq, nextLiqStatus, notifId: notif.id };
    });

    // Envío de correo electrónico SMTP al hospital (fuera de la transacción SQL)
    let emailSent = false;
    let emailWarning: string | undefined;

    if (targetCuit) {
      try {
        const recipients = await resolveHospitalRecipientsByCuits([targetCuit]);
        const emails = Array.from(
          new Set(recipients.map((r) => r.email.trim()).filter(Boolean))
        );

        if (emails.length > 0) {
          const headersList = await headers();
          const host = headersList.get("x-forwarded-host") || headersList.get("host");
          const proto = headersList.get("x-forwarded-proto") || "https";
          const portalBaseUrl = host ? `${proto}://${host}` : undefined;

          const emailRes = await sendHospitalRectificationResolutionEmail({
            to: emails,
            liquidationId: liq.id,
            liquidationCode: liqCode,
            obraSocial,
            periodLabel,
            hospitalName: existingReq.hospitalNombre,
            approved,
            motivoSolicitado: existingReq.motivo,
            observacionAdmin: cleanObs,
            resueltoPorNombre: adminName,
            portalBaseUrl,
          });

          emailSent = emailRes.success;
          await prisma.notificacion.update({
            where: { id: txResult.notifId },
            data: {
              emailEnviado: emailRes.success,
              emailDestinatarios: JSON.stringify(emails),
              emailError: emailRes.success ? null : (emailRes.error || "Error SMTP").slice(0, 500),
            },
          });

          if (!emailRes.success) {
            emailWarning = `La resolución se guardó y notificó en el portal, pero falló el envío de correo: ${emailRes.error || "Error SMTP"}.`;
          }
        } else {
          emailWarning =
            "La resolución se guardó y notificó en el portal, pero el establecimiento no tiene correos corporativos registrados para envío de email.";
          await prisma.notificacion.update({
            where: { id: txResult.notifId },
            data: {
              emailEnviado: false,
              emailError: "Sin casillas de correo registradas para este CUIT.",
            },
          });
        }
      } catch (mailErr: any) {
        console.error("Error dispatching rectification resolution email:", mailErr);
        emailWarning =
          "La resolución se guardó y notificó en el portal, pero ocurrió un error al enviar el correo electrónico.";
      }
    }

    revalidatePath(`/dashboard/liquidations/${liq.id}`);
    revalidatePath("/dashboard/liquidations");
    revalidatePath("/dashboard/hospital-portal");
    revalidatePath("/dashboard/consolidation");

    return {
      success: true,
      request: serializeRequest(txResult.updatedReq),
      newStatus: txResult.nextLiqStatus,
      emailSent,
      emailWarning,
    };
  } catch (e: any) {
    console.error("Error resolving hospital rectification:", e);
    return { error: e?.message || "No se pudo resolver la solicitud de rectificación." };
  }
}
