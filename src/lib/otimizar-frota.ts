import { fillFloor, stackLimitIn, type Cargo, type Effort, type Fill, type Floor, type Orientation, type Rule, type Strategy } from "./empacotamento"
import { minimumVehicles } from "./limite-inferior"

export interface LoadedVehicle {
  /** Indice do veiculo na lista recebida. */
  type: number
  fill: Fill
}

interface State {
  remaining: number[]
  vehicles: LoadedVehicle[]
}

const RULES: Rule[] = ["comprimento", "largura", "encaixe"]
const ORIENTATIONS: Orientation[] = ["atravessado", "ao_comprido", "livre", "faixas"]
const MAX_COMBINATIONS = 20000
const RANDOM_ROUNDS = 12

const isEmpty = (quantities: number[]) => quantities.every((quantity) => quantity === 0)
const subtract = (from: number[], loaded: number[]) => from.map((quantity, index) => quantity - loaded[index])

/** Gerador pseudoaleatorio com semente fixa: a mesma carga gera sempre a mesma resposta. */
function createRandom(seed: number) {
  let state = seed
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}

class FleetOptimizer {
  private readonly cache = new Map<string, Fill[]>()
  private readonly orders: number[][]
  private readonly pressure: { area: number, weight: number }
  private readonly largest: { area: number, capacity: number }

  constructor(private readonly cargos: Cargo[], private readonly total: number[], private readonly floors: Floor[], private readonly effort: Effort) {
    this.largest = {
      area: Math.max(...floors.map((floor) => floor.length * floor.width)),
      capacity: Math.max(...floors.map((floor) => floor.capacity)),
    }
    this.pressure = this.demand(total)
    const by = (score: (cargo: Cargo) => number) => cargos.map((_, index) => index).sort((a, b) => score(cargos[b]) - score(cargos[a]) || a - b)
    const orders = [
      by((cargo) => cargo.length * cargo.width),
      by((cargo) => Math.max(cargo.length, cargo.width)),
      by((cargo) => Math.min(cargo.length, cargo.width)),
      by((cargo) => cargo.unitWeight),
    ]
    this.orders = orders.filter((order, index) => orders.findIndex((other) => other.join() === order.join()) === index)
  }

  /** Quanto falta carregar, medido em veiculos do maior tamanho. */
  private demand(quantities: number[]) {
    let area = 0
    let weight = 0
    quantities.forEach((quantity, index) => {
      const cargo = this.cargos[index]
      area += Math.ceil(quantity / Math.max(cargo.stackLimit, 1)) * cargo.length * cargo.width
      weight += quantity * cargo.unitWeight
    })
    return { area: area / this.largest.area, weight: weight / this.largest.capacity }
  }

  private difficulty(quantities: number[]) {
    const { area, weight } = this.demand(quantities)
    return Math.max(area, weight) + 0.1 * (area + weight)
  }

  private strategies(remaining: number[], random?: () => number): Strategy[] {
    let orders = this.orders
    if (random) {
      const jitter = () => this.cargos.map((cargo) => cargo.length * cargo.width * (0.5 + random()))
      orders = [jitter(), jitter()].map((scores) => scores.map((_, index) => index).sort((a, b) => scores[b] - scores[a]))
    }
    const { area, weight } = this.demand(remaining)
    const vehicles = Math.ceil(Math.max(area, weight))
    const quota = this.cargos.length > 1 && vehicles > 1 ? remaining.map((quantity) => Math.ceil(quantity / vehicles)) : null
    return orders.flatMap((order) => RULES.flatMap((rule) => ORIENTATIONS.flatMap((orientation) => {
      const base = { order, rule, orientation }
      return quota ? [base, { ...base, quota }] : [base]
    })))
  }

  /** Melhores formas de carregar um veiculo com o que resta, da mais cheia para a menos cheia. */
  private bestFills(type: number, remaining: number[], keep: number, random?: () => number): Fill[] {
    const key = `${type}|${remaining.join()}`
    const cached = random ? undefined : this.cache.get(key)
    if (cached) return cached.slice(0, keep)

    const floor = this.floors[type]
    const area = floor.length * floor.width
    const value = (fill: Fill) => this.pressure.area * fill.area / area + this.pressure.weight * fill.weight / floor.capacity
    let fills: Fill[] = []
    const seen = new Set<string>()
    for (const [index, strategy] of this.strategies(remaining, random).entries()) {
      // Sem esforco sobrando, ainda conclui com as estrategias principais.
      if (index >= 4 && this.effort.used > this.effort.limit) break
      const fill = fillFloor(this.cargos, remaining, floor, strategy, this.effort)
      const signature = fill.loaded.join()
      if (!fill.stacks.length || seen.has(signature)) continue
      seen.add(signature)
      if (isEmpty(subtract(remaining, fill.loaded))) {
        fills = [fill]
        break
      }
      fills.push(fill)
    }
    fills.sort((a, b) => value(b) - value(a))
    fills = fills.slice(0, 3)
    if (!random) this.cache.set(key, fills)
    return fills.slice(0, keep)
  }

  /** Abre um veiculo por vez, mantendo os caminhos mais promissores, ate carregar tudo. */
  private searchFewest(types: number[], maximum: number, beam: number, random?: () => number): LoadedVehicle[] | null {
    let states: State[] = [{ remaining: this.total, vehicles: [] }]
    for (let count = 1; count <= maximum && states.length; count += 1) {
      const next = new Map<string, State>()
      for (const state of states) {
        for (const type of types) {
          for (const fill of this.bestFills(type, state.remaining, beam > 1 ? 3 : 1, random)) {
            const remaining = subtract(state.remaining, fill.loaded)
            const vehicles = [...state.vehicles, { type, fill }]
            if (isEmpty(remaining)) return vehicles
            const key = remaining.join()
            if (!next.has(key)) next.set(key, { remaining, vehicles })
          }
        }
      }
      states = [...next.values()]
        .map((state) => ({ state, score: this.difficulty(state.remaining) }))
        .sort((a, b) => a.score - b.score)
        .slice(0, this.effort.used > this.effort.limit ? 1 : beam)
        .map(({ state }) => state)
    }
    return null
  }

  findFewest(types: number[], lowerBound: number, known?: LoadedVehicle[]): LoadedVehicle[] | null {
    const useful = types.filter((type, position) => !types.some((other, otherPosition) => other !== type
      && this.covers(this.floors[other], this.floors[type])
      && (!this.covers(this.floors[type], this.floors[other]) || otherPosition < position)))
    let best = known || null
    const improve = (beam: number, random?: () => number) => {
      if (best && best.length <= lowerBound) return
      const found = this.searchFewest(useful, best ? best.length - 1 : Infinity, beam, random)
      if (found) best = found
    }
    improve(1)
    improve(6)
    if (this.cargos.length > 1) {
      const random = createRandom(20261)
      for (let round = 0; round < RANDOM_ROUNDS && this.effort.used < this.effort.limit; round += 1) improve(3, random)
    }
    return best
  }

  private covers(big: Floor, small: Floor) {
    return big.length >= small.length && big.width >= small.width && big.capacity >= small.capacity
      && (!big.height || (small.height !== null && big.height >= small.height))
  }

  /** Carrega uma sequencia definida de veiculos e devolve a melhor tentativa. */
  packSequence(sequence: number[], beam: number): State {
    let states: State[] = [{ remaining: this.total, vehicles: [] }]
    for (const type of sequence) {
      const next = new Map<string, State>()
      for (const state of states) {
        const fills = this.bestFills(type, state.remaining, beam)
        const options = fills.length ? fills : [{ stacks: [], loaded: this.cargos.map(() => 0), weight: 0, area: 0 }]
        for (const fill of options) {
          const remaining = subtract(state.remaining, fill.loaded)
          const key = remaining.join()
          if (!next.has(key)) next.set(key, { remaining, vehicles: [...state.vehicles, { type, fill }] })
        }
      }
      states = [...next.values()]
        .map((state) => ({ state, score: this.difficulty(state.remaining) }))
        .sort((a, b) => a.score - b.score)
        .slice(0, beam)
        .map(({ state }) => state)
    }
    return states[0]
  }

  bestSequence(sequence: number[], beam: number): State {
    const area = (type: number) => this.floors[type].length * this.floors[type].width
    const descending = [...sequence].sort((a, b) => area(b) - area(a) || a - b)
    const first = this.packSequence(descending, beam)
    if (isEmpty(first.remaining)) return first
    const second = this.packSequence([...descending].reverse(), beam)
    return this.difficulty(second.remaining) < this.difficulty(first.remaining) ? second : first
  }

  private cost(types: number[]) {
    const size = types.reduce((sum, type) => sum + 11 * this.floors[type].capacity / this.largest.capacity
      + 5 * this.floors[type].length * this.floors[type].width / this.largest.area, 0)
    return size + (new Set(types).size - 1) * 2.5
  }

  private combinations(types: number[], incumbent: number[]): number[][] {
    const count = incumbent.length
    let amount = 1
    for (let index = 1; index < types.length; index += 1) amount = amount * (count + index) / index
    if (amount > MAX_COMBINATIONS) {
      // Frota grande demais para testar tudo: troca ate dois veiculos da solucao encontrada.
      return incumbent.flatMap((_, a) => types.flatMap((first) => incumbent.slice(a).flatMap((__, offset) => types.map((second) =>
        incumbent.map((type, index) => index === a + offset ? second : index === a ? first : type)))))
        .slice(0, MAX_COMBINATIONS)
    }
    const result: number[][] = []
    const build = (start: number, current: number[]) => {
      if (current.length === count) {
        result.push([...current])
        return
      }
      for (let index = start; index < types.length; index += 1) build(index, [...current, types[index]])
    }
    build(0, [])
    return result
  }

  /** Mantem a quantidade e procura os menores veiculos que ainda atendem. */
  reduceSize(types: number[], solution: LoadedVehicle[]): LoadedVehicle[] {
    const incumbent = solution.map(({ type }) => type)
    const currentCost = this.cost(incumbent)
    const totalWeight = this.pressure.weight * this.largest.capacity
    // Area minima com a maior pilha possivel; so descarta combinacoes que certamente nao cabem.
    const totalArea = this.pressure.area * this.largest.area
    const candidates = this.combinations(types, incumbent)
      .map((combination) => ({ combination, cost: this.cost(combination) }))
      .filter(({ combination, cost }) => cost < currentCost - 1e-9
        && combination.reduce((sum, type) => sum + this.floors[type].capacity, 0) >= totalWeight - 0.01
        && combination.reduce((sum, type) => sum + this.floors[type].length * this.floors[type].width, 0) >= totalArea)
      .sort((a, b) => a.cost - b.cost)
    for (const { combination } of candidates) {
      if (this.effort.used > this.effort.limit) break
      const state = this.bestSequence(combination, 2)
      if (isEmpty(state.remaining)) return state.vehicles
    }
    return solution
  }
}

const EFFORT = { homogeneous: 1_500_000, fewest: 12_000_000, size: 8_000_000 }

export interface FleetPlan {
  vehicles: LoadedVehicle[]
  lowerBound: number
}

function canCarryAll(cargos: Cargo[], floors: Floor[]) {
  return cargos.every((cargo) => floors.some((floor) => stackLimitIn(cargo, floor) > 0))
}

/** Menor quantidade encontrada usando somente este tipo de veiculo. */
export function planSingleType(cargos: Cargo[], quantities: number[], floor: Floor): LoadedVehicle[] | null {
  if (!canCarryAll(cargos, [floor])) return null
  const optimizer = new FleetOptimizer(cargos, quantities, [floor], { used: 0, limit: EFFORT.homogeneous })
  return optimizer.findFewest([0], minimumVehicles(cargos, quantities, [floor]))
}

/** Menor numero de veiculos e, com esse numero, os menores que atendem. */
export function planFleet(cargos: Cargo[], quantities: number[], floors: Floor[], known?: LoadedVehicle[]): FleetPlan | null {
  if (!canCarryAll(cargos, floors)) return null
  const effort = { used: 0, limit: EFFORT.fewest }
  const optimizer = new FleetOptimizer(cargos, quantities, floors, effort)
  const lowerBound = minimumVehicles(cargos, quantities, floors)
  const types = floors.map((_, index) => index)
  const fewest = optimizer.findFewest(types, lowerBound, known)
  if (!fewest) return null
  effort.limit = effort.used + EFFORT.size
  return { vehicles: optimizer.reduceSize(types, fewest), lowerBound }
}

/** Carrega a frota escolhida pela equipe, na ordem recebida, e informa o que sobrou. */
export function loadFixedFleet(cargos: Cargo[], quantities: number[], floors: Floor[]): { fills: Fill[], remaining: number[] } {
  const optimizer = new FleetOptimizer(cargos, quantities, floors, { used: 0, limit: EFFORT.fewest })
  const state = optimizer.bestSequence(floors.map((_, index) => index), 3)
  const fills = floors.map((_, index) => state.vehicles.find((vehicle) => vehicle.type === index)!.fill)
  return { fills, remaining: state.remaining }
}
