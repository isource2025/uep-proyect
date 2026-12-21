"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  HelpCircle,
  Info,
  Lightbulb,
  Printer,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchBar } from "@/components/search-bar";
import { cn } from "@/lib/utils";
import {
  ROLE_GUIDES,
  ROLE_GUIDE_ORDER,
  type GuideRoleKey,
} from "@/lib/user-guides";

interface HelpGuideClientProps {
  initialRole: GuideRoleKey;
  canSwitchRoles: boolean;
  userName?: string;
}

function getRoleIcon(role: GuideRoleKey) {
  switch (role) {
    case "HOSPITAL":
      return Building2;
    case "LIQUIDADOR":
      return Calculator;
    case "AUDITOR":
      return Eye;
    case "ADMIN":
      return Shield;
  }
}

function normalizeSearch(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function HelpGuideClient({
  initialRole,
  canSwitchRoles,
}: HelpGuideClientProps) {
  const [selectedRole, setSelectedRole] = useState<GuideRoleKey>(initialRole);
  const [searchQuery, setSearchQuery] = useState("");
  const [openFaqIndices, setOpenFaqIndices] = useState<number[]>([0]);

  const activeGuide = ROLE_GUIDES[selectedRole];
  const ActiveRoleIcon = getRoleIcon(selectedRole);

  const normalizedQuery = normalizeSearch(searchQuery);
  const terms = useMemo(
    () => (normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : []),
    [normalizedQuery]
  );

  const matchesQuery = (text: string) => {
    if (terms.length === 0) return true;
    const norm = normalizeSearch(text);
    return terms.every((t) => norm.includes(t));
  };

  const filteredSteps = useMemo(
    () =>
      activeGuide.steps.filter((s) =>
        matchesQuery(
          `${s.title} ${s.summary} ${s.bullets.join(" ")} ${s.tip || ""}`
        )
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeGuide, terms]
  );

  const filteredRules = useMemo(
    () =>
      activeGuide.rules.filter((r) =>
        matchesQuery(`${r.title} ${r.description}`)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeGuide, terms]
  );

  const filteredFaqs = useMemo(
    () =>
      activeGuide.faqs.filter((f) =>
        matchesQuery(`${f.question} ${f.answer}`)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeGuide, terms]
  );

  const totalMatches =
    filteredSteps.length + filteredRules.length + filteredFaqs.length;
  const isFiltering = terms.length > 0;

  const handleSelectRole = (nextRole: GuideRoleKey) => {
    setSelectedRole(nextRole);
    setOpenFaqIndices([0]);
  };

  const toggleFaq = (idx: number) => {
    setOpenFaqIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const allFaqsExpanded =
    filteredFaqs.length > 0 && openFaqIndices.length >= filteredFaqs.length;

  const handleToggleAllFaqs = () => {
    if (allFaqsExpanded) {
      setOpenFaqIndices([]);
    } else {
      setOpenFaqIndices(filteredFaqs.map((_, idx) => idx));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto text-foreground print:space-y-4">
      {/* Encabezado Principal */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-3xs font-bold uppercase tracking-wide",
                activeGuide.badgeClasses
              )}
            >
              <ActiveRoleIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{activeGuide.roleLabel}</span>
            </span>
            <span className="text-3xs font-mono text-muted-foreground print:inline">
              UEP · MSP Corrientes
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground break-words">
            {activeGuide.headline}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-3xl break-words">
            {activeGuide.intro}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="w-full sm:w-auto h-9 px-3.5 text-xs font-semibold border-border hover:bg-muted gap-2 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Imprimir / Guardar PDF</span>
          </Button>
        </div>
      </div>

      {/* Selector de Rol (solo Administrador General para capacitaciones) + Buscador */}
      <Card className="border-border bg-card print:hidden">
        <CardContent className="p-4 space-y-3.5">
          {canSwitchRoles && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-3xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Modo Capacitación (ver guía por perfil)
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Cada usuario ve únicamente la guía de su rol
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ROLE_GUIDE_ORDER.map((roleKey) => {
                  const g = ROLE_GUIDES[roleKey];
                  const Icon = getRoleIcon(roleKey);
                  const isActive = selectedRole === roleKey;
                  return (
                    <button
                      key={roleKey}
                      type="button"
                      onClick={() => handleSelectRole(roleKey)}
                      className={cn(
                        "flex items-center justify-center sm:justify-start gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition-all cursor-pointer min-w-0",
                        isActive
                          ? "bg-emerald-500/10 border-emerald-500/40 text-foreground shadow-2xs"
                          : "bg-muted/30 border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive ? g.accentText : "text-muted-foreground"
                        )}
                      />
                      <span className="truncate">{g.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <SearchBar
              placeholder="Buscar en esta guía (ej. excel, rectificación, gastos, SISPER, CUIT)..."
              value={searchQuery}
              onChange={setSearchQuery}
              onClear={() => setSearchQuery("")}
              onSubmit={(e) => e.preventDefault()}
              showSubmitButton={false}
              size="sm"
              className="w-full sm:max-w-md"
            />

            {activeGuide.quickLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeGuide.quickLinks.map((ql) => (
                  <Link
                    key={ql.href}
                    href={ql.href}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background hover:bg-muted px-2.5 py-1.5 text-3xs font-semibold text-foreground transition-colors"
                  >
                    <span>{ql.label}</span>
                    <ArrowRight className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {isFiltering && (
            <p className="text-3xs text-muted-foreground">
              Se encontraron <strong className="text-foreground">{totalMatches}</strong> resultado(s) para &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Flujo Rápido Visual */}
      {!isFiltering && (
        <Card className="border-border bg-card print:shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>Circuito Rápido de Trabajo</span>
            </CardTitle>
            <CardDescription className="text-2xs text-muted-foreground">
              Resumen de las etapas principales para el perfil {activeGuide.roleLabel}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeGuide.flowSteps.map((label, idx) => (
                <div
                  key={label}
                  className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-muted/25 px-3 py-2.5 min-w-0"
                >
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold shrink-0 border",
                      activeGuide.accentBg,
                      activeGuide.accentText,
                      activeGuide.accentBorder
                    )}
                  >
                    {idx + 1}
                  </span>
                  <span className="text-xs font-semibold text-foreground leading-snug break-words min-w-0">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sin resultados en búsqueda */}
      {isFiltering && totalMatches === 0 && (
        <Card className="border-border bg-card">
          <CardContent className="p-8 text-center space-y-2 max-w-md mx-auto">
            <HelpCircle className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
            <h3 className="text-sm font-bold text-foreground">
              Sin coincidencias para &ldquo;{searchQuery.trim()}&rdquo;
            </h3>
            <p className="text-xs text-muted-foreground">
              Probá con otra palabra clave (por ejemplo: <strong>Excel</strong>, <strong>Gastos</strong>, <strong>Rectificación</strong> o <strong>SISPER</strong>).
            </p>
          </CardContent>
        </Card>
      )}

      {/* Paso a Paso Detallado */}
      {filteredSteps.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <BookOpen className="h-4.5 w-4.5 text-emerald-500 shrink-0" />
            <span>Guía Paso a Paso</span>
          </h2>

          <div className="grid grid-cols-1 gap-3.5">
            {filteredSteps.map((step) => (
              <Card
                key={step.id}
                className="border-border bg-card print:shadow-none print:break-inside-avoid"
              >
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className={cn(
                          "inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold shrink-0 border mt-0.5",
                          activeGuide.accentBg,
                          activeGuide.accentText,
                          activeGuide.accentBorder
                        )}
                      >
                        {step.number}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="text-sm sm:text-base font-bold text-foreground leading-snug break-words">
                          {step.title}
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed break-words">
                          {step.summary}
                        </p>
                      </div>
                    </div>

                    {step.shortcutHref && step.shortcutLabel && (
                      <Link
                        href={step.shortcutHref}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 hover:bg-muted px-2.5 py-1.5 text-3xs font-semibold text-foreground transition-colors shrink-0 print:hidden"
                      >
                        <span>{step.shortcutLabel}</span>
                        <ArrowRight className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      </Link>
                    )}
                  </div>

                  <ul className="space-y-1.5 pl-1 sm:pl-10">
                    {step.bullets.map((bullet, bIdx) => (
                      <li
                        key={bIdx}
                        className="flex items-start gap-2 text-xs text-foreground/90 leading-relaxed break-words"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                        <span className="min-w-0 flex-1">{bullet}</span>
                      </li>
                    ))}
                  </ul>

                  {step.tip && (
                    <div className="sm:ml-10 flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                      <Lightbulb className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      <p className="leading-snug break-words min-w-0 flex-1">
                        <strong>Tip:</strong> {step.tip}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Reglas Clave */}
      {filteredRules.length > 0 && (
        <div className="space-y-3 print:break-inside-avoid">
          <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <AlertTriangle className="h-4.5 w-4.5 text-amber-500 shrink-0" />
            <span>Reglas Importantes a Tener en Cuenta</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredRules.map((rule) => (
              <div
                key={rule.title}
                className={cn(
                  "rounded-xl border p-4 space-y-1.5 print:break-inside-avoid",
                  rule.severity === "warning"
                    ? "border-amber-500/30 bg-amber-500/[0.06]"
                    : "border-blue-500/25 bg-blue-500/[0.05]"
                )}
              >
                <div className="flex items-start gap-2">
                  {rule.severity === "warning" ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  )}
                  <h3 className="text-xs sm:text-sm font-bold text-foreground leading-snug break-words">
                    {rule.title}
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed break-words pl-6">
                  {rule.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preguntas Frecuentes (FAQ) */}
      {filteredFaqs.length > 0 && (
        <Card className="border-border bg-card print:shadow-none">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 flex-wrap">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <HelpCircle className="h-4.5 w-4.5 text-blue-500 shrink-0" />
                <span>Preguntas Frecuentes</span>
              </CardTitle>
              <CardDescription className="text-2xs text-muted-foreground mt-0.5">
                Respuestas rápidas a las consultas más habituales del perfil {activeGuide.roleLabel}.
              </CardDescription>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleToggleAllFaqs}
              className="h-8 text-3xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer print:hidden"
            >
              {allFaqsExpanded ? "Contraer todas" : "Expandir todas"}
            </Button>
          </CardHeader>

          <CardContent className="divide-y divide-border/80 pt-0">
            {filteredFaqs.map((faq, idx) => {
              const isOpen = isFiltering || openFaqIndices.includes(idx);
              return (
                <div key={faq.question} className="py-3 first:pt-1 last:pb-1 print:break-inside-avoid">
                  <button
                    type="button"
                    onClick={() => toggleFaq(idx)}
                    className="w-full flex items-center justify-between gap-3 text-left cursor-pointer group"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors break-words min-w-0 flex-1">
                      {faq.question}
                    </span>
                    <span className="text-muted-foreground shrink-0 print:hidden">
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  <p
                    className={cn(
                      "mt-2 text-xs text-muted-foreground leading-relaxed break-words",
                      isOpen ? "block" : "hidden print:block"
                    )}
                  >
                    {faq.answer}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
