"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatLiquidationCode } from "@/lib/liquidation-number";
import { SearchBar } from "@/components/search-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Receipt,
  Eye,
  CheckCircle2,
  RefreshCw,
  FileText,
  FileDown,
  FileSpreadsheet,
  User,
  UserCheck,
  UserMinus,
  Lock,
  MessageSquare,
  Building2,
  MoreVertical,
  Bell,
  Mail,
  Phone,
} from "lucide-react";
import { getLiquidationStatusConfig, getLiquidationStatusBadge } from "@/lib/constants";
import { downloadLiquidationExcel } from "@/lib/export-liquidation-excel";
import { cleanCuit } from "@/lib/hospital-mapping";
import { NormaLegalModal } from "@/components/norma-legal-modal";
import { NotificationAuditModal } from "@/components/notification-audit-modal";
import { updateLiquidationNormaLegal } from "@/app/dashboard/liquidations/actions";

export interface LiquidationsTableProps {
  liquidations: any[];
  isHospitalUser?: boolean;
  isAdmin?: boolean;
  isReadOnlyAuditor?: boolean;
  currentUserName?: string;
  hospitalId?: number;
  hospitalName?: string;
  hospitalCuit?: string;
  agents?: any[];
  onAddAttachment?: (formData: FormData) => Promise<void>;
  onNotifyHospital?: (id: number) => Promise<void>;
  notifyingIds?: number[];
  onSyncFromErp?: (id: number) => Promise<void>;
  syncingIds?: number[];
  onAssignToSelf?: (id: number) => Promise<void>;
  onUnassignFromSelf?: (id: number) => Promise<void>;
  assigningIds?: number[];
  isLoading?: boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSearchSubmit?: (e: React.FormEvent) => void;
  title?: string;
  description?: string;
  highlightedId?: number | null;
  pagination?: {
    currentPage: number;
    totalPages: number;
    totalItems: number;
    itemsPerPage: number;
    onPageChange: (page: number) => void;
    onItemsPerPageChange?: (items: number) => void;
  };
}

export function LiquidationsTable({
  liquidations,
  isHospitalUser = false,
  isAdmin = false,
  isReadOnlyAuditor = false,
  currentUserName = "",
  hospitalId,
  hospitalName,
  hospitalCuit,
  agents = [],
  onAddAttachment,
  onNotifyHospital,
  notifyingIds = [],
  onSyncFromErp,
  syncingIds = [],
  onAssignToSelf,
  onUnassignFromSelf,
  assigningIds = [],
  isLoading = false,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  title,
  description,
  highlightedId,
  pagination,
}: LiquidationsTableProps) {
  const router = useRouter();
  const [internalSearchQuery, setInternalSearchQuery] = useState("");
  const [enteringDetailsId, setEnteringDetailsId] = useState<number | null>(null);
  const [selectedObs, setSelectedObs] = useState<{
    id: number;
    title: string;
    clientName: string;
    createdByName?: string;
    text: string;
  } | null>(null);
  const [selectedHospitalProgress, setSelectedHospitalProgress] = useState<{
    id: number;
    title: string;
    clientName: string;
    completed: number;
    total: number;
    list: any[];
    pending: any[];
  } | null>(null);
  const [downloadingReportId, setDownloadingReportId] = useState<number | null>(null);
  const [normaLegalTargetLiq, setNormaLegalTargetLiq] = useState<any | null>(null);
  const [auditTargetLiq, setAuditTargetLiq] = useState<{
    id: number;
    code: string;
    clientName?: string;
  } | null>(null);

  // Descarga reporte en modo PENDIENTE (siempre disponible para cualquier liquidación)
  const handleDownloadPendingExcel = async (liq: any) => {
    try {
      setDownloadingReportId(liq.id);
      await downloadLiquidationExcel(liq.id, liq, undefined, "PENDIENTE");
    } catch (err) {
      console.error("Error al descargar reporte pendiente:", err);
    } finally {
      setDownloadingReportId(null);
    }
  };

  // Descarga reporte en modo DISTRIBUIDA
  const handleDownloadDistributedExcel = async (liq: any, overrideNormaLegal?: string) => {
    try {
      setDownloadingReportId(liq.id);
      await downloadLiquidationExcel(liq.id, liq, overrideNormaLegal, "DISTRIBUIDA");
    } catch (err) {
      console.error("Error al descargar reporte distribuido:", err);
    } finally {
      setDownloadingReportId(null);
    }
  };

  const handleTriggerDistributedDownload = (liq: any) => {
    if (!isHospitalUser && !isReadOnlyAuditor) {
      setNormaLegalTargetLiq(liq);
    } else {
      handleDownloadDistributedExcel(liq);
    }
  };

  const handleConfirmNormaLegal = async (normaLegal: string) => {
    if (!normaLegalTargetLiq) return;
    const target = normaLegalTargetLiq;
    try {
      setDownloadingReportId(target.id);
      await updateLiquidationNormaLegal(target.id, normaLegal);
      target.normaLegal = normaLegal;
      await handleDownloadDistributedExcel(target, normaLegal);
    } catch (err) {
      console.error("Error al guardar norma legal y descargar reporte:", err);
    } finally {
      setDownloadingReportId(null);
      setNormaLegalTargetLiq(null);
    }
  };

  const activeSearchQuery = searchQuery !== undefined ? searchQuery : internalSearchQuery;
  const handleSearchChange = onSearchChange || setInternalSearchQuery;

  const formatCurrency = (val: any) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(num);
  };

  const getMonthName = (monthNum: number) => {
    const months = [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ];
    return months[monthNum - 1] || `Mes ${monthNum}`;
  };

  // If external pagination is NOT provided, filter client-side if needed
  const displayList = pagination
    ? liquidations
    : liquidations.filter((liq) => {
        if (!activeSearchQuery.trim()) return true;
        const q = activeSearchQuery.toLowerCase().trim();
        const cleanDigits = q.replace(/\D/g, "");
        const liqNum = `liq-${String(liq.id).padStart(4, "0")}`.toLowerCase();
        const idStr = String(liq.id);
        const mesCarga = (liq.mesCarga || "").toLowerCase();
        const periodName = (liq.period ? `${getMonthName(liq.period.mes)} ${liq.period.anio}` : "").toLowerCase();
        const rcNum = `${liq.rc?.puntoVenta || ""}-${liq.rc?.numero || ""}`.toLowerCase();
        const clienteName = (liq.rc?.cliente?.nombre || "").toLowerCase();
        const status = (liq.status || "").toLowerCase();
        const createdByName = (!isHospitalUser && liq.createdByName ? liq.createdByName : "").toLowerCase();
        const observaciones = (!isHospitalUser && liq.observaciones ? liq.observaciones : "").toLowerCase();
        const expediente = (liq.expediente || "").toLowerCase();

        // Check FC-Ventas asociadas
        const fcMatches = (liq.rc?.appliedAsRc || []).some((app: any) => {
          const fc = app.fc;
          if (!fc) return false;
          const fcPto = String(fc.puntoVenta || "");
          const fcPtoPad = fcPto.padStart(4, "0");
          const fcNro = String(fc.numero || "");
          const fcNroPad = fcNro.padStart(8, "0");
          const fcFull = `fc-${fcPtoPad}-${fcNroPad}`.toLowerCase();
          const fcShort = `fc-${fcPto}-${fcNro}`.toLowerCase();
          const fcDash = `${fcPtoPad}-${fcNroPad}`.toLowerCase();
          const fcDashShort = `${fcPto}-${fcNro}`.toLowerCase();

          return (
            fcNro.includes(q) ||
            fcNroPad.includes(q) ||
            (cleanDigits && (fcNro === cleanDigits || Number(fcNro) === Number(cleanDigits))) ||
            fcFull.includes(q) ||
            fcShort.includes(q) ||
            fcDash.includes(q) ||
            fcDashShort.includes(q) ||
            String(fc.id).includes(q)
          );
        });

        // Check details (FC Hospital, prestador, etc.)
        const detailMatches = (liq.details || []).some((d: any) => {
          const fcHosp = (d.fcHospital || "").toLowerCase();
          const prest = (d.prestadorNombre || "").toLowerCase();
          const cuit = (d.cuit || "").toLowerCase();
          return fcHosp.includes(q) || prest.includes(q) || cuit.includes(q);
        });

        return (
          liqNum.includes(q) ||
          idStr.includes(q) ||
          mesCarga.includes(q) ||
          periodName.includes(q) ||
          rcNum.includes(q) ||
          clienteName.includes(q) ||
          status.includes(q) ||
          expediente.includes(q) ||
          (!isHospitalUser && createdByName.includes(q)) ||
          (!isHospitalUser && observaciones.includes(q)) ||
          fcMatches ||
          detailMatches
        );
      });

  const defaultTitle = isHospitalUser
    ? "Liquidaciones de Obras Sociales"
    : "Historial de Liquidaciones Generadas";
  const defaultDescription = isHospitalUser
    ? "Seleccione una liquidación consolidada para cargar la distribución y los adjuntos."
    : "Consulte la planilla interactiva de liquidación por cada recibo UEP y modifique débitos, créditos o adjunte los comprobantes escaneados.";

  return (
    <Card id="liquidations-table-card" className="border-border bg-card text-card-foreground">
      <CardHeader className="p-5 pb-3 border-b border-border/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div>
          <CardTitle className="text-lg font-bold text-foreground">
            {title || defaultTitle}
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs mt-0.5">
            {description || defaultDescription}
          </CardDescription>
        </div>

        <SearchBar
          placeholder={
            isHospitalUser
              ? "Buscar por Obra Social, Liq. N°, FC, período o recibo..."
              : "Buscar por Obra Social, Liq. N°, Factura (FC) o Recibo..."
          }
          value={activeSearchQuery}
          onChange={handleSearchChange}
          onSubmit={onSearchSubmit}
          isLoading={isLoading}
          size="sm"
          className="w-full lg:w-[460px] xl:w-[520px] shrink-0"
        />
      </CardHeader>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table className="w-full">
            <TableHeader className="bg-muted/50 text-muted-foreground">
              <TableRow className="hover:bg-transparent border-border">
                <TableHead className="font-semibold text-xs py-3 w-[90px]">LIQ. N°</TableHead>
                {isHospitalUser ? (
                  <>
                    <TableHead className="font-semibold text-xs min-w-[200px]">Obra Social (Cliente)</TableHead>
                    <TableHead className="font-semibold text-xs w-[120px]">Período</TableHead>
                    <TableHead className="font-semibold text-xs w-[120px]">Recibo (RC)</TableHead>
                    <TableHead className="font-semibold text-xs text-right w-[130px]">Neto Inicial</TableHead>
                    <TableHead className="font-semibold text-xs text-right w-[130px]">Neto Final</TableHead>
                    <TableHead className="font-semibold text-xs text-right w-[130px]">Distribuido</TableHead>
                  </>
                ) : (
                  <>
                    <TableHead className="font-semibold text-xs min-w-[200px]">Obra Social (Cliente)</TableHead>
                    <TableHead className="font-semibold text-xs w-[135px]">Facturas de Venta</TableHead>
                    <TableHead className="font-semibold text-xs w-[120px]">Recibo UEP</TableHead>
                    <TableHead className="font-semibold text-xs text-right w-[130px]">Neto Inicial</TableHead>
                    <TableHead className="font-semibold text-xs text-right w-[145px]">Neto a Distribuir</TableHead>
                  </>
                )}
                <TableHead className="font-semibold text-xs text-center w-[110px]">Estado</TableHead>
                <TableHead className="font-semibold text-xs text-right w-[95px]">Acciones</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody className={cn(isLoading && "opacity-50 pointer-events-none transition-opacity duration-200")}>
              {displayList.length === 0 ? (
                <TableRow className="border-border">
                  <TableCell
                    colSpan={isHospitalUser ? 9 : 8}
                    className="text-center text-muted-foreground text-sm py-12"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <Receipt className="h-8 w-8 text-muted-foreground" />
                      <p>
                        {activeSearchQuery.trim()
                          ? "No se encontraron liquidaciones que coincidan con la búsqueda."
                          : "No se encontraron liquidaciones para mostrar."}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                displayList.map((liq) => {
                  // If hospital mode, calculate hospital-scoped amounts
                  let totalFacturado = Number(liq.totalFacturado || 0);
                  let netoFinal = Number(liq.netoAPagar || 0);
                  let totalDistributed = 0;

                  if (isHospitalUser && liq.details) {
                    // Cruce EXCLUSIVO por CUIT normalizado (sin fallback por ID ni por nombre)
                    const cleanHospCuit = hospitalCuit ? cleanCuit(hospitalCuit) : "";
                    const currentDetails = liq.details.filter((d: any) => {
                      const dCuit = cleanCuit(d.cuit || d.hospital?.cuit || d.compra?.hospital?.cuit);
                      return Boolean(cleanHospCuit && dCuit && dCuit === cleanHospCuit);
                    });

                    totalFacturado = currentDetails.reduce((sum: number, d: any) => sum + Number(d.totalFacturado || 0), 0);
                    netoFinal = currentDetails.reduce((sum: number, d: any) => sum + Number(d.netoAPagar || 0), 0);

                    if (liq.personalDistributions && liq.personalDistributions.length > 0) {
                      totalDistributed = liq.personalDistributions.reduce(
                        (sum: number, p: any) =>
                          sum + Number(p.honorarios || 0) + Number(p.sobreasignacion || 0),
                        0
                      );
                    } else if (liq.distributions) {
                      totalDistributed = liq.distributions.reduce(
                        (sum: number, d: any) =>
                          sum + Number(d.honorarios || 0) + Number(d.sobreasignaciones || 0) + Number(d.gastos || 0),
                        0
                      );
                    }
                  }

                  const isEnteringCurrent = enteringDetailsId === liq.id;
                  const isEnteringAny = enteringDetailsId !== null;
                  const isHighlighted = highlightedId === liq.id;

                  return (
                    <TableRow
                      key={liq.id}
                      id={`liquidation-row-${liq.id}`}
                      onClick={() => {
                        if (isEnteringAny) return;
                        setEnteringDetailsId(liq.id);
                        router.push(`/dashboard/liquidations/${liq.id}`);
                      }}
                      className={cn(
                        "border-border text-foreground transition-all duration-300",
                        isHighlighted &&
                          "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/40 ring-1 ring-emerald-500/30 shadow-[0_0_18px_rgba(16,185,129,0.22)] z-10 relative animate-highlight-row",
                        isEnteringCurrent
                          ? "bg-emerald-500/15 border-emerald-500/30 cursor-wait"
                          : isEnteringAny
                          ? "opacity-50 cursor-not-allowed pointer-events-none"
                          : !isHighlighted && "hover:bg-muted/50 cursor-pointer"
                      )}
                    >
                      <TableCell className="font-mono text-xs font-bold text-foreground py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isEnteringCurrent && (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-500 shrink-0" />
                          )}
                          <span>{formatLiquidationCode(liq)}</span>
                        </div>
                        {liq.expediente && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25 text-3xs font-mono font-medium">
                              Exp. {liq.expediente}
                            </span>
                          </div>
                        )}
                      </TableCell>

                      {isHospitalUser ? (
                        <>
                          <TableCell className="text-xs font-semibold whitespace-normal break-words py-3">
                            <div>{liq.rc?.cliente?.nombre || "Obra Social"}</div>
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {liq.mesCarga || (liq.period ? `${getMonthName(liq.period.mes)} ${liq.period.anio}` : "-")}
                          </TableCell>
                          <TableCell className="text-xs font-mono whitespace-nowrap">
                            {liq.rc?.puntoVenta}-{liq.rc?.numero}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums whitespace-nowrap">
                            {formatCurrency(totalFacturado)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(netoFinal)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums font-bold text-foreground whitespace-nowrap">
                            {formatCurrency(totalDistributed)}
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="text-xs font-semibold whitespace-normal break-words py-2.5">
                            <div>{liq.rc?.cliente?.nombre || "Obra Social"}</div>
                            {((liq.createdByName && liq.createdByName.trim() !== "") || (liq.observaciones && liq.observaciones.trim() !== "")) && (
                              <div className="flex items-center gap-2 mt-0.5">
                                {liq.createdByName && liq.createdByName.trim() !== "" && (
                                  <span className="text-3xs text-muted-foreground flex items-center gap-1 font-normal">
                                    <User className="h-3 w-3 text-emerald-500 shrink-0" />
                                    {liq.createdByName}
                                  </span>
                                )}
                                {liq.observaciones && liq.observaciones.trim() !== "" && (
                                  <HoverCard openDelay={150} closeDelay={100}>
                                    <HoverCardTrigger asChild>
                                      <button
                                        type="button"
                                        disabled={isEnteringAny}
                                        aria-label="Ver observaciones"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (isEnteringAny) return;
                                          setSelectedObs({
                                            id: liq.id,
                                            title: formatLiquidationCode(liq),
                                            clientName: liq.rc?.cliente?.nombre || "Obra Social",
                                            createdByName: liq.createdByName,
                                            text: liq.observaciones,
                                          });
                                        }}
                                        className={cn(
                                          "inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-[10px] font-bold transition-all",
                                          isEnteringAny ? "opacity-50 cursor-not-allowed pointer-events-none" : "cursor-pointer hover:bg-amber-500/20 active:scale-95"
                                        )}
                                      >
                                        <MessageSquare className="h-3 w-3" />
                                        Obs
                                      </button>
                                    </HoverCardTrigger>
                                    <HoverCardContent
                                      side="top"
                                      align="start"
                                      sideOffset={6}
                                      avoidCollisions={true}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-72 p-3 text-xs whitespace-normal text-left pointer-events-none"
                                    >
                                      <div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-1.5">
                                        <span className="font-bold text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                                          <MessageSquare className="h-3.5 w-3.5" />
                                          Observaciones
                                        </span>
                                        {liq.createdByName && (
                                          <span className="text-3xs text-muted-foreground">
                                            {liq.createdByName}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-2xs text-foreground whitespace-pre-wrap leading-relaxed font-normal">
                                        {liq.observaciones}
                                      </p>
                                    </HoverCardContent>
                                  </HoverCard>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-mono py-2.5">
                            {liq.rc?.appliedAsRc && liq.rc.appliedAsRc.length > 0 ? (
                              <div className="flex flex-wrap gap-1 items-center">
                                {liq.rc.appliedAsRc.map((app: any, idx: number) => {
                                  const fc = app.fc;
                                  if (!fc) return null;
                                  const pto = String(fc.puntoVenta || "1").padStart(4, "0");
                                  const nro = String(fc.numero || "").padStart(8, "0");
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-3xs font-semibold whitespace-nowrap font-mono"
                                      title={`FC-${pto}-${nro}`}
                                    >
                                      FC-{pto}-{nro}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="text-muted-foreground text-xs font-mono">-</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-mono whitespace-nowrap">
                            {liq.rc?.puntoVenta}-{liq.rc?.numero}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums whitespace-nowrap">
                            {formatCurrency(totalFacturado)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(netoFinal)}
                          </TableCell>
                        </>
                      )}

                      {/* Estado */}
                      <TableCell className="text-center whitespace-nowrap">
                        {(() => {
                          const isMyHospitalFinalized = Boolean(
                            isHospitalUser &&
                              (liq.details || []).length > 0 &&
                              (liq.details || []).every((d: any) => Boolean(d.distribucionFinalizadaAt))
                          );
                          const effectiveStatus =
                            isMyHospitalFinalized &&
                            liq.status !== "CERRADA" &&
                            liq.status !== "CERRADO"
                              ? "DISTRIBUIDA"
                              : liq.status;
                          return (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-2.5 py-0.5 text-3xs font-semibold border",
                                getLiquidationStatusBadge(effectiveStatus)
                              )}
                            >
                              {getLiquidationStatusConfig(effectiveStatus).label}
                            </span>
                          );
                        })()}
                      </TableCell>

                      {/* Acciones */}
                      <TableCell className="text-right whitespace-nowrap py-2.5" onClick={(e) => e.stopPropagation()}>
                        {(() => {
                          const isMyHospitalFinalized = Boolean(
                            isHospitalUser &&
                              (liq.details || []).length > 0 &&
                              (liq.details || []).every((d: any) => Boolean(d.distribucionFinalizadaAt))
                          );
                          const isDistributedOrClosed =
                            liq.status === "DISTRIBUIDA" ||
                            liq.status === "DISTRIBUIDO" ||
                            liq.status === "CERRADA" ||
                            liq.status === "CERRADO";

                          const canEdit = isHospitalUser
                            ? !isDistributedOrClosed && !isMyHospitalFinalized
                            : isAdmin
                            ? !isDistributedOrClosed
                            : liq.status === "PENDIENTE";

                          return (
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Hospital distribution progress button (QUEDA AFUERA) */}
                              {!isHospitalUser && (() => {
                                const details = liq.details || [];
                                const distributions = liq.distributions || [];
                                const personalDistributions = liq.personalDistributions || [];

                                const round2 = (num: any) => Math.round((Number(num) || 0) * 100) / 100;
                                const hospitalMap = new Map<string, {
                                  id?: number;
                                  name: string;
                                  email: string | null;
                                  telefono: string | null;
                                  netoAPagar: number;
                                  distributed: number;
                                  totalRows: number;
                                  finalizedRows: number;
                                }>();
                                const cuitToMapKey = new Map<string, string>();
                                const provIdToMapKey = new Map<number, string>();

                                for (const d of details) {
                                  const hid = d.hospitalId || d.compra?.hospitalId;
                                  const detCuit = cleanCuit(d.cuit || d.hospital?.cuit || d.compra?.hospital?.cuit);
                                  const name = d.prestadorNombre || d.hospital?.nombre || `Hospital #${hid || '?'}`;
                                  const key = detCuit ? `cuit-${detCuit}` : hid ? `id-${hid}` : `name-${name}`;
                                  
                                  const existing = hospitalMap.get(key) || {
                                    id: hid,
                                    name,
                                    email: null,
                                    telefono: null,
                                    netoAPagar: 0,
                                    distributed: 0,
                                    totalRows: 0,
                                    finalizedRows: 0,
                                  };
                                  if (!existing.email && d.hospitalEmail) {
                                    existing.email = d.hospitalEmail;
                                  }
                                  if (!existing.telefono && d.hospitalTelefono) {
                                    existing.telefono = d.hospitalTelefono;
                                  }
                                  existing.netoAPagar = round2(existing.netoAPagar + Number(d.netoAPagar || 0));
                                  existing.totalRows += 1;
                                  if (d.distribucionFinalizadaAt) {
                                    existing.finalizedRows += 1;
                                  }
                                  hospitalMap.set(key, existing);
                                  if (detCuit && !cuitToMapKey.has(detCuit)) cuitToMapKey.set(detCuit, key);
                                  if (hid && !provIdToMapKey.has(Number(hid))) provIdToMapKey.set(Number(hid), key);
                                }

                                // 1. Process personalDistributions (LiquidacionPersonal) matched strictly by CUIT first
                                for (const p of personalDistributions) {
                                  const amount = round2(Number(p.honorarios || 0) + Number(p.sobreasignacion || 0));
                                  if (amount <= 0) continue;

                                  const pCuit = cleanCuit(p.hospitalCuit);
                                  const matchedKey =
                                    (pCuit ? cuitToMapKey.get(pCuit) : undefined) ||
                                    (p.hospitalKey && hospitalMap.has(p.hospitalKey) ? p.hospitalKey : undefined) ||
                                    (p.hospitalId ? provIdToMapKey.get(Number(p.hospitalId)) : undefined);

                                  if (matchedKey && hospitalMap.has(matchedKey)) {
                                    const existing = hospitalMap.get(matchedKey)!;
                                    existing.distributed = round2(existing.distributed + amount);
                                  } else if (hospitalMap.size === 1) {
                                    const existing = Array.from(hospitalMap.values())[0];
                                    existing.distributed = round2(existing.distributed + amount);
                                  }
                                }

                                // 2. Process legacy distributions (Distribucion)
                                for (const dist of distributions) {
                                  const amount = round2(Number(dist.honorarios || 0) + Number(dist.sobreasignaciones || 0) + Number(dist.gastos || 0));
                                  if (amount <= 0) continue;
                                  const hid = dist.agent?.hospitalId;
                                  const matchedKey = hid ? provIdToMapKey.get(Number(hid)) : undefined;
                                  if (matchedKey && hospitalMap.has(matchedKey)) {
                                    const existing = hospitalMap.get(matchedKey)!;
                                    existing.distributed = round2(existing.distributed + amount);
                                  } else if (hospitalMap.size === 1) {
                                    const existing = Array.from(hospitalMap.values())[0];
                                    existing.distributed = round2(existing.distributed + amount);
                                  }
                                }

                                const list = Array.from(hospitalMap.values()).map((h) => {
                                  const netoRounded = round2(h.netoAPagar);
                                  const distRounded = round2(h.distributed);
                                  const isCompleted =
                                    (h.totalRows > 0 && h.finalizedRows >= h.totalRows) ||
                                    isDistributedOrClosed;
                                  const hasStarted = distRounded > 0;
                                  const remaining = Math.max(0, round2(netoRounded - distRounded));
                                  return {
                                    ...h,
                                    netoAPagar: netoRounded,
                                    distributed: distRounded,
                                    isCompleted,
                                    hasStarted,
                                    remaining,
                                  };
                                });

                                const total = list.length;
                                const completed = list.filter((h) => h.isCompleted).length;
                                const pending = list.filter((h) => !h.isCompleted);

                                if (total === 0) return null;

                                return (
                                  <HoverCard openDelay={150} closeDelay={100}>
                                    <HoverCardTrigger asChild>
                                      <button
                                        type="button"
                                        disabled={isEnteringAny}
                                        aria-label="Ver progreso de distribución por hospital"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (isEnteringAny) return;
                                          setSelectedHospitalProgress({
                                            id: liq.id,
                                            title: formatLiquidationCode(liq),
                                            clientName: liq.rc?.cliente?.nombre || "Obra Social",
                                            completed,
                                            total,
                                            list,
                                            pending,
                                          });
                                        }}
                                        className={cn(
                                          "inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-xs font-bold transition-all h-8",
                                          isEnteringAny
                                            ? "opacity-50 cursor-not-allowed pointer-events-none"
                                            : "cursor-pointer active:scale-95",
                                          completed === total
                                            ? "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/25 hover:bg-teal-500/20"
                                            : completed > 0
                                            ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25 hover:bg-purple-500/20"
                                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25 hover:bg-amber-500/20"
                                        )}
                                      >
                                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                                        <span>{completed}/{total}</span>
                                      </button>
                                    </HoverCardTrigger>

                                    <HoverCardContent
                                      side="top"
                                      align="end"
                                      sideOffset={6}
                                      avoidCollisions={true}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-80 p-3 text-xs whitespace-normal text-left pointer-events-none"
                                    >
                                      <div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-2">
                                        <span className="font-bold text-xs flex items-center gap-1.5 text-foreground">
                                          <Building2 className="h-3.5 w-3.5 text-purple-500 shrink-0" />
                                          Progreso ({completed}/{total})
                                        </span>
                                        <span className={`text-3xs font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                          completed === total ? "bg-teal-500/15 text-teal-600 dark:text-teal-400" : "bg-purple-500/15 text-purple-600 dark:text-purple-400"
                                        }`}>
                                          {completed === total ? "Completado" : `${pending.length} pendiente(s)`}
                                        </span>
                                      </div>

                                      {pending.length > 0 ? (
                                        <div className="space-y-1.5">
                                          <p className="text-3xs font-semibold text-muted-foreground uppercase tracking-wider">Hospitales que faltan:</p>
                                          <div className="max-h-40 overflow-y-auto space-y-1">
                                            {pending.map((h, i) => (
                                              <div key={i} className="flex items-center justify-between text-2xs p-1.5 rounded bg-muted/50 border border-border/40">
                                                <span className="font-medium text-foreground truncate max-w-[170px]" title={h.name}>
                                                  {h.name}
                                                </span>
                                                <span className={`text-3xs font-mono font-semibold shrink-0 ${
                                                  h.hasStarted ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"
                                                }`}>
                                                  {h.hasStarted ? "En carga" : "Sin iniciar"}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : (
                                        <p className="text-2xs text-teal-600 dark:text-teal-400 font-medium whitespace-normal break-words leading-relaxed">
                                          ✓ Todos los hospitales cargaron sus honorarios y sobreasignaciones.
                                        </p>
                                      )}
                                      <p className="text-3xs text-muted-foreground mt-2 border-t border-border/40 pt-1.5 text-center font-normal">
                                        Clic para ver el detalle completo
                                      </p>
                                    </HoverCardContent>
                                  </HoverCard>
                                );
                              })()}

                              {/* Dropdown Menu de Acciones */}
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={isEnteringAny || notifyingIds.includes(liq.id) || syncingIds.includes(liq.id) || assigningIds.includes(liq.id)}
                                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-muted border border-border/60 rounded-md cursor-pointer transition-colors"
                                    title="Opciones de liquidación"
                                  >
                                    {enteringDetailsId === liq.id ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                                    ) : notifyingIds.includes(liq.id) ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-500" />
                                    ) : syncingIds.includes(liq.id) ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                                    ) : assigningIds.includes(liq.id) ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-500" />
                                    ) : (
                                      <MoreVertical className="h-4 w-4" />
                                    )}
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56 bg-popover text-popover-foreground border-border shadow-md p-1">
                                  {/* Opción Ver / Editar */}
                                  <DropdownMenuItem
                                    onClick={() => {
                                      if (isEnteringAny) return;
                                      setEnteringDetailsId(liq.id);
                                      router.push(`/dashboard/liquidations/${liq.id}`);
                                    }}
                                    disabled={isEnteringAny}
                                    className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md hover:bg-accent hover:text-accent-foreground"
                                  >
                                    <Eye className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                    <span>{canEdit ? "Ver / Editar Liquidación" : "Ver Liquidación"}</span>
                                  </DropdownMenuItem>

                                  {/* Opción Asignarme / Desasignarme liquidación (UEP Admin / Liquidador) */}
                                  {!isHospitalUser && canEdit && onAssignToSelf && (() => {
                                    const ownerName = String(liq.createdByName || "").trim();
                                    const isAssigned = ownerName.length > 0;
                                    const isAlreadyMine = Boolean(
                                      isAssigned &&
                                        currentUserName &&
                                        ownerName.toLowerCase() === currentUserName.trim().toLowerCase()
                                    );
                                    const isAssigning = assigningIds.includes(liq.id);

                                    if (isAlreadyMine) {
                                      return (
                                        <DropdownMenuItem
                                          onClick={() => {
                                            if (!isAssigning && onUnassignFromSelf) {
                                              onUnassignFromSelf(liq.id);
                                            }
                                          }}
                                          disabled={isAssigning || !onUnassignFromSelf}
                                          className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 focus:bg-amber-500/10"
                                        >
                                          {isAssigning ? (
                                            <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-500 shrink-0" />
                                          ) : (
                                            <UserMinus className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                          )}
                                          <span>Desasignarme liquidación</span>
                                        </DropdownMenuItem>
                                      );
                                    }

                                    if (isAssigned) {
                                      return (
                                        <DropdownMenuItem
                                          disabled
                                          title={`Ya asignada a ${ownerName}. Solo ${ownerName} puede desasignarla.`}
                                          className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-md text-muted-foreground opacity-75 cursor-not-allowed"
                                        >
                                          <Lock className="h-3.5 w-3.5 shrink-0" />
                                          <span className="truncate">Asignada a {ownerName}</span>
                                        </DropdownMenuItem>
                                      );
                                    }

                                    return (
                                      <DropdownMenuItem
                                        onClick={() => {
                                          if (!isAssigning) {
                                            onAssignToSelf(liq.id);
                                          }
                                        }}
                                        disabled={isAssigning}
                                        className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 focus:bg-teal-500/10"
                                      >
                                        {isAssigning ? (
                                          <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-500 shrink-0" />
                                        ) : (
                                          <UserCheck className="h-3.5 w-3.5 text-teal-500 shrink-0" />
                                        )}
                                        <span>Asignarme esta liquidación</span>
                                      </DropdownMenuItem>
                                    );
                                  })()}

                                  {/* Opción Sincronizar Compras desde ERP */}
                                  {!isHospitalUser && canEdit && onSyncFromErp && (
                                    <DropdownMenuItem
                                      onClick={() => onSyncFromErp(liq.id)}
                                      disabled={syncingIds.includes(liq.id)}
                                      className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 focus:bg-emerald-500/10"
                                    >
                                      <RefreshCw className={cn("h-3.5 w-3.5 text-emerald-500 shrink-0", syncingIds.includes(liq.id) && "animate-spin")} />
                                      <span>Sincronizar Compras ERP</span>
                                    </DropdownMenuItem>
                                  )}

                                  {/* Opción Notificar Hospital (si PENDIENTE) */}
                                  {!isHospitalUser && liq.status === "PENDIENTE" && onNotifyHospital && (
                                    <DropdownMenuItem
                                      onClick={() => onNotifyHospital(liq.id)}
                                      disabled={notifyingIds.includes(liq.id) || !liq.details || liq.details.length === 0}
                                      className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 focus:bg-blue-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                      <span>Notificar Hospital</span>
                                    </DropdownMenuItem>
                                  )}

                                  {/* Opción Notificar Rectificación (si RECTIFICADA_PENDIENTE) */}
                                  {!isHospitalUser && (liq.status === "RECTIFICADA_PENDIENTE" || liq.status === "MODIFICADA") && isAdmin && onNotifyHospital && (
                                    <DropdownMenuItem
                                      onClick={() => onNotifyHospital(liq.id)}
                                      disabled={notifyingIds.includes(liq.id) || !liq.details || liq.details.length === 0}
                                      className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 focus:bg-amber-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      <RefreshCw className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                      <span>Notificar Rectificación</span>
                                    </DropdownMenuItem>
                                  )}

                                  {/* Opción Descargar Reporte Pendiente (Siempre Disponible en todas las liquidaciones) */}
                                  <DropdownMenuItem
                                    onClick={() => handleDownloadPendingExcel(liq)}
                                    disabled={downloadingReportId === liq.id || isEnteringAny}
                                    className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 focus:bg-blue-500/10 w-full"
                                  >
                                    {downloadingReportId === liq.id ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-500 shrink-0" />
                                    ) : (
                                      <FileSpreadsheet className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                    )}
                                    <span>Descargar Reporte Pendiente</span>
                                  </DropdownMenuItem>

                                  {/* Opción Descargar Reporte Distribuido (Solo en estado Distribuido o finalizado por el hospital) */}
                                  {(liq.status === "DISTRIBUIDA" || liq.status === "DISTRIBUIDO" || liq.reporteDistribuidoUrl || isMyHospitalFinalized) && (
                                    <DropdownMenuItem
                                      onClick={() => handleTriggerDistributedDownload(liq)}
                                      disabled={downloadingReportId === liq.id}
                                      className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 focus:bg-teal-500/10 w-full"
                                    >
                                      {downloadingReportId === liq.id ? (
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-500 shrink-0" />
                                      ) : (
                                        <FileSpreadsheet className="h-3.5 w-3.5 text-teal-500 shrink-0" />
                                      )}
                                      <span>Descargar Reporte Distribuido</span>
                                    </DropdownMenuItem>
                                  )}

                                  {/* Opción Auditoría de Notificaciones (Exclusivo UEP) */}
                                  {!isHospitalUser && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setAuditTargetLiq({
                                          id: liq.id,
                                          code: formatLiquidationCode(liq),
                                          clientName: liq.rc?.cliente?.nombre,
                                        })
                                      }
                                      className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-violet-600 dark:text-violet-400 hover:bg-violet-500/10 focus:bg-violet-500/10 w-full"
                                    >
                                      <Bell className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                                      <span>Auditoría de Notificaciones</span>
                                    </DropdownMenuItem>
                                  )}

                                  {/* Opción Ver Comprobantes de Débitos Adjuntos */}
                                  {liq.attachments && liq.attachments.length > 0 && (
                                    <>
                                      <DropdownMenuSeparator className="my-1 bg-border/60" />
                                      {liq.attachments.length === 1 ? (
                                        <DropdownMenuItem asChild>
                                          <a
                                            href={liq.attachments[0].fileUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            download
                                            className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 focus:bg-red-500/10 w-full"
                                          >
                                            <FileDown className="h-3.5 w-3.5 text-red-500 shrink-0" />
                                            <span className="truncate">Ver Débitos ({liq.attachments[0].fileName})</span>
                                          </a>
                                        </DropdownMenuItem>
                                      ) : (
                                        liq.attachments.map((att: any, idx: number) => (
                                          <DropdownMenuItem key={att.id || idx} asChild>
                                            <a
                                              href={att.fileUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              download
                                              className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold cursor-pointer rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 focus:bg-red-500/10 w-full"
                                            >
                                              <FileDown className="h-3.5 w-3.5 text-red-500 shrink-0" />
                                              <span className="truncate">Débito {idx + 1}: {att.fileName}</span>
                                            </a>
                                          </DropdownMenuItem>
                                        ))
                                      )}
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          );
                        })()}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Controls */}
        {pagination && pagination.totalItems > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between border-t border-border p-4 gap-4 text-xs text-muted-foreground">
            {pagination.onItemsPerPageChange && (
              <div className="flex items-center gap-2">
                <span>Mostrar</span>
                <select
                  value={pagination.itemsPerPage}
                  onChange={(e) => pagination.onItemsPerPageChange!(Number(e.target.value))}
                  className="bg-muted/40 border border-border rounded px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value={5} className="bg-card text-foreground">5</option>
                  <option value={10} className="bg-card text-foreground">10</option>
                  <option value={20} className="bg-card text-foreground">20</option>
                  <option value={50} className="bg-card text-foreground">50</option>
                </select>
                <span>por página</span>
              </div>
            )}

            <div>
              Mostrando{" "}
              <span className="font-semibold text-foreground">
                {(pagination.currentPage - 1) * pagination.itemsPerPage + 1}
              </span>
              -
              <span className="font-semibold text-foreground">
                {Math.min(pagination.currentPage * pagination.itemsPerPage, pagination.totalItems)}
              </span>{" "}
              de <span className="font-semibold text-foreground">{pagination.totalItems}</span> liquidaciones
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => pagination.onPageChange(Math.max(pagination.currentPage - 1, 1))}
                disabled={pagination.currentPage === 1}
                className="h-8 px-2 border border-border cursor-pointer disabled:opacity-50"
              >
                Anterior
              </Button>

              <span className="px-2 font-bold text-foreground">
                {pagination.currentPage} / {pagination.totalPages}
              </span>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => pagination.onPageChange(Math.min(pagination.currentPage + 1, pagination.totalPages))}
                disabled={pagination.currentPage >= pagination.totalPages}
                className="h-8 px-2 border border-border cursor-pointer disabled:opacity-50"
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </CardContent>

      {/* Modal Dialog for Mobile & Desktop when tapping/clicking 'Obs' */}
      <Dialog open={!!selectedObs} onOpenChange={(open) => !open && setSelectedObs(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  Observaciones de la Liquidación
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {selectedObs?.title} &bull; {selectedObs?.clientName}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="py-2 space-y-3">
            {selectedObs?.createdByName && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground pb-2 border-b border-border/60">
                <User className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>Liquidado por: <strong className="text-foreground font-semibold">{selectedObs.createdByName}</strong></span>
              </div>
            )}
            <div className="p-3.5 rounded-lg bg-muted/50 border border-border text-xs sm:text-sm text-foreground whitespace-pre-wrap leading-relaxed font-normal max-h-60 overflow-y-auto">
              {selectedObs?.text}
            </div>
          </div>

          <DialogFooter className="sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedObs(null)}
              className="w-full sm:w-auto font-medium cursor-pointer"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Modal Dialog for Hospital Distribution Progress */}
      <Dialog
        open={!!selectedHospitalProgress}
        onOpenChange={(open) => !open && setSelectedHospitalProgress(null)}
      >
        <DialogContent className="w-full max-w-[96vw] sm:max-w-4xl lg:max-w-5xl max-h-[88vh] flex flex-col p-4 sm:p-6">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 shrink-0">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  Estado de Carga por Hospital
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {selectedHospitalProgress?.title} &bull; {selectedHospitalProgress?.clientName}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="py-2 space-y-4 flex-1 overflow-y-auto">
            {/* Summary progress bar */}
            <div className="p-3.5 sm:p-4 rounded-lg bg-muted/40 border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold text-foreground">
                  {selectedHospitalProgress?.completed} de {selectedHospitalProgress?.total} hospitales completados
                </span>
                <span className="font-mono text-xs sm:text-sm font-bold text-purple-600 dark:text-purple-400">
                  {Math.round(((selectedHospitalProgress?.completed || 0) / (selectedHospitalProgress?.total || 1)) * 100)}%
                </span>
              </div>
              <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden border border-border/60">
                <div
                  className="h-full bg-purple-600 dark:bg-purple-500 transition-all duration-300 rounded-full"
                  style={{
                    width: `${Math.round(((selectedHospitalProgress?.completed || 0) / (selectedHospitalProgress?.total || 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {/* Hospitals table */}
            <div className="border border-border rounded-lg overflow-x-auto">
              <Table className="w-full">
                <TableHeader className="bg-muted/60 text-muted-foreground">
                  <TableRow className="border-border">
                    <TableHead className="text-3xs uppercase font-semibold py-2.5 min-w-[180px]">Hospital / CAPS</TableHead>
                    <TableHead className="text-3xs uppercase font-semibold min-w-[190px]">Contacto</TableHead>
                    <TableHead className="text-3xs uppercase font-semibold text-center w-[110px]">Estado</TableHead>
                    <TableHead className="text-3xs uppercase font-semibold text-right w-[135px]">Neto Asignado</TableHead>
                    <TableHead className="text-3xs uppercase font-semibold text-right w-[135px]">Personal Asignado</TableHead>
                    <TableHead className="text-3xs uppercase font-semibold text-right w-[135px]">Gastos Disponible</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedHospitalProgress?.list?.map((h: any, idx: number) => (
                    <TableRow key={idx} className="border-border hover:bg-muted/30 text-xs">
                      <TableCell className="font-medium text-foreground py-2.5 whitespace-normal break-words">
                        {h.name}
                      </TableCell>
                      <TableCell className="py-2.5 align-middle">
                        {h.email || h.telefono ? (
                          <div className="flex flex-col gap-1 min-w-0">
                            {h.email && (
                              <a
                                href={`mailto:${h.email}`}
                                title={h.email}
                                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline max-w-[230px]"
                              >
                                <Mail className="h-3 w-3 shrink-0" />
                                <span className="truncate">{h.email}</span>
                              </a>
                            )}
                            {h.telefono && (
                              <a
                                href={`tel:${String(h.telefono).replace(/[^\d+]/g, "")}`}
                                title={h.telefono}
                                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline max-w-[230px]"
                              >
                                <Phone className="h-3 w-3 shrink-0" />
                                <span className="truncate">{h.telefono}</span>
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground italic">Sin contacto</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-3xs font-semibold border ${
                            h.isCompleted
                              ? "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/25"
                              : h.hasStarted
                              ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25"
                              : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25"
                          }`}
                        >
                          {h.isCompleted ? "Distribuido" : h.hasStarted ? "En Carga" : "Pendiente"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(h.netoAPagar)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-purple-600 dark:text-purple-400 whitespace-nowrap">
                        {formatCurrency(h.distributed)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(h.remaining)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <DialogFooter className="sm:justify-end border-t border-border pt-3 mt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedHospitalProgress(null)}
              className="w-full sm:w-auto font-medium cursor-pointer"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal para ingresar Norma Legal (Disposición) al descargar reporte en estado distribuido */}
      <NormaLegalModal
        isOpen={!!normaLegalTargetLiq}
        onClose={() => setNormaLegalTargetLiq(null)}
        onConfirm={handleConfirmNormaLegal}
        initialNormaLegal={normaLegalTargetLiq?.normaLegal}
        liquidationId={normaLegalTargetLiq?.id}
        liquidationCode={normaLegalTargetLiq ? formatLiquidationCode(normaLegalTargetLiq) : ""}
      />

      {!isHospitalUser && (
        <NotificationAuditModal
          isOpen={!!auditTargetLiq}
          onClose={() => setAuditTargetLiq(null)}
          liquidationId={auditTargetLiq?.id ?? null}
          liquidationCode={auditTargetLiq?.code}
          clientName={auditTargetLiq?.clientName}
        />
      )}
    </Card>
  );
}
