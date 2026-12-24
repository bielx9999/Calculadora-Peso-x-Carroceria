import type { VehicleAllocation } from "@/types"

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })

export function describeVolumes({ posicoes, unidades, volume_m3 }: VehicleAllocation) {
  const units = unidades ?? posicoes.reduce((total, position) => total + position.quantidade, 0)
  return `${number.format(units)} ${units === 1 ? "volume" : "volumes"} · ${volume_m3 == null ? "m³ não calculado" : `${number.format(volume_m3)} m³`}`
}
