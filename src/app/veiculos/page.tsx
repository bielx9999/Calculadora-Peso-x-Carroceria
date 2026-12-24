import { PageHeader } from "@/components/page-header"
import { VehiclesManager } from "@/components/vehicles-manager"
import { can } from "@/lib/auth/roles"
import { requireUser } from "@/lib/auth/session"
import { listVehicles } from "@/lib/repository"

export const dynamic = "force-dynamic"

export default async function VehiclesPage() {
  const user = await requireUser()
  return <div className="space-y-6"><PageHeader title="Implementos" /><VehiclesManager initialVehicles={await listVehicles()} canEdit={can(user.papel, "gerenciar")} /></div>
}
