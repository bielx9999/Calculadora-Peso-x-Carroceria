import type { LoadItem, LoadPlacement, LoadResult, Vehicle, VehicleAllocation, VehicleAlternative } from "@/types"
import { fillFloor, UNITS_PER_METER, type Cargo, type Fill, type Floor, type Orientation } from "./empacotamento"
import { loadFixedFleet, planFleet, planSingleType, type LoadedVehicle } from "./otimizar-frota"

export type DistributionDirection = "lado_a_lado" | "horizontal"

const MAX_FLOOR_POSITIONS = 5000
const round = (value: number, digits = 2) => Number(value.toFixed(digits))
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const kilograms = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })

interface PreparedLoad {
  items: LoadItem[]
  cargos: Cargo[]
  quantities: number[]
  totalWeight: number
  estimated: boolean
  warnings: string[]
}

function toFloor(vehicle: Vehicle): Floor {
  return {
    length: Math.round(vehicle.comprimento_m * UNITS_PER_METER),
    width: Math.round(vehicle.largura_m * UNITS_PER_METER),
    height: vehicle.altura_util_m ? Math.round(vehicle.altura_util_m * UNITS_PER_METER) : null,
    capacity: vehicle.capacidade_kg,
  }
}

function mergeRepeatedItems(items: LoadItem[]): LoadItem[] {
  const merged = new Map<string, LoadItem>()
  for (const item of items) {
    const existing = merged.get(item.produto.id)
    merged.set(item.produto.id, existing ? criarItemCarga(item.produto, existing.quantidade + item.quantidade) : item)
  }
  return [...merged.values()]
}

function prepareLoad(received: LoadItem[], informedWeight: number | null): PreparedLoad {
  if (!received.length) throw new Error("Adicione ao menos um item para calcular a carga.")
  if (received.some((item) => !Number.isInteger(item.quantidade) || item.quantidade <= 0)) throw new Error("Informe a quantidade dos itens da carga.")
  const items = mergeRepeatedItems(received)

  const warnings: string[] = []
  const knownWeight = sum(items.map((item) => (item.produto.peso_kg || 0) * item.quantidade))
  const unitsWithoutWeight = sum(items.filter((item) => !item.produto.peso_kg).map((item) => item.quantidade))
  const hasInformedWeight = informedWeight !== null && Number.isFinite(informedWeight) && informedWeight > 0
  let estimatedUnitWeight = 0
  if (unitsWithoutWeight) {
    if (!hasInformedWeight) throw new Error("Informe o peso total da carga ou o peso por unidade de todos os itens.")
    if (informedWeight <= knownWeight) throw new Error("O peso total da carga precisa ser maior que a soma dos itens com peso informado.")
    estimatedUnitWeight = (informedWeight - knownWeight) / unitsWithoutWeight
    warnings.push("Peso por veículo estimado: há itens sem peso por unidade, e o peso restante foi dividido igualmente entre eles.")
  } else if (hasInformedWeight && Math.abs(informedWeight - knownWeight) > Math.max(knownWeight * 0.01, 0.01)) {
    warnings.push(`O peso total informado (${kilograms.format(informedWeight)} kg) difere da soma dos itens (${kilograms.format(knownWeight)} kg). O cálculo usou a soma dos itens.`)
  }

  const cargos = items.map(({ produto }): Cargo => ({
    length: Math.round(produto.comprimento_cm * UNITS_PER_METER / 100),
    width: Math.round(produto.largura_cm * UNITS_PER_METER / 100),
    height: produto.altura_cm ? Math.round(produto.altura_cm * UNITS_PER_METER / 100) : null,
    stackLimit: produto.empilhavel ? Math.max(produto.limite_empilhamento, 1) : 1,
    unitWeight: produto.peso_kg || estimatedUnitWeight,
  }))
  const quantities = items.map((item) => item.quantidade)
  if (sum(cargos.map((cargo, index) => Math.ceil(quantities[index] / cargo.stackLimit))) > MAX_FLOOR_POSITIONS) {
    throw new Error(`A carga passa de ${MAX_FLOOR_POSITIONS} posições no piso. Agrupe os volumes em paletes ou divida o cálculo.`)
  }
  return {
    items, cargos, quantities, warnings,
    totalWeight: unitsWithoutWeight ? informedWeight! : knownWeight,
    estimated: unitsWithoutWeight > 0,
  }
}

/** Refaz o desenho na arrumacao preferida; se nao couber, mantem a arrumacao otimizada. */
function arrange(load: PreparedLoad, fill: Fill, floor: Floor, direction: DistributionDirection): Fill {
  const order = load.cargos.map((_, index) => index)
    .sort((a, b) => load.cargos[b].length * load.cargos[b].width - load.cargos[a].length * load.cargos[a].width || a - b)
  const orientations: Orientation[] = ["livre", "atravessado", "ao_comprido", "faixas"]
  for (const orientation of orientations) {
    const candidate = fillFloor(load.cargos, fill.loaded, floor, { order, orientation, rule: direction === "horizontal" ? "largura" : "comprimento" })
    if (candidate.loaded.every((quantity, index) => quantity === fill.loaded[index])) return candidate
  }
  return fill
}

function toAllocation(load: PreparedLoad, vehicle: Vehicle, optimized: Fill, index: number, direction: DistributionDirection): VehicleAllocation {
  const fill = arrange(load, optimized, toFloor(vehicle), direction)
  const stackNumbers = load.cargos.map(() => 0)
  const placements = fill.stacks.map((stack): LoadPlacement => {
    const product = load.items[stack.cargo].produto
    stackNumbers[stack.cargo] += 1
    return {
      id: `${product.id}-${stackNumbers[stack.cargo]}`,
      produto_id: product.id,
      nome: product.nome,
      quantidade: stack.quantity,
      x_m: round(stack.x / UNITS_PER_METER, 3),
      y_m: round(stack.y / UNITS_PER_METER, 3),
      comprimento_m: round(stack.length / UNITS_PER_METER, 3),
      largura_m: round(stack.width / UNITS_PER_METER, 3),
      ...(product.altura_cm ? { altura_unitaria_m: product.altura_cm / 100 } : {}),
      rotacionado: stack.rotated,
    }
  })
  const area = fill.area / UNITS_PER_METER ** 2
  const heightKnown = load.items.every((item, cargo) => !fill.loaded[cargo] || item.produto.altura_cm)
  const volume = sum(load.items.map(({ produto }, cargo) => fill.loaded[cargo] * produto.comprimento_cm * produto.largura_cm * (produto.altura_cm || 0) / 1e6))
  return {
    indice: index + 1,
    veiculo: vehicle,
    peso_kg: round(fill.weight),
    area_m2: round(area, 3),
    ocupacao_peso: round(fill.weight / vehicle.capacidade_kg * 100),
    ocupacao_area: round(area / vehicle.area_m2 * 100),
    unidades: sum(fill.loaded),
    volume_m3: heightKnown ? round(volume, 3) : null,
    posicoes: placements,
  }
}

function buildResult(load: PreparedLoad, distribution: VehicleAllocation[], alternatives: VehicleAlternative[]): LoadResult {
  const area = sum(distribution.map((allocation) => allocation.area_m2))
  const weight = sum(distribution.map((allocation) => allocation.peso_kg))
  const weightOccupancy = weight / sum(distribution.map(({ veiculo }) => veiculo.capacidade_kg)) * 100
  const areaOccupancy = area / sum(distribution.map(({ veiculo }) => veiculo.area_m2)) * 100
  const uncheckedHeight = distribution.some(({ veiculo, posicoes }) => posicoes.some((position) =>
    (position.quantidade > 1 || position.altura_unitaria_m) && (!veiculo.altura_util_m || !position.altura_unitaria_m)))
  return {
    visualizacao_versao: 1,
    tipo: distribution.length === 1 ? "unico" : "multiplo",
    veiculo: distribution[0].veiculo,
    quantidade: distribution.length,
    peso_total_kg: round(load.totalWeight),
    area_total_m2: round(area, 3),
    ocupacao_peso: round(weightOccupancy),
    ocupacao_area: round(areaOccupancy),
    fator_limitante: areaOccupancy > weightOccupancy ? "AREA" : "PESO",
    distribuicao: distribution,
    alternativas: alternatives,
    peso_estimado: load.estimated,
    avisos: uncheckedHeight
      ? [...load.warnings, "Altura não conferida em pelo menos um veículo: cadastre a altura útil do veículo e a altura dos itens."]
      : load.warnings,
  }
}

function compareVehicle(load: PreparedLoad, vehicle: Vehicle): { alternative: VehicleAlternative, plan: LoadedVehicle[] | null } {
  const plan = planSingleType(load.cargos, load.quantities, toFloor(vehicle))
  if (!plan) {
    return {
      plan,
      alternative: {
        veiculo: vehicle, compativel: false, motivo: "Um ou mais itens não cabem nas medidas ou na capacidade da carroceria",
        quantidade: 0, ocupacao_peso: 0, ocupacao_area: 0, fator_limitante: "AREA",
      },
    }
  }
  const weightOccupancy = load.totalWeight / plan.length / vehicle.capacidade_kg * 100
  const areaOccupancy = sum(plan.map(({ fill }) => fill.area)) / UNITS_PER_METER ** 2 / plan.length / vehicle.area_m2 * 100
  return {
    plan,
    alternative: {
      veiculo: vehicle, compativel: true, motivo: null, quantidade: plan.length,
      ocupacao_peso: round(weightOccupancy), ocupacao_area: round(areaOccupancy),
      fator_limitante: areaOccupancy > weightOccupancy ? "AREA" : "PESO",
    },
  }
}

/** Sugere o menor numero de veiculos ativos que atende a carga. */
export function calcularCarga(items: LoadItem[], vehicles: Vehicle[], totalWeight: number | null, direction: DistributionDirection = "lado_a_lado"): LoadResult {
  const load = prepareLoad(items, totalWeight)
  const validVehicles = vehicles.filter((vehicle) => vehicle.capacidade_kg > 0 && vehicle.area_m2 > 0).sort((a, b) => a.area_m2 - b.area_m2)
  const active = validVehicles.filter((vehicle) => vehicle.ativo)
  if (!active.length) throw new Error("Nenhuma carroceria ativa disponível para o cálculo.")

  const comparisons = validVehicles.map((vehicle) => compareVehicle(load, vehicle))
  const known = comparisons
    .filter(({ alternative, plan }) => alternative.veiculo.ativo && plan)
    .sort((a, b) => a.plan!.length - b.plan!.length)[0]
  const knownPlan = known?.plan?.map((vehicle) => ({ ...vehicle, type: active.indexOf(known.alternative.veiculo) }))
  const plan = planFleet(load.cargos, load.quantities, active.map(toFloor), knownPlan)
  if (!plan) throw new Error("Nenhuma combinação de carrocerias ativas comporta as medidas e o peso dos itens.")

  const distribution = plan.vehicles.map(({ type, fill }, index) => toAllocation(load, active[type], fill, index, direction))
  return {
    ...buildResult(load, distribution, comparisons.map(({ alternative }) => alternative)),
    minimo_teorico: plan.lowerBound,
    minimo_comprovado: plan.vehicles.length === plan.lowerBound,
    sobras: [],
  }
}

/** Confere a carga nos veiculos escolhidos pela equipe e mostra o que nao coube. */
export function calcularFrotaFixa(items: LoadItem[], fleet: Vehicle[], totalWeight: number | null, direction: DistributionDirection = "lado_a_lado"): LoadResult {
  const load = prepareLoad(items, totalWeight)
  if (!fleet.length) throw new Error("Escolha ao menos um veículo.")
  const { fills, remaining } = loadFixedFleet(load.cargos, load.quantities, fleet.map(toFloor))
  const distribution = fills.map((fill, index) => toAllocation(load, fleet[index], fill, index, direction))
  return {
    ...buildResult(load, distribution, []),
    sobras: load.items.flatMap(({ produto }, index) => remaining[index] ? [{ produto_id: produto.id, nome: produto.nome, quantidade: remaining[index] }] : []),
  }
}

export function criarItemCarga(produto: LoadItem["produto"], quantidade: number): LoadItem {
  const floorUnits = produto.empilhavel ? Math.ceil(quantidade / Math.max(produto.limite_empilhamento, 1)) : quantidade
  return { produto, quantidade, area_total_m2: round(produto.area_unitaria_m2 * floorUnits, 3) }
}
