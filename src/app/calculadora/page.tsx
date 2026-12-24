import { LoadCalculator } from "@/components/load-calculator"
import { PageHeader } from "@/components/page-header"
import { requireUser } from "@/lib/auth/session"
import { listProducts, listVehicles } from "@/lib/repository"

export const dynamic = "force-dynamic"

export default async function CalculatorPage() {
  await requireUser()
  const [products, vehicles] = await Promise.all([listProducts(), listVehicles()])
  return <div className="space-y-6"><PageHeader title="Planeje uma nova carga" /><LoadCalculator products={products} vehicles={vehicles.filter((vehicle) => vehicle.ativo)} /></div>
}
