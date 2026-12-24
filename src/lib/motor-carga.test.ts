import { describe, expect, it } from "vitest"
import type { LoadItem, LoadResult, Product, Vehicle } from "@/types"
import { calcularCarga, calcularFrotaFixa, criarItemCarga } from "./calcular-carga"
import { demoVehicles } from "./demo-data"

const carreta = demoVehicles[4]
const truck = demoVehicles[3]

function produto(id: string, comprimento_cm: number, largura_cm: number, extra: Partial<Product> = {}): Product {
  return {
    id, nome: id, tipo: "palete", sku: null, comprimento_cm, largura_cm,
    area_unitaria_m2: (comprimento_cm * largura_cm) / 10000,
    empilhavel: false, limite_empilhamento: 1, fragil: false, obs: null, ativo: true, criado_em: "", ...extra,
  }
}

/** Conferencia independente do motor: limites, folga, peso, altura e quantidades. */
function conferir(result: LoadResult, items: LoadItem[]) {
  const loaded = new Map<string, number>()
  for (const { veiculo, posicoes, peso_kg } of result.distribuicao) {
    expect(peso_kg).toBeLessThanOrEqual(veiculo.capacidade_kg + 0.01)
    posicoes.forEach((a, index) => {
      expect(a.x_m).toBeGreaterThanOrEqual(0)
      expect(a.y_m).toBeGreaterThanOrEqual(0)
      expect(a.x_m + a.comprimento_m).toBeLessThanOrEqual(veiculo.comprimento_m + 0.0011)
      expect(a.y_m + a.largura_m).toBeLessThanOrEqual(veiculo.largura_m + 0.0011)
      if (veiculo.altura_util_m && a.altura_unitaria_m) expect(a.altura_unitaria_m * a.quantidade).toBeLessThanOrEqual(veiculo.altura_util_m + 0.001)
      for (const b of posicoes.slice(index + 1)) {
        const apart = a.x_m + a.comprimento_m + 0.0179 <= b.x_m || b.x_m + b.comprimento_m + 0.0179 <= a.x_m
          || a.y_m + a.largura_m + 0.0179 <= b.y_m || b.y_m + b.largura_m + 0.0179 <= a.y_m
        if (!apart) throw new Error(`sobreposicao: ${JSON.stringify([a, b])}`)
      }
      loaded.set(a.produto_id, (loaded.get(a.produto_id) || 0) + a.quantidade)
    })
  }
  for (const leftover of result.sobras || []) loaded.set(leftover.produto_id, (loaded.get(leftover.produto_id) || 0) + leftover.quantidade)
  for (const item of items) expect(loaded.get(item.produto.id)).toBe(item.quantidade)
}

describe("menor numero de veiculos", () => {
  it.each([[26, [carreta], 1], [100, demoVehicles, 4], [200, demoVehicles, 8], [300, demoVehicles, 11]] as [number, Vehicle[], number][])(
    "%i paletes de 120 x 100", (quantidade, frota, esperado) => {
      const items = [criarItemCarga(produto("palete", 120, 100), quantidade)]
      const result = calcularCarga(items, frota, quantidade * 500)
      expect(result.quantidade).toBe(esperado)
      expect(result.minimo_comprovado).toBe(true)
      conferir(result, items)
    })

  it("combina os dois sentidos do palete quando a largura nao comporta dois girados", () => {
    const estreita = { ...carreta, largura_m: 2.4, area_m2: 33.6 }
    const items = [criarItemCarga(produto("palete", 120, 100), 24)]
    const result = calcularCarga(items, [estreita], 12000)
    expect(result.quantidade).toBe(1)
    conferir(result, items)
  })

  it.each(["lado_a_lado", "horizontal"] as const)("nao depende da arrumacao escolhida (%s)", (direcao) => {
    const items = [criarItemCarga(produto("viga", 1200, 120), 1), criarItemCarga(produto("palete", 100, 120), 12)]
    const result = calcularCarga(items, [carreta], 10000, direcao)
    expect(result.quantidade).toBe(1)
    conferir(result, items)
  })

  it("so declara o minimo comprovado quando ele e igual ao teorico", () => {
    const items = [criarItemCarga(produto("a", 500, 130), 3), criarItemCarga(produto("b", 330, 110), 4), criarItemCarga(produto("c", 90, 70), 15)]
    const result = calcularCarga(items, demoVehicles, 9000)
    expect(result.minimo_teorico).toBeLessThanOrEqual(result.quantidade)
    expect(result.minimo_comprovado).toBe(result.minimo_teorico === result.quantidade)
    conferir(result, items)
  })

  it("repete o mesmo resultado para a mesma carga", () => {
    const items = [criarItemCarga(produto("a", 230, 110), 17), criarItemCarga(produto("b", 90, 70), 40)]
    expect(calcularCarga(items, demoVehicles, 20000)).toEqual(calcularCarga(items, demoVehicles, 20000))
  })

  it("encontra a carga completa em cargas recortadas do proprio piso", () => {
    // Pisos cortados em pecas (guilhotina), entao a solucao com N carretas existe por construcao.
    let seed = 7
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    let extras = 0
    for (let caso = 0; caso < 12; caso += 1) {
      const frota = 1 + (caso % 3)
      const pecas: [number, number][] = []
      const cortar = (l: number, w: number) => {
        if (l > 320 || (l > 160 && random() < 0.4)) { const c = Math.round(l * (0.3 + random() * 0.4)); cortar(c, w); cortar(l - c - 2, w) }
        else if (w > 150) { const c = Math.round(w * (0.35 + random() * 0.3)); cortar(l, c); cortar(l, w - c - 2) }
        else pecas.push([l, w])
      }
      // 85% do comprimento, folga realista de operacao.
      for (let i = 0; i < frota; i += 1) cortar(1190, 248)
      const items = pecas.map(([l, w], index) => criarItemCarga(produto(`p${index}`, l, w), 1))
      const result = calcularCarga(items, [carreta], 5000)
      conferir(result, items)
      extras += result.quantidade - frota
    }
    expect(extras).toBe(0)
  }, 60000)
})

describe("peso real por item", () => {
  it("usa o peso de cada produto e dispensa o peso total", () => {
    const items = [criarItemCarga(produto("maquina", 200, 200, { peso_kg: 13000 }), 2), criarItemCarga(produto("caixa", 60, 40, { peso_kg: 5 }), 10)]
    const result = calcularCarga(items, [truck], null)
    expect(result.peso_total_kg).toBe(26050)
    expect(result.quantidade).toBe(2)
    expect(result.peso_estimado).toBe(false)
    conferir(result, items)
  })

  it("divide o restante do peso total entre os itens sem peso e avisa", () => {
    const items = [criarItemCarga(produto("maquina", 200, 200, { peso_kg: 8000 }), 1), criarItemCarga(produto("caixa", 60, 40), 10)]
    const result = calcularCarga(items, [truck], 9000)
    expect(result.peso_total_kg).toBe(9000)
    expect(result.peso_estimado).toBe(true)
    expect(result.avisos?.join(" ")).toMatch(/estimad/i)
  })

  it("rejeita peso total menor que os pesos conhecidos", () => {
    const items = [criarItemCarga(produto("maquina", 200, 200, { peso_kg: 8000 }), 1), criarItemCarga(produto("caixa", 60, 40), 10)]
    expect(() => calcularCarga(items, [truck], 7000)).toThrow(/peso total/i)
    expect(() => calcularCarga(items, [truck], null)).toThrow(/peso total/i)
  })

  it("avisa quando o total informado difere da soma dos itens", () => {
    const result = calcularCarga([criarItemCarga(produto("a", 100, 100, { peso_kg: 100 }), 5)], [truck], 900)
    expect(result.peso_total_kg).toBe(500)
    expect(result.avisos?.join(" ")).toMatch(/difere/i)
  })
})

describe("altura do veiculo", () => {
  const caixa = produto("caixa", 100, 100, { altura_cm: 100, empilhavel: true, limite_empilhamento: 4, peso_kg: 10 })

  it("limita a pilha pela altura util", () => {
    const items = [criarItemCarga(caixa, 8)]
    const result = calcularCarga(items, [{ ...truck, altura_util_m: 2.5 }], null)
    expect(result.distribuicao[0].posicoes.map((position) => position.quantidade)).toEqual([2, 2, 2, 2])
    expect(result.distribuicao[0].volume_m3).toBeCloseTo(8)
    expect(result.distribuicao[0].unidades).toBe(8)
    conferir(result, items)
  })

  it("nao usa veiculo mais baixo que o item", () => {
    const baixo = { ...demoVehicles[0], altura_util_m: 0.9 }
    const result = calcularCarga([criarItemCarga(caixa, 1)], [baixo, { ...truck, altura_util_m: 2.5 }], null)
    expect(result.veiculo.id).toBe(truck.id)
    expect(result.alternativas.find((item) => item.veiculo.id === baixo.id)?.compativel).toBe(false)
  })

  it("avisa quando nao da para conferir a altura", () => {
    const result = calcularCarga([criarItemCarga(caixa, 8)], [truck], null)
    expect(result.avisos?.join(" ")).toMatch(/altura/i)
  })
})

describe("troca de veiculo", () => {
  const items = [criarItemCarga(produto("palete", 120, 100, { peso_kg: 500 }), 26)]

  it("mantem a ordem da frota e confirma que cabe", () => {
    const result = calcularFrotaFixa(items, [truck, carreta], null)
    expect(result.distribuicao.map((item) => item.veiculo.id)).toEqual([truck.id, carreta.id])
    expect(result.sobras).toEqual([])
    conferir(result, items)
  })

  it("mostra o que sobra quando nao cabe", () => {
    const result = calcularFrotaFixa(items, [truck], null)
    expect(result.sobras).toEqual([{ produto_id: "palete", nome: "palete", quantidade: 12 }])
    conferir(result, items)
  })
})
