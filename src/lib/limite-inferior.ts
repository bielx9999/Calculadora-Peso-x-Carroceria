import { GAP, type Cargo, type Floor } from "./empacotamento"

/**
 * Funcoes dual-viaveis (Fekete e Schepers): se as fracoes de um conjunto somam no maximo 1,
 * as fracoes transformadas tambem somam. Por isso a soma transformada e um limite valido.
 * k = 0 e a identidade.
 */
function dualFeasible(part: number, whole: number, k: number): number {
  const fraction = part / whole
  if (k === 0) return fraction
  const scaled = (k + 1) * fraction
  return Math.abs(scaled - Math.round(scaled)) < 1e-9 ? fraction : Math.floor(scaled) / k
}

const roundUp = (value: number) => Math.ceil(value - 1e-6)

/** Quantidade de veiculos abaixo da qual a carga comprovadamente nao cabe. */
export function minimumVehicles(cargos: Cargo[], quantities: number[], floors: Floor[]): number {
  // Um veiculo ficticio com o melhor de cada medida contem todos os reais.
  const capacity = Math.max(...floors.map((floor) => floor.capacity)) + 0.001
  const length = Math.max(...floors.map((floor) => floor.length)) + GAP
  const width = Math.max(...floors.map((floor) => floor.width)) + GAP
  const height = floors.some((floor) => !floor.height) ? null : Math.max(...floors.map((floor) => floor.height!))

  let minimum = 1
  for (let k = 0; k <= 30; k += 1) {
    const demand = cargos.reduce((sum, cargo, index) => sum + quantities[index] * dualFeasible(Math.min(cargo.unitWeight, capacity), capacity, k), 0)
    minimum = Math.max(minimum, roundUp(demand))
  }

  const stacks = cargos.map((cargo, index) => {
    let limit = Math.max(cargo.stackLimit, 1)
    if (cargo.height && height) limit = Math.min(limit, Math.max(Math.floor(height / cargo.height), 1))
    if (cargo.unitWeight > 0) limit = Math.min(limit, Math.max(Math.floor(capacity / cargo.unitWeight), 1))
    return Math.ceil(quantities[index] / limit)
  })
  for (let kl = 0; kl <= 60; kl += 1) {
    for (let kw = 0; kw <= 12; kw += 1) {
      const demand = cargos.reduce((sum, cargo, index) => {
        const options = [[cargo.length + GAP, cargo.width + GAP], [cargo.width + GAP, cargo.length + GAP]]
          .filter(([l, w]) => l <= length && w <= width)
          .map(([l, w]) => dualFeasible(l, length, kl) * dualFeasible(w, width, kw))
        return options.length ? sum + stacks[index] * Math.min(...options) : sum
      }, 0)
      minimum = Math.max(minimum, roundUp(demand))
    }
  }
  return minimum
}
