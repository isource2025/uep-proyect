"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { formatLiquidationCode } from "@/lib/liquidation-number";
import {
  Building2,
  Calculator,
  FileText,
  UploadCloud,
  RefreshCw,
  CheckCircle2,
  Save,
  ArrowLeft,
  AlertCircle,
  FileDown,
  Users,
  UserCheck,
  UserMinus,
  Lock,
  Stethoscope,
  DollarSign,
  Search,
  UserPlus,
  Trash2,
  Plus,
  Check,
  X,
  FileSpreadsheet,
  AlertTriangle,
  Percent,
  User,
  MessageSquare,
  Scale,
  Image as ImageIcon,
  Bell,
  Sparkles,
} from "lucide-react";
import type {
  LiquidationNotificationHistoryItem,
  LiquidationRectificationRequestItem,
} from "@/lib/notification-types";
import { cleanCuit, formatCuit } from "@/lib/hospital-mapping";
import { SearchBar } from "@/components/search-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { getLiquidationStatusConfig, getLiquidationStatusBadge, isUserAdmin, isUserHospital, isUserReadOnlyAuditor } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { updateLiquidationDetails, updateLiquidationObservaciones, updateLiquidationExpediente, updateLiquidationNormaLegal, uploadDebitsFile, deleteDebitsFile, deleteDebitAttachment, notifyHospital, saveLiquidacionPersonalDistributions, finalizeHospitalDistributionAction, searchAgentsForLiquidationAction, syncLiquidationComprasFromErp, assignLiquidationToSelfAction, unassignLiquidationSelfAction } from "../actions";
import {
  requestHospitalRectificationAction,
  resolveHospitalRectificationAction,
} from "../rectification-actions";
import { NotifyHospitalModal } from "@/components/notify-hospital-modal";
import { NormaLegalModal } from "@/components/norma-legal-modal";
import { NotificationAuditModal } from "@/components/notification-audit-modal";
import {
  BulkDistributionModal,
  type BulkAppliedAgentRow,
  type BulkImportMergeMode,
} from "@/components/bulk-distribution-modal";
import { downloadLiquidationExcel } from "@/lib/export-liquidation-excel";
import { detectErpBillingCircuit, type ErpFcItemRow } from "@/lib/erp-circuit";
import { ErpFcItemsPanel } from "@/components/erp-fc-items-panel";
import {
  BulkHospitalDetailsModal,
  type HospitalImportMergeMode,
  type ImportedHospitalDetailRow,
} from "@/components/bulk-hospital-details-modal";
import { RgaAssistantModal } from "@/components/rga-assistant-modal";

interface LiquidationDetailClientProps {
  liquidation: any;
  currentUser?: {
    name?: string;
    email?: string;
    role?: string;
    hospitalId?: number | null;
  };
  agents?: any[];
  extraSavedAgents?: any[];
  agentsPeriodOrigin?: "current" | "previous" | "expired" | "none";
  sisperPeriodLabel?: string | null;
  sisperStatusMessage?: string | null;
  hospitalId?: number | null;
  hospitals?: any[];
  notificationHistory?: LiquidationNotificationHistoryItem[];
  erpFcItems?: ErpFcItemRow[];
  initialRectificationRequests?: LiquidationRectificationRequestItem[];
  backHref?: string;
  backLabel?: string;
}

export default function LiquidationDetailClient({
  liquidation,
  currentUser,
  agents = [],
  extraSavedAgents = [],
  agentsPeriodOrigin = "none",
  sisperPeriodLabel = null,
  sisperStatusMessage = null,
  hospitalId: initialHospitalId,
  hospitals = [],
  notificationHistory = [],
  erpFcItems = [],
  initialRectificationRequests = [],
  backHref,
  backLabel,
}: LiquidationDetailClientProps) {
  const canLoadFromSisper = agentsPeriodOrigin === "current" || agentsPeriodOrigin === "previous";
  const router = useRouter();
  const isAdmin = isUserAdmin(currentUser?.role);
  const isHospitalUser = isUserHospital(currentUser?.role, currentUser?.hospitalId);
  const isReadOnlyAuditorOnly = isUserReadOnlyAuditor(currentUser?.role);
  const currentOperatorName = (currentUser?.name || currentUser?.email || "").trim();

  // EMPRESA (universo SISPER) del usuario hospital, resuelta en el servidor por CUIT.
  // Nunca usar currentUser.hospitalId (IDPROVEEDOR) ni el hospitalId de un renglón para filtrar nómina SISPER.
  const targetHospitalId = isHospitalUser ? (initialHospitalId ?? undefined) : undefined;

  // Search query state for filtering details
  const [searchQuery, setSearchQuery] = useState("");

  // Loading and feedback states
  const [saving, setSaving] = useState(false);
  const [assigningSelf, setAssigningSelf] = useState(false);
  const [syncingFromErp, setSyncingFromErp] = useState(false);
  const [savingAgents, setSavingAgents] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [goingBack, setGoingBack] = useState(false);
  const [deletedDetailIds, setDeletedDetailIds] = useState<string[]>([]);
  const [isDraggingDebits, setIsDraggingDebits] = useState(false);
  const debitsFileInputRef = useRef<HTMLInputElement>(null);

  // Descarga de reporte en modo PENDIENTE (siempre disponible en todos los estados)
  const handleDownloadPendingReport = async () => {
    try {
      setDownloadingReport(true);
      setErrorMsg(null);
      const res = await downloadLiquidationExcel(liq.id, liq, undefined, "PENDIENTE");
      if (!res.success && res.error) {
        setErrorMsg(res.error);
      }
    } catch (err: any) {
      console.error("Error al descargar reporte pendiente:", err);
      setErrorMsg(err.message || "Error al generar el reporte en estado pendiente.");
    } finally {
      setDownloadingReport(false);
    }
  };

  // Descarga de reporte oficial en modo DISTRIBUIDA
  const handleDownloadDistributedReport = async (overrideNorma?: string) => {
    try {
      setDownloadingReport(true);
      setErrorMsg(null);
      const res = await downloadLiquidationExcel(liq.id, liq, overrideNorma, "DISTRIBUIDA");
      if (!res.success && res.error) {
        setErrorMsg(res.error);
      }
    } catch (err: any) {
      console.error("Error al descargar reporte distribuido:", err);
      setErrorMsg(err.message || "Error al generar el reporte en estado distribuido.");
    } finally {
      setDownloadingReport(false);
    }
  };

  const handleTriggerDistributedDownload = () => {
    if (!isHospitalUser && !isReadOnlyAuditorOnly) {
      setIsNormaLegalModalOpen(true);
    } else {
      handleDownloadDistributedReport();
    }
  };

  const handleConfirmNormaLegalModal = async (normaValue: string) => {
    try {
      setDownloadingReport(true);
      const res = await updateLiquidationNormaLegal(liq.id, normaValue);
      if (res?.success) {
        setNormaLegal(normaValue);
        initialNormaLegalRef.current = normaValue;
        setLiq((prev: any) => ({
          ...prev,
          normaLegal: normaValue,
          ...(res.snapshotUrl ? { reporteDistribuidoUrl: res.snapshotUrl } : {}),
        }));
        await handleDownloadDistributedReport(normaValue);
      } else {
        setErrorMsg(res?.error || "Error al actualizar N° de norma legal.");
      }
    } catch (e: any) {
      console.error("Error al procesar norma legal:", e);
      setErrorMsg(e.message || "Error al procesar N° de norma legal.");
    } finally {
      setDownloadingReport(false);
    }
  };

  // Modal state for adding agents individually + bulk import modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [modalSearchInput, setModalSearchInput] = useState("");
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedAgentIdsInModal, setSelectedAgentIdsInModal] = useState<any[]>([]);
  const [modalAgents, setModalAgents] = useState<any[]>(agents);
  const [isSearchingServer, setIsSearchingServer] = useState(false);

  useEffect(() => {
    setModalAgents(agents);
  }, [agents]);

  const getInputDisplayValue = (val: any) => {
    if (val === 0 || val === "0" || val === "") return "";
    return val;
  };

  // Store current liquidation state locally to dynamically display updates
  const [liq, setLiq] = useState(liquidation);
  const [attachments, setAttachments] = useState<any[]>(liquidation.attachments || []);
  const [isAttachmentsModalOpen, setIsAttachmentsModalOpen] = useState(false);
  const [mesCarga, setMesCarga] = useState(liq.mesCarga || "");
  const [observaciones, setObservaciones] = useState(liq.observaciones || "");
  const [savingObs, setSavingObs] = useState(false);
  const [expediente, setExpediente] = useState(liq.expediente || "");
  const [savingExpte, setSavingExpte] = useState(false);
  const [normaLegal, setNormaLegal] = useState(liq.normaLegal || "");
  const [savingNormaLegal, setSavingNormaLegal] = useState(false);
  const [isNormaLegalModalOpen, setIsNormaLegalModalOpen] = useState(false);
  const [isNotifyModalOpen, setIsNotifyModalOpen] = useState(false);
  const [isNotificationAuditModalOpen, setIsNotificationAuditModalOpen] = useState(false);
  const [isBulkHospitalModalOpen, setIsBulkHospitalModalOpen] = useState(false);
  const [isRgaAssistantModalOpen, setIsRgaAssistantModalOpen] = useState(false);
  const [globalGaPercent, setGlobalGaPercent] = useState("6");
  const [customGlobalGaPercent, setCustomGlobalGaPercent] = useState("");

  const erpCircuit = useMemo(
    () =>
      detectErpBillingCircuit({
        rcGrupoCbte: liq.rc?.puntoVenta,
        clienteId: liq.rc?.clienteId,
        clienteCuit: liq.rc?.cliente?.cuit,
        clienteNombre: liq.rc?.cliente?.nombre,
        appliedFcGrupos: (liq.rc?.appliedAsRc || []).map((a: any) => a?.fc?.puntoVenta),
        erpFcItems,
      }),
    [liq.rc, erpFcItems]
  );

  const isDistributed = liq.status === "DISTRIBUIDA" || liq.status === "DISTRIBUIDO";
  const wasNotifiedBefore = liq.status !== "PENDIENTE";
  const isClosed = liq.status === "CERRADA" || liq.status === "CERRADO";
  const isHospitalFinalized = Boolean(
    isHospitalUser &&
      (liq.details || []).length > 0 &&
      (liq.details || []).every((d: any) => Boolean(d.distribucionFinalizadaAt))
  );
  const hospitalFinalizedAt = isHospitalFinalized
    ? (liq.details || []).find((d: any) => d.distribucionFinalizadaAt)?.distribucionFinalizadaAt
    : null;
  const isAgentEditingLocked = isHospitalFinalized || isDistributed || isClosed;
  const effectiveDisplayStatus =
    isHospitalUser && isHospitalFinalized && !isClosed ? "DISTRIBUIDA" : liq.status;
  const isLockedForLiquidationEdits = isHospitalUser || isReadOnlyAuditorOnly || (!isAdmin && wasNotifiedBefore) || isClosed || isDistributed;
  const [finalizingHospital, setFinalizingHospital] = useState(false);
  const [isFinalizeModalOpen, setIsFinalizeModalOpen] = useState(false);
  const [rectificationRequests, setRectificationRequests] = useState<
    LiquidationRectificationRequestItem[]
  >(initialRectificationRequests);
  const [isRequestRectModalOpen, setIsRequestRectModalOpen] = useState(false);
  const [rectMotivoInput, setRectMotivoInput] = useState("");
  const [submittingRectRequest, setSubmittingRectRequest] = useState(false);
  const [resolvingRequestId, setResolvingRequestId] = useState<string | null>(null);
  const [adminObsByRequestId, setAdminObsByRequestId] = useState<Record<string, string>>({});

  const pendingRectificationRequests = useMemo(
    () => rectificationRequests.filter((r) => r.estado === "PENDIENTE"),
    [rectificationRequests]
  );
  const myPendingRectification = isHospitalUser ? pendingRectificationRequests[0] ?? null : null;
  const myLatestRectification = isHospitalUser
    ? rectificationRequests.find((r) => r.estado !== "EMITIDA_UEP") ?? null
    : null;

  const mapDetailToEditable = (d: any) => {
    const totalFact = Math.max(0, Number(d.totalFacturado || 0));
    const cred = Math.max(0, Number(d.creditos || 0));
    const deb = Math.max(0, Number(d.debitos || 0));
    const ajOs = Number(d.ajustesOs || 0) || 0;
    const pend = Math.max(0, Number(d.pendientesCobro || 0));
    const pagParc = Math.max(0, Number(d.pagosParcialesAnteriores || 0));
    const bruto = Math.max(0, totalFact + cred - deb + ajOs - pend - pagParc);
    const gaVal = Math.max(0, Number(d.ga || 0));
    let initPct: number | string = 6;
    if (bruto > 0) {
      initPct = Math.round(((gaVal / bruto) * 100) * 10) / 10;
    } else if (gaVal === 0) {
      initPct = 0;
    }
    return {
      id: d.id,
      totalFacturado: totalFact,
      creditos: cred,
      debitos: deb,
      ajustesOs: ajOs,
      pendientesCobro: pend,
      pagosParcialesAnteriores: pagParc,
      ga: gaVal,
      gaPercent: initPct,
      ajusteRecupero: Math.max(0, Number(d.ajusteRecupero || 0)),
    };
  };

  const mapDetailToSnapshot = (d: any) => ({
    id: d.id,
    totalFacturado: Math.max(0, Number(d.totalFacturado || 0)),
    creditos: Math.max(0, Number(d.creditos || 0)),
    debitos: Math.max(0, Number(d.debitos || 0)),
    ajustesOs: Number(d.ajustesOs || 0) || 0,
    pendientesCobro: Math.max(0, Number(d.pendientesCobro || 0)),
    pagosParcialesAnteriores: Math.max(0, Number(d.pagosParcialesAnteriores || 0)),
    ga: Math.max(0, Number(d.ga || 0)),
    ajusteRecupero: Math.max(0, Number(d.ajusteRecupero || 0)),
  });

  // Initialise editable detail rows ensuring no negative values (minimum is 0)
  const [editableDetails, setEditableDetails] = useState<any[]>(
    (liq.details || []).map(mapDetailToEditable)
  );

  // Baseline snapshots for tracking if liquidation has been modified
  const initialDetailsRef = useRef(
    (liq.details || []).map(mapDetailToSnapshot)
  );
  const initialMesCargaRef = useRef(liq.mesCarga || "");
  const initialObservacionesRef = useRef(liq.observaciones || "");
  const initialExpedienteRef = useRef(liq.expediente || "");
  const initialNormaLegalRef = useRef(liq.normaLegal || "");
  const [hasSavedFinancialModifications, setHasSavedFinancialModifications] = useState(false);

  // Computes whether there are unsaved FINANCIAL modifications (debits, credits, GA, invoices, period)
  const hasUnsavedFinancialChanges = useMemo(() => {
    if (deletedDetailIds.length > 0) return true;
    if ((mesCarga || "") !== initialMesCargaRef.current) return true;
    if (editableDetails.length !== initialDetailsRef.current.length) return true;

    for (const item of editableDetails) {
      const orig = initialDetailsRef.current.find((o: any) => o.id === item.id);
      if (!orig) return true;
      if (
        Number(item.totalFacturado || 0) !== orig.totalFacturado ||
        Number(item.creditos || 0) !== orig.creditos ||
        Number(item.debitos || 0) !== orig.debitos ||
        Number(item.ajustesOs || 0) !== orig.ajustesOs ||
        Number(item.pendientesCobro || 0) !== orig.pendientesCobro ||
        Number(item.pagosParcialesAnteriores || 0) !== orig.pagosParcialesAnteriores ||
        Number(item.ga || 0) !== orig.ga ||
        Number(item.ajusteRecupero || 0) !== orig.ajusteRecupero
      ) {
        return true;
      }
    }
    return false;
  }, [editableDetails, deletedDetailIds, mesCarga]);

  // Overall unsaved changes (including internal observations, expediente and norma legal, so the Save button can save them)
  const hasUnsavedChanges = useMemo(() => {
    return (
      hasUnsavedFinancialChanges ||
      ((observaciones || "") !== initialObservacionesRef.current) ||
      ((expediente || "") !== initialExpedienteRef.current) ||
      ((normaLegal || "") !== initialNormaLegalRef.current)
    );
  }, [hasUnsavedFinancialChanges, observaciones, expediente, normaLegal]);

  // Check if liquidation has actual invoices / hospitals
  const hasInvoices = useMemo(() => {
    return (
      (liq.details || []).length > 0 &&
      (liq.details || []).some(
        (d: any) => Boolean(d.hospitalId || d.prestadorNombre?.trim() || d.fcHospital?.trim() || d.compraId)
      )
    );
  }, [liq.details]);

  // Only SAVED financial modifications warrant a hospital rectification notification button
  const isFinancialModified = hasSavedFinancialModifications;

  // Initialise agents state starting ONLY with previously saved distributions for this liquidation and hospital.
  // Para usuarios de hospital, el servidor (page.tsx) ya aisló las distribuciones EXCLUSIVAMENTE por CUIT.
  const rawDistributions = liq.personalDistributions || [];

  const initialDistRows = rawDistributions.map((p: any) => {
    const agMeta =
      (agents || []).find((a: any) => String(a.idAgente || a.id || a.cuil) === String(p.idAgente || p.cuil)) ||
      (extraSavedAgents || []).find((a: any) => String(a.idAgente || a.id || a.cuil) === String(p.idAgente || p.cuil));

    let hospName = p.hospitalNombre || agMeta?.hospitalNombre || "";
    if (!hospName && agMeta?.hospitalId && liq.details) {
      const matchDet = liq.details.find(
        (d: any) =>
          d.hospitalId === agMeta.hospitalId ||
          d.compra?.hospitalId === agMeta.hospitalId
      );
      if (matchDet) {
        hospName = matchDet.prestadorNombre || matchDet.hospital?.nombre || "";
      }
    }
    if (!hospName && isHospitalUser && currentUser?.name) {
      hospName = currentUser.name;
    }
    if (!hospName && liq.details && liq.details.length === 1) {
      hospName = liq.details[0].prestadorNombre || liq.details[0].hospital?.nombre || "";
    }

    return {
      agentId: p.idAgente || p.cuil,
      idEmpresa: Number(p.idEmpresa || 0),
      legajo: agMeta?.legajo || "",
      nombre: agMeta?.nombre || `Agente #${p.idAgente || p.cuil}`,
      cuil: agMeta?.cuil || p.cuil || "",
      cargo: agMeta?.cargo || "PROFESIONAL",
      hospitalNombre: hospName,
      honorarios: Math.max(0, Number(p.honorarios || 0)),
      sobreasignaciones: Math.max(0, Number(p.sobreasignacion || 0)),
    };
  });

  const [agentDistRows, setAgentDistRows] = useState<any[]>(initialDistRows);
  const [agentSearchQuery, setAgentSearchQuery] = useState("");

  // Modal handlers
  const handleToggleAgentInModal = (agentId: any) => {
    setSelectedAgentIdsInModal((prev) =>
      prev.includes(agentId) ? prev.filter((id) => id !== agentId) : [...prev, agentId]
    );
  };

  const handleSelectAllVisibleInModal = (visibleAgentIds: any[]) => {
    setSelectedAgentIdsInModal((prev) => {
      const allSelected = visibleAgentIds.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !visibleAgentIds.includes(id));
      } else {
        const newSet = new Set([...prev, ...visibleAgentIds]);
        return Array.from(newSet);
      }
    });
  };

  const handleSingleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = modalSearchInput.trim();
    if (!q) return;
    setSubmittedSearchQuery(q);
    setHasSearched(true);

    setIsSearchingServer(true);
    try {
      // Búsqueda abierta en todo el padrón SISPER (los empleados pueden trabajar en múltiples establecimientos)
      const serverResults = await searchAgentsForLiquidationAction(q);
      if (serverResults && serverResults.length > 0) {
        setModalAgents((prev) => {
          const map = new Map();
          for (const a of prev) map.set(String(a.idAgente || a.id || a.cuil), a);
          for (const a of serverResults) map.set(String(a.idAgente || a.id || a.cuil), a);
          return Array.from(map.values());
        });
      }
    } catch (err) {
      console.error("Error searching agents dynamically:", err);
    } finally {
      setIsSearchingServer(false);
    }
  };

  const handleConfirmAddAgentsFromModal = () => {
    if (selectedAgentIdsInModal.length === 0) {
      setIsAddModalOpen(false);
      return;
    }

    const agentsToAdd = modalAgents.filter((ag: any) =>
      selectedAgentIdsInModal.includes(ag.idAgente || ag.id) &&
      !agentDistRows.some((r) => r.agentId === (ag.idAgente || ag.id))
    );

    const newRows = agentsToAdd.map((ag: any) => {
      let hospName = ag.hospitalNombre || "";
      if (!hospName && ag.hospitalId && liq.details) {
        const matchDet = liq.details.find(
          (d: any) =>
            d.hospitalId === ag.hospitalId ||
            d.compra?.hospitalId === ag.hospitalId
        );
        if (matchDet) {
          hospName = matchDet.prestadorNombre || matchDet.hospital?.nombre || "";
        }
      }
      if (!hospName && isHospitalUser && currentUser?.name) {
        hospName = currentUser.name;
      }
      if (!hospName && liq.details && liq.details.length === 1) {
        hospName = liq.details[0].prestadorNombre || liq.details[0].hospital?.nombre || "";
      }

      return {
        agentId: ag.idAgente || ag.id,
        legajo: ag.legajo || "",
        nombre: ag.nombre,
        cuil: ag.cuil || "",
        cargo: ag.cargo || "PROFESIONAL",
        hospitalNombre: hospName,
        honorarios: 0,
        sobreasignaciones: 0,
      };
    });

    setAgentDistRows((prev) => [...prev, ...newRows]);
    setSelectedAgentIdsInModal([]);
    setModalSearchInput("");
    setSubmittedSearchQuery("");
    setHasSearched(false);
    setIsAddModalOpen(false);
    setSuccessMsg(`Se añadieron ${newRows.length} profesional(es) a la grilla de distribución.`);
  };

  const handleRemoveAgent = (agentId: any) => {
    setAgentDistRows((prev) => prev.filter((r) => String(r.agentId) !== String(agentId)));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleApplyBulkDistribution = (
    rows: BulkAppliedAgentRow[],
    mode: BulkImportMergeMode
  ) => {
    const round2Local = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const normalizeKey = (val: any) => String(val || "").replace(/\D/g, "") || String(val || "");

    const mappedIncoming = rows.map((r) => ({
      agentId: r.agentId,
      idEmpresa: targetHospitalId || 0,
      legajo: r.legajo || "",
      nombre: r.nombre,
      cuil: r.cuil || "",
      cargo: r.cargo || "PROFESIONAL",
      hospitalNombre: r.hospitalNombre || currentUser?.name || "",
      honorarios: Math.max(0, round2Local(Number(r.honorarios || 0))),
      sobreasignaciones: Math.max(0, round2Local(Number(r.sobreasignaciones || 0))),
    }));

    const invalidIncoming = mappedIncoming.find(
      (r) => r.honorarios > 0 && r.sobreasignaciones > 0
    );
    if (invalidIncoming) {
      setErrorMsg(
        `Regla de validación: ${invalidIncoming.nombre || "Un agente"} tiene cargados Honorarios y Sobreasignación en simultáneo. Solo se permite un concepto por agente.`
      );
      return;
    }

    if (mode === "REPLACE") {
      setAgentDistRows(mappedIncoming);
    } else {
      const conflicts: string[] = [];
      for (const inc of mappedIncoming) {
        const incKey = normalizeKey(inc.cuil || inc.agentId);
        const cur = agentDistRows.find(
          (r) => normalizeKey(r.cuil || r.agentId) === incKey
        );
        if (cur) {
          const nextHon = round2Local(Number(cur.honorarios || 0) + inc.honorarios);
          const nextSob = round2Local(Number(cur.sobreasignaciones || 0) + inc.sobreasignaciones);
          if (nextHon > 0 && nextSob > 0) {
            conflicts.push(inc.nombre || cur.nombre || incKey);
          }
        }
      }

      if (conflicts.length > 0) {
        setErrorMsg(
          `No se aplicó la carga masiva: ${conflicts.slice(0, 3).join(", ")}${
            conflicts.length > 3 ? ` y ${conflicts.length - 3} más` : ""
          } quedarían con Honorarios y Sobreasignación simultáneos. Usá el modo "Reemplazar" o dejá un solo concepto por agente.`
        );
        return;
      }

      setAgentDistRows((prev) => {
        const next = [...prev];
        for (const inc of mappedIncoming) {
          const incKey = normalizeKey(inc.cuil || inc.agentId);
          const existingIdx = next.findIndex(
            (r) => normalizeKey(r.cuil || r.agentId) === incKey
          );
          if (existingIdx >= 0) {
            const cur = next[existingIdx];
            next[existingIdx] = {
              ...cur,
              honorarios: round2Local(Number(cur.honorarios || 0) + inc.honorarios),
              sobreasignaciones: round2Local(
                Number(cur.sobreasignaciones || 0) + inc.sobreasignaciones
              ),
            };
          } else {
            next.push(inc);
          }
        }
        return next;
      });
    }

    setErrorMsg(null);
    setSuccessMsg(
      `Se aplicaron ${rows.length} agente(s) por carga masiva (${
        mode === "REPLACE" ? "planilla reemplazada" : "sumados / actualizados"
      }). Presioná "Guardar Personal" para confirmar los cambios.`
    );
  };

  const handleGaPercentChange = (id: string, pctVal: string) => {
    const pctNum = parseFloat(pctVal);
    if (isNaN(pctNum) || pctNum < 0) return;

    setEditableDetails((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const totalFact = Number(item.totalFacturado || 0);
        const cred = Number(item.creditos || 0);
        const deb = Number(item.debitos || 0);
        const ajOs = Number(item.ajustesOs || 0);
        const pend = Number(item.pendientesCobro || 0);
        const pagParc = Number(item.pagosParcialesAnteriores || 0);
        const bruto = Math.max(0, totalFact + cred - deb + ajOs - pend - pagParc);
        const calculatedGa = Math.max(0, Number(((bruto * pctNum) / 100).toFixed(2)));
        return {
          ...item,
          gaPercent: pctNum,
          ga: calculatedGa,
        };
      })
    );
  };

  const handleApplyGlobalGaPercent = () => {
    let pctNum = parseFloat(globalGaPercent);
    if (globalGaPercent === "custom") {
      pctNum = parseFloat(customGlobalGaPercent);
    }
    if (isNaN(pctNum) || pctNum < 0) {
      setErrorMsg("Ingrese un porcentaje válido para aplicar.");
      return;
    }
    setEditableDetails((prev) =>
      prev.map((item) => {
        const totalFact = Number(item.totalFacturado || 0);
        const cred = Number(item.creditos || 0);
        const deb = Number(item.debitos || 0);
        const ajOs = Number(item.ajustesOs || 0);
        const pend = Number(item.pendientesCobro || 0);
        const pagParc = Number(item.pagosParcialesAnteriores || 0);
        const bruto = Math.max(0, totalFact + cred - deb + ajOs - pend - pagParc);
        const calculatedGa = Math.max(0, Number(((bruto * pctNum) / 100).toFixed(2)));
        return {
          ...item,
          gaPercent: pctNum,
          ga: calculatedGa,
        };
      })
    );
    setSuccessMsg(`Gastos Administrativos del ${pctNum}% aplicados a todos los renglones.`);
  };

  const handleDetailInputChange = (id: string, field: string, value: string) => {
    if (["fcHospital", "periodo", "prestadorNombre", "cuit", "localidad"].includes(field)) {
      setEditableDetails((prev) =>
        prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
      );
      setLiq((prev: any) => ({
        ...prev,
        details: (prev.details || []).map((d: any) => (d.id === id ? { ...d, [field]: value } : d)),
      }));
      return;
    }

    if (value === "" || (field === "ajustesOs" && value === "-")) {
      setEditableDetails((prev) =>
        prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
      );
      return;
    }

    const num = Number(value);
    if (isNaN(num)) return;

    if (num < 0 && field !== "ajustesOs") {
      setEditableDetails((prev) =>
        prev.map((item) => (item.id === id ? { ...item, [field]: 0 } : item))
      );
      return;
    }

    setEditableDetails((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;

        const updatedItem = { ...item, [field]: value };

        // Si se edita directamente el importe de GA en pesos, recalculamos el porcentaje sobre el BRUTO A PAGAR
        if (field === "ga") {
          const newGa = Number(value || 0);
          const totalFact = Number(updatedItem.totalFacturado || 0);
          const cred = Number(updatedItem.creditos || 0);
          const deb = Number(updatedItem.debitos || 0);
          const ajOs = Number(updatedItem.ajustesOs || 0);
          const pend = Number(updatedItem.pendientesCobro || 0);
          const pagParc = Number(updatedItem.pagosParcialesAnteriores || 0);
          const bruto = Math.max(0, totalFact + cred - deb + ajOs - pend - pagParc);
          let newPct = 0;
          if (bruto > 0) {
            newPct = Number(((newGa / bruto) * 100).toFixed(2));
          }
          return { ...updatedItem, ga: value, gaPercent: newPct };
        }

        // Si se modifica cualquier campo que afecta al BRUTO A PAGAR, y la fila tiene un gaPercent asignado,
        // recalculamos automáticamente el GA en pesos sobre el nuevo Bruto a Pagar
        if (["totalFacturado", "creditos", "debitos", "ajustesOs", "pendientesCobro", "pagosParcialesAnteriores"].includes(field)) {
          const pctNum = typeof item.gaPercent === "number" ? item.gaPercent : parseFloat(item.gaPercent);
          if (!isNaN(pctNum) && pctNum >= 0 && item.gaPercent !== "custom") {
            const totalFact = Number(field === "totalFacturado" ? value : updatedItem.totalFacturado || 0);
            const cred = Number(field === "creditos" ? value : updatedItem.creditos || 0);
            const deb = Number(field === "debitos" ? value : updatedItem.debitos || 0);
            const ajOs = Number(field === "ajustesOs" ? value : updatedItem.ajustesOs || 0);
            const pend = Number(field === "pendientesCobro" ? value : updatedItem.pendientesCobro || 0);
            const pagParc = Number(field === "pagosParcialesAnteriores" ? value : updatedItem.pagosParcialesAnteriores || 0);
            const bruto = Math.max(0, totalFact + cred - deb + ajOs - pend - pagParc);
            const newGa = Math.max(0, Number(((bruto * pctNum) / 100).toFixed(2)));
            return { ...updatedItem, ga: newGa };
          }
        }

        return updatedItem;
      })
    );
  };

  const handleAddManualDetail = () => {
    const tempId = `manual-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newDetail = {
      id: tempId,
      isNew: true,
      liquidationId: liq.id,
      hospitalId: null,
      clienteId: liq.rc?.clienteId || null,
      prestadorNombre: "",
      cuit: "",
      localidad: "CAPITAL",
      periodo: liq.mesCarga || "",
      fcHospital: "",
      totalFacturado: 0,
      creditos: 0,
      debitos: 0,
      ajustesOs: 0,
      pendientesCobro: 0,
      pagosParcialesAnteriores: 0,
      brutoAPagar: 0,
      ga: 0,
      gaPercent: 10,
      ajusteRecupero: 0,
      netoAPagar: 0,
    };

    setLiq((prev: any) => ({
      ...prev,
      details: [...(prev.details || []), newDetail],
    }));

    setEditableDetails((prev) => [...prev, newDetail]);
    setSuccessMsg("Nuevo renglón de factura añadido. Complete los datos y guarde los cambios.");
  };

  const handleApplyImportedHospitalDetails = (
    importedRows: ImportedHospitalDetailRow[],
    mode: HospitalImportMergeMode
  ) => {
    if (importedRows.length === 0) return;

    const now = Date.now();
    const mappedNewDetails = importedRows.map((row, idx) => ({
      id: `manual-${now}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      isNew: true,
      liquidationId: liq.id,
      hospitalId: row.hospitalId,
      clienteId: liq.rc?.clienteId || null,
      prestadorNombre: row.prestadorNombre,
      cuit: row.cuit,
      localidad: row.localidad || "CAPITAL",
      periodo: row.periodo || mesCarga || liq.mesCarga || "",
      fcHospital: row.fcHospital,
      totalFacturado: row.totalFacturado,
      creditos: row.creditos,
      debitos: row.debitos,
      ajustesOs: row.ajustesOs,
      pendientesCobro: row.pendientesCobro,
      pagosParcialesAnteriores: row.pagosParcialesAnteriores,
      brutoAPagar: row.brutoAPagar,
      ga: row.ga,
      gaPercent: row.gaPercent,
      ajusteRecupero: row.ajusteRecupero,
      netoAPagar: row.netoAPagar,
    }));

    if (mode === "REPLACE") {
      const persistedToDelete = (liq.details || [])
        .map((d: any) => String(d.id))
        .filter((id: string) => !id.startsWith("manual-"));
      if (persistedToDelete.length > 0) {
        setDeletedDetailIds((prev) => Array.from(new Set([...prev, ...persistedToDelete])));
      }
      setLiq((prev: any) => ({
        ...prev,
        details: mappedNewDetails,
      }));
      setEditableDetails(mappedNewDetails);
    } else {
      setLiq((prev: any) => ({
        ...prev,
        details: [...(prev.details || []), ...mappedNewDetails],
      }));
      setEditableDetails((prev) => [...prev, ...mappedNewDetails]);
    }

    setErrorMsg(null);
    setSuccessMsg(
      `Se cargaron ${mappedNewDetails.length} renglón(es) validados por CUIT en la planilla. Revise los valores y haga clic en "Guardar Ajustes de Liquidación" para confirmar.`
    );
  };

  const handleRemoveDetail = (detailId: string) => {
    if (!confirm("¿Está seguro de que desea eliminar este renglón de factura?")) return;
    setLiq((prev: any) => ({
      ...prev,
      details: (prev.details || []).filter((d: any) => d.id !== detailId),
    }));
    setEditableDetails((prev) => prev.filter((d) => d.id !== detailId));
    if (!detailId.startsWith("manual-")) {
      setDeletedDetailIds((prev) => [...prev, detailId]);
    }
  };

  const handleAgentInputChange = (agentId: any, field: string, value: string) => {
    const num = Math.max(0, parseFloat(value) || 0);
    setAgentDistRows((prev) =>
      prev.map((row) => {
        if (String(row.agentId) === String(agentId)) {
          // Mutually exclusive: if setting honorarios > 0, reset sobreasignaciones to 0
          if (field === "honorarios" && num > 0) {
            return { ...row, honorarios: num, sobreasignaciones: 0 };
          }
          // Mutually exclusive: if setting sobreasignaciones > 0, reset honorarios to 0
          if (field === "sobreasignaciones" && num > 0) {
            return { ...row, sobreasignaciones: num, honorarios: 0 };
          }
          return { ...row, [field]: num };
        }
        return row;
      })
    );
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSyncFromErp = async () => {
    if ((liq.details || []).length > 0 && hasUnsavedChanges) {
      if (
        !confirm(
          "Tiene cambios locales sin guardar en la planilla. Al sincronizar desde el ERP se recargarán los renglones guardados desde la base de datos. ¿Desea continuar?"
        )
      ) {
        return;
      }
    }

    setSyncingFromErp(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await syncLiquidationComprasFromErp(liq.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      if (res.liquidation) {
        setLiq(res.liquidation);
        const syncedDetails = res.liquidation.details || [];
        setEditableDetails(syncedDetails.map(mapDetailToEditable));
        initialDetailsRef.current = syncedDetails.map(mapDetailToSnapshot);
        const nextObs = res.liquidation.observaciones || "";
        setObservaciones(nextObs);
        initialObservacionesRef.current = nextObs;
        setDeletedDetailIds([]);
      }

      if ((res.addedCount || 0) > 0) {
        const extraMsg =
          (res.unmatchedCount || 0) > 0
            ? ` (${res.unmatchedCount} renglón(es) de CbtesItems sin coincidencia en Compras).`
            : "";
        setSuccessMsg(
          `Sincronización completada: se incorporaron ${res.addedCount} ${
            res.addedCount === 1 ? "factura de compra" : "facturas de compra"
          } desde el ERP.${extraMsg}`
        );
      } else {
        setSuccessMsg(
          `Todas las facturas de compra del ERP (${res.totalResolvedCount || 0}) ya se encuentran sincronizadas en esta liquidación.`
        );
      }

      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al sincronizar comprobantes desde el ERP.");
    } finally {
      setSyncingFromErp(false);
    }
  };

  const handleSaveDetails = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const parsedDetails = editableDetails.map((item) => ({
        ...item,
        totalFacturado: Number(item.totalFacturado || 0),
        creditos: Number(item.creditos || 0),
        debitos: Number(item.debitos || 0),
        ajustesOs: Number(item.ajustesOs || 0),
        pendientesCobro: Number(item.pendientesCobro || 0),
        pagosParcialesAnteriores: Number(item.pagosParcialesAnteriores || 0),
        ga: Number(item.ga || 0),
        ajusteRecupero: Number(item.ajusteRecupero || 0),
      }));

      const res = await updateLiquidationDetails(liq.id, parsedDetails, undefined, mesCarga, observaciones, deletedDetailIds, expediente, normaLegal);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      initialDetailsRef.current = editableDetails.map((item) => ({
        id: item.id,
        totalFacturado: Number(item.totalFacturado || 0),
        creditos: Number(item.creditos || 0),
        debitos: Number(item.debitos || 0),
        ajustesOs: Number(item.ajustesOs || 0),
        pendientesCobro: Number(item.pendientesCobro || 0),
        pagosParcialesAnteriores: Number(item.pagosParcialesAnteriores || 0),
        ga: Number(item.ga || 0),
        ajusteRecupero: Number(item.ajusteRecupero || 0),
      }));
      initialMesCargaRef.current = mesCarga || "";
      initialObservacionesRef.current = observaciones || "";
      initialExpedienteRef.current = expediente || "";
      initialNormaLegalRef.current = normaLegal || "";
      if (wasNotifiedBefore && hasUnsavedFinancialChanges) {
        setHasSavedFinancialModifications(true);
        setLiq((prev: any) => ({ ...prev, status: "RECTIFICADA_PENDIENTE" }));
      }
      setDeletedDetailIds([]);

      setSuccessMsg("Liquidación y facturas guardadas correctamente.");
      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al guardar los ajustes de liquidación.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExpedienteOnly = async () => {
    setSavingExpte(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await updateLiquidationExpediente(liq.id, expediente);
      if (res?.error) {
        setErrorMsg(res.error);
        return;
      }
      initialExpedienteRef.current = expediente || "";
      setLiq((prev: any) => ({ ...prev, expediente: expediente?.trim() || null }));
      setSuccessMsg("Número de expediente guardado correctamente.");
      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al guardar el número de expediente.");
    } finally {
      setSavingExpte(false);
    }
  };

  const handleSaveNormaLegalOnly = async () => {
    setSavingNormaLegal(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await updateLiquidationNormaLegal(liq.id, normaLegal);
      if (res?.error) {
        setErrorMsg(res.error);
        return;
      }
      initialNormaLegalRef.current = normaLegal || "";
      setLiq((prev: any) => ({
        ...prev,
        normaLegal: normaLegal?.trim() || null,
        ...(res.snapshotUrl ? { reporteDistribuidoUrl: res.snapshotUrl } : {}),
      }));
      setSuccessMsg("N° de norma legal guardado correctamente.");
      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al guardar el N° de norma legal.");
    } finally {
      setSavingNormaLegal(false);
    }
  };

  const handleSaveObservacionesOnly = async () => {
    setSavingObs(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await updateLiquidationObservaciones(liq.id, observaciones);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      initialObservacionesRef.current = observaciones || "";
      setSuccessMsg("Observaciones internas guardadas correctamente.");
      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al guardar las observaciones.");
    } finally {
      setSavingObs(false);
    }
  };

  const handleSaveAgentsDistribution = async () => {
    setSavingAgents(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    // Front-end exclusivity check
    const invalidExclusivity = agentDistRows.find(
      (r) => Number(r.honorarios || 0) > 0 && Number(r.sobreasignaciones || 0) > 0
    );

    if (invalidExclusivity) {
      setErrorMsg(
        `Regla de exclusividad: El profesional ${invalidExclusivity.nombre} no puede percibir Honorarios y Sobreasignación simultáneamente. Debe asignar solo uno de los dos conceptos.`
      );
      setSavingAgents(false);
      return;
    }

    try {
      const distPayload = agentDistRows.map((r) => ({
        idAgente: r.agentId,
        honorarios: Number(r.honorarios || 0),
        sobreasignacion: Number(r.sobreasignaciones || 0),
      }));

      const res = await saveLiquidacionPersonalDistributions(
        liq.id,
        distPayload,
        isHospitalUser && targetHospitalId ? Number(targetHospitalId) : undefined
      );
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      setSuccessMsg("Distribución de personal guardada correctamente (borrador en curso).");
      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al guardar la distribución individual de agentes.");
    } finally {
      setSavingAgents(false);
    }
  };

  const handleConfirmFinalizeHospitalDistribution = async () => {
    setFinalizingHospital(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const invalidExclusivity = agentDistRows.find(
      (r) => Number(r.honorarios || 0) > 0 && Number(r.sobreasignaciones || 0) > 0
    );

    if (invalidExclusivity) {
      setErrorMsg(
        `Regla de exclusividad: El profesional ${invalidExclusivity.nombre} no puede percibir Honorarios y Sobreasignación simultáneamente.`
      );
      setIsFinalizeModalOpen(false);
      setFinalizingHospital(false);
      return;
    }

    if (balanceRestante < 0) {
      setErrorMsg("El total asignado a personal supera el Neto a Distribuir disponible.");
      setIsFinalizeModalOpen(false);
      setFinalizingHospital(false);
      return;
    }

    try {
      const distPayload = agentDistRows.map((r) => ({
        idAgente: r.agentId,
        honorarios: Number(r.honorarios || 0),
        sobreasignacion: Number(r.sobreasignaciones || 0),
      }));

      const res = await finalizeHospitalDistributionAction(
        liq.id,
        distPayload,
        isHospitalUser && targetHospitalId ? Number(targetHospitalId) : undefined
      );

      if (res.error) {
        setErrorMsg(res.error);
        setIsFinalizeModalOpen(false);
        return;
      }

      const finAt = res.finalizedAt || new Date().toISOString();
      setLiq((prev: any) => ({
        ...prev,
        status: res.newStatus || prev.status,
        details: (prev.details || []).map((d: any) => ({
          ...d,
          distribucionFinalizadaAt: finAt,
        })),
      }));
      setIsFinalizeModalOpen(false);
      setSuccessMsg(
        "Distribución finalizada correctamente. La liquidación pasó a estado DISTRIBUIDO para su establecimiento."
      );
      router.refresh();
    } catch {
      setErrorMsg("Error al finalizar la distribución del establecimiento.");
      setIsFinalizeModalOpen(false);
    } finally {
      setFinalizingHospital(false);
    }
  };

  const handleSubmitHospitalRectificationRequest = async () => {
    const cleanMotivo = rectMotivoInput.trim();
    if (cleanMotivo.length < 5) {
      setErrorMsg("Debe detallar el motivo de la solicitud (al menos 5 caracteres).");
      return;
    }
    setSubmittingRectRequest(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await requestHospitalRectificationAction(liq.id, cleanMotivo);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.request) {
        setRectificationRequests((prev) => [res.request!, ...prev]);
      }
      setRectMotivoInput("");
      setIsRequestRectModalOpen(false);
      setSuccessMsg(
        "Solicitud de rectificación enviada a Administración. Recibirá una notificación y un correo electrónico cuando sea resuelta."
      );
      router.refresh();
    } catch {
      setErrorMsg("Error al enviar la solicitud de rectificación.");
    } finally {
      setSubmittingRectRequest(false);
    }
  };

  const handleResolveHospitalRectification = async (
    requestId: string,
    decision: "APROBADA" | "RECHAZADA"
  ) => {
    setResolvingRequestId(requestId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const obs = (adminObsByRequestId[requestId] || "").trim();
      const res = await resolveHospitalRectificationAction(requestId, decision, obs || undefined);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      if (res.request) {
        setRectificationRequests((prev) =>
          prev.map((r) => (r.id === requestId ? res.request! : r))
        );
      }

      if (decision === "APROBADA" && res.request) {
        const targetCuitClean = cleanCuit(res.request.hospitalCuit);
        setLiq((prev: any) => ({
          ...prev,
          status: res.newStatus || prev.status,
          details: (prev.details || []).map((d: any) => {
            const detCuit = cleanCuit(d.cuit || d.hospital?.cuit);
            if (targetCuitClean && detCuit === targetCuitClean) {
              return {
                ...d,
                distribucionFinalizadaAt: null,
                distribucionFinalizadaPorId: null,
              };
            }
            return d;
          }),
        }));
      }

      const emailNote = res.emailWarning
        ? ` (${res.emailWarning})`
        : res.emailSent
        ? " Se notificó en el portal y por correo electrónico al establecimiento."
        : " Se notificó en el portal al establecimiento.";

      setSuccessMsg(
        decision === "APROBADA"
          ? `Rectificación autorizada para ${res.request?.hospitalNombre || "el hospital"}.${emailNote}`
          : `Solicitud de rectificación rechazada para ${res.request?.hospitalNombre || "el hospital"}.${emailNote}`
      );
      router.refresh();
    } catch {
      setErrorMsg("Error al resolver la solicitud de rectificación.");
    } finally {
      setResolvingRequestId(null);
    }
  };

  const handleAssignToSelf = async () => {
    if (assigningSelf || goingBack) return;
    setAssigningSelf(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await assignLiquidationToSelfAction(liq.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      const nextName = res.createdByName || currentOperatorName;
      setLiq((prev: any) => ({ ...prev, createdByName: nextName }));
      setSuccessMsg(`Te asignaste la liquidación ${formatLiquidationCode(liq)} correctamente.`);
      router.refresh();
    } catch (e: any) {
      setErrorMsg(e?.message || "Error al asignar la liquidación.");
    } finally {
      setAssigningSelf(false);
    }
  };

  const handleUnassignFromSelf = async () => {
    if (assigningSelf || goingBack) return;
    setAssigningSelf(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await unassignLiquidationSelfAction(liq.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setLiq((prev: any) => ({ ...prev, createdByName: null }));
      setSuccessMsg(`Desasignaste la liquidación ${formatLiquidationCode(liq)}. Quedó libre para otro operador.`);
      router.refresh();
    } catch (e: any) {
      setErrorMsg(e?.message || "Error al desasignar la liquidación.");
    } finally {
      setAssigningSelf(false);
    }
  };

  const handleNotifyHospital = () => {
    if (goingBack || !hasInvoices) return;
    setIsNotifyModalOpen(true);
  };

  const handleConfirmNotification = async (payload: {
    recipients: string[];
    subject: string;
    message: string;
  }) => {
    if (goingBack || !hasInvoices) return;
    setNotifying(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const isRect = liq.status !== "PENDIENTE";

      // Si hay cambios pendientes sin guardar antes de rectificar, guardarlos en el servidor
      if (hasUnsavedChanges) {
        const parsedDetails = editableDetails.map((item) => ({
          ...item,
          totalFacturado: Number(item.totalFacturado || 0),
          creditos: Number(item.creditos || 0),
          debitos: Number(item.debitos || 0),
          ajustesOs: Number(item.ajustesOs || 0),
          pendientesCobro: Number(item.pendientesCobro || 0),
          pagosParcialesAnteriores: Number(item.pagosParcialesAnteriores || 0),
          ga: Number(item.ga || 0),
          ajusteRecupero: Number(item.ajusteRecupero || 0),
        }));

        const saveRes = await updateLiquidationDetails(
          liq.id,
          parsedDetails,
          undefined,
          mesCarga,
          observaciones,
          deletedDetailIds
        );
        if (saveRes.error) {
          setErrorMsg(saveRes.error);
          setNotifying(false);
          return;
        }
      }

      const res = await notifyHospital(liq.id, payload);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      const newStatus = isRect ? "RECTIFICADA" : "NOTIFICADO";
      if (res.warning) {
        setErrorMsg(res.warning);
      } else {
        setSuccessMsg(
          isRect
            ? "Liquidación rectificada y correo electrónico enviado a los hospitales con éxito."
            : "Hospitales notificados y correo electrónico enviado con éxito."
        );
      }
      setLiq((prev: any) => ({ ...prev, status: newStatus }));

      initialDetailsRef.current = editableDetails.map((item) => ({
        id: item.id,
        totalFacturado: Number(item.totalFacturado || 0),
        creditos: Number(item.creditos || 0),
        debitos: Number(item.debitos || 0),
        ajustesOs: Number(item.ajustesOs || 0),
        pendientesCobro: Number(item.pendientesCobro || 0),
        pagosParcialesAnteriores: Number(item.pagosParcialesAnteriores || 0),
        ga: Number(item.ga || 0),
        ajusteRecupero: Number(item.ajusteRecupero || 0),
      }));
      initialMesCargaRef.current = mesCarga || "";
      initialObservacionesRef.current = observaciones || "";
      setHasSavedFinancialModifications(false);
      setDeletedDetailIds([]);

      router.refresh();
    } catch (e: any) {
      setErrorMsg("Error al notificar a los establecimientos.");
    } finally {
      setNotifying(false);
    }
  };

  const ALLOWED_DEBIT_EXTENSIONS = [
    ".pdf",
    ".xlsx",
    ".xls",
    ".csv",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
  ];

  const getDebitFileInfo = (fileName?: string | null) => {
    const name = (fileName || "").toLowerCase();
    if (name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
      return {
        type: "excel",
        label: "Excel",
        icon: FileSpreadsheet,
        iconColor: "text-emerald-500",
        btnBg: "bg-emerald-600 hover:bg-emerald-500",
        badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
      };
    }
    if (name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".webp")) {
      return {
        type: "image",
        label: "Imagen",
        icon: ImageIcon,
        iconColor: "text-cyan-500",
        btnBg: "bg-cyan-600 hover:bg-cyan-500",
        badgeClass: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
      };
    }
    return {
      type: "pdf",
      label: "PDF",
      icon: FileText,
      iconColor: "text-red-500",
      btnBg: "bg-red-600 hover:bg-red-500",
      badgeClass: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30",
    };
  };

  const processFilesUpload = async (incomingFiles: FileList | File[]) => {
    const files = Array.from(incomingFiles).filter((f) => f && f.size > 0);
    if (files.length === 0) return;

    // Validate files
    for (const file of files) {
      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_DEBIT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      const hasValidMime =
        file.type === "application/pdf" ||
        file.type.startsWith("image/") ||
        file.type.includes("spreadsheet") ||
        file.type.includes("excel") ||
        file.type.includes("csv");

      if (!hasValidExt && !hasValidMime) {
        setErrorMsg(
          `El archivo "${file.name}" no es compatible. Por favor suba archivos PDF, planillas Excel (.xlsx, .xls) o Imágenes (PNG, JPG, WEBP).`
        );
        return;
      }

      const MAX_DEBIT_FILE_SIZE_MB = 10;
      if (file.size > MAX_DEBIT_FILE_SIZE_MB * 1024 * 1024) {
        setErrorMsg(
          `El archivo "${file.name}" excede el tamaño máximo permitido (${MAX_DEBIT_FILE_SIZE_MB} MB). Comprima o reduzca el archivo antes de subirlo.`
        );
        return;
      }
    }

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const formData = new FormData();
    formData.append("liquidationId", String(liq.id));
    files.forEach((f) => formData.append("files", f));

    try {
      const res = await uploadDebitsFile(formData);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      const count = files.length;
      setSuccessMsg(
        count === 1
          ? "Comprobante adjuntado y guardado correctamente."
          : `${count} comprobantes adjuntados y guardados correctamente.`
      );

      if (res.attachments && res.attachments.length > 0) {
        setAttachments((prev) => {
          const newAtts = res.attachments || [];
          const existingIds = new Set(newAtts.map((n: any) => n.id));
          return [...newAtts, ...prev.filter((p) => !existingIds.has(p.id))];
        });
      }
    } catch (e: any) {
      setErrorMsg("Error al subir los archivos a Cloudflare R2.");
    } finally {
      setUploading(false);
      setIsDraggingDebits(false);
    }
  };

  const handleFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processFilesUpload(files);
    }
    e.target.value = "";
  };

  const handleDeleteAttachment = async (attachmentId: string, fileName?: string) => {
    const confirmName = fileName ? ` "${fileName}"` : "";
    if (!confirm(`¿Está seguro de que desea eliminar el comprobante${confirmName}?`)) return;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await deleteDebitAttachment(attachmentId, liq.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setSuccessMsg("Comprobante de débitos eliminado correctamente.");

      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (e: any) {
      setErrorMsg("Error al eliminar el archivo.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAllFiles = async () => {
    if (!confirm("¿Está seguro de que desea eliminar TODOS los comprobantes de débitos adjuntos?")) return;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await deleteDebitsFile(liq.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setSuccessMsg("Todos los comprobantes de débitos fueron eliminados correctamente.");

      setAttachments([]);
    } catch (e: any) {
      setErrorMsg("Error al eliminar los archivos.");
    } finally {
      setUploading(false);
    }
  };

  const formatCurrency = (val: any) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(num);
  };

  // Para usuarios de hospital, liq.details ya llega filtrado por CUIT desde el servidor (page.tsx)
  const displayedDetails = liq.details || [];

  const currentDetails = displayedDetails;

  const round2 = (val: any) => Math.round((Number(val) || 0) * 100) / 100;

  // Compute live calculations from editable details
  const detailSumsRaw = currentDetails.reduce(
    (acc: any, detail: any) => {
      const edit = editableDetails.find((e) => e.id === detail.id) || {};
      const totalFact = Number(edit.totalFacturado ?? detail.totalFacturado ?? 0);
      const cred = Number(edit.creditos ?? detail.creditos ?? 0);
      const deb = Number(edit.debitos ?? detail.debitos ?? 0);
      const ajOs = Number(edit.ajustesOs ?? detail.ajustesOs ?? 0);
      const pend = Number(edit.pendientesCobro ?? detail.pendientesCobro ?? 0);
      const pagParc = Number(edit.pagosParcialesAnteriores ?? detail.pagosParcialesAnteriores ?? 0);
      const gaVal = Number(edit.ga ?? detail.ga ?? 0);
      const ajRec = Number(edit.ajusteRecupero ?? detail.ajusteRecupero ?? 0);

      const bruto = totalFact + cred - deb + ajOs - pend - pagParc;
      // Adelantos restan del neto a pagar, no suman
      const neto = bruto - gaVal - ajRec;

      return {
        totalFacturado: acc.totalFacturado + totalFact,
        creditos: acc.creditos + cred,
        debitos: acc.debitos + deb,
        ajustesOs: acc.ajustesOs + ajOs,
        pendientesCobro: acc.pendientesCobro + pend,
        pagosParcialesAnteriores: acc.pagosParcialesAnteriores + pagParc,
        brutoAPagar: acc.brutoAPagar + bruto,
        ga: acc.ga + gaVal,
        ajusteRecupero: acc.ajusteRecupero + ajRec,
        netoAPagar: acc.netoAPagar + neto,
        excedidosCount: acc.excedidosCount + (bruto < 0 ? 1 : 0),
      };
    },
    {
      totalFacturado: 0,
      creditos: 0,
      debitos: 0,
      ajustesOs: 0,
      pendientesCobro: 0,
      pagosParcialesAnteriores: 0,
      brutoAPagar: 0,
      ga: 0,
      ajusteRecupero: 0,
      netoAPagar: 0,
      excedidosCount: 0,
    }
  );

  const detailSums = {
    totalFacturado: round2(detailSumsRaw.totalFacturado),
    creditos: round2(detailSumsRaw.creditos),
    debitos: round2(detailSumsRaw.debitos),
    ajustesOs: round2(detailSumsRaw.ajustesOs),
    pendientesCobro: round2(detailSumsRaw.pendientesCobro),
    pagosParcialesAnteriores: round2(detailSumsRaw.pagosParcialesAnteriores),
    brutoAPagar: round2(detailSumsRaw.brutoAPagar),
    ga: round2(detailSumsRaw.ga),
    ajusteRecupero: round2(detailSumsRaw.ajusteRecupero),
    netoAPagar: round2(detailSumsRaw.netoAPagar),
  };

  const filteredDetails = currentDetails.filter((d: any) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const prestador = (d.prestadorNombre || d.hospital?.nombre || "").toLowerCase();
    const cuit = (d.cuit || d.hospital?.cuit || "").toLowerCase();
    const periodo = (d.periodo || liq.mesCarga || "").toLowerCase();
    const fcHospital = (d.fcHospital || `fc-${d.compraId || ""}`).toLowerCase();
    const localidad = (d.localidad || d.hospital?.code || "").toLowerCase();

    return (
      prestador.includes(q) ||
      cuit.includes(q) ||
      periodo.includes(q) ||
      fcHospital.includes(q) ||
      localidad.includes(q)
    );
  });

  // Filter agent distribution rows
  const filteredAgentRows = agentDistRows.filter((agent: any) => {
    if (!agentSearchQuery.trim()) return true;
    const q = agentSearchQuery.toLowerCase().trim();
    return (
      agent.nombre.toLowerCase().includes(q) ||
      (agent.hospitalNombre && agent.hospitalNombre.toLowerCase().includes(q)) ||
      agent.cuil.toLowerCase().includes(q) ||
      agent.cargo.toLowerCase().includes(q)
    );
  });

  // Ajuste dinámico de ancho mínimo por columna numérica según el número más largo cargado
  const computeNumericColMinWidth = (values: unknown[], minChars = 8) => {
    let maxChars = minChars;
    for (const val of values) {
      const str = String(getInputDisplayValue(val) ?? "");
      if (str.length > maxChars) {
        maxChars = str.length;
      }
    }
    return `calc(${maxChars + 2}ch + 1rem)`;
  };

  const editableById = new Map(editableDetails.map((item) => [item.id, item]));
  const detailColMinWidths = {
    totalFacturado: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).totalFacturado),
      9
    ),
    creditos: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).creditos),
      8
    ),
    debitos: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).debitos),
      8
    ),
    ajustesOs: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).ajustesOs),
      8
    ),
    pendientesCobro: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).pendientesCobro),
      8
    ),
    pagosParcialesAnteriores: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).pagosParcialesAnteriores),
      8
    ),
    ga: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).ga),
      9
    ),
    ajusteRecupero: computeNumericColMinWidth(
      filteredDetails.map((d: any) => (editableById.get(d.id) || d).ajusteRecupero),
      8
    ),
  };

  const agentColMinWidths = {
    honorarios: computeNumericColMinWidth(
      filteredAgentRows.map((a: any) => a.honorarios),
      10
    ),
    sobreasignaciones: computeNumericColMinWidth(
      filteredAgentRows.map((a: any) => a.sobreasignaciones),
      10
    ),
  };

  // Dynamic Live Header Metrics calculated from agent distribution with exact cent arithmetic
  const liveTotalHonorarios = round2(
    isHospitalUser
      ? agentDistRows.reduce((sum, r) => sum + (Number(r.honorarios) || 0), 0)
      : agentDistRows.length > 0
      ? agentDistRows.reduce((sum, r) => sum + (Number(r.honorarios) || 0), 0)
      : Number(liq.totalHonorarios || 0)
  );

  const liveTotalSobreasignaciones = round2(
    isHospitalUser
      ? agentDistRows.reduce((sum, r) => sum + (Number(r.sobreasignaciones) || 0), 0)
      : agentDistRows.length > 0
      ? agentDistRows.reduce((sum, r) => sum + (Number(r.sobreasignaciones) || 0), 0)
      : Number(liq.totalSobreasignaciones || 0)
  );

  const currentHospitalNeto = round2(detailSums.netoAPagar);
  const totalAsignadoPersonal = round2(liveTotalHonorarios + liveTotalSobreasignaciones);
  const liveTotalGastos = Math.max(0, round2(currentHospitalNeto - totalAsignadoPersonal));
  const liveTotalDistribuido = round2(totalAsignadoPersonal + liveTotalGastos);
  const balanceRestante = round2(currentHospitalNeto - totalAsignadoPersonal);
  const isExcedido = totalAsignadoPersonal > currentHospitalNeto;

  return (
    <div className="space-y-6 text-foreground">
      {/* HEADER ACTIONS BAR */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3 border-b border-border/80">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Button
            variant="outline"
            onClick={() => {
              setGoingBack(true);
              if (backHref) {
                router.push(backHref);
              } else if (isHospitalUser) {
                router.push("/dashboard/hospital-portal");
              } else {
                router.push("/dashboard/liquidations");
              }
            }}
            disabled={goingBack || saving || savingAgents}
            className="border-border cursor-pointer text-xs h-9 flex items-center gap-1.5 shrink-0 px-2.5 lg:px-3"
            title={backLabel || (isHospitalUser ? "Volver al Portal" : "Volver a Liquidaciones")}
          >
            {goingBack ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowLeft className="h-4 w-4" />
            )}
            <span className="hidden lg:inline">
              {backLabel || (isHospitalUser ? "Volver al Portal" : "Volver a Liquidaciones")}
            </span>
          </Button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-extrabold text-foreground flex items-center gap-2">
              <Calculator className="h-5 w-5 text-emerald-500 shrink-0" />
              <span className="break-words">
                Planilla de Liquidación y Débitos ({formatLiquidationCode(liq)})
              </span>
            </h2>
            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-foreground">Obra Social:</span>
              <span className="font-extrabold text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-500/25 break-words">
                {liq.rc?.cliente?.nombre || "Obra Social"}
              </span>
              {liq.rc?.cliente?.cuit && (
                <span className="font-mono text-3xs text-muted-foreground">
                  (CUIT: {liq.rc.cliente.cuit})
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap self-start md:self-center">
          {/* BOTÓN ASIGNARME / DESASIGNARME LIQUIDACIÓN (UEP Admin / Liquidador mientras esté editable) */}
          {!isHospitalUser && !isReadOnlyAuditorOnly && !isDistributed && !isClosed && (isAdmin || !wasNotifiedBefore) && (() => {
            const ownerName = String(liq.createdByName || "").trim();
            const isAssigned = ownerName.length > 0;
            const isAssignedToMe = Boolean(
              isAssigned &&
                currentOperatorName &&
                ownerName.toLowerCase() === currentOperatorName.toLowerCase()
            );

            if (isAssignedToMe) {
              return (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleUnassignFromSelf}
                  disabled={assigningSelf || saving || goingBack}
                  title="Desasignarte esta liquidación para dejarla libre a otro operador"
                  aria-label={assigningSelf ? "Liberando liquidación" : "Desasignarme"}
                  className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
                >
                  {assigningSelf ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                      <span className="hidden md:inline">Liberando...</span>
                    </>
                  ) : (
                    <>
                      <UserMinus className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden md:inline">Desasignarme</span>
                    </>
                  )}
                </Button>
              );
            }

            if (isAssigned) {
              return (
                <span
                  className="inline-flex items-center gap-1.5 h-8.5 px-2.5 md:px-3 rounded-md border border-border bg-muted/50 text-muted-foreground font-semibold text-xs max-w-[240px]"
                  title={`Esta liquidación está asignada a ${ownerName}. Solo ${ownerName} puede desasignarla.`}
                  aria-label={`Asignada a ${ownerName}`}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline truncate">Asignada a {ownerName}</span>
                </span>
              );
            }

            return (
              <Button
                type="button"
                variant="outline"
                onClick={handleAssignToSelf}
                disabled={assigningSelf || saving || goingBack}
                title="Asignarte esta liquidación como operador responsable"
                aria-label={assigningSelf ? "Asignando liquidación" : "Asignarme esta liquidación"}
                className="border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300 hover:bg-teal-500/20 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
              >
                {assigningSelf ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span className="hidden md:inline">Asignando...</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden md:inline">Asignarme esta liquidación</span>
                  </>
                )}
              </Button>
            );
          })()}

          {/* BOTÓN NOTIFICAR INICIAL (PENDIENTE) */}
          {!isHospitalUser && !isReadOnlyAuditorOnly && liq.status === "PENDIENTE" && (
            <Button
              onClick={handleNotifyHospital}
              disabled={notifying || saving || goingBack || !hasInvoices}
              title={
                !hasInvoices
                  ? "No se puede notificar: la liquidación no posee facturas ni hospitales vinculados"
                  : "Notificar liquidación a los hospitales"
              }
              aria-label={notifying ? "Notificando hospital" : "Notificar Hospital"}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-auto"
            >
              {notifying ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="hidden md:inline">Notificando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">Notificar Hospital</span>
                </>
              )}
            </Button>
          )}

          {/* BOTÓN NOTIFICAR RECTIFICACIÓN (Solo Administrador cuando la liquidación tenga rectificación pendiente o modificaciones financieras no notificadas) */}
          {!isHospitalUser && !isDistributed && !isClosed && isAdmin && (liq.status === "RECTIFICADA_PENDIENTE" || liq.status === "MODIFICADA" || isFinancialModified) && (
            <Button
              onClick={handleNotifyHospital}
              disabled={notifying || saving || goingBack || !hasInvoices}
              title={
                !hasInvoices
                  ? "No se puede notificar: la liquidación no posee facturas ni hospitales vinculados"
                  : "Notificar rectificación de montos a los efectores sanitarios"
              }
              aria-label={notifying ? "Rectificando liquidación" : "Notificar Rectificación"}
              className="bg-amber-600 hover:bg-amber-500 text-zinc-950 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs animate-in fade-in disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-auto"
            >
              {notifying ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="hidden md:inline">Rectificando...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">Notificar Rectificación</span>
                </>
              )}
            </Button>
          )}

          {/* BOTÓN DESCARGAR REPORTE PENDIENTE (SIEMPRE DISPONIBLE EN TODOS LOS ESTADOS) */}
          <Button
            variant="outline"
            onClick={handleDownloadPendingReport}
            disabled={downloadingReport || saving || goingBack}
            className="border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
            title="Descargar reporte en estado Pendiente (sin norma legal asignada)"
            aria-label="Reporte Pendiente"
          >
            {downloadingReport ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-500 shrink-0" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 text-blue-500 shrink-0" />
            )}
            <span className="hidden md:inline">Reporte Pendiente</span>
          </Button>

          {/* BOTÓN DESCARGAR REPORTE DISTRIBUIDO (SOLO CUANDO ESTÁ DISTRIBUIDA O FINALIZADA POR EL HOSPITAL) */}
          {(isDistributed || isHospitalFinalized) && (
            <Button
              variant="outline"
              onClick={handleTriggerDistributedDownload}
              disabled={downloadingReport || saving || goingBack}
              className="border-teal-500/30 text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
              title={
                isHospitalUser
                  ? "Descargar reporte de distribución correspondiente a su establecimiento"
                  : isReadOnlyAuditorOnly
                  ? "Descargar reporte oficial distribuido"
                  : "Asignar disposición ministerial y descargar reporte oficial distribuido"
              }
              aria-label="Reporte Distribuido"
            >
              {downloadingReport ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-500 shrink-0" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-teal-500 shrink-0" />
              )}
              <span className="hidden md:inline">Reporte Distribuido</span>
            </Button>
          )}

          {/* BOTÓN AUDITORÍA DE NOTIFICACIONES (EXCLUSIVO UEP) */}
          {!isHospitalUser && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNotificationAuditModalOpen(true)}
              disabled={goingBack}
              className="border-violet-500/30 text-violet-600 dark:text-violet-400 hover:bg-violet-500/10 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
              title="Ver auditoría de avisos enviados y confirmaciones de lectura"
              aria-label="Auditoría Avisos"
            >
              <Bell className="h-4 w-4 text-violet-500 shrink-0" />
              <span className="hidden md:inline">Auditoría Avisos</span>
              {notificationHistory.length > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-500/20 px-1 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                  {notificationHistory.length}
                </span>
              )}
            </Button>
          )}

          {attachments.length > 0 && (
            attachments.length === 1 ? (() => {
              const single = attachments[0];
              const fileInfo = getDebitFileInfo(single.fileName);
              const Icon = fileInfo.icon;
              return (
                <a
                  href={single.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 h-8.5 px-2.5 md:px-3 text-white rounded-md font-bold text-xs transition-colors shadow-xs cursor-pointer",
                    fileInfo.btnBg
                  )}
                  title={single.fileName || `Descargar comprobante (${fileInfo.label})`}
                  aria-label={`Descargar Débitos (${fileInfo.label})`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden md:inline">Descargar Débitos ({fileInfo.label})</span>
                </a>
              );
            })() : (
              <Button
                variant="outline"
                onClick={() => setIsAttachmentsModalOpen(true)}
                className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold gap-1.5 text-xs h-8.5 px-2.5 md:px-3 cursor-pointer shadow-xs"
                title="Ver y descargar los comprobantes de débitos adjuntos"
                aria-label={`Comprobantes (${attachments.length})`}
              >
                <FileDown className="h-4 w-4 text-emerald-500 shrink-0" />
                <span className="hidden md:inline">Comprobantes</span>
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/20 px-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  {attachments.length}
                </span>
              </Button>
            )
          )}
          <span
            className={cn(
              "text-2xs font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider border",
              getLiquidationStatusBadge(effectiveDisplayStatus)
            )}
          >
            {getLiquidationStatusConfig(effectiveDisplayStatus).label}
          </span>
        </div>
      </div>

      {/* BANNER INFORMATIVO: LIQUIDACIÓN DISTRIBUIDA */}
      {isReadOnlyAuditorOnly && (
        <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <Lock className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Modo Auditor / Contable (Solo lectura):</strong> puede consultar el detalle completo de la liquidación, revisar adjuntos, ver la auditoría de avisos y descargar reportes oficiales, pero no realizar modificaciones.
          </p>
        </div>
      )}

      {(isDistributed || isHospitalFinalized) && (
        <div className="rounded-lg border border-teal-500/30 bg-teal-500/10 p-3.5 text-xs text-teal-800 dark:text-teal-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs animate-fade-in">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold">
                {isHospitalUser ? "Distribución Finalizada (DISTRIBUIDO)" : "Liquidación Distribuida"}
              </p>
              <p className="text-3xs text-muted-foreground mt-0.5 leading-relaxed break-words">
                {isHospitalUser
                  ? `Su establecimiento finalizó la distribución de fondos${
                      hospitalFinalizedAt
                        ? ` el ${new Date(hospitalFinalizedAt).toLocaleString("es-AR", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}`
                        : ""
                    }. Ya puede descargar su Reporte Distribuido desde la cabecera.`
                  : "Esta liquidación ya ha sido distribuida por los establecimientos de salud. No admite modificaciones ni nuevas notificaciones."}
              </p>
            </div>
          </div>

          {isHospitalUser && !isClosed && !myPendingRectification && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRectMotivoInput("");
                setIsRequestRectModalOpen(true);
              }}
              className="w-full sm:w-auto shrink-0 border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold gap-1.5 text-xs h-8.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span>Solicitar Rectificación</span>
            </Button>
          )}
        </div>
      )}

      {/* ESTADO DE SOLICITUD DE RECTIFICACIÓN PARA EL HOSPITAL */}
      {isHospitalUser && myPendingRectification && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5 shadow-xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <p className="font-bold">Solicitud de rectificación pendiente de autorización</p>
            <p className="text-3xs text-muted-foreground leading-relaxed break-words">
              Enviada el{" "}
              {new Date(myPendingRectification.solicitadoAt).toLocaleString("es-AR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
              . Una vez que un Administrador la autorice, recibirá un aviso y podrá modificar Honorarios y Sobreasignaciones.
            </p>
            <p className="text-3xs text-foreground bg-background/70 border border-amber-500/25 rounded-md px-2.5 py-1.5 break-words">
              <strong>Motivo enviado:</strong> {myPendingRectification.motivo}
            </p>
          </div>
        </div>
      )}

      {isHospitalUser && !isHospitalFinalized && myLatestRectification?.estado === "APROBADA" && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3.5 text-xs text-blue-800 dark:text-blue-200 flex items-start gap-2.5 shadow-xs">
          <CheckCircle2 className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold">Rectificación autorizada por Administración</p>
            <p className="text-3xs text-muted-foreground leading-relaxed break-words">
              Ya puede modificar la carga de Honorarios y Sobreasignaciones. Al terminar, vuelva a presionar <strong>Finalizar Distribución</strong>.
              {myLatestRectification.observacionAdmin
                ? ` · Observación: ${myLatestRectification.observacionAdmin}`
                : ""}
            </p>
          </div>
        </div>
      )}

      {isHospitalUser && isHospitalFinalized && !myPendingRectification && myLatestRectification?.estado === "RECHAZADA" && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5 shadow-xs">
          <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold">Última solicitud de rectificación rechazada</p>
            <p className="text-3xs text-muted-foreground leading-relaxed break-words">
              Resuelta por {myLatestRectification.resueltoPorNombre || "Administración"}
              {myLatestRectification.observacionAdmin
                ? `: "${myLatestRectification.observacionAdmin}"`
                : "."}
            </p>
          </div>
        </div>
      )}

      {/* PANEL DE AUTORIZACIÓN DE RECTIFICACIONES PENDIENTES (SOLO ADMINISTRADOR) */}
      {isAdmin && !isHospitalUser && pendingRectificationRequests.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <h3 className="text-xs sm:text-sm font-extrabold">
                Solicitudes de Rectificación de Hospitales ({pendingRectificationRequests.length})
              </h3>
            </div>
            <span className="text-3xs text-muted-foreground">
              Solo Administradores pueden autorizar o rechazar
            </span>
          </div>

          <div className="space-y-3">
            {pendingRectificationRequests.map((req) => {
              const isResolvingThis = resolvingRequestId === req.id;
              return (
                <div
                  key={req.id}
                  className="rounded-lg border border-amber-500/30 bg-card p-3.5 space-y-3 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-foreground break-words">
                        {req.hospitalNombre}
                      </p>
                      <p className="text-3xs text-muted-foreground font-mono">
                        CUIT: {formatCuit(req.hospitalCuit)} &bull; Solicitó: {req.solicitadoPorNombre || "Hospital"} &bull;{" "}
                        {new Date(req.solicitadoAt).toLocaleString("es-AR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <span className="inline-flex items-center self-start px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 shrink-0">
                      Pendiente de autorización
                    </span>
                  </div>

                  <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs text-foreground break-words">
                    <span className="text-3xs font-bold uppercase tracking-wider text-muted-foreground block mb-0.5">
                      Motivo informado por el hospital:
                    </span>
                    {req.motivo}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Input
                      type="text"
                      value={adminObsByRequestId[req.id] || ""}
                      onChange={(e) =>
                        setAdminObsByRequestId((prev) => ({
                          ...prev,
                          [req.id]: e.target.value,
                        }))
                      }
                      disabled={resolvingRequestId !== null}
                      placeholder="Observación o respuesta para el hospital (opcional)..."
                      className="h-9 text-xs bg-background border-border flex-1 min-w-0"
                    />
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={resolvingRequestId !== null || isClosed}
                        onClick={() => handleResolveHospitalRectification(req.id, "RECHAZADA")}
                        className="w-full sm:w-auto h-9 border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold gap-1.5 text-xs cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5 shrink-0" />
                        <span>Rechazar</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={resolvingRequestId !== null || isClosed}
                        onClick={() => handleResolveHospitalRectification(req.id, "APROBADA")}
                        className="w-full sm:w-auto h-9 bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1.5 text-xs cursor-pointer"
                      >
                        {isResolvingThis ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                            <span>Procesando...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Autorizar Rectificación</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* BANNER INFORMATIVO PARA LIQUIDADORES EN LIQUIDACIONES NOTIFICADAS */}
      {!isHospitalUser && !isReadOnlyAuditorOnly && wasNotifiedBefore && !isAdmin && !isDistributed && !isClosed && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5 shadow-xs animate-fade-in">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Liquidación en modo sólo lectura</p>
            <p className="text-3xs text-muted-foreground mt-0.5 leading-relaxed">
              Esta liquidación ya fue notificada a los establecimientos de salud (Estado: <strong className="text-foreground">{getLiquidationStatusConfig(liq.status).label}</strong>). Las modificaciones y rectificaciones posteriores están reservadas exclusivamente para los Administradores Generales.
            </p>
          </div>
        </div>
      )}

      {/* FEEDBACK MESSAGES */}
      {errorMsg && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* SECTION 1 - CABECERA DE LIQUIDACIÓN */}
      <Card className="border-border bg-card shadow-sm">
        <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 text-xs">
          {/* COL 1: Obra Social Destacada */}
          <div className="space-y-1.5 sm:col-span-1">
            <span className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-emerald-500" />
              Obra Social
            </span>
            <div className="p-3 rounded-lg bg-emerald-500/10 dark:bg-emerald-950/20 border border-emerald-500/25 space-y-1">
              <p className="font-extrabold text-foreground text-xs leading-snug">
                {liq.rc.cliente?.nombre || "Obra Social"}
              </p>
              {liq.rc.cliente?.cuit && (
                <p className="font-mono text-3xs text-muted-foreground font-semibold">
                  CUIT: {liq.rc.cliente.cuit}
                </p>
              )}
            </div>
          </div>

          {/* COL 2: Liquidación N° & Liquidador */}
          <div className="space-y-2">
            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-bold">Liquidación N°</span>
              <p className="font-mono font-bold text-foreground text-sm">
                {formatLiquidationCode(liq)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-bold">ID Transacción</span>
              <p className="font-mono font-bold text-foreground text-sm">
                {liq.rc?.id || liq.rcId || "N/A"}
              </p>
            </div>
            {!isHospitalUser && liq.createdByName && liq.createdByName.trim() !== "" && (
              <div className="flex items-center gap-1.5 text-3xs text-muted-foreground pt-1">
                <User className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>Liquidado por: <strong className="text-foreground font-semibold">{liq.createdByName}</strong></span>
              </div>
            )}
          </div>

          {/* COL 3: Recibo UEP & Mes Carga */}
          <div className="space-y-2">
            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-bold">Recibo UEP</span>
              <p className="font-mono font-bold text-foreground text-sm">
                {liq.rc.puntoVenta}-{liq.rc.numero}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold">Mes Carga</Label>
                <Input
                  disabled={isLockedForLiquidationEdits}
                  type="text"
                  value={mesCarga}
                  onChange={(e) => setMesCarga(e.target.value)}
                  placeholder="06/2026"
                  className="h-8 text-xs bg-background border-border font-semibold text-foreground max-w-[130px] placeholder:text-muted-foreground/75 disabled:opacity-75"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1">
                    <FileText className="h-3 w-3 text-emerald-500" />
                    N° Expediente
                  </Label>
                  {(expediente || "") !== initialExpedienteRef.current && !isHospitalUser && !isReadOnlyAuditorOnly && (
                    <Button
                      size="sm"
                      type="button"
                      onClick={handleSaveExpedienteOnly}
                      disabled={savingExpte}
                      className="h-5 px-1.5 text-3xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1 cursor-pointer animate-in fade-in"
                    >
                      {savingExpte ? <RefreshCw className="h-2.5 w-2.5 animate-spin" /> : <Save className="h-2.5 w-2.5" />}
                      Guardar
                    </Button>
                  )}
                </div>
                <Input
                  disabled={isHospitalUser || isReadOnlyAuditorOnly}
                  type="text"
                  value={expediente}
                  onChange={(e) => setExpediente(e.target.value)}
                  placeholder="316-0000/2026"
                  className="h-8 text-xs bg-background border-border font-mono font-semibold text-foreground max-w-[170px] placeholder:text-muted-foreground/75 disabled:opacity-75"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1">
                    <Scale className="h-3 w-3 text-cyan-500" />
                    N° Norma Legal
                  </Label>
                  {(normaLegal || "") !== initialNormaLegalRef.current && !isHospitalUser && !isReadOnlyAuditorOnly && (
                    <Button
                      size="sm"
                      type="button"
                      onClick={handleSaveNormaLegalOnly}
                      disabled={savingNormaLegal}
                      className="h-5 px-1.5 text-3xs bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-1 cursor-pointer animate-in fade-in"
                    >
                      {savingNormaLegal ? <RefreshCw className="h-2.5 w-2.5 animate-spin" /> : <Save className="h-2.5 w-2.5" />}
                      Guardar
                    </Button>
                  )}
                </div>
                <Input
                  disabled={isHospitalUser || isReadOnlyAuditorOnly}
                  type="text"
                  value={normaLegal}
                  onChange={(e) => setNormaLegal(e.target.value)}
                  placeholder={isDistributed ? "Disp N° XXX" : "Sin asignar"}
                  className="h-8 text-xs bg-background border-border font-mono font-semibold text-foreground max-w-[170px] placeholder:text-muted-foreground/75 disabled:opacity-75"
                />
              </div>
            </div>

            {/* FC Ventas unificadas associated with this receipt */}
            {liq.rc?.appliedAsRc && liq.rc.appliedAsRc.length > 0 && (
              <div className="bg-muted/40 p-2 rounded-lg border border-border/30 text-[10px] space-y-1 max-h-[80px] overflow-y-auto">
                <span className="text-[9px] text-muted-foreground uppercase font-bold block">
                  FC Ventas Asociadas:
                </span>
                <div className="flex flex-wrap gap-1">
                  {liq.rc.appliedAsRc.map((app: any) => {
                    const fc = app.fc;
                    if (!fc) return null;
                    return (
                      <span
                        key={app.id}
                        className="inline-block px-1.5 py-0.5 bg-background border border-border/40 font-mono font-bold text-foreground rounded text-3xs"
                      >
                        {fc.puntoVenta}-{String(fc.numero).padStart(8, "0")}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* DEBITS ATTACHMENTS & DRAG-AND-DROP MODULE */}
          <div className="space-y-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-1 flex-wrap">
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold flex items-center gap-1">
                <UploadCloud className="h-3.5 w-3.5" />
                Comprobantes de Débitos {attachments.length > 0 && `(${attachments.length})`}
              </span>
              <span className="text-[9px] text-muted-foreground font-mono">
                PDF • Excel • Imagen
              </span>
            </div>

            {/* Hidden native input for browsing multiple files */}
            <input
              ref={debitsFileInputRef}
              type="file"
              multiple
              accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,image/*,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={handleFilesChange}
              className="hidden"
              disabled={uploading}
            />

            {/* List of uploaded files if any */}
            {attachments.length > 0 && (
              <div className="max-h-[130px] overflow-y-auto space-y-1.5 pr-0.5 custom-scrollbar mt-1">
                {attachments.map((att: any, idx: number) => {
                  const fileInfo = getDebitFileInfo(att.fileName);
                  const Icon = fileInfo.icon;
                  return (
                    <div
                      key={att.id || idx}
                      className="flex items-center justify-between gap-1.5 p-1.5 rounded-md bg-background/80 border border-border/60 shadow-xs hover:border-emerald-500/30 transition-colors"
                    >
                      <a
                        href={att.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1.5 min-w-0 flex-1 hover:underline text-xs font-semibold text-foreground hover:text-emerald-600 dark:hover:text-emerald-400"
                        title={att.fileName || "Ver archivo adjunto"}
                      >
                        <Icon className={cn("h-3.5 w-3.5 shrink-0", fileInfo.iconColor)} />
                        <span className="truncate">{att.fileName || "Comprobante"}</span>
                      </a>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={cn(
                            "text-[9px] uppercase font-bold px-1 py-0.2 rounded border",
                            fileInfo.badgeClass
                          )}
                        >
                          {fileInfo.label}
                        </span>
                        {!isReadOnlyAuditorOnly && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAttachment(att.id, att.fileName)}
                            disabled={uploading}
                            title="Eliminar este comprobante"
                            className="text-muted-foreground hover:text-red-500 cursor-pointer p-0.5 rounded transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Drag-and-drop dropzone (hidden for read-only Auditor / Contable) */}
            {!isReadOnlyAuditorOnly ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploading) setIsDraggingDebits(true);
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploading) setIsDraggingDebits(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingDebits(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingDebits(false);
                  if (uploading) return;
                  const droppedFiles = Array.from(e.dataTransfer.files || []);
                  if (droppedFiles.length > 0) processFilesUpload(droppedFiles);
                }}
                onClick={() => {
                  if (!uploading) debitsFileInputRef.current?.click();
                }}
                className={cn(
                  "relative flex flex-col items-center justify-center p-2 rounded-lg border-2 border-dashed transition-all cursor-pointer text-center select-none mt-1",
                  isDraggingDebits
                    ? "border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/30 scale-[1.01]"
                    : "border-emerald-500/30 hover:border-emerald-500/60 bg-emerald-500/5 hover:bg-emerald-500/10",
                  attachments.length > 0 ? "py-2" : "py-3"
                )}
              >
                {uploading ? (
                  <div className="flex items-center justify-center gap-1.5 py-1">
                    <RefreshCw className="h-4 w-4 animate-spin text-emerald-500" />
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Subiendo archivo(s)...
                    </span>
                  </div>
                ) : isDraggingDebits ? (
                  <div className="flex items-center justify-center gap-1.5 py-1 animate-pulse">
                    <UploadCloud className="h-5 w-5 text-emerald-500" />
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      ¡Soltá los archivos aquí!
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-0.5">
                    <div className="flex items-center gap-1 text-xs font-bold text-foreground">
                      <UploadCloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {attachments.length > 0 ? "Agregar más comprobantes" : "Arrastrá archivos aquí"} o{" "}
                        <span className="text-emerald-600 dark:text-emerald-400 underline">examinar</span>
                      </span>
                    </div>
                    <p className="text-[9px] text-muted-foreground font-medium">
                      Múltiples archivos permitidos (PDF, Excel, JPG, PNG · Máx. 10 MB c/u)
                    </p>
                  </div>
                )}
              </div>
            ) : (
              attachments.length === 0 && (
                <p className="text-3xs text-muted-foreground italic text-center py-3">
                  Sin comprobantes de débitos adjuntos.
                </p>
              )
            )}
          </div>

          {/* OBSERVACIONES DEL LIQUIDADOR (Estrictamente uso interno para operadores y administradores - solo lectura para Auditor / Contable) */}
          {!isHospitalUser && (
            <div className="md:col-span-2 xl:col-span-4 mt-1 pt-3 border-t border-border/60">
              <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-500" />
                  Observaciones de la Liquidación (Uso Interno)
                </Label>
                <div className="flex items-center gap-2">
                  <span className="text-3xs text-muted-foreground">
                    {isReadOnlyAuditorOnly
                      ? "Solo lectura • Auditor / Contable"
                      : "Editable en todos los estados • Exclusivo UEP"}
                  </span>
                  {!isReadOnlyAuditorOnly && (observaciones || "") !== initialObservacionesRef.current && (
                    <Button
                      size="sm"
                      type="button"
                      onClick={handleSaveObservacionesOnly}
                      disabled={savingObs}
                      className="h-6 px-2.5 text-3xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1 cursor-pointer shadow-xs animate-in fade-in"
                    >
                      {savingObs ? (
                        <>
                          <RefreshCw className="h-3 w-3 animate-spin" />
                          Guardando...
                        </>
                      ) : (
                        <>
                          <Save className="h-3 w-3" />
                          Guardar Observaciones
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
              <textarea
                disabled={isReadOnlyAuditorOnly || saving || savingObs}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder={
                  isReadOnlyAuditorOnly
                    ? "Sin observaciones registradas."
                    : "Escriba notas u observaciones sobre esta liquidación (ej. débitos acordados, acuerdos con la O.S., etc.)..."
                }
                rows={2}
                className="w-full text-xs bg-background border border-border rounded-lg p-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-75 resize-y font-normal"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECTION 1.5 - CABECERA DE TOTALES Y DISTRIBUCIÓN (HONORARIOS, SOBREASIGNACIÓN, GASTOS, NETO) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* TOTAL HONORARIOS */}
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="p-4 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                Total Honorarios
              </span>
              <span className="p-1.5 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400">
                <Stethoscope className="h-4 w-4" />
              </span>
            </div>
            <div>
              <p className="text-xl font-extrabold text-teal-600 dark:text-teal-400 font-mono">
                {formatCurrency(liveTotalHonorarios)}
              </p>
              <p className="text-3xs text-muted-foreground mt-0.5">
                Suma individual de médicos / profesionales
              </p>
            </div>
          </CardContent>
        </Card>

        {/* TOTAL SOBREASIGNACIÓN */}
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="p-4 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                Total Sobreasignación
              </span>
              <span className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div>
              <p className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                {formatCurrency(liveTotalSobreasignaciones)}
              </p>
              <p className="text-3xs text-muted-foreground mt-0.5">
                Suma individual de sobreasignación al personal
              </p>
            </div>
          </CardContent>
        </Card>

        {/* TOTAL GASTOS */}
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="p-4 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                Total Gastos
              </span>
              <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Building2 className="h-4 w-4" />
              </span>
            </div>
            <div>
              <p className="text-xl font-extrabold text-amber-600 dark:text-amber-400 font-mono">
                {formatCurrency(liveTotalGastos)}
              </p>
              <p className="text-3xs text-muted-foreground mt-0.5">
                Gastos de funcionamiento del establecimiento
              </p>
            </div>
          </CardContent>
        </Card>

        {/* BALANCE Y NETO */}
        <Card
          className={cn(
            "border-border bg-card shadow-sm",
            isExcedido && "border-red-500/50 bg-red-500/5"
          )}
        >
          <CardContent className="p-4 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                Neto a Distribuir / Balance
              </span>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full font-bold text-3xs border",
                  isExcedido
                    ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                    : totalAsignadoPersonal === currentHospitalNeto && currentHospitalNeto > 0
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                )}
              >
                {isExcedido
                  ? "Excedido"
                  : totalAsignadoPersonal === currentHospitalNeto && currentHospitalNeto > 0
                  ? "100% Distribuido"
                  : "Distribuido"}
              </span>
            </div>
            <div>
              <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                {formatCurrency(currentHospitalNeto)}
              </p>
              <div className="flex items-center justify-between mt-1 text-3xs">
                <span className="text-muted-foreground">
                  Restante:{" "}
                  <strong
                    className={cn(
                      balanceRestante < 0
                        ? "text-red-500"
                        : "text-foreground font-bold"
                    )}
                  >
                    {formatCurrency(balanceRestante)}
                  </strong>
                </span>
                <span className="text-muted-foreground">
                  Total Dist.: <strong>{formatCurrency(liveTotalDistribuido)}</strong>
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* CIRCUITO ERP + DETALLE FACTURADO EN CBTESITEMS (Solo operadores UEP) */}
      {!isHospitalUser && (
        <ErpFcItemsPanel
          circuit={erpCircuit}
          erpFcItems={erpFcItems}
          rcImporteTotal={Number(liq.rc?.importe || 0)}
          detailsCount={(liq.details || []).length}
          canEdit={!isLockedForLiquidationEdits}
          onOpenBulkImport={() => setIsBulkHospitalModalOpen(true)}
          onOpenRgaAssistant={() => setIsRgaAssistantModalOpen(true)}
        />
      )}

      {/* SECTION 2 - TABLA DE LIQUIDACIÓN POR HOSPITAL / PRESTADOR */}
      <Card className="border-border bg-card">
        <CardHeader className="p-4 pb-3 border-b border-border/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-emerald-500" />
                Renglones de Liquidación por Hospital / Prestador
              </CardTitle>
              {detailSumsRaw.excedidosCount > 0 && (
                <span
                  title="Hay renglones con Bruto a Pagar negativo"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400 border border-red-200 dark:border-red-900/50"
                >
                  <AlertTriangle className="h-3 w-3 text-red-600 dark:text-red-400 shrink-0" />
                  {detailSumsRaw.excedidosCount} {detailSumsRaw.excedidosCount === 1 ? "renglón excedido" : "renglones excedidos"}
                </span>
              )}
            </div>
            <CardDescription className="text-3xs text-muted-foreground mt-0.5">
              {isHospitalUser
                ? "Valores calculados para su establecimiento de salud."
                : isReadOnlyAuditorOnly
                ? "Vista de auditoría contable (solo lectura). Los montos y comprobantes no pueden modificarse con este perfil."
                : "Complete las celdas numéricas o seleccione el porcentaje de gastos para cada Obra Social."}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isHospitalUser && !isLockedForLiquidationEdits && (liq.details || []).length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSyncFromErp}
                disabled={syncingFromErp || saving || goingBack}
                className="h-8 text-3xs px-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-bold gap-1.5 cursor-pointer shrink-0"
                title="Buscar en el ERP (IdTransaccionFacturaVta y CbtesItems) facturas de hospitales faltantes"
              >
                <RefreshCw className={cn("h-3.5 w-3.5 shrink-0", syncingFromErp && "animate-spin")} />
                <span>{syncingFromErp ? "Sincronizando..." : "Sincronizar ERP"}</span>
              </Button>
            )}

            {!isHospitalUser && !isLockedForLiquidationEdits && (liq.details || []).length > 0 && (
              <div className="flex items-center gap-1.5 bg-muted/50 border border-border rounded-lg p-1 px-2 text-3xs">
                <Percent className="h-3.5 w-3.5 text-blue-500" />
                <span className="font-semibold text-muted-foreground whitespace-nowrap">GA Global:</span>
                <select
                  value={globalGaPercent}
                  onChange={(e) => setGlobalGaPercent(e.target.value)}
                  className="h-7 text-3xs bg-background border border-border rounded px-1 font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="0">0%</option>
                  <option value="3">3%</option>
                  <option value="4">4%</option>
                  <option value="5">5%</option>
                  <option value="6">6% (Default)</option>
                  <option value="7">7%</option>
                  <option value="8">8%</option>
                  <option value="10">10%</option>
                  <option value="12">12%</option>
                  <option value="15">15%</option>
                  <option value="20">20%</option>
                  <option value="custom">Otro %</option>
                </select>
                {globalGaPercent === "custom" && (
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    placeholder="%"
                    value={customGlobalGaPercent}
                    onChange={(e) => setCustomGlobalGaPercent(e.target.value)}
                    className="w-14 h-7 text-3xs px-1 text-right bg-background border-border font-semibold"
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleApplyGlobalGaPercent}
                  disabled={saving}
                  className="h-7 text-3xs px-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/30 font-bold"
                >
                  Aplicar a Todos
                </Button>
              </div>
            )}

            {!isHospitalUser && (liq.details || []).length > 0 && (
              <SearchBar
                placeholder="Buscar por hospital, CUIT, período o FC..."
                value={searchQuery}
                onChange={setSearchQuery}
                size="sm"
                className="w-full sm:w-64"
              />
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {(!liq.details || liq.details.length === 0) ? (
            <div className="p-4 sm:p-8 md:p-10 flex flex-col items-center justify-center">
              <div className="w-full max-w-lg rounded-xl bg-amber-500/10 border border-amber-500/30 p-5 sm:p-7 flex flex-col items-center text-center space-y-3.5 shadow-sm">
                <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-amber-500/20 border border-amber-500/35 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 shadow-inner">
                  <AlertTriangle className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
                <div className="space-y-1.5 w-full">
                  <h4 className="font-bold text-foreground text-sm sm:text-base tracking-tight">
                    {erpCircuit.usesComprasTable
                      ? "Sin comprobantes de compras vinculados en el ERP"
                      : `Circuito ${erpCircuit.label}: sin compras individuales en ERP`}
                  </h4>
                  <p className="text-muted-foreground text-xs leading-relaxed max-w-md mx-auto break-words">
                    {erpCircuit.usesComprasTable ? (
                      <>
                        Las Facturas de Venta asociadas a este cobro aún no tienen compras vinculadas cargadas en la planilla (campo{" "}
                        <code className="text-3xs font-mono bg-muted/80 px-1.5 py-0.5 rounded border border-border/60">
                          IdTransaccionFacturaVta
                        </code>{" "}
                        o detalle en{" "}
                        <code className="text-3xs font-mono bg-muted/80 px-1.5 py-0.5 rounded border border-border/60">
                          CbtesItems
                        </code>
                        ).
                      </>
                    ) : (
                      erpCircuit.description
                    )}
                  </p>
                  <p className="text-muted-foreground/80 text-3xs leading-relaxed max-w-sm mx-auto break-words">
                    {erpCircuit.code === "RGA"
                      ? "Utilice el Asistente RGA para vincular cada legajo de CbtesItems con su hospital validado por CUIT, o importe un Excel."
                      : !erpCircuit.usesComprasTable
                      ? "Importe el desglose por establecimiento pegando desde Excel o subiendo un archivo (.xlsx / .csv), o agregue filas manualmente."
                      : "Puede sincronizar automáticamente las facturas de hospitales desde el ERP, importar un Excel o agregarlas manualmente a continuación."}
                  </p>
                </div>

                {!isLockedForLiquidationEdits && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5 w-full">
                    {!isHospitalUser && erpCircuit.code === "RGA" && erpFcItems.some((i) => i.importeTotal > 0) && (
                      <Button
                        type="button"
                        onClick={() => setIsRgaAssistantModalOpen(true)}
                        disabled={saving || syncingFromErp}
                        className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-500 text-white font-bold gap-2 text-xs sm:text-sm h-9 px-4 cursor-pointer shadow-md transition-all active:scale-95"
                      >
                        <Sparkles className="h-4 w-4 shrink-0" />
                        <span>Abrir Asistente RGA (ERP)</span>
                      </Button>
                    )}
                    {!isHospitalUser && erpCircuit.usesComprasTable && (
                      <Button
                        type="button"
                        onClick={handleSyncFromErp}
                        disabled={syncingFromErp || saving || goingBack}
                        className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 text-xs sm:text-sm h-9 px-4 cursor-pointer shadow-md transition-all active:scale-95"
                      >
                        <RefreshCw className={cn("h-4 w-4 shrink-0", syncingFromErp && "animate-spin")} />
                        <span>{syncingFromErp ? "Sincronizando ERP..." : "Sincronizar Compras desde ERP"}</span>
                      </Button>
                    )}
                    {!isHospitalUser && (
                      <Button
                        type="button"
                        variant={erpCircuit.code !== "RGA" && !erpCircuit.usesComprasTable ? "default" : "outline"}
                        onClick={() => setIsBulkHospitalModalOpen(true)}
                        disabled={saving || syncingFromErp}
                        className={cn(
                          "w-full sm:w-auto font-bold gap-2 text-xs sm:text-sm h-9 px-4 cursor-pointer transition-all active:scale-95",
                          erpCircuit.code !== "RGA" && !erpCircuit.usesComprasTable
                            ? "bg-emerald-600 hover:bg-emerald-500 text-zinc-950 shadow-md"
                            : "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                        )}
                      >
                        <UploadCloud className="h-4 w-4 shrink-0" />
                        <span>Importar Hospitales (Excel / Pegar)</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddManualDetail}
                      disabled={saving || syncingFromErp}
                      className="w-full sm:w-auto border-border text-foreground hover:bg-muted font-bold gap-2 text-xs sm:text-sm h-9 px-4 cursor-pointer transition-all active:scale-95"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Agregar Factura Manualmente</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/50 text-muted-foreground">
                    <TableRow className="hover:bg-transparent border-border">
                      <TableHead className="font-semibold text-3xs uppercase py-2">PRESTADOR</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase">CUIT N°</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase">LOCALIDAD</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase">PERIODO</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase">FC N° HOSP.</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">TOTAL FACT.</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">CRÉDITOS</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">DÉBITOS</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">AJUSTES O.S.</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">PEND. COBRO</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">PAGOS PARC. ANT.</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">BRUTO A PAGAR</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">GA (% / $)</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">ADELANTOS</TableHead>
                      <TableHead className="font-semibold text-3xs uppercase text-right">NETO A DISTRIBUIR</TableHead>
                      {!isLockedForLiquidationEdits && <TableHead className="w-10 text-center"></TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDetails.length === 0 ? (
                      <TableRow className="border-border">
                        <TableCell colSpan={isLockedForLiquidationEdits ? 15 : 16} className="text-center py-10">
                          <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-center space-y-2">
                            <div className="h-9 w-9 rounded-full bg-muted/80 flex items-center justify-center text-muted-foreground mb-1">
                              <Search className="h-4 w-4" />
                            </div>
                            <p className="font-semibold text-foreground text-xs">
                              No se encontraron renglones que coincidan con la búsqueda.
                            </p>
                            <p className="text-muted-foreground text-3xs">
                              Pruebe con otro término de búsqueda o limpie el filtro.
                            </p>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                  filteredDetails.map((detail: any) => {
                    const editState = editableDetails.find((item) => item.id === detail.id) || {};
                    const isManualRow = !detail.compraId || detail.isNew || String(detail.id).startsWith("manual-");
                    const totalFact = Number(editState.totalFacturado ?? detail.totalFacturado ?? 0);
                    const cred = Number(editState.creditos ?? detail.creditos ?? 0);
                    const deb = Number(editState.debitos ?? detail.debitos ?? 0);
                    const ajOs = Number(editState.ajustesOs ?? detail.ajustesOs ?? 0);
                    const pend = Number(editState.pendientesCobro ?? detail.pendientesCobro ?? 0);
                    const pagParc = Number(editState.pagosParcialesAnteriores ?? detail.pagosParcialesAnteriores ?? 0);
                    const gaVal = Number(editState.ga ?? detail.ga ?? 0);
                    const ajRec = Number(editState.ajusteRecupero ?? detail.ajusteRecupero ?? 0);

                    const bruto = totalFact + cred - deb + ajOs - pend - pagParc;
                    // Adelantos restan del neto a pagar, no suman
                    const neto = bruto - gaVal - ajRec;
                    const isExcedido = bruto < 0;

                    return (
                      <TableRow
                        key={detail.id}
                        className={cn(
                          "border-border text-foreground text-xs transition-colors",
                          isExcedido
                            ? "bg-red-500/[0.04] hover:bg-red-500/[0.08] dark:bg-red-500/[0.07] dark:hover:bg-red-500/[0.12] border-l-2 border-l-red-500/80 animate-row-shake relative"
                            : "hover:bg-muted/40"
                        )}
                      >
                        <TableCell className="font-semibold text-3xs min-w-[170px] max-w-[220px] whitespace-normal break-words py-2">
                          <div className="flex items-start gap-1.5">
                            {isExcedido && (
                              <span
                                title="Renglón excedido: El bruto a pagar es negativo"
                                className="mt-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300 border border-red-200 dark:border-red-900/50 shrink-0 animate-row-shake"
                              >
                                <AlertTriangle className="h-2.5 w-2.5 text-red-600 dark:text-red-400 shrink-0" />
                                Excedido
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              {!isHospitalUser && isManualRow ? (
                                <select
                                  disabled={isLockedForLiquidationEdits || saving}
                                  value={editState.hospitalId ? String(editState.hospitalId) : (detail.hospitalId ? String(detail.hospitalId) : "")}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const selectedId = parseInt(val, 10);
                                    const selectedHosp = hospitals.find((h: any) => h.id === selectedId || h.idPrestador === selectedId);
                                    if (selectedHosp) {
                                      const hid = selectedHosp.idPrestador || selectedHosp.id;
                                      const hname = selectedHosp.descripcion || selectedHosp.nombre;
                                      const hcuit = selectedHosp.cuit ? String(selectedHosp.cuit) : "";
                                      const hloc = selectedHosp.localidad || "CAPITAL";

                                      setEditableDetails((prev) =>
                                        prev.map((item) =>
                                          item.id === detail.id
                                            ? {
                                                ...item,
                                                hospitalId: hid,
                                                prestadorNombre: hname,
                                                cuit: hcuit,
                                                localidad: hloc,
                                              }
                                            : item
                                        )
                                      );
                                      setLiq((prev: any) => ({
                                        ...prev,
                                        details: (prev.details || []).map((d: any) =>
                                          d.id === detail.id
                                            ? {
                                                ...d,
                                                hospitalId: hid,
                                                prestadorNombre: hname,
                                                cuit: hcuit,
                                                localidad: hloc,
                                              }
                                            : d
                                        ),
                                      }));
                                    }
                                  }}
                                  className="w-full h-8 text-2xs bg-background border border-border rounded px-1.5 py-0.5 text-foreground font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer disabled:opacity-75"
                                >
                                  <option value="">-- Seleccionar Hospital --</option>
                                  {hospitals.map((h: any) => (
                                    <option key={h.id} value={String(h.id)}>
                                      {h.descripcion || h.nombre}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                detail.prestadorNombre || detail.hospital?.nombre || "Hospital"
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-3xs text-muted-foreground whitespace-nowrap">
                          {!isHospitalUser && isManualRow ? (
                            <Input
                              type="text"
                              placeholder="CUIT"
                              disabled={isLockedForLiquidationEdits || saving}
                              value={editState.cuit ?? detail.cuit ?? ""}
                              onChange={(e) => handleDetailInputChange(detail.id, "cuit", e.target.value)}
                              className="w-24 h-8 text-3xs font-mono bg-background border-border disabled:opacity-75"
                            />
                          ) : (
                            detail.hospital?.cuit || detail.cuit || "-"
                          )}
                        </TableCell>
                        <TableCell className="text-3xs text-muted-foreground whitespace-nowrap">
                          {!isHospitalUser && isManualRow ? (
                            <Input
                              type="text"
                              placeholder="Localidad"
                              disabled={isLockedForLiquidationEdits || saving}
                              value={editState.localidad ?? detail.localidad ?? "CAPITAL"}
                              onChange={(e) => handleDetailInputChange(detail.id, "localidad", e.target.value)}
                              className="w-24 h-8 text-3xs bg-background border-border disabled:opacity-75"
                            />
                          ) : (
                            detail.localidad || "CAPITAL"
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-3xs text-muted-foreground whitespace-nowrap">
                          {!isHospitalUser && isManualRow ? (
                            <Input
                              type="text"
                              placeholder={liq.mesCarga || "oct-25"}
                              disabled={isLockedForLiquidationEdits || saving}
                              value={editState.periodo ?? detail.periodo ?? liq.mesCarga ?? ""}
                              onChange={(e) => handleDetailInputChange(detail.id, "periodo", e.target.value)}
                              className="w-20 h-8 text-3xs font-mono bg-background border-border disabled:opacity-75"
                            />
                          ) : (
                            detail.periodo || liq.mesCarga || "-"
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-3xs font-semibold whitespace-nowrap">
                          {!isHospitalUser && isManualRow ? (
                            <Input
                              type="text"
                              placeholder="FC-0001-00012345"
                              disabled={isLockedForLiquidationEdits || saving}
                              value={editState.fcHospital ?? detail.fcHospital ?? ""}
                              onChange={(e) => handleDetailInputChange(detail.id, "fcHospital", e.target.value)}
                              className="w-32 h-8 text-3xs font-mono font-semibold bg-background border-border disabled:opacity-75"
                            />
                          ) : (
                            detail.fcHospital || `FC-${detail.compraId || ""}`
                          )}
                        </TableCell>

                        {/* TOTAL FACTURADO */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.totalFacturado)}
                            onChange={(e) => handleDetailInputChange(detail.id, "totalFacturado", e.target.value)}
                            style={{ minWidth: detailColMinWidths.totalFacturado }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* CREDITOS (Suma -> Verde) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.creditos)}
                            onChange={(e) => handleDetailInputChange(detail.id, "creditos", e.target.value)}
                            style={{ minWidth: detailColMinWidths.creditos }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-emerald-600 dark:text-emerald-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* DEBITOS (Resta -> Rojo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.debitos)}
                            onChange={(e) => handleDetailInputChange(detail.id, "debitos", e.target.value)}
                            style={{ minWidth: detailColMinWidths.debitos }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-red-600 dark:text-red-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* AJUSTES OS (Verde si positivo, Rojo si negativo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.ajustesOs)}
                            onChange={(e) => handleDetailInputChange(detail.id, "ajustesOs", e.target.value)}
                            style={{ minWidth: detailColMinWidths.ajustesOs }}
                            className={cn(
                              "w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
                              ajOs < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"
                            )}
                          />
                        </TableCell>

                        {/* PENDIENTES COBRO (Resta -> Rojo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.pendientesCobro)}
                            onChange={(e) => handleDetailInputChange(detail.id, "pendientesCobro", e.target.value)}
                            style={{ minWidth: detailColMinWidths.pendientesCobro }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-red-600 dark:text-red-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* PAGOS PARCIALES ANTERIORES (Resta -> Rojo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.pagosParcialesAnteriores)}
                            onChange={(e) => handleDetailInputChange(detail.id, "pagosParcialesAnteriores", e.target.value)}
                            style={{ minWidth: detailColMinWidths.pagosParcialesAnteriores }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-red-600 dark:text-red-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* BRUTO A PAGAR */}
                        <TableCell
                          className={cn(
                            "text-right font-mono tabular-nums font-bold text-3xs px-2 py-1 whitespace-nowrap",
                            isExcedido ? "text-red-600 dark:text-red-400 font-extrabold" : "text-foreground"
                          )}
                        >
                          <div className="flex flex-col items-end justify-center gap-0.5">
                            <span>{formatCurrency(bruto)}</span>
                            {isExcedido && (
                              <span
                                title="Excedido: el bruto a pagar es menor a cero"
                                className="inline-flex items-center gap-1 text-[9px] font-medium px-1.5 py-0.2 rounded bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200/60 dark:border-red-900/40 animate-row-shake"
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
                                Excedido
                              </span>
                            )}
                          </div>
                        </TableCell>

                        {/* GA (Resta -> Rojo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          {(() => {
                            const rowGaPercent =
                              editState.gaPercent !== undefined &&
                              editState.gaPercent !== "" &&
                              !isNaN(Number(editState.gaPercent))
                                ? Number(editState.gaPercent)
                                : bruto > 0
                                ? Number(((gaVal / bruto) * 100).toFixed(2))
                                : 0;

                            const standardPcts = [0, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20];
                            const isCustomPct = !standardPcts.includes(rowGaPercent);

                            return (
                              <div
                                className="flex flex-col gap-1"
                                style={{ minWidth: detailColMinWidths.ga }}
                              >
                                <div className="flex items-center justify-end gap-1">
                                  <select
                                    disabled={isLockedForLiquidationEdits || saving}
                                    value={String(rowGaPercent)}
                                    onChange={(e) => handleGaPercentChange(detail.id, e.target.value)}
                                    className="h-5 text-[10px] bg-muted/70 hover:bg-muted border border-border/80 rounded px-1 text-muted-foreground font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer disabled:opacity-60"
                                    title="Porcentaje de Gastos (GA)"
                                  >
                                    {isCustomPct && (
                                      <option value={String(rowGaPercent)}>
                                        {rowGaPercent}%
                                      </option>
                                    )}
                                    <option value="0">0%</option>
                                    <option value="3">3%</option>
                                    <option value="4">4%</option>
                                    <option value="5">5%</option>
                                    <option value="6">6%</option>
                                    <option value="7">7%</option>
                                    <option value="8">8%</option>
                                    <option value="10">10%</option>
                                    <option value="12">12%</option>
                                    <option value="15">15%</option>
                                    <option value="20">20%</option>
                                  </select>
                                </div>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  disabled={isLockedForLiquidationEdits || saving}
                                  value={getInputDisplayValue(editState.ga)}
                                  onChange={(e) => handleDetailInputChange(detail.id, "ga", e.target.value)}
                                  className="w-full text-right h-7 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-red-600 dark:text-red-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                              </div>
                            );
                          })()}
                        </TableCell>

                        {/* ADELANTOS (Resta -> Rojo) */}
                        <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={isLockedForLiquidationEdits || saving}
                            value={getInputDisplayValue(editState.ajusteRecupero)}
                            onChange={(e) => handleDetailInputChange(detail.id, "ajusteRecupero", e.target.value)}
                            style={{ minWidth: detailColMinWidths.ajusteRecupero }}
                            className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-red-600 dark:text-red-400 focus-visible:ring-emerald-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </TableCell>

                        {/* NETO A PAGAR */}
                        <TableCell
                          className={cn(
                            "text-right font-mono tabular-nums font-extrabold text-2xs px-2 py-1 rounded whitespace-nowrap",
                            isExcedido || neto < 0
                              ? "text-red-600 dark:text-red-400 bg-red-500/10"
                              : "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                          )}
                        >
                          {formatCurrency(neto)}
                        </TableCell>

                        {/* ACCIONES (ELIMINAR) */}
                        {!isLockedForLiquidationEdits && (
                          <TableCell className="text-center px-1 py-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => handleRemoveDetail(detail.id)}
                              disabled={saving}
                              className="h-7 w-7 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                              title="Eliminar factura"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* BARRA INFERIOR DE ACCIONES DE FACTURA (AGREGAR MANUAL / IMPORTAR / ASISTENTE RGA) */}
          {!isLockedForLiquidationEdits && (
            <div className="p-3 border-t border-border/80 bg-muted/20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddManualDetail}
                  disabled={saving}
                  className="border-dashed border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold gap-1.5 text-xs h-8.5 cursor-pointer shadow-sm w-full sm:w-auto"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar Factura Manualmente
                </Button>
                {!isHospitalUser && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsBulkHospitalModalOpen(true)}
                    disabled={saving}
                    className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold gap-1.5 text-xs h-8.5 cursor-pointer shadow-sm w-full sm:w-auto"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    Importar Hospitales (Excel / Pegar)
                  </Button>
                )}
                {!isHospitalUser && erpCircuit.code === "RGA" && erpFcItems.some((i) => i.importeTotal > 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsRgaAssistantModalOpen(true)}
                    disabled={saving}
                    className="border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 font-bold gap-1.5 text-xs h-8.5 cursor-pointer shadow-sm w-full sm:w-auto"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Asistente RGA (ERP)
                  </Button>
                )}
              </div>
              <span className="text-3xs text-muted-foreground font-mono self-center">
                {liq.details?.length || 0} factura(s) en esta liquidación
              </span>
            </div>
          )}
        </>
      )}
    </CardContent>
      </Card>

      {/* SECTION 3 - DISTRIBUCIÓN INDIVIDUAL DE MÉDICOS Y PERSONAL (SISPER) */}
      {(isHospitalUser || agentDistRows.length > 0) && (
        <Card className="border-border bg-card shadow-sm w-full max-w-full overflow-hidden">
          <CardHeader className="p-3.5 sm:p-4 pb-3 border-b border-border/80 flex flex-col gap-3">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-teal-500 shrink-0" />
                  <span className="break-words">
                    Distribución Individual por Personal de Salud (SISPER)
                  </span>
                </CardTitle>
                <CardDescription className="text-3xs text-muted-foreground mt-0.5 break-words">
                  {isHospitalUser
                    ? `Añada los agentes del período (${liq.periodMes || ""}/${liq.periodAnio || ""}) y asigne sus honorarios o sobreasignaciones individuales.`
                    : "Distribuciones de honorarios y sobreasignaciones consolidadas cargadas por los establecimientos de salud."}
                </CardDescription>
              </div>
            </div>

            {/* SELECCIÓN Y AGREGADO DE AGENTES MEDIANTE MODAL (SOLO HOSPITAL MIENTRAS ESTÉ ABIERTA) */}
            {isHospitalUser && !isAgentEditingLocked && (
              <>
                <div
                  className={cn(
                    "flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-lg border",
                    canLoadFromSisper
                      ? "bg-muted/40 border-border"
                      : "bg-rose-500/10 border-rose-500/35"
                  )}
                >
                  <div className="text-xs flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "inline-flex h-2 w-2 rounded-full shrink-0",
                          canLoadFromSisper ? "bg-emerald-500" : "bg-rose-500"
                        )}
                      />
                      <span className="break-words text-foreground font-medium">
                        {canLoadFromSisper
                          ? "Buscá agentes activos de tu establecimiento o usá Carga Masiva para asignar la distribución."
                          : "Carga de personal bloqueada: nómina SISPER desactualizada."}
                      </span>
                      {!canLoadFromSisper && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-800 dark:text-rose-200 border border-rose-500/40">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {agentsPeriodOrigin === "expired"
                            ? `Nómina vencida${sisperPeriodLabel ? ` · ${sisperPeriodLabel}` : ""}`
                            : "Sin nómina cargada"}
                        </span>
                      )}
                    </div>
                    {!canLoadFromSisper && sisperStatusMessage && (
                      <p className="text-[11px] pl-4 break-words leading-snug text-rose-700 dark:text-rose-300">
                        {sisperStatusMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsBulkModalOpen(true)}
                      disabled={savingAgents || !canLoadFromSisper}
                      className="w-full sm:w-auto border-teal-500/40 bg-teal-500/5 hover:bg-teal-500/15 text-teal-700 dark:text-teal-300 font-bold gap-1.5 h-9 px-3.5 text-xs shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                      <span>Carga Masiva</span>
                    </Button>

                    <Button
                      type="button"
                      onClick={() => {
                        setSelectedAgentIdsInModal([]);
                        setModalSearchInput("");
                        setSubmittedSearchQuery("");
                        setHasSearched(false);
                        setIsAddModalOpen(true);
                      }}
                      disabled={savingAgents || !canLoadFromSisper}
                      className="w-full sm:w-auto bg-teal-600 hover:bg-teal-500 text-zinc-950 font-bold gap-1.5 h-9 px-3.5 text-xs shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>Añadir Agentes</span>
                    </Button>
                  </div>
                </div>

                {/* MODAL HÍBRIDO DE CARGA MASIVA (PEGAR DESDE EXCEL O SUBIR PLANTILLA) */}
                <BulkDistributionModal
                  open={isBulkModalOpen}
                  onOpenChange={setIsBulkModalOpen}
                  netoLimit={currentHospitalNeto}
                  existingTotalAssigned={totalAsignadoPersonal}
                  existingAgentsCount={agentDistRows.length}
                  preferredEmpresaId={targetHospitalId}
                  onApply={handleApplyBulkDistribution}
                />

                {/* MODAL DE BÚSQUEDA Y SELECCIÓN DE AGENTES */}
                <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
                  <DialogContent className="border-border bg-card text-card-foreground w-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] sm:max-w-3xl md:max-w-4xl max-h-[88dvh] flex flex-col gap-0 p-0 overflow-hidden shadow-2xl rounded-2xl">
                    <DialogHeader className="p-4 sm:p-5 pb-3.5 border-b border-border bg-muted/15 pr-10 text-left shrink-0">
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                          <UserPlus className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <DialogTitle className="text-sm sm:text-lg font-bold text-foreground break-words">
                            Seleccionar Agentes para la Liquidación
                          </DialogTitle>
                          <DialogDescription className="text-xs text-muted-foreground mt-0.5 break-words">
                            Escriba el nombre, CUIL o legajo y presione <strong>Buscar</strong> para desplegar y seleccionar agentes.
                          </DialogDescription>
                        </div>
                      </div>
                    </DialogHeader>

                    {/* Search Form & Toolbar */}
                    <div className="p-3.5 sm:p-5 border-b border-border bg-muted/20 space-y-3 shrink-0">
                      <form
                        onSubmit={handleSingleSearchSubmit}
                        className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full"
                      >
                        <div className="relative flex-1 w-full">
                          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            type="text"
                            placeholder="Buscar por apellido, nombre, CUIL o legajo..."
                            value={modalSearchInput}
                            onChange={(e) => setModalSearchInput(e.target.value)}
                            className="pl-10 pr-9 bg-card border-border text-foreground text-sm h-11 w-full rounded-xl focus-visible:ring-1 focus-visible:ring-teal-500 shadow-xs"
                          />
                          {modalSearchInput && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalSearchInput("");
                                setSubmittedSearchQuery("");
                                setHasSearched(false);
                              }}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        <Button
                          type="submit"
                          disabled={!modalSearchInput.trim() || isSearchingServer}
                          className="w-full sm:w-auto bg-teal-600 hover:bg-teal-500 text-zinc-950 font-bold gap-1.5 h-11 px-5 text-xs shrink-0 cursor-pointer rounded-xl shadow-xs"
                        >
                          {isSearchingServer ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Search className="h-4 w-4" />
                          )}
                          Buscar
                        </Button>
                      </form>

                      {(() => {
                        const availableInModal = modalAgents.filter(
                          (ag: any) => !agentDistRows.some((r) => r.agentId === (ag.idAgente || ag.id))
                        );

                        const hasQuery = hasSearched && submittedSearchQuery.length > 0;
                        let filteredInModal: any[] = [];

                        if (hasQuery) {
                          const q = submittedSearchQuery.toLowerCase().trim();
                          filteredInModal = availableInModal.filter((ag: any) => {
                            const nombre = (ag.nombre || "").toLowerCase();
                            const cuil = (ag.cuil || "").toLowerCase();
                            const legajo = (ag.legajo || "").toLowerCase();
                            const cargo = (ag.cargo || "").toLowerCase();
                            const hospital = (ag.hospitalNombre || "").toLowerCase();
                            return (
                              nombre.includes(q) ||
                              cuil.includes(q) ||
                              legajo.includes(q) ||
                              cargo.includes(q) ||
                              hospital.includes(q)
                            );
                          });
                        }

                        const visibleIds = filteredInModal.map((ag: any) => ag.idAgente || ag.id);
                        const allVisibleSelected =
                          visibleIds.length > 0 && visibleIds.every((id: number) => selectedAgentIdsInModal.includes(id));

                        return (
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-0.5">
                            <div className="flex items-center gap-2.5">
                              {selectedAgentIdsInModal.length > 0 ? (
                                <span className="font-bold px-2.5 py-1 rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300">
                                  {selectedAgentIdsInModal.length} seleccionado(s)
                                </span>
                              ) : (
                                <span className="text-muted-foreground text-xs">
                                  {hasQuery
                                    ? `${filteredInModal.length} resultado(s) encontrados`
                                    : "Ingrese un término y haga clic en Buscar"}
                                </span>
                              )}
                              {hasQuery && selectedAgentIdsInModal.length > 0 && (
                                <span className="text-muted-foreground text-xs">
                                  ({filteredInModal.length} encontrados)
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {hasQuery && visibleIds.length > 0 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleSelectAllVisibleInModal(visibleIds)}
                                  className="h-8 text-xs px-3 border-border cursor-pointer font-medium"
                                >
                                  {allVisibleSelected ? "Deseleccionar visibles" : "Seleccionar todos los visibles"}
                                </Button>
                              )}

                              {selectedAgentIdsInModal.length > 0 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setSelectedAgentIdsInModal([])}
                                  className="h-8 text-xs px-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  Limpiar Selección
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* List of Agents */}
                    <div className="flex-1 overflow-y-auto max-h-[50vh] p-4 sm:p-5 space-y-2.5">
                      {(() => {
                        const availableInModal = modalAgents.filter(
                          (ag: any) => !agentDistRows.some((r) => r.agentId === (ag.idAgente || ag.id))
                        );

                        const hasQuery = hasSearched && submittedSearchQuery.length > 0;

                        // If user has not performed a search yet
                        if (!hasQuery) {
                          // If some agents were already selected, show them for quick reference/toggling
                          const selectedAgents = availableInModal.filter((ag: any) =>
                            selectedAgentIdsInModal.includes(ag.idAgente || ag.id)
                          );

                          if (selectedAgents.length > 0) {
                            return (
                              <div className="space-y-3">
                                <div className="text-xs font-semibold text-muted-foreground flex items-center gap-2 px-1">
                                  <CheckCircle2 className="h-4 w-4 text-teal-500" />
                                  <span>Profesionales seleccionados ({selectedAgents.length}):</span>
                                </div>
                                {selectedAgents.map((ag: any) => {
                                  const agId = ag.idAgente || ag.id;
                                  return (
                                    <div
                                      key={`selected-${agId}-${ag.legajo}`}
                                      onClick={() => handleToggleAgentInModal(agId)}
                                      className="flex items-center justify-between p-3.5 rounded-xl cursor-pointer border bg-teal-500/10 border-teal-500/50 shadow-xs ring-1 ring-teal-500/20 text-xs sm:text-sm select-none"
                                    >
                                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                        <input
                                          type="checkbox"
                                          checked={true}
                                          onChange={() => {}}
                                          className="h-5 w-5 rounded border-border text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <p className="font-bold text-foreground text-sm truncate">{ag.nombre}</p>
                                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                                            {ag.legajo && (
                                              <span className="px-2 py-0.5 rounded bg-muted/80 font-mono text-xs">
                                                Legajo: <strong className="text-foreground">{ag.legajo}</strong>
                                              </span>
                                            )}
                                            {ag.cuil && (
                                              <span className="px-2 py-0.5 rounded bg-muted/80 font-mono text-xs">
                                                CUIL: <strong className="text-foreground">{ag.cuil}</strong>
                                              </span>
                                            )}
                                            {!isHospitalUser && ag.hospitalNombre && (
                                              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
                                                {ag.hospitalNombre}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="shrink-0 ml-3">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-teal-600 text-white shadow-xs">
                                          <Check className="h-3.5 w-3.5" />
                                          Seleccionado
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          }

                          return (
                            <div className="py-14 text-center flex flex-col items-center justify-center gap-3 text-muted-foreground">
                              <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground/80">
                                <Search className="h-6 w-6" />
                              </div>
                              <div className="max-w-xs space-y-1">
                                <p className="font-semibold text-foreground text-sm">
                                  Buscador de Agentes
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  Ingrese un apellido, nombre, CUIL o legajo y haga clic en Buscar.
                                </p>
                              </div>
                            </div>
                          );
                        }

                        const q = submittedSearchQuery.toLowerCase().trim();
                        const filteredInModal = availableInModal.filter((ag: any) => {
                          const nombre = (ag.nombre || "").toLowerCase();
                          const cuil = (ag.cuil || "").toLowerCase();
                          const legajo = (ag.legajo || "").toLowerCase();
                          const cargo = (ag.cargo || "").toLowerCase();
                          const hospital = (ag.hospitalNombre || "").toLowerCase();
                          return (
                            nombre.includes(q) ||
                            cuil.includes(q) ||
                            legajo.includes(q) ||
                            cargo.includes(q) ||
                            hospital.includes(q)
                          );
                        });

                        return (
                          <div className="space-y-3">
                            {filteredInModal.length === 0 ? (
                              <div className="py-14 text-center text-xs text-muted-foreground">
                                No se encontraron agentes que coincidan con &ldquo;
                                <strong className="text-foreground">{submittedSearchQuery}</strong>
                                &rdquo;.
                              </div>
                            ) : (
                              filteredInModal.map((ag: any) => {
                                const agId = ag.idAgente || ag.id;
                                const isSelected = selectedAgentIdsInModal.includes(agId);

                                return (
                                  <div
                                    key={`${agId}-${ag.legajo}`}
                                    onClick={() => handleToggleAgentInModal(agId)}
                                    className={cn(
                                      "flex items-center justify-between p-3.5 sm:p-4 rounded-xl cursor-pointer transition-all duration-150 border text-xs sm:text-sm select-none",
                                      isSelected
                                        ? "bg-teal-500/10 border-teal-500/50 shadow-xs ring-1 ring-teal-500/20"
                                        : "bg-card border-border/80 hover:bg-muted/40 hover:border-border shadow-2xs"
                                    )}
                                  >
                                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => {}} // handled by row click
                                        className="h-5 w-5 rounded border-border text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-bold text-foreground text-sm truncate">
                                          {ag.nombre}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                                          {ag.legajo && (
                                            <span className="px-2 py-0.5 rounded bg-muted/80 font-mono text-xs">
                                              Legajo: <strong className="text-foreground">{ag.legajo}</strong>
                                            </span>
                                          )}
                                          {ag.cuil && (
                                            <span className="px-2 py-0.5 rounded bg-muted/80 font-mono text-xs">
                                              CUIL: <strong className="text-foreground">{ag.cuil}</strong>
                                            </span>
                                          )}
                                          {!isHospitalUser && ag.hospitalNombre && (
                                            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
                                              {ag.hospitalNombre}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="shrink-0 ml-3">
                                      <span
                                        className={cn(
                                          "inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full transition-colors",
                                          isSelected
                                            ? "bg-teal-600 text-white shadow-xs"
                                            : "bg-muted text-muted-foreground"
                                        )}
                                      >
                                        {isSelected && <Check className="h-3.5 w-3.5" />}
                                        {isSelected ? "Seleccionado" : "Elegir"}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Dialog Footer */}
                    <DialogFooter className="mx-0 mb-0 p-3.5 sm:p-5 border-t border-border bg-muted/10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsAddModalOpen(false)}
                        className="w-full sm:w-auto text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        onClick={handleConfirmAddAgentsFromModal}
                        disabled={selectedAgentIdsInModal.length === 0}
                        className="w-full sm:w-auto bg-teal-600 hover:bg-teal-500 text-zinc-950 font-bold text-xs h-9 px-4 cursor-pointer gap-1.5 shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Añadir {selectedAgentIdsInModal.length > 0 ? `(${selectedAgentIdsInModal.length})` : ""} a la Liquidación
                        </span>
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            )}

            {agentDistRows.length > 0 && (
              <div className="w-full min-w-0">
                <SearchBar
                  placeholder="Buscar agente por nombre, CUIL o legajo..."
                  value={agentSearchQuery}
                  onChange={setAgentSearchQuery}
                  onClear={() => setAgentSearchQuery("")}
                  size="default"
                  className="w-full min-w-0"
                />
              </div>
            )}
          </CardHeader>

          <CardContent className="p-0">
            {/* VISTA MÓVIL (TARJETAS RESPONSIVAS SIN DESBORDES) */}
            <div className="block md:hidden divide-y divide-border">
              {filteredAgentRows.length === 0 ? (
                <div className="px-4 py-8 text-center text-muted-foreground text-xs break-words">
                  {agentSearchQuery.trim()
                    ? "No se encontraron agentes que coincidan con la búsqueda."
                    : isHospitalUser
                    ? "La lista de distribución está vacía. Seleccione arriba los agentes del período para añadirlos uno por uno."
                    : "Aún no se han registrado distribuciones de agentes por parte de los establecimientos de salud para esta liquidación."}
                </div>
              ) : (
                filteredAgentRows.map((agent: any) => {
                  const totalAgente =
                    Number(agent.honorarios || 0) +
                    Number(agent.sobreasignaciones || 0);

                  return (
                    <div
                      key={`mobile-${agent.agentId}-${agent.idEmpresa || agent.legajo}`}
                      className="p-3.5 space-y-3 bg-card"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-foreground text-xs sm:text-sm break-words leading-snug">
                            {agent.nombre || `Agente #${agent.agentId}`}
                          </p>
                          {!isHospitalUser && agent.hospitalNombre && (
                            <p className="text-[11px] text-muted-foreground font-medium mt-0.5 break-words">
                              {agent.hospitalNombre}
                            </p>
                          )}
                        </div>

                        {isHospitalUser && !isAgentEditingLocked && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={savingAgents || finalizingHospital}
                            onClick={() => handleRemoveAgent(agent.agentId)}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                            title="Quitar de la lista de distribución"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                            Honorarios ($)
                          </label>
                          {isHospitalUser && !isAgentEditingLocked ? (
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={savingAgents || finalizingHospital}
                              value={getInputDisplayValue(agent.honorarios)}
                              onChange={(e) =>
                                handleAgentInputChange(agent.agentId, "honorarios", e.target.value)
                              }
                              placeholder="0.00"
                              className="w-full text-right h-9 text-xs bg-background border-border font-semibold text-teal-600 dark:text-teal-400 focus-visible:ring-teal-500 disabled:opacity-75 px-2.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          ) : (
                            <div className="h-9 px-2.5 rounded-md border border-border bg-muted/30 flex items-center justify-end font-mono text-xs font-semibold text-teal-600 dark:text-teal-400">
                              {formatCurrency(agent.honorarios)}
                            </div>
                          )}
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            Sobreasignación ($)
                          </label>
                          {isHospitalUser && !isAgentEditingLocked ? (
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={savingAgents || finalizingHospital}
                              value={getInputDisplayValue(agent.sobreasignaciones)}
                              onChange={(e) =>
                                handleAgentInputChange(agent.agentId, "sobreasignaciones", e.target.value)
                              }
                              placeholder="0.00"
                              className="w-full text-right h-9 text-xs bg-background border-border font-semibold text-indigo-600 dark:text-indigo-400 focus-visible:ring-indigo-500 disabled:opacity-75 px-2.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          ) : (
                            <div className="h-9 px-2.5 rounded-md border border-border bg-muted/30 flex items-center justify-end font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                              {formatCurrency(agent.sobreasignaciones)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Total Agente
                        </span>
                        <span className="font-mono font-bold text-foreground">
                          {formatCurrency(totalAgente)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* VISTA TABLET / DESKTOP (TABLA COMPLETA) */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50 text-muted-foreground">
                  <TableRow className="hover:bg-transparent border-border">
                    <TableHead className="font-semibold text-3xs uppercase py-2">
                      {isHospitalUser ? "AGENTE" : "AGENTE / ESTABLECIMIENTO"}
                    </TableHead>
                    <TableHead className="font-semibold text-3xs uppercase text-right min-w-[130px]">HONORARIOS ($)</TableHead>
                    <TableHead className="font-semibold text-3xs uppercase text-right min-w-[130px]">SOBREASIGNACIÓN ($)</TableHead>
                    <TableHead className="font-semibold text-3xs uppercase text-right whitespace-nowrap">TOTAL AGENTE</TableHead>
                    {isHospitalUser && !isAgentEditingLocked && (
                      <TableHead className="font-semibold text-3xs uppercase text-center w-12">QUITAR</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAgentRows.length === 0 ? (
                    <TableRow className="border-border">
                      <TableCell colSpan={isHospitalUser && !isAgentEditingLocked ? 5 : 4} className="text-center text-muted-foreground text-xs py-8">
                        {agentSearchQuery.trim()
                          ? "No se encontraron agentes que coincidan con la búsqueda."
                          : isHospitalUser && !isAgentEditingLocked
                          ? "La lista de distribución está vacía. Seleccione arriba los agentes para asignarles Honorarios o Sobreasignación, o finalice directamente si el 100% queda en Gastos."
                          : isHospitalUser
                          ? "Distribución finalizada sin asignaciones individuales de personal (100% destinado a Gastos Disponible)."
                          : "Aún no se han registrado distribuciones de agentes por parte de los establecimientos de salud para esta liquidación."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredAgentRows.map((agent: any) => {
                      const totalAgente =
                        Number(agent.honorarios || 0) +
                        Number(agent.sobreasignaciones || 0);

                      return (
                        <TableRow
                          key={`${agent.agentId}-${agent.idEmpresa || agent.legajo}`}
                          className="hover:bg-muted/40 border-border text-foreground text-xs"
                        >
                          <TableCell className="text-3xs whitespace-normal break-words py-2.5">
                            <div className="font-bold text-foreground text-xs">
                              {agent.nombre || `Agente #${agent.agentId}`}
                            </div>
                            {!isHospitalUser && agent.hospitalNombre && (
                              <div className="text-3xs text-muted-foreground font-medium mt-0.5">
                                {agent.hospitalNombre}
                              </div>
                            )}
                          </TableCell>

                          {/* HONORARIOS INDIVIDUALES */}
                          <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                            {isHospitalUser && !isAgentEditingLocked ? (
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={savingAgents || finalizingHospital}
                                value={getInputDisplayValue(agent.honorarios)}
                                onChange={(e) =>
                                  handleAgentInputChange(agent.agentId, "honorarios", e.target.value)
                                }
                                style={{ minWidth: agentColMinWidths.honorarios }}
                                className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-teal-600 dark:text-teal-400 focus-visible:ring-teal-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            ) : (
                              <span className="font-mono tabular-nums text-3xs font-semibold text-teal-600 dark:text-teal-400 px-2">
                                {formatCurrency(agent.honorarios)}
                              </span>
                            )}
                          </TableCell>

                          {/* SOBREASIGNACION INDIVIDUAL */}
                          <TableCell className="text-right px-1 py-1 whitespace-nowrap">
                            {isHospitalUser && !isAgentEditingLocked ? (
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={savingAgents || finalizingHospital}
                                value={getInputDisplayValue(agent.sobreasignaciones)}
                                onChange={(e) =>
                                  handleAgentInputChange(agent.agentId, "sobreasignaciones", e.target.value)
                                }
                                style={{ minWidth: agentColMinWidths.sobreasignaciones }}
                                className="w-full text-right h-8 text-2xs font-mono tabular-nums bg-background border-border font-semibold text-indigo-600 dark:text-indigo-400 focus-visible:ring-indigo-500 disabled:opacity-75 px-2 py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            ) : (
                              <span className="font-mono tabular-nums text-3xs font-semibold text-indigo-600 dark:text-indigo-400 px-2">
                                {formatCurrency(agent.sobreasignaciones)}
                              </span>
                            )}
                          </TableCell>

                          {/* TOTAL AGENTE */}
                          <TableCell className="text-right font-mono tabular-nums font-bold text-3xs px-2 py-1 text-foreground bg-muted/20 whitespace-nowrap">
                            {formatCurrency(totalAgente)}
                          </TableCell>

                          {/* QUITAR AGENTE (SOLO HOSPITAL MIENTRAS ESTÉ ABIERTA) */}
                          {isHospitalUser && !isAgentEditingLocked && (
                            <TableCell className="text-center px-1 py-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={savingAgents || finalizingHospital}
                                onClick={() => handleRemoveAgent(agent.agentId)}
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                title="Quitar de la lista de distribución"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* FOOTER ACTIONS BAR */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 p-4 border border-border rounded-xl bg-muted/20">
        <Button
          variant="outline"
          onClick={() => {
            setGoingBack(true);
            if (isHospitalUser) {
              router.push("/dashboard/hospital-portal");
            } else {
              router.push("/dashboard/liquidations");
            }
          }}
          disabled={goingBack || saving || savingAgents}
          className="w-full sm:w-auto border-border cursor-pointer text-xs h-9"
        >
          {goingBack ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1.5" />
              Cargando Lista...
            </>
          ) : isHospitalUser ? (
            "Volver a Mis Liquidaciones"
          ) : (
            "Volver a la Lista"
          )}
        </Button>

        {isHospitalUser && !isAgentEditingLocked && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              onClick={handleSaveAgentsDistribution}
              disabled={savingAgents || finalizingHospital || balanceRestante < 0 || goingBack}
              className="w-full sm:w-auto border-teal-500/40 bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 font-bold gap-1.5 px-5 h-9 cursor-pointer text-xs"
            >
              {savingAgents ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Guardando Personal...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Guardar Personal
                </>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => setIsFinalizeModalOpen(true)}
              disabled={savingAgents || finalizingHospital || balanceRestante < 0 || goingBack}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1.5 px-5 h-9 cursor-pointer text-xs shadow-xs"
            >
              {finalizingHospital ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Finalizando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Finalizar Distribución
                </>
              )}
            </Button>
          </div>
        )}

        {isHospitalUser && isHospitalFinalized && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {!isClosed && !myPendingRectification && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRectMotivoInput("");
                  setIsRequestRectModalOpen(true);
                }}
                className="w-full sm:w-auto border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold gap-1.5 px-4 h-9 cursor-pointer text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>Solicitar Rectificación</span>
              </Button>
            )}
            <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-500/35 bg-teal-500/10 px-4 h-9 text-xs font-bold text-teal-700 dark:text-teal-300 w-full sm:w-auto">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {myPendingRectification
                ? "Rectificación Solicitada (Pendiente)"
                : "Distribución Finalizada (DISTRIBUIDO)"}
            </span>
          </div>
        )}

        {!isLockedForLiquidationEdits && (
          <div className="flex w-full sm:w-auto gap-2">
            <Button
              onClick={handleSaveDetails}
              disabled={saving || goingBack}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-zinc-950 font-bold gap-1.5 px-6 h-9 cursor-pointer text-xs"
            >
              {saving ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Guardando Ajustes...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Guardar Ajustes de Liquidación
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      <NotifyHospitalModal
        isOpen={isNotifyModalOpen}
        onClose={() => setIsNotifyModalOpen(false)}
        onConfirm={handleConfirmNotification}
        liquidation={{
          id: liq.id,
          liquidationCode: formatLiquidationCode(liq),
          mesCarga: mesCarga || liq.mesCarga,
          status: liq.status,
          clientName: liq.rc?.cliente?.nombre,
          totalNeto: detailSums.netoAPagar,
          details: liq.details,
        }}
        isRectification={wasNotifiedBefore}
      />

      <NormaLegalModal
        isOpen={isNormaLegalModalOpen}
        onClose={() => setIsNormaLegalModalOpen(false)}
        onConfirm={handleConfirmNormaLegalModal}
        initialNormaLegal={normaLegal || liq.normaLegal}
        liquidationId={liq.id}
        liquidationCode={formatLiquidationCode(liq)}
      />

      {!isHospitalUser && (
        <NotificationAuditModal
          isOpen={isNotificationAuditModalOpen}
          onClose={() => setIsNotificationAuditModalOpen(false)}
          liquidationId={liq.id}
          liquidationCode={formatLiquidationCode(liq)}
          clientName={liq.rc?.cliente?.nombre}
          initialHistory={notificationHistory}
          initialRectifications={rectificationRequests}
        />
      )}

      {!isHospitalUser && !isLockedForLiquidationEdits && (
        <>
          <BulkHospitalDetailsModal
            open={isBulkHospitalModalOpen}
            onOpenChange={setIsBulkHospitalModalOpen}
            providers={hospitals}
            defaultPeriodo={mesCarga || liq.mesCarga || ""}
            rcImporteTotal={Number(liq.rc?.importe || 0)}
            existingDetailsCount={(liq.details || []).length}
            circuit={erpCircuit}
            onApply={handleApplyImportedHospitalDetails}
          />

          <RgaAssistantModal
            open={isRgaAssistantModalOpen}
            onOpenChange={setIsRgaAssistantModalOpen}
            erpFcItems={erpFcItems}
            providers={hospitals}
            defaultPeriodo={mesCarga || liq.mesCarga || ""}
            rcImporteTotal={Number(liq.rc?.importe || 0)}
            existingDetailsCount={(liq.details || []).length}
            onApply={handleApplyImportedHospitalDetails}
          />
        </>
      )}

      {/* MODAL PARA SOLICITAR RECTIFICACIÓN DE DISTRIBUCIÓN (HOSPITAL) */}
      {isHospitalUser && (
        <Dialog open={isRequestRectModalOpen} onOpenChange={setIsRequestRectModalOpen}>
          <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-xl border-border bg-card p-5 sm:p-6">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
                <RefreshCw className="h-5 w-5 text-amber-500 shrink-0" />
                <span>Solicitar Rectificación</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                Indicá el motivo por el cual necesitás modificar la distribución de <strong>{formatLiquidationCode(liq)}</strong>. La solicitud será enviada a los Administradores de UEP para su autorización.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2 py-2">
              <Label htmlFor="rect-motivo-textarea" className="text-xs font-semibold text-foreground">
                Motivo de la rectificación *
              </Label>
              <textarea
                id="rect-motivo-textarea"
                rows={4}
                maxLength={500}
                disabled={submittingRectRequest}
                value={rectMotivoInput}
                onChange={(e) => setRectMotivoInput(e.target.value)}
                placeholder="Ej.: Error en el importe cargado de Honorarios del profesional..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
              />
              <p className="text-[11px] text-muted-foreground text-right">
                {rectMotivoInput.trim().length}/500 caracteres
              </p>
            </div>

            <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsRequestRectModalOpen(false)}
                disabled={submittingRectRequest}
                className="w-full sm:w-auto cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSubmitHospitalRectificationRequest}
                disabled={submittingRectRequest || rectMotivoInput.trim().length < 5}
                className="w-full sm:w-auto bg-amber-600 hover:bg-amber-500 text-white font-bold gap-1.5 cursor-pointer"
              >
                {submittingRectRequest ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Enviar Solicitud
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL DE CONFIRMACIÓN: FINALIZAR DISTRIBUCIÓN DEL HOSPITAL */}
      {isHospitalUser && (
        <Dialog open={isFinalizeModalOpen} onOpenChange={setIsFinalizeModalOpen}>
          <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-xl border-border bg-card p-5 sm:p-6">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                <span>Finalizar Distribución</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                Confirmá el resumen final para <strong>{formatLiquidationCode(liq)}</strong>. El saldo no asignado a personal quedará registrado automáticamente en <strong>Gastos Disponible</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2.5 py-2 text-xs">
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Neto a Distribuir:</span>
                  <span className="font-mono font-bold text-foreground">
                    {formatCurrency(currentHospitalNeto)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-teal-700 dark:text-teal-300">Honorarios Médicos:</span>
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                    {formatCurrency(liveTotalHonorarios)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-indigo-700 dark:text-indigo-300">Sobreasignaciones:</span>
                  <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                    {formatCurrency(liveTotalSobreasignaciones)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Gastos Disponible (remanente):
                  </span>
                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(liveTotalGastos)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                <p className="leading-snug break-words">
                  Al confirmar, la liquidación cambiará a estado <strong>DISTRIBUIDO</strong> para su establecimiento y los montos quedarán bloqueados para edición.
                </p>
              </div>
            </div>

            <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsFinalizeModalOpen(false)}
                disabled={finalizingHospital}
                className="w-full sm:w-auto cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleConfirmFinalizeHospitalDistribution}
                disabled={finalizingHospital || balanceRestante < 0}
                className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1.5 cursor-pointer"
              >
                {finalizingHospital ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Finalizando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Confirmar y Finalizar
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL LISTA DE COMPROBANTES DE DÉBITOS */}
      <Dialog open={isAttachmentsModalOpen} onOpenChange={setIsAttachmentsModalOpen}>
        <DialogContent className="max-w-md w-full bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <FileDown className="h-5 w-5 text-emerald-500" />
              Comprobantes de Débitos ({attachments.length})
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Archivos respaldatorios adjuntados para la liquidación {formatLiquidationCode(liq)}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[300px] overflow-y-auto space-y-2 py-2 pr-1 custom-scrollbar">
            {attachments.map((att: any, idx: number) => {
              const fileInfo = getDebitFileInfo(att.fileName);
              const Icon = fileInfo.icon;
              return (
                <div
                  key={att.id || idx}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-border/80 bg-muted/40 hover:bg-muted/70 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Icon className={cn("h-4 w-4 shrink-0", fileInfo.iconColor)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate" title={att.fileName}>
                        {att.fileName || `Comprobante #${idx + 1}`}
                      </p>
                      <span className={cn("text-[9px] uppercase font-bold px-1 rounded border", fileInfo.badgeClass)}>
                        {fileInfo.label}
                      </span>
                    </div>
                  </div>
                  <a
                    href={att.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shrink-0"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Descargar
                  </a>
                </div>
              );
            })}
          </div>

          <DialogFooter className="border-t border-border/60 pt-3 flex justify-between items-center sm:justify-between">
            <span className="text-3xs text-muted-foreground font-mono">
              Almacenamiento: Cloudflare R2
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAttachmentsModalOpen(false)}
              className="text-xs"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
