import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { DashboardHeader } from "@/components/dashboard-header";
import { DashboardProvider } from "@/components/dashboard-context";
import { getActivePeriodInfo } from "@/lib/periods";
import { resolveUserEmpresaId } from "@/lib/hospital-resolver";
import { parseUserRoleIds, isUserAdmin, isUserHospital, isUserUepOperator, getUserRoleConfig } from "@/lib/constants";
import { fetchInAppNotificationsAction } from "@/app/dashboard/notifications/actions";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/login");
  }

  if ((session.user as any).estado === 0) {
    redirect("/login?error=inactive");
  }

  const userId = parseInt(String(session.user.id), 10);
  const rawRoleStr = (session.user as any).role || "";
  const userRoles = parseUserRoleIds(rawRoleStr);
  const isAdmin = isUserAdmin(rawRoleStr);
  const isUepOperator = isUserUepOperator(rawRoleStr);

  const [activePeriod, resolvedHospitalId, initialNotifications] = await Promise.all([
    getActivePeriodInfo(),
    // EMPRESA del usuario: imPersonalEmpresas, o imPersonal.hospitalId (IDPROVEEDOR) -> EMPRESA validada por CUIT
    resolveUserEmpresaId({
      id: userId,
      hospitalId: (session.user as any).hospitalId,
      cuit: (session.user as any).cuit,
    }),
    fetchInAppNotificationsAction(),
  ]);

  const isHospital = isUserHospital(rawRoleStr, resolvedHospitalId);
  const showNotifications = isHospital || isUepOperator;

  const primaryRoleConfig = userRoles.length > 0 ? getUserRoleConfig(userRoles[0]) : null;
  const displayRole = isAdmin
    ? "ADMIN"
    : isHospital
    ? "HOSPITAL"
    : primaryRoleConfig?.shortCode || "LIQUIDADOR";

  return (
    <DashboardProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground selection:bg-emerald-500 selection:text-zinc-950 font-sans print:block print:h-auto print:w-auto print:overflow-visible">
        <DashboardSidebar
          user={{
            ...(session.user as any),
            hospitalId: resolvedHospitalId,
          }}
        />
        <div className="flex flex-1 flex-col overflow-hidden min-w-0 print:block print:overflow-visible">
          <DashboardHeader
            user={{
              id: userId,
              name: session.user.name,
              email: session.user.email,
              role: displayRole,
            }}
            activePeriodLabel={activePeriod.label}
            sisperStatus={activePeriod.sisperStatus}
            sisperStatusMessage={activePeriod.statusMessage}
            canManageSisper={isAdmin}
            showActivePeriod={!isHospital}
            initialNotifications={initialNotifications}
            showNotifications={showNotifications}
          />
          <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 md:p-8 dark:bg-[#171717] print:overflow-visible print:p-0 print:bg-white">
            {children}
          </main>
        </div>
      </div>
    </DashboardProvider>
  );
}
