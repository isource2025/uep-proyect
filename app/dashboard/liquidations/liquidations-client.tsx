"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fetchLiquidationData, calculateLiquidation, notifyHospital, syncLiquidationComprasFromErp, assignLiquidationToSelfAction, unassignLiquidationSelfAction } from "./actions";
import { cn } from "@/lib/utils";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calculator, Receipt, Eye, CheckCircle2, RefreshCw, AlertCircle, UploadCloud, FileText, Download, Building2, Save } from "lucide-react";
import { LiquidationsTable } from "@/components/liquidations-table";
import { NotifyHospitalModal } from "@/components/notify-hospital-modal";
import { ResumenLiquidacionesButton } from "@/components/resumen-liquidaciones-button";
import { formatLiquidationCode, formatRcLiquidationCode } from "@/lib/liquidation-number";

interface LiquidationsClientPageProps {
  initialData: {
    liquidations: any[];
    totalLiquidationsCount: number;
    pendingRcs: any[];
    totalPendingRcsCount: number;
  };
  isAdmin?: boolean;
  isReadOnlyAuditor?: boolean;
  canAssign?: boolean;
  canDownloadResumen?: boolean;
  currentUserName?: string;
  initialHighlightId?: number | null;
}

export default function LiquidationsClientPage({
  initialData,
  isAdmin = false,
  isReadOnlyAuditor = false,
  canAssign = false,
  canDownloadResumen = false,
  currentUserName = "",
  initialHighlightId = null,
}: LiquidationsClientPageProps) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [totalCount, setTotalCount] = useState(initialData.totalLiquidationsCount);
  const [totalPendingCount, setTotalPendingCount] = useState(initialData.totalPendingRcsCount);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingSearchQuery, setPendingSearchQuery] = useState("");

  const [calculatingRcId, setCalculatingRcId] = useState<number | null>(null);
  const [enteringDetailsId, setEnteringDetailsId] = useState<number | null>(null);
  const [notifyingIds, setNotifyingIds] = useState<number[]>([]);
  const [syncingIds, setSyncingIds] = useState<number[]>([]);
  const [assigningIds, setAssigningIds] = useState<number[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [warningMsg, setWarningMsg] = useState("");
  const [highlightedLiquidationId, setHighlightedLiquidationId] = useState<number | null>(initialHighlightId);
  const [pendingHighlightId, setPendingHighlightId] = useState<number | null>(null);
  const [selectedNotifyLiq, setSelectedNotifyLiq] = useState<any | null>(null);
  const [isNotifyModalOpen, setIsNotifyModalOpen] = useState(false);

  // Pagination states for generated liquidations list
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Pagination states for pending RCs list
  const [currentPendingPage, setCurrentPendingPage] = useState(1);
  const [pendingItemsPerPage, setPendingItemsPerPage] = useState(5);

  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liquidationsRef = useRef<any[]>(initialData.liquidations);

  useEffect(() => {
    liquidationsRef.current = data.liquidations;
  }, [data.liquidations]);

  const triggerHighlightAndScroll = useCallback((targetId: number) => {
    setHighlightedLiquidationId(targetId);
    if (highlightTimeoutRef.current) {
      clearTimeout(highlightTimeoutRef.current);
    }

    setTimeout(() => {
      const rowEl = document.getElementById(`liquidation-row-${targetId}`);
      if (rowEl) {
        rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 250);

    highlightTimeoutRef.current = setTimeout(() => {
      setHighlightedLiquidationId((prev) => (prev === targetId ? null : prev));
    }, 4500);
  }, []);

  const focusOrSearchLiquidation = useCallback(
    (targetId: number) => {
      const existsInCurrentPage = liquidationsRef.current.some((l: any) => l.id === targetId);
      if (existsInCurrentPage) {
        setPendingHighlightId(null);
        triggerHighlightAndScroll(targetId);
      } else {
        setPendingHighlightId(targetId);
        setSearchQuery(String(targetId));
        setCurrentPage(1);
      }
    },
    [triggerHighlightAndScroll]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramId = params.get("highlight");
    const parsedFromUrl = paramId ? parseInt(paramId, 10) : NaN;
    const targetId = initialHighlightId ?? (!isNaN(parsedFromUrl) && parsedFromUrl > 0 ? parsedFromUrl : null);

    if (targetId) {
      focusOrSearchLiquidation(targetId);
      if (params.has("highlight")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
  }, [initialHighlightId, focusOrSearchLiquidation]);

  useEffect(() => {
    if (!pendingHighlightId) return;
    const found = data.liquidations.some((l: any) => l.id === pendingHighlightId);
    if (found) {
      triggerHighlightAndScroll(pendingHighlightId);
      setPendingHighlightId(null);
    }
  }, [data.liquidations, pendingHighlightId, triggerHighlightAndScroll]);

  useEffect(() => {
    const onHighlightEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ liquidationId?: number }>;
      const targetId = customEvent.detail?.liquidationId;
      if (typeof targetId === "number" && targetId > 0) {
        focusOrSearchLiquidation(targetId);
        if (window.location.search.includes("highlight=")) {
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    };

    window.addEventListener("uep:highlight-liquidation", onHighlightEvent);
    return () => {
      window.removeEventListener("uep:highlight-liquidation", onHighlightEvent);
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, [focusOrSearchLiquidation]);

  const handleNotifyHospital = async (id: number) => {
    const targetLiq = data.liquidations.find((l) => l.id === id);
    if (!targetLiq) return;
    const totalNet = (targetLiq.details || []).reduce(
      (sum: number, d: any) => sum + (Number(d.netoAPagar) || 0),
      0
    );
    setSelectedNotifyLiq({
      id: targetLiq.id,
      liquidationCode: formatLiquidationCode(targetLiq),
      mesCarga: targetLiq.mesCarga,
      status: targetLiq.status,
      clientName: targetLiq.rc?.cliente?.nombre,
      rcNumber: targetLiq.rc
        ? `${targetLiq.rc.puntoVenta || "0000"}-${targetLiq.rc.numero || 0}`
        : undefined,
      totalNeto: totalNet,
      details: targetLiq.details,
    });
    setIsNotifyModalOpen(true);
  };

  const handleConfirmNotification = async (payload: {
    recipients: string[];
    subject: string;
    message: string;
  }) => {
    if (!selectedNotifyLiq) return;
    const id = selectedNotifyLiq.id;
    setNotifyingIds((prev) => [...prev, id]);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const isRect = selectedNotifyLiq.status !== "PENDIENTE";
      const newStatus = isRect ? "RECTIFICADA" : "NOTIFICADO";

      const res = await notifyHospital(id, payload);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.warning) {
        setWarningMsg(res.warning);
      } else {
        setSuccessMsg(
          isRect
            ? "Liquidación rectificada y correo electrónico enviado a los hospitales con éxito."
            : "Hospitales notificados y correo electrónico enviado con éxito."
        );
      }
      setData((prev) => ({
        ...prev,
        liquidations: prev.liquidations.map((l) =>
          l.id === id ? { ...l, status: newStatus } : l
        ),
      }));
    } catch (e: any) {
      setErrorMsg("Error al notificar a los establecimientos.");
    } finally {
      setNotifyingIds((prev) => prev.filter((x) => x !== id));
    }
  };

  // Fetch paginated lists from database on page/limits/search state changes
  useEffect(() => {
    const fetchPageData = async () => {
      setIsLoading(true);
      try {
        const res = await fetchLiquidationData(currentPage, itemsPerPage, currentPendingPage, pendingItemsPerPage, searchQuery, pendingSearchQuery);
        setData(res);
        setTotalCount(res.totalLiquidationsCount);
        setTotalPendingCount(res.totalPendingRcsCount);
      } catch (e) {
        // silent catch
      } finally {
        setIsLoading(false);
      }
    };

    const hasSearch = searchQuery || pendingSearchQuery;
    const timer = setTimeout(fetchPageData, hasSearch ? 250 : 0);
    return () => clearTimeout(timer);
  }, [currentPage, itemsPerPage, currentPendingPage, pendingItemsPerPage, searchQuery, pendingSearchQuery]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const res = await fetchLiquidationData(currentPage, itemsPerPage, currentPendingPage, pendingItemsPerPage, searchQuery, pendingSearchQuery);
      setData(res);
      setTotalCount(res.totalLiquidationsCount);
      setTotalPendingCount(res.totalPendingRcsCount);
    } catch (e: any) {
      setErrorMsg("Error al actualizar la lista de liquidaciones.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    setIsLoading(true);
    try {
      const res = await fetchLiquidationData(1, itemsPerPage, currentPendingPage, pendingItemsPerPage, searchQuery, pendingSearchQuery);
      setData(res);
      setTotalCount(res.totalLiquidationsCount);
      setTotalPendingCount(res.totalPendingRcsCount);
      setCurrentPage(1);
    } catch (e) {
      setErrorMsg("Error al realizar la búsqueda.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePendingSearchSubmit = async (e: React.FormEvent) => {
    setIsLoading(true);
    try {
      const res = await fetchLiquidationData(currentPage, itemsPerPage, 1, pendingItemsPerPage, searchQuery, pendingSearchQuery);
      setData(res);
      setTotalCount(res.totalLiquidationsCount);
      setTotalPendingCount(res.totalPendingRcsCount);
      setCurrentPendingPage(1);
    } catch (e) {
      setErrorMsg("Error al realizar la búsqueda en recibos pendientes.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAssignToSelf = async (liqId: number) => {
    setAssigningIds((prev) => (prev.includes(liqId) ? prev : [...prev, liqId]));
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await assignLiquidationToSelfAction(liqId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      const nextName = res.createdByName || currentUserName;
      setData((prev) => ({
        ...prev,
        liquidations: prev.liquidations.map((l) =>
          l.id === liqId ? { ...l, createdByName: nextName } : l
        ),
      }));
      const targetLiq = data.liquidations.find((l) => l.id === liqId);
      setSuccessMsg(
        `Te asignaste la liquidación ${formatLiquidationCode(targetLiq ?? { id: liqId })} correctamente.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Error al asignarse la liquidación.");
    } finally {
      setAssigningIds((prev) => prev.filter((id) => id !== liqId));
    }
  };

  const handleUnassignFromSelf = async (liqId: number) => {
    setAssigningIds((prev) => (prev.includes(liqId) ? prev : [...prev, liqId]));
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await unassignLiquidationSelfAction(liqId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setData((prev) => ({
        ...prev,
        liquidations: prev.liquidations.map((l) =>
          l.id === liqId ? { ...l, createdByName: null } : l
        ),
      }));
      const targetLiq = data.liquidations.find((l) => l.id === liqId);
      setSuccessMsg(
        `Desasignaste la liquidación ${formatLiquidationCode(targetLiq ?? { id: liqId })}. Quedó libre para otro operador.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Error al desasignar la liquidación.");
    } finally {
      setAssigningIds((prev) => prev.filter((id) => id !== liqId));
    }
  };

  const handleRunCalculate = async (rcId: number) => {
    setCalculatingRcId(rcId);
    setErrorMsg("");
    setSuccessMsg("");
    setWarningMsg("");
    try {
      const res = await calculateLiquidation(rcId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.warning) {
        setWarningMsg(res.warning);
      } else {
        setSuccessMsg("Liquidación generada exitosamente.");
      }

      const newLiqId = res.liquidationId;
      if (newLiqId) {
        setHighlightedLiquidationId(newLiqId);
      }

      await loadData();
      setCurrentPage(1);

      // Scroll specifically to the newly generated liquidation row
      setTimeout(() => {
        if (newLiqId) {
          const rowEl = document.getElementById(`liquidation-row-${newLiqId}`);
          if (rowEl) {
            rowEl.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            return;
          }
        }

        const tableCard = document.getElementById("liquidations-table-card");
        if (tableCard) {
          tableCard.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }
      }, 350);

      // Auto-clear highlight after 4 seconds
      setTimeout(() => {
        setHighlightedLiquidationId((prev) => (prev === newLiqId ? null : prev));
      }, 4000);
    } catch (e: any) {
      setErrorMsg("Error de red al calcular la liquidación.");
    } finally {
      setCalculatingRcId(null);
    }
  };

  const handleSyncFromErp = async (id: number) => {
    setSyncingIds((prev) => [...prev, id]);
    setErrorMsg("");
    setSuccessMsg("");
    setWarningMsg("");
    try {
      const res = await syncLiquidationComprasFromErp(id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      const targetLiq = data.liquidations.find((l) => l.id === id);
      const liqCodeLabel = formatLiquidationCode(targetLiq ?? { id });
      if ((res.addedCount || 0) > 0) {
        setSuccessMsg(
          `Liquidación ${liqCodeLabel} sincronizada: se incorporaron ${res.addedCount} ${
            res.addedCount === 1 ? "factura de compra" : "facturas de compra"
          } desde el ERP.`
        );
      } else {
        setSuccessMsg(
          `Liquidación ${liqCodeLabel}: todas las facturas del ERP (${res.totalResolvedCount || 0}) ya estaban cargadas.`
        );
      }

      if ((res.unmatchedCount || 0) > 0) {
        setWarningMsg(
          `Nota: ${res.unmatchedCount} renglón(es) de CbtesItems no pudieron emparejarse automáticamente con Compras.`
        );
      }

      setHighlightedLiquidationId(id);
      await loadData();
      setTimeout(() => {
        setHighlightedLiquidationId((prev) => (prev === id ? null : prev));
      }, 4000);
    } catch (e: any) {
      setErrorMsg("Error de red al sincronizar comprobantes desde el ERP.");
    } finally {
      setSyncingIds((prev) => prev.filter((x) => x !== id));
    }
  };



  const formatCurrency = (val: any) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(num);
  };

  const pendingRcs = data.pendingRcs;
  const liquidations = data.liquidations;

  // Pagination Generated Liquidations Logic
  const totalItems = totalCount;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedLiquidations = liquidations; // Paginated from DB

  const handleItemsPerPageChange = (val: number) => {
    setItemsPerPage(val);
    setCurrentPage(1);
  };

  // Pagination Pending RCs Logic
  const totalPendingItems = totalPendingCount;
  const totalPendingPages = Math.max(1, Math.ceil(totalPendingItems / pendingItemsPerPage));
  const safePendingPage = Math.min(currentPendingPage, totalPendingPages);
  const pendingStartIndex = (safePendingPage - 1) * pendingItemsPerPage;
  const pendingEndIndex = Math.min(pendingStartIndex + pendingItemsPerPage, totalPendingItems);
  const paginatedPendingRcs = pendingRcs; // Paginated from DB
  const handlePendingItemsPerPageChange = (val: number) => {
    setPendingItemsPerPage(val);
    setCurrentPendingPage(1);
  };

  const getPaginationItems = (current: number, total: number) => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;

    if (total <= maxVisible) {
      for (let i = 1; i <= total; i++) pages.push(i);
    } else {
      pages.push(1);
      const start = Math.max(2, current - 1);
      const end = Math.min(total - 1, current + 1);

      if (start > 2) {
        pages.push("...");
      }

      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      if (end < total - 1) {
        pages.push("...");
      }

      pages.push(total);
    }
    return pages;
  };

  return (
    <div className="space-y-6 text-foreground">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Calculator className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 text-emerald-500" />
            <span className="break-words">
              {isReadOnlyAuditor ? "Consulta de Liquidaciones" : "Generación y Ajuste de Liquidaciones"}
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 break-words">
            {isReadOnlyAuditor
              ? "Perfil Auditor / Contable (solo lectura): consulte liquidaciones, audite notificaciones y descargue reportes oficiales."
              : "Calcule y administre las liquidaciones transaccionales por Obra Social y modifique débitos, créditos y gastos por hospital."}
          </p>
        </div>

        {canDownloadResumen && (
          <div className="shrink-0 w-full sm:w-auto">
            <ResumenLiquidacionesButton className="w-full sm:w-auto" />
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-500/20 p-3 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <p>{successMsg}</p>
        </div>
      )}

      {warningMsg && (
        <div className="flex items-center gap-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 p-3.5 text-xs text-amber-700 dark:text-amber-400">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
          <p className="font-medium leading-relaxed">{warningMsg}</p>
        </div>
      )}

      {/* Pending Calculations Card (Hidden for read-only Auditor / Contable) */}
      {!isReadOnlyAuditor && ((initialData.totalPendingRcsCount > 0 || pendingSearchQuery) ? (
        <Card className="border-emerald-500/25 bg-emerald-500/5 text-foreground">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <Calculator className="h-5 w-5" />
              <CardTitle className="text-base font-bold text-foreground">Recibos de Cobro Pendientes de Liquidar</CardTitle>
            </div>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              Se detectaron recibos de cobro de obras sociales que aún no han sido procesados en este período.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className={cn("space-y-4", isLoading && "opacity-50 pointer-events-none transition-opacity duration-200")}>
              <SearchBar
                placeholder="Buscar por Obra Social, N° de recibo o N° de liquidación (ej. LIQ-15/26)..."
                value={pendingSearchQuery}
                onChange={setPendingSearchQuery}
                onSubmit={handlePendingSearchSubmit}
                isLoading={isLoading}
                className="mb-2"
              />
              {paginatedPendingRcs.length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  No se encontraron recibos de cobro pendientes que coincidan con la búsqueda.
                </div>
              ) : (
                paginatedPendingRcs.map((rc) => {
                  const isThisCalculating = calculatingRcId === rc.id;
                  const rcLiqCode = formatRcLiquidationCode(rc);
                  const hasIdLiquidacion = rcLiqCode !== null;
                  return (
                    <div
                      key={rc.id}
                      className={cn(
                        "flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between",
                        hasIdLiquidacion ? "border-emerald-500/20" : "border-amber-500/35 bg-amber-500/[0.03]"
                      )}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-3xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                            {rc.type}
                          </span>
                          <code className="text-xs font-mono font-bold text-foreground">{rc.puntoVenta}-{rc.numero}</code>
                          {hasIdLiquidacion ? (
                            <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-2 py-0.5 text-3xs font-mono font-extrabold text-blue-700 dark:text-blue-300 border border-blue-500/25">
                              {rcLiqCode}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-3xs font-bold text-amber-700 dark:text-amber-300 border border-amber-500/35">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              Sin N° Liq. en Cbtes
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground break-words">| Obra Social: <strong className="text-foreground">{rc.cliente.nombre}</strong></span>
                        </div>
                        <p className="text-2xs text-muted-foreground">
                          Fecha: {new Date(rc.fecha).toLocaleDateString("es-AR")} &bull; Importe Cobrado: <strong className="text-foreground">{formatCurrency(rc.importe)}</strong>
                        </p>
                        <div className="text-[10px] text-muted-foreground break-words">
                          Cancela Facturas: {rc.appliedAsRc.map((app: any) => `${app.fc.puntoVenta}-${app.fc.numero} (${formatCurrency(app.importe)})`).join(", ")}
                        </div>
                        {!hasIdLiquidacion && (
                          <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                            <span className="leading-snug break-words">
                              Falta cargar el campo <code className="font-mono font-bold">IdLiquidacion</code> en el comprobante desde el ERP. Cárguelo en <code className="font-mono font-semibold">Cbtes</code> para habilitar la creación de la liquidación.
                            </span>
                          </div>
                        )}
                      </div>
                      
                      <Button
                        onClick={() => handleRunCalculate(rc.id)}
                        disabled={calculatingRcId !== null || !hasIdLiquidacion}
                        title={
                          hasIdLiquidacion
                            ? `Generar liquidación ${rcLiqCode}`
                            : "Bloqueado: debe cargar IdLiquidacion en Cbtes (ERP) antes de crear esta liquidación"
                        }
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-500 text-zinc-950 font-semibold gap-1 h-9 shrink-0 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-auto"
                      >
                        {isThisCalculating ? (
                          <>
                            <RefreshCw className="h-4 w-4 animate-spin" />
                            Generando...
                          </>
                        ) : (
                          <>
                            <Calculator className="h-4 w-4" />
                            Calcular Liquidación
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pending Pagination Controls */}
            {totalPendingItems > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between border-t border-emerald-500/10 mt-4 pt-4 gap-4 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span>Mostrar</span>
                  <select
                    value={pendingItemsPerPage}
                    onChange={(e) => handlePendingItemsPerPageChange(Number(e.target.value))}
                    className="bg-muted/40 border border-emerald-500/20 rounded px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value={3} className="bg-card text-foreground">3</option>
                    <option value={5} className="bg-card text-foreground">5</option>
                    <option value={10} className="bg-card text-foreground">10</option>
                    <option value={25} className="bg-card text-foreground">25</option>
                  </select>
                  <span>por página</span>
                </div>

                <div>
                  Mostrando <span className="font-semibold text-foreground">{totalPendingItems > 0 ? pendingStartIndex + 1 : 0}</span>-
                  <span className="font-semibold text-foreground">{pendingEndIndex}</span> de{" "}
                  <span className="font-semibold text-foreground">{totalPendingItems}</span> recibos pendientes
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCurrentPendingPage((prev) => Math.max(prev - 1, 1))}
                    disabled={safePendingPage === 1}
                    className="h-8 px-2 border border-emerald-500/20 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                  >
                    Anterior
                  </Button>
                  
                  {getPaginationItems(safePendingPage, totalPendingPages).map((item, index) => {
                    if (item === "...") {
                      return (
                        <span key={`pending-ellipsis-${index}`} className="px-2 text-emerald-600/60 dark:text-emerald-400/60 font-semibold">
                          ...
                        </span>
                      );
                    }
                    const pageNum = item as number;
                    const isCurrent = pageNum === safePendingPage;
                    return (
                      <Button
                        key={`pending-page-${pageNum}`}
                        variant={isCurrent ? "default" : "ghost"}
                        size="sm"
                        onClick={() => setCurrentPendingPage(pageNum)}
                        className={`h-8 w-8 cursor-pointer ${
                          isCurrent
                            ? "bg-emerald-600 hover:bg-emerald-500 text-zinc-950 font-bold"
                            : "border border-emerald-500/20 hover:bg-emerald-500/10"
                        }`}
                      >
                        {pageNum}
                      </Button>
                    );
                  })}

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCurrentPendingPage((prev) => Math.min(prev + 1, totalPendingPages))}
                    disabled={safePendingPage === totalPendingPages}
                    className="h-8 px-2 border border-emerald-500/20 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl bg-muted/40 border border-border p-4 text-muted-foreground">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
          <span className="text-xs">Todos los recibos de cobro importados han sido liquidados.</span>
        </div>
      ))}

      {/* Centralized Dynamic Liquidations Table */}
      <LiquidationsTable
        liquidations={paginatedLiquidations}
        isHospitalUser={false}
        isAdmin={isAdmin}
        isReadOnlyAuditor={isReadOnlyAuditor}
        currentUserName={currentUserName}
        highlightedId={highlightedLiquidationId}
        onNotifyHospital={!isReadOnlyAuditor ? handleNotifyHospital : undefined}
        notifyingIds={notifyingIds}
        onSyncFromErp={!isReadOnlyAuditor ? handleSyncFromErp : undefined}
        syncingIds={syncingIds}
        onAssignToSelf={canAssign ? handleAssignToSelf : undefined}
        onUnassignFromSelf={canAssign ? handleUnassignFromSelf : undefined}
        assigningIds={assigningIds}
        isLoading={isLoading}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        pagination={{
          currentPage,
          totalPages,
          totalItems,
          itemsPerPage,
          onPageChange: setCurrentPage,
          onItemsPerPageChange: handleItemsPerPageChange,
        }}
      />

      <NotifyHospitalModal
        isOpen={isNotifyModalOpen}
        onClose={() => {
          setIsNotifyModalOpen(false);
          setSelectedNotifyLiq(null);
        }}
        onConfirm={handleConfirmNotification}
        liquidation={selectedNotifyLiq}
        isRectification={selectedNotifyLiq?.status !== "PENDIENTE"}
      />
    </div>
  );
}
