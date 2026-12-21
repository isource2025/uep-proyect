"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { authClient } from "@/lib/auth-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./theme-toggle";
import { NotificationBell } from "./notification-bell";
import type { InAppNotificationItem } from "@/lib/notification-types";
import Link from "next/link";
import { User as UserIcon, LogOut, Shield, ChevronDown, Calendar, Menu, PanelLeft, Loader2, AlertTriangle, CheckCircle2, ArrowRight, HelpCircle } from "lucide-react";
import { useDashboard } from "./dashboard-context";
import type { SisperPeriodStatus } from "@/lib/periods";
import { cn } from "@/lib/utils";

interface DashboardHeaderProps {
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  activePeriodLabel?: string;
  sisperStatus?: SisperPeriodStatus;
  sisperStatusMessage?: string;
  canManageSisper?: boolean;
  showActivePeriod?: boolean;
  initialNotifications?: InAppNotificationItem[];
  showNotifications?: boolean;
}

export function DashboardHeader({
  user,
  activePeriodLabel = "Junio 2026",
  sisperStatus = "current",
  sisperStatusMessage = "Nómina SISPER vigente para el período en curso.",
  canManageSisper = false,
  showActivePeriod = true,
  initialNotifications = [],
  showNotifications = true,
}: DashboardHeaderProps) {
  const { isDesktopCollapsed, toggleDesktopSidebar, toggleMobileSidebar, closeMobileSidebar } = useDashboard();
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Bloquea cualquier interacción por teclado mientras se cierra la sesión
  useEffect(() => {
    if (!isSigningOut) return;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const blockKeyboard = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener("keydown", blockKeyboard, true);
    window.addEventListener("keyup", blockKeyboard, true);
    return () => {
      window.removeEventListener("keydown", blockKeyboard, true);
      window.removeEventListener("keyup", blockKeyboard, true);
    };
  }, [isSigningOut]);

  const handleLogout = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    closeMobileSidebar();

    try {
      await authClient.signOut();
    } catch (error) {
      console.error("Sign out error", error);
    } finally {
      // Mantiene el bloqueo visible hasta completar la navegación al login
      window.location.replace("/login");
    }
  };

  return (
    <header className="flex h-16 w-full max-w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3 sm:px-6 dark:bg-[#171717] transition-colors overflow-x-clip print:hidden">
      {/* Left side: Sidebar Toggle & Period Widget */}
      <div className="flex flex-1 min-w-0 items-center gap-2 sm:gap-4">
        {/* Mobile Toggle Button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleMobileSidebar}
          className="flex lg:hidden h-8 w-8 sm:h-9 sm:w-9 shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer rounded-lg border border-border"
          aria-label="Abrir menú"
        >
          <Menu className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
        </Button>

        {/* Desktop Collapse / Expand Toggle Button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleDesktopSidebar}
          className="hidden lg:flex h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer rounded-lg border border-border transition-colors"
          title={isDesktopCollapsed ? "Mostrar barra lateral" : "Ocultar barra lateral"}
          aria-label="Alternar barra lateral"
        >
          <PanelLeft className={`h-4.5 w-4.5 transition-transform duration-200 ${isDesktopCollapsed ? "rotate-180 text-emerald-500" : ""}`} />
        </Button>

        {/* Current Active Period Widget (solo operadores UEP; oculto para Hospitales) */}
        {showActivePeriod && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title={sisperStatusMessage}
              className={cn(
                "flex min-w-0 max-w-full items-center gap-1.5 sm:gap-2 rounded-full border px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer text-left",
                sisperStatus === "current" &&
                  "bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15",
                sisperStatus === "previous" &&
                  "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20",
                (sisperStatus === "expired" || sisperStatus === "none") &&
                  "bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
              )}
            >
              {sisperStatus === "current" ? (
                <Calendar className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate min-w-0">
                <span className="hidden sm:inline text-muted-foreground">Período Activo: </span>
                <strong className="text-foreground">{activePeriodLabel}</strong>
              </span>
              {sisperStatus === "previous" && (
                <span className="hidden md:inline-flex items-center rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200 shrink-0">
                  Período anterior
                </span>
              )}
              {(sisperStatus === "expired" || sisperStatus === "none") && (
                <span className="hidden md:inline-flex items-center rounded-full bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-bold uppercase tracking-wide text-rose-800 dark:text-rose-200 shrink-0">
                  Vencida
                </span>
              )}
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full animate-pulse shrink-0",
                  sisperStatus === "current" && "bg-emerald-500",
                  sisperStatus === "previous" && "bg-amber-500",
                  (sisperStatus === "expired" || sisperStatus === "none") && "bg-rose-500"
                )}
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-[calc(100vw-2rem)] max-w-sm bg-popover border-border text-popover-foreground shadow-xl p-3 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <div
                className={cn(
                  "mt-0.5 rounded-lg p-1.5 shrink-0",
                  sisperStatus === "current" && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                  sisperStatus === "previous" && "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                  (sisperStatus === "expired" || sisperStatus === "none") &&
                    "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                )}
              >
                {sisperStatus === "current" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-bold text-foreground">
                  {sisperStatus === "current"
                    ? `Nómina Vigente (${activePeriodLabel})`
                    : sisperStatus === "previous"
                    ? `Nómina de Período Anterior (${activePeriodLabel})`
                    : sisperStatus === "expired"
                    ? `Nómina Desactualizada (${activePeriodLabel})`
                    : "Sin Nómina SISPER Cargada"}
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
                  {sisperStatusMessage}
                </p>
              </div>
            </div>

            {canManageSisper && sisperStatus !== "current" && (
              <div className="pt-1 border-t border-border">
                <Link
                  href="/dashboard/agents"
                  className={cn(
                    "w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                    sisperStatus === "previous"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25"
                  )}
                >
                  <span>Importar Nómina SISPER en Agentes</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        )}
      </div>

      {/* Right side: Help Shortcut, Notifications, Theme Toggle & User */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <Link
          href="/dashboard/help"
          title="Guía de Uso del Sistema"
          aria-label="Abrir Guía de Uso"
          className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-muted transition-colors shrink-0"
        >
          <HelpCircle className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
        </Link>
        {showNotifications && (
          <NotificationBell
            userId={user.id}
            initialNotifications={initialNotifications}
          />
        )}
        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              disabled={isSigningOut}
              variant="ghost"
              className="flex shrink-0 items-center gap-2 hover:bg-accent text-muted-foreground hover:text-foreground px-1.5 sm:px-3 py-1.5 rounded-lg text-sm transition-all border border-border bg-card cursor-pointer h-8 sm:h-9"
            >
              <div className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {user.role === "ADMIN" ? (
                  <Shield className="h-3.5 w-3.5" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5" />
                )}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-none text-foreground truncate max-w-[120px]">{user.name}</p>
                <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{user.role}</p>
              </div>
              <ChevronDown className="h-3 w-3 text-muted-foreground hidden sm:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 border-border bg-card text-card-foreground shadow-lg">
            <DropdownMenuLabel className="text-muted-foreground text-xs font-medium px-3 py-2">
              Mi Cuenta
            </DropdownMenuLabel>
            <div className="px-3 py-1.5">
              <p className="text-xs font-medium text-foreground">{user.name}</p>
              <p className="text-[10px] text-muted-foreground truncate mt-0.5">{user.email}</p>
            </div>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              onClick={handleLogout}
              disabled={isSigningOut}
              className="flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-500/10 focus:bg-rose-500/10 focus:text-rose-600 cursor-pointer text-xs"
            >
              <LogOut className="h-4 w-4" />
              <span>Cerrar Sesión</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {isSigningOut &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-busy="true"
            aria-labelledby="signing-out-title"
            aria-describedby="signing-out-desc"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-background/85 backdrop-blur-md p-4 sm:p-6 select-none cursor-wait"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <div className="w-full max-w-sm mx-auto rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-2xl text-center flex flex-col items-center gap-4">
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400">
                <Loader2 className="h-7 w-7 animate-spin" />
              </div>
              <div className="space-y-1.5 w-full">
                <h2
                  id="signing-out-title"
                  className="text-base sm:text-lg font-bold tracking-tight text-foreground break-words"
                >
                  Cerrando sesión...
                </h2>
                <p
                  id="signing-out-desc"
                  className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words"
                >
                  Finalizando tu sesión de forma segura. Por favor, aguarda un momento sin realizar otras acciones.
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}
