/** Preenche o piso de um veiculo. Medidas em decimos de milimetro, para comparar inteiros. */
export const UNITS_PER_METER = 10000
export const GAP = 200 // 2 cm entre itens
const WEIGHT_TOLERANCE = 0.001

export interface Cargo {
  length: number
  width: number
  height: number | null
  stackLimit: number
  unitWeight: number
}

export interface Floor {
  length: number
  width: number
  height: number | null
  capacity: number
}

export interface Stack {
  cargo: number
  quantity: number
  x: number
  y: number
  length: number
  width: number
  rotated: boolean
}

export interface Fill {
  stacks: Stack[]
  loaded: number[]
  weight: number
  area: number
}

export type Rule = "comprimento" | "largura" | "encaixe"
export type Orientation = "livre" | "atravessado" | "ao_comprido" | "faixas"

export interface Strategy {
  order: number[]
  rule: Rule
  orientation: Orientation
  /** Quantidade maxima de cada carga na primeira passada, para misturar pesados e leves. */
  quota?: number[]
}

/** Contador de esforco: limita o calculo sem depender do relogio, para o resultado ser repetivel. */
export interface Effort {
  used: number
  limit: number
}

interface Rect { x: number, y: number, length: number, width: number }
interface Position { x: number, y: number, rotated: boolean }

/** Unidades por pilha neste veiculo; zero quando o item nao entra nele. */
export function stackLimitIn(cargo: Cargo, floor: Floor): number {
  const straight = cargo.length <= floor.length && cargo.width <= floor.width
  const turned = cargo.width <= floor.length && cargo.length <= floor.width
  if (!straight && !turned) return 0
  let limit = Math.max(cargo.stackLimit, 1)
  if (cargo.height && floor.height) limit = Math.min(limit, Math.floor(floor.height / cargo.height))
  if (cargo.unitWeight > 0) limit = Math.min(limit, Math.floor((floor.capacity + WEIGHT_TOLERANCE) / cargo.unitWeight))
  return limit
}

function orientationsFor(cargo: Cargo, preference: Orientation): boolean[][] {
  if (cargo.length === cargo.width) return [[false]]
  const longAcross = cargo.length > cargo.width
  if (preference === "atravessado") return [[longAcross], [!longAcross]]
  if (preference === "ao_comprido") return [[!longAcross], [longAcross]]
  return [[false, true]]
}

function findPosition(cargo: Cargo, free: Rect[], strategy: Strategy): Position | null {
  for (const group of orientationsFor(cargo, strategy.orientation)) {
    let best: Position | null = null
    let first = Infinity
    let second = Infinity
    for (const rotated of group) {
      const length = (rotated ? cargo.width : cargo.length) + GAP
      const width = (rotated ? cargo.length : cargo.width) + GAP
      for (const rect of free) {
        if (length > rect.length || width > rect.width) continue
        // Faixas: encostado na lateral vai girado, o restante segue sem girar.
        const laneMismatch = strategy.orientation === "faixas" && (rect.y === 0) !== rotated ? 1e9 : 0
        let a: number
        let b: number
        if (strategy.rule === "comprimento") [a, b] = [rect.x, rect.y]
        else if (strategy.rule === "largura") [a, b] = [rect.y, rect.x]
        else {
          a = Math.min(rect.length - length, rect.width - width)
          b = Math.max(rect.length - length, rect.width - width)
        }
        a += laneMismatch
        if (a < first || (a === first && b < second)) {
          first = a
          second = b
          best = { x: rect.x, y: rect.y, rotated }
        }
      }
    }
    if (best) return best
  }
  return null
}

const contains = (outer: Rect, inner: Rect) => inner.x >= outer.x && inner.y >= outer.y
  && inner.x + inner.length <= outer.x + outer.length && inner.y + inner.width <= outer.y + outer.width

/** Remove a area usada e mantem apenas os vaos livres maximos. */
function splitFree(free: Rect[], used: Rect): Rect[] {
  const untouched: Rect[] = []
  const pieces: Rect[] = []
  const usedEndX = used.x + used.length
  const usedEndY = used.y + used.width
  for (const rect of free) {
    const endX = rect.x + rect.length
    const endY = rect.y + rect.width
    if (used.x >= endX || usedEndX <= rect.x || used.y >= endY || usedEndY <= rect.y) {
      untouched.push(rect)
      continue
    }
    if (used.x > rect.x) pieces.push({ ...rect, length: used.x - rect.x })
    if (usedEndX < endX) pieces.push({ ...rect, x: usedEndX, length: endX - usedEndX })
    if (used.y > rect.y) pieces.push({ ...rect, width: used.y - rect.y })
    if (usedEndY < endY) pieces.push({ ...rect, y: usedEndY, width: endY - usedEndY })
  }
  const kept = pieces.filter((piece, index) => !untouched.some((rect) => contains(rect, piece))
    && !pieces.some((other, position) => position !== index && contains(other, piece) && (!contains(piece, other) || position < index)))
  return [...untouched, ...kept]
}

export function fillFloor(cargos: Cargo[], quantities: number[], floor: Floor, strategy: Strategy, effort?: Effort): Fill {
  // O piso cresce uma folga porque o ultimo item de cada fileira nao precisa dela.
  let free: Rect[] = [{ x: 0, y: 0, length: floor.length + GAP, width: floor.width + GAP }]
  const fill: Fill = { stacks: [], loaded: cargos.map(() => 0), weight: 0, area: 0 }
  const passes = strategy.quota ? [strategy.quota, quantities] : [quantities]

  for (const maximum of passes) {
    for (const index of strategy.order) {
      const cargo = cargos[index]
      const limit = stackLimitIn(cargo, floor)
      if (!limit) continue
      while (fill.loaded[index] < Math.min(maximum[index], quantities[index])) {
        const byWeight = cargo.unitWeight > 0
          ? Math.floor((floor.capacity + WEIGHT_TOLERANCE - fill.weight) / cargo.unitWeight)
          : Infinity
        const quantity = Math.min(limit, quantities[index] - fill.loaded[index], byWeight)
        if (quantity <= 0) break
        if (effort) effort.used += free.length
        const position = findPosition(cargo, free, strategy)
        if (!position) break
        const length = position.rotated ? cargo.width : cargo.length
        const width = position.rotated ? cargo.length : cargo.width
        fill.stacks.push({ cargo: index, quantity, ...position, length, width })
        fill.loaded[index] += quantity
        fill.weight += quantity * cargo.unitWeight
        fill.area += length * width
        free = splitFree(free, { x: position.x, y: position.y, length: length + GAP, width: width + GAP })
      }
    }
  }
  return fill
}
