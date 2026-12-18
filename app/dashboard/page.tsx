import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Building2, Users, FileText, Landmark, ArrowUpRight, DollarSign, CalendarDays, Receipt } from "lucide-react";
import Link from "next/link";
import { getActivePeriodInfo } from "@/lib/periods";
import { ClientRedirect } from "@/components/client-redirect";
import { isUserReadOnlyAuditor, getLiquidationStatusBadge, getLiquidationStatusConfig } from "@/lib/constants";
import { formatLiquidationCode } from "@/lib/liquidation-number";

export const revalidate = 0; // Force dynamic rendering so database updates show immediately

export default async function DashboardPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  const user = session?.user as any;
  const userRoles = String(user?.role || "")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
  const isAdmin = userRoles.includes("1");
  const isReadOnlyAuditor = isUserReadOnlyAuditor(user?.role);
  const isHospitalOnly = !isAdmin && !!user?.hospitalId;

  if (isHospitalOnly) {
    return (
      <ClientRedirect
        to="/dashboard/hospital-portal"
        label="Redirigiendo al Portal del Hospital..."
      />
    );
  }
  // Fetch summary stats, active period, recent cbtes/liquidations and aggregations in parallel to minimize latency
  const [
    hospitalCount,
    legacyAgentCount,
    fcCount,
    rcCount,
    liquidationCount,
    activePeriod,
    recentCbtes,
    recentLiquidations,
    totalInvoiced,
  ] = await Promise.all([
    prisma.empresa.count({ where: { id: { not: 1 }, activo: true } }),
    prisma.agente.count(),
    prisma.cbte.count({ where: { type: "FC" } }),
    isReadOnlyAuditor ? Promise.resolve(0) : prisma.cbte.count({ where: { type: "RC" } }),
    isReadOnlyAuditor ? prisma.liquidacion.count() : Promise.resolve(0),
    getActivePeriodInfo(),
    isReadOnlyAuditor
      ? Promise.resolve([])
      : prisma.cbte.findMany({
          take: 5,
          orderBy: { fecha: "desc" },
          include: { cliente: true },
        }),
    isReadOnlyAuditor
      ? prisma.liquidacion.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: {
            rc: {
              include: { cliente: true },
            },
          },
        })
      : Promise.resolve([]),
    prisma.cbte.aggregate({
      _sum: { importe: true },
      where: { type: "FC" },
    }),
  ]);

  // Contar agentes ÚNICOS (por CUIL distinto) dentro del último período SISPER cargado
  let mspUniqueAgentCount = 0;
  if (activePeriod.sisperPeriodDate) {
    const latestPeriodDate = new Date(`${activePeriod.sisperPeriodDate}T00:00:00.000Z`);
    const countRows = await prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
      SELECT COUNT(DISTINCT COALESCE(CAST(Cuil AS VARCHAR(30)), CAST(IdAgente AS VARCHAR(30)), LTRIM(RTRIM(Legago)))) AS total
      FROM imPersonalMsp
      WHERE Periodo = ${latestPeriodDate}
    `);
    mspUniqueAgentCount = Number(countRows[0]?.total || 0);
  }

  const agentCount = mspUniqueAgentCount > 0 ? mspUniqueAgentCount : legacyAgentCount;

  // Format currency helper
  const formatCurrency = (val: any) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(num);
  };

  const statCards = [
    {
      title: "Hospitales (Empresas)",
      value: hospitalCount,
      description: "Establecimientos de salud en el sistema",
      icon: Building2,
      href: isAdmin ? "/dashboard/hospitals" : undefined,
      color: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      title: "Agentes (SISPER)",
      value: agentCount.toLocaleString("es-AR"),
      description: activePeriod.sisperLabel
        ? `Agentes únicos en nómina ${activePeriod.sisperLabel}`
        : "Agentes únicos cargados desde SISPER",
      icon: Users,
      href: isAdmin ? "/dashboard/agents" : undefined,
      color: "text-teal-600 dark:text-teal-400 bg-teal-500/10 border-teal-500/20",
    },
    {
      title: "Facturas de Venta (FC)",
      value: fcCount,
      description: `Monto total: ${formatCurrency(totalInvoiced._sum.importe)}`,
      icon: FileText,
      href: "/dashboard/liquidations",
      color: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
    },
    isReadOnlyAuditor
      ? {
          title: "Liquidaciones Registradas",
          value: liquidationCount,
          description: "Liquidaciones generadas en el sistema",
          icon: Receipt,
          href: "/dashboard/liquidations",
          color: "text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20",
        }
      : {
          title: "Recibos de Cobranza (RC)",
          value: rcCount,
          description: "Recibos de cobro de obras sociales",
          icon: Landmark,
          href: "/dashboard/liquidations",
          color: "text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20",
        },
  ];

  return (
    <div className="space-y-6 text-foreground">
      {/* Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Dashboard General</h1>
          <p className="text-sm text-muted-foreground">
            Resumen estadístico y operaciones iniciales del período actual.
          </p>
        </div>
        
        {activePeriod && (
          <div
            className={`flex items-center gap-3 rounded-xl border p-3 self-start md:self-auto shadow-xs ${
              activePeriod.sisperStatus === "current"
                ? "bg-card border-emerald-500/30"
                : activePeriod.sisperStatus === "previous"
                ? "bg-amber-500/10 border-amber-500/40"
                : "bg-rose-500/10 border-rose-500/40"
            }`}
          >
            <CalendarDays
              className={`h-5 w-5 shrink-0 ${
                activePeriod.sisperStatus === "current"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : activePeriod.sisperStatus === "previous"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            />
            <div className="text-left text-xs min-w-0">
              <p className="font-semibold text-foreground">
                Período Activo: {activePeriod.label}
              </p>
              <p
                className={`mt-0.5 ${
                  activePeriod.sisperStatus === "current"
                    ? "text-muted-foreground"
                    : activePeriod.sisperStatus === "previous"
                    ? "text-amber-700 dark:text-amber-300 font-medium"
                    : "text-rose-700 dark:text-rose-300 font-medium"
                }`}
              >
                {activePeriod.sisperStatus === "current"
                  ? `Nómina SISPER vigente · Período ${activePeriod.anio}`
                  : activePeriod.sisperStatus === "previous"
                  ? "Nómina de período anterior (1 mes de gracia)"
                  : "Nómina SISPER desactualizada — actualizar en Agentes"}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          const cardContent = (
            <Card className="border-border bg-card text-card-foreground hover:bg-muted/30 transition-all duration-200 h-full">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 gap-2">
                <CardTitle className="text-2xs sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider leading-snug break-words flex-1">
                  {card.title}
                </CardTitle>
                <div className={`rounded-lg p-2 border ${card.color} shrink-0`}>
                  <Icon className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight truncate">{card.value}</div>
                <p className="text-xs text-muted-foreground mt-1.5 leading-tight">{card.description}</p>
              </CardContent>
            </Card>
          );

          return card.href ? (
            <Link key={card.title} href={card.href} className="block transition-transform hover:-translate-y-0.5">
              {cardContent}
            </Link>
          ) : (
            <div key={card.title}>{cardContent}</div>
          );
        })}
      </div>

      {/* Main Grid split */}
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-7">
        {/* Recent Invoices / Receipts Table (or Recent Liquidations for Auditor) */}
        <Card className="lg:col-span-4 border-border bg-card text-card-foreground">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg font-bold text-foreground">
                {isReadOnlyAuditor ? "Liquidaciones Recientes" : "Comprobantes Recientes (ERP)"}
              </CardTitle>
              <CardDescription className="text-muted-foreground text-xs mt-1">
                {isReadOnlyAuditor
                  ? "Últimas liquidaciones registradas disponibles para consulta y control."
                  : "Últimos comprobantes de cobro (RC) y venta (FC) importados del ERP."}
              </CardDescription>
            </div>
            <Link href="/dashboard/liquidations">
              <Button size="sm" variant="outline" className="border-border text-foreground hover:bg-muted text-xs gap-1.5 h-8 cursor-pointer shrink-0">
                Ver Liquidaciones
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border border-border overflow-x-auto">
              {isReadOnlyAuditor ? (
                <Table>
                  <TableHeader className="bg-muted/50 text-muted-foreground">
                    <TableRow className="hover:bg-transparent border-border">
                      <TableHead className="font-semibold text-xs">N° Liq.</TableHead>
                      <TableHead className="font-semibold text-xs">Fecha</TableHead>
                      <TableHead className="font-semibold text-xs">Obra Social</TableHead>
                      <TableHead className="font-semibold text-xs">Estado</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Importe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentLiquidations.length === 0 ? (
                      <TableRow className="border-border">
                        <TableCell colSpan={5} className="text-center text-muted-foreground text-sm py-8">
                          No hay liquidaciones registradas.
                        </TableCell>
                      </TableRow>
                    ) : (
                      recentLiquidations.map((liq) => (
                        <TableRow key={liq.id} className="hover:bg-muted/40 border-border text-foreground">
                          <TableCell className="font-mono text-xs font-bold whitespace-nowrap">
                            <Link
                              href={`/dashboard/liquidations/${liq.id}`}
                              className="text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              {formatLiquidationCode(liq)}
                            </Link>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {new Date(liq.createdAt).toLocaleDateString("es-AR")}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground truncate max-w-[160px]">
                            {liq.rc?.cliente?.nombre || "Sin Obra Social"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getLiquidationStatusBadge(liq.status)}`}
                            >
                              {getLiquidationStatusConfig(liq.status).label}
                            </span>
                          </TableCell>
                          <TableCell className="text-right text-xs font-semibold text-foreground whitespace-nowrap">
                            {formatCurrency(liq.rc?.importe)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/50 text-muted-foreground">
                    <TableRow className="hover:bg-transparent border-border">
                      <TableHead className="font-semibold text-xs">Tipo</TableHead>
                      <TableHead className="font-semibold text-xs">Número</TableHead>
                      <TableHead className="font-semibold text-xs">Fecha</TableHead>
                      <TableHead className="font-semibold text-xs">Cliente</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Importe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentCbtes.length === 0 ? (
                      <TableRow className="border-border">
                        <TableCell colSpan={5} className="text-center text-muted-foreground text-sm py-8">
                          No hay comprobantes cargados.
                        </TableCell>
                      </TableRow>
                    ) : (
                      recentCbtes.map((cbte) => (
                        <TableRow key={cbte.id} className="hover:bg-muted/40 border-border text-foreground">
                          <TableCell>
                            <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-2xs font-semibold ${
                              cbte.type === "RC"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25"
                                : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25"
                            }`}>
                              {cbte.type}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-foreground">{cbte.puntoVenta}-{cbte.numero}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(cbte.fecha).toLocaleDateString("es-AR")}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground truncate max-w-[120px]">
                            {cbte.cliente.nombre}
                          </TableCell>
                          <TableCell className="text-right text-xs font-semibold text-foreground">
                            {formatCurrency(cbte.importe)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Shortcuts and Quick Actions */}
        <Card className="lg:col-span-3 border-border bg-card text-card-foreground flex flex-col">
          <CardHeader>
            <CardTitle className="text-lg font-bold text-foreground">Acciones Rápidas</CardTitle>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              Atajos a operaciones principales de liquidación y control.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between space-y-4">
            <div className="grid gap-3">
              {isAdmin && (
                <Link href="/dashboard/agents">
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-3 hover:bg-muted/60 cursor-pointer transition-all duration-200">
                    <div className="rounded-lg bg-teal-500/10 border border-teal-500/20 p-2 text-teal-600 dark:text-teal-400">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-foreground">Importar Nómina SISPER</h3>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Sube nómina mensual y consulta agentes activos</p>
                    </div>
                  </div>
                </Link>
              )}

              <Link href="/dashboard/liquidations">
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-3 hover:bg-muted/60 cursor-pointer transition-all duration-200">
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2 text-emerald-600 dark:text-emerald-400">
                    <DollarSign className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-foreground">
                      {isReadOnlyAuditor ? "Consultar Liquidaciones" : "Calcular Liquidación"}
                    </h3>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {isReadOnlyAuditor
                        ? "Visualizar liquidaciones y descargar reportes oficiales"
                        : "Generar liquidaciones automáticas basadas en RCs"}
                    </p>
                  </div>
                </div>
              </Link>

              <Link href="/dashboard/consolidation">
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-3 hover:bg-muted/60 cursor-pointer transition-all duration-200">
                  <div className="rounded-lg bg-purple-500/10 border border-purple-500/20 p-2 text-purple-600 dark:text-purple-400">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-foreground">Consolidación y Cierre</h3>
                    <p className="text-[10px] text-muted-foreground mt-0.5">Reportes SISPER y Tesorería del período</p>
                  </div>
                </div>
              </Link>
            </div>
            
            <div className="text-[10px] text-muted-foreground text-center border-t border-border pt-4 mt-auto leading-relaxed">
              Sistema de Liquidaciones - Unidad Ejecutora Provincial (UEP) &copy; 2026. Todos los derechos reservados.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
