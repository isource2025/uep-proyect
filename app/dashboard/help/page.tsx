import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  isUserAdmin,
  isUserHospital,
  isUserReadOnlyAuditor,
} from "@/lib/constants";
import { resolveUserEmpresaId } from "@/lib/hospital-resolver";
import { ROLE_GUIDE_ORDER, type GuideRoleKey } from "@/lib/user-guides";
import { HelpGuideClient } from "./help-guide-client";

export const revalidate = 0;

export default async function HelpGuidePage({
  searchParams,
}: {
  searchParams?: Promise<{ role?: string }>;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as any;
  const rawRole = String(user?.role || "");
  const isAdmin = isUserAdmin(rawRole);
  const resolvedEmpresaId = await resolveUserEmpresaId(user);
  const isHospitalUser =
    !isAdmin && isUserHospital(rawRole, resolvedEmpresaId ?? user?.hospitalId);
  const isReadOnlyAuditor = isUserReadOnlyAuditor(rawRole);

  let defaultRole: GuideRoleKey = "LIQUIDADOR";
  if (isAdmin) {
    defaultRole = "ADMIN";
  } else if (isHospitalUser) {
    defaultRole = "HOSPITAL";
  } else if (isReadOnlyAuditor) {
    defaultRole = "AUDITOR";
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedRole = String(resolvedParams?.role || "").toUpperCase() as GuideRoleKey;

  const initialRole: GuideRoleKey =
    isAdmin && ROLE_GUIDE_ORDER.includes(requestedRole)
      ? requestedRole
      : defaultRole;

  return (
    <HelpGuideClient
      initialRole={initialRole}
      canSwitchRoles={isAdmin}
      userName={String(user?.name || user?.email || "").trim()}
    />
  );
}
