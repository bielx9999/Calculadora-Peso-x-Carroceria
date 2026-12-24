import { denyUnless } from "@/lib/auth/api"
import { calcularCarga, calcularFrotaFixa, criarItemCarga } from "@/lib/calcular-carga"
import { listProducts, listVehicles } from "@/lib/repository"
import { createImportedProduct } from "@/lib/imported-product"
import { calculationSchema } from "@/lib/validations"

export async function POST(request: Request) {
  const denied = await denyUnless("usar")
  if (denied) return denied
  const parsed = calculationSchema.safeParse(await request.json())
  if (!parsed.success) return Response.json({ error: "Selecione itens validos." }, { status: 400 })
  try {
    const [products, vehicles] = await Promise.all([listProducts(), listVehicles()])
    const items = parsed.data.itens.map((item) => {
      if ("produto" in item) return criarItemCarga(createImportedProduct(item.produto), item.quantidade)
      const product = products.find((candidate) => candidate.id === item.produto_id)
      if (!product) throw new Error("Produto nao encontrado")
      return criarItemCarga(product, item.quantidade)
    })
    const { frota, direcao_distribuicao } = parsed.data
    const totalWeight = parsed.data.peso_total_kg ?? null
    if (!frota) return Response.json(calcularCarga(items, vehicles, totalWeight, direcao_distribuicao))
    const fleet = frota.map((id) => {
      const vehicle = vehicles.find((candidate) => candidate.id === id)
      if (!vehicle) throw new Error("Veículo não encontrado.")
      return vehicle
    })
    return Response.json(calcularFrotaFixa(items, fleet, totalWeight, direcao_distribuicao))
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha no calculo." }, { status: 400 })
  }
}
