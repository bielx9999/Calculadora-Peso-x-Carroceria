import { PageHeader } from "@/components/page-header"
import { SimulationsList } from "@/components/simulations-list"
import { can } from "@/lib/auth/roles"
import { requireUser } from "@/lib/auth/session"
import { listSimulations } from "@/lib/repository"

export const dynamic = "force-dynamic"

export default async function SimulationsPage() {
  const user = await requireUser()
  return <div className="space-y-6"><PageHeader title="Simulacoes de carga" /><SimulationsList initialSimulations={await listSimulations()} canDelete={can(user.papel, "gerenciar")} /></div>
}
