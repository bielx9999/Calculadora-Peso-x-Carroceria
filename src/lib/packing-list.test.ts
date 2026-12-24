import { describe, expect, it } from "vitest"
import { detectOptions, parseCsv, readPackingList, toLoadItems, type SheetRow } from "./packing-list"

const read = (rows: SheetRow[], extra = {}) => readPackingList(rows, { ...detectOptions(rows), ...extra })

describe("reconhecimento das colunas", () => {
  it("le packing list em ingles com titulo antes, peso total da linha e linha de total", () => {
    const rows: SheetRow[] = [
      ["ACME EXPORT CO", null, null, null, null, null, null, null], ["PACKING LIST", null, null, null, null, null, null, null], [],
      ["No.", "Description of goods", "Qty (ctns)", "Length (mm)", "Width (mm)", "Height (mm)", "Net weight", "Gross weight (kg)"],
      [1, "Motor", 4, 1200, 1000, 900, 1900, 2000], [2, "Bomba", 2, 800, 600, 500, 280, 300],
      ["TOTAL", null, 6, null, null, null, 2180, 2300],
    ]
    const options = detectOptions(rows)
    expect(options).toMatchObject({ headerRow: 3, unidade: "mm", pesoPor: "linha" })
    const result = readPackingList(rows, options)
    expect(result.itens).toEqual([
      { nome: "Motor", quantidade: 4, comprimento_cm: 120, largura_cm: 100, altura_cm: 90, peso_kg: 500 },
      { nome: "Bomba", quantidade: 2, comprimento_cm: 80, largura_cm: 60, altura_cm: 50, peso_kg: 150 },
    ])
    expect(result.ignoradas).toEqual([])
  })

  it("le planilha brasileira com letras C, L, A e peso unitario", () => {
    const rows: SheetRow[] = [["Produto", "Qtde", "C (m)", "L (m)", "A (m)", "Peso unitário (kg)"], ["Caixa", "10", "1,20", "0,80", "1,05", "1.250,50"]]
    expect(read(rows).itens).toEqual([{ nome: "Caixa", quantidade: 10, comprimento_cm: 120, largura_cm: 80, altura_cm: 105, peso_kg: 1250.5 }])
  })

  it("le medidas em uma unica celula", () => {
    const rows: SheetRow[] = [["Item name", "Packages", "Dimensions (LxWxH) cm", "G.W. per package"], ["Crate", 3, "230 x 110 x 95", 700], ["Pipe", 1, "1.5m*0.2m*0.2m", 40]]
    expect(read(rows).itens).toMatchObject([
      { comprimento_cm: 230, largura_cm: 110, altura_cm: 95, peso_kg: 700 },
      { comprimento_cm: 150, largura_cm: 20, altura_cm: 20 },
    ])
  })

  it("junta cabecalho em duas linhas", () => {
    const rows: SheetRow[] = [["Description", "Quantity", "Dimensions (cm)", null, null, "Gross weight/unit"], [null, null, "L", "W", "H", null], ["Crate", 2, 200, 100, 80, 300]]
    expect(read(rows).itens).toEqual([{ nome: "Crate", quantidade: 2, comprimento_cm: 200, largura_cm: 100, altura_cm: 80, peso_kg: 300 }])
  })

  it("prefere volumes a pecas e nao confunde cubagem com medidas", () => {
    const rows: SheetRow[] = [["Description", "Qty (pcs)", "No. of packages", "Measurement (CBM)", "Length cm", "Width cm", "Height cm"], ["Parafuso", 5000, 5, 3.6, 120, 100, 60]]
    expect(read(rows).itens[0]).toMatchObject({ quantidade: 5, comprimento_cm: 120 })
  })

  it("nao adivinha se o peso e da linha ou da unidade", () => {
    const rows: SheetRow[] = [["Produto", "Qtd", "Comprimento", "Largura", "Peso bruto"], ["A", 4, 120, 100, 800]]
    expect(detectOptions(rows)).toMatchObject({ pesoPor: null, unidade: "cm" })
    expect(read(rows).precisaDefinirPeso).toBe(true)
    expect(read(rows, { pesoPor: "linha" }).itens[0].peso_kg).toBe(200)
    expect(read(rows, { pesoPor: "unidade" }).itens[0].peso_kg).toBe(800)
  })

  it("devolve mapeamento vazio quando nao reconhece nada", () => {
    expect(detectOptions([["x", "y"], [1, 2]]).mapping).toEqual({})
    expect(detectOptions([]).mapping).toEqual({})
  })
})

describe("linhas com problema", () => {
  it("lista cada linha ignorada com o motivo", () => {
    const rows: SheetRow[] = [["Produto", "Qtd", "Comprimento cm", "Largura cm", "Peso unitário"],
      ["ok", 1, 100, 100, 10], ["sem medida", 2, null, null, 30], ["sem qtd", null, 100, 100, 10], ["meia", 1.5, 100, 100, 10], [null, null, null, null, null], ["Obs.: fragil", null, null, null, null], ["sem peso", 1, 100, 100, null]]
    const result = read(rows)
    expect(result.itens.map((item) => item.nome)).toEqual(["ok", "sem peso"])
    expect(result.itens[1].peso_kg).toBeNull()
    expect(result.ignoradas.map((row) => row.linha)).toEqual([3, 4, 5])
    expect(result.ignoradas[0].motivo).toMatch(/medidas/)
    expect(result.ignoradas[1].motivo).toMatch(/quantidade/)
  })

  it("soma linhas identicas e mantem separadas as de medida diferente", () => {
    const rows: SheetRow[] = [["Produto", "Qtd", "Comprimento cm", "Largura cm"], ["A", 1, 100, 100], ["A", 2, 100, 100], ["A", 1, 120, 100]]
    expect(read(rows).itens.map((item) => item.quantidade)).toEqual([3, 1])
  })
})

describe("numeros e CSV", () => {
  it("usa ponto decimal quando o arquivo mostra esse formato", () => {
    const rows: SheetRow[] = [["Product", "Qty", "Length cm", "Width cm", "Unit weight"], ["A", "1", "120.5", "100", "1,200"]]
    expect(read(rows).itens[0]).toMatchObject({ comprimento_cm: 120.5, peso_kg: 1200 })
  })

  it("separa CSV com ponto e virgula, aspas e quebra dentro da celula", () => {
    expect(parseCsv('\uFEFFProduto;Qtd\r\n"Caixa; ""G""\nazul";2\r\n')).toEqual([["Produto", "Qtd"], ['Caixa; "G"\nazul', "2"]])
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]])
  })
})

it("monta itens com identificacao propria e empilhamento escolhido", () => {
  const itens = [{ nome: "A", quantidade: 3, comprimento_cm: 100, largura_cm: 100, altura_cm: null, peso_kg: 5 }]
  const [first] = toLoadItems(itens, 2, "lote1")
  const [second] = toLoadItems(itens, 1, "lote2")
  expect(first).toMatchObject({ importado: true, quantidade: 3, area_total_m2: 2, produto: { nome: "A", empilhavel: true, limite_empilhamento: 2 } })
  expect(second.produto.empilhavel).toBe(false)
  expect(first.produto.id).not.toBe(second.produto.id)
})
