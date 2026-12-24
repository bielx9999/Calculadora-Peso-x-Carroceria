import type { LoadItem } from "@/types"
import { criarItemCarga } from "./calcular-carga"
import { createImportedProduct } from "./imported-product"

export type SheetCell = string | number | boolean | Date | null | undefined
export type SheetRow = SheetCell[]
export type PackingField = "nome" | "quantidade" | "medidas" | "comprimento" | "largura" | "altura" | "peso"
export type PackingMapping = Partial<Record<PackingField, number>>
export type PackingUnit = "mm" | "cm" | "m"

export interface PackingOptions {
  headerRow: number
  mapping: PackingMapping
  unidade: PackingUnit
  /** null quando o arquivo nao deixa claro; a equipe precisa escolher. */
  pesoPor: "unidade" | "linha" | null
  decimal: "," | "."
}

export interface PackingItem {
  nome: string
  quantidade: number
  comprimento_cm: number
  largura_cm: number
  altura_cm: number | null
  peso_kg: number | null
}

export interface PackingResult {
  itens: PackingItem[]
  ignoradas: { linha: number, motivo: string }[]
  precisaDefinirPeso: boolean
}

const HEADER_SEARCH_ROWS = 40
const CENTIMETERS: Record<PackingUnit, number> = { mm: 0.1, cm: 1, m: 100 }

const normalize = (cell: SheetCell) => typeof cell === "string"
  ? cell.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  : ""

/** Reconhecimento por coluna: quanto maior a nota, mais especifico o titulo. */
const RECOGNIZERS: { field: PackingField, score: number, pattern: RegExp, except?: RegExp }[] = [
  { field: "nome", score: 3, pattern: /descri|produto|product|mercadoria|goods|commodity|material|item name|^nome/ },
  { field: "nome", score: 1, pattern: /^item$|sku|codigo|part n|package n|case n|marks|volume n/ },
  { field: "quantidade", score: 3, pattern: /(qtd|quant|qty|n o? ?(of|de)|no of|numero de).*(vol|pack|pkg|ctn|carton|caixa|cx|pal|case|crate)|^(volumes|packages|pkgs|ctns|cartons|pallets|paletes|caixas|crates)$/, except: /peso|weight|kg|m3|cbm/ },
  { field: "quantidade", score: 2, pattern: /qtd|quant|qty/, except: /peso|weight|kg|m3|cbm|pcs|pieces|pecas/ },
  { field: "quantidade", score: 1, pattern: /(qtd|quant|qty).*(pcs|pieces|pecas)|^(pcs|pieces|pecas)$/ },
  { field: "medidas", score: 2, pattern: /dimens|medidas|measurement|^size|l x w|c x l|lxwxh|cxlxa/, except: /m3|cbm|cubag/ },
  { field: "comprimento", score: 2, pattern: /^(comprimento|compr|comp|length)\b/ },
  { field: "largura", score: 2, pattern: /^(largura|larg|width)\b/ },
  { field: "altura", score: 2, pattern: /^(altura|alt|height)\b/ },
  { field: "peso", score: 3, pattern: /(peso|weight).*brut|brut.*peso|gross|^g w\b|^gw\b/ },
  { field: "peso", score: 2, pattern: /peso|weight/, except: /liq|net|cubad|volumetric/ },
  { field: "peso", score: 1, pattern: /peso liq|net w|^n w\b|^nw\b/ },
]

function recognizeRow(row: SheetRow): PackingMapping {
  const titles = Array.from(row, normalize)
  const best = new Map<PackingField, { column: number, score: number }>()
  const propose = (field: PackingField, column: number, score: number) => {
    if (score > (best.get(field)?.score || 0)) best.set(field, { column, score })
  }
  // L sozinho e largura em "C L A" e comprimento em "L W H".
  const letters = titles.map((title) => title.match(/^([clawh])( (mm|cm|m))?$/)?.[1])
  const english = letters.includes("w")
  titles.forEach((title, column) => {
    if (!title) return
    const letter = letters[column]
    if (letter) {
      const fields: Record<string, PackingField> = english
        ? { l: "comprimento", w: "largura", h: "altura" }
        : { c: "comprimento", l: "largura", a: "altura", h: "altura" }
      if (fields[letter]) propose(fields[letter], column, 2)
      return
    }
    for (const { field, score, pattern, except } of RECOGNIZERS) {
      if (pattern.test(title) && !except?.test(title)) {
        propose(field, column, score)
        break
      }
    }
  })
  return Object.fromEntries([...best].map(([field, { column }]) => [field, column]))
}

const hasDimensions = (mapping: PackingMapping) => mapping.medidas !== undefined || (mapping.comprimento !== undefined && mapping.largura !== undefined)

function findHeader(rows: SheetRow[]): { headerRow: number, mapping: PackingMapping } {
  let best = { headerRow: 0, mapping: {} as PackingMapping, score: 1 }
  rows.slice(0, HEADER_SEARCH_ROWS).forEach((row, headerRow) => {
    const mapping = recognizeRow(row)
    // Titulos em duas linhas: completa com a linha de cima.
    if (headerRow > 0 && (mapping.comprimento !== undefined || mapping.medidas !== undefined)) {
      const used = new Set(Object.values(mapping))
      for (const [field, column] of Object.entries(recognizeRow(rows[headerRow - 1])) as [PackingField, number][]) {
        if (mapping[field] === undefined && !used.has(column)) mapping[field] = column
      }
    }
    if (mapping.comprimento !== undefined && mapping.largura !== undefined) delete mapping.medidas
    const score = Object.keys(mapping).length + (hasDimensions(mapping) ? 3 : 0)
    if (score > best.score) best = { headerRow, mapping, score }
  })
  return { headerRow: best.headerRow, mapping: best.mapping }
}

function detectDecimal(rows: SheetRow[]): "," | "." {
  let comma = 0
  let point = 0
  for (const cell of rows.flat()) {
    if (typeof cell !== "string") continue
    for (const [token] of cell.matchAll(/\d[\d.,]*/g)) {
      if (/^\d+(\.\d{3})*,(\d{1,2}|\d{4,})$/.test(token)) comma += 1
      else if (/^\d+(,\d{3})*\.(\d{1,2}|\d{4,})$/.test(token)) point += 1
    }
  }
  return point > comma ? "." : ","
}

function parseNumber(cell: SheetCell, decimal: "," | "."): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null
  if (typeof cell !== "string") return null
  const token = cell.replace(/(\d)\s+(?=\d{3}\b)/g, "$1").match(/-?\d[\d.,]*/)?.[0].replace(/[.,]$/, "")
  if (!token) return null
  const thousands = decimal === "," ? "." : ","
  const grouped = new RegExp(`^-?\\d{1,3}(\\${thousands}\\d{3})+(\\${decimal}\\d+)?$`).test(token)
  const plain = grouped ? token.replaceAll(thousands, "").replace(decimal, ".") : token.replace(",", ".")
  const value = Number(plain)
  return Number.isFinite(value) ? value : null
}

function readDimensions(row: SheetRow, { mapping, unidade, decimal }: PackingOptions): (number | null)[] {
  const column = (field: PackingField) => mapping[field] === undefined ? undefined : row[mapping[field]]
  const combined = column("medidas")
  const cells: SheetCell[] = typeof combined === "string"
    ? combined.split(/\s*[x×*]\s*/i)
    : [column("comprimento"), column("largura"), column("altura")]
  const unitIn = (cell: SheetCell) => typeof cell === "string" ? cell.toLowerCase().match(/\d\s*(mm|cm|m)\b/)?.[1] as PackingUnit | undefined : undefined
  // "120 x 100 x 90 cm": a unidade do fim vale para todas.
  const last = typeof combined === "string" ? unitIn(cells[cells.length - 1]) : undefined
  return [0, 1, 2].map((index) => {
    const value = parseNumber(cells[index], decimal)
    return value && value > 0 ? Number((value * CENTIMETERS[unitIn(cells[index]) || last || unidade]).toFixed(2)) : null
  })
}

function detectUnit(rows: SheetRow[], headerRow: number, mapping: PackingMapping, decimal: "," | "."): PackingUnit {
  const columns = [mapping.medidas, mapping.comprimento, mapping.largura, mapping.altura].filter((column) => column !== undefined)
  for (const row of [rows[headerRow], rows[headerRow - 1]]) {
    for (const column of columns) {
      const unit = normalize(row?.[column]).match(/\b(mm|cm|m|metros|meters)\b/)?.[1]
      if (unit) return unit === "mm" || unit === "cm" ? unit : "m"
    }
  }
  const sizes = rows.slice(headerRow + 1)
    .map((row) => readDimensions(row, { headerRow, mapping, decimal, unidade: "cm", pesoPor: null }))
    .filter(([length, width]) => length && width)
    .map(([length, width]) => Math.max(length!, width!))
    .sort((a, b) => a - b)
  const median = sizes[Math.floor(sizes.length / 2)]
  if (median >= 700) return "mm"
  return median <= 20 ? "m" : "cm"
}

const isTotalRow = (row: SheetRow) => row.some((cell) => /^(grand |sub ?)?tota(l|is)\b/.test(normalize(cell)))

function detectWeightBasis(rows: SheetRow[], options: PackingOptions): PackingOptions["pesoPor"] {
  const column = options.mapping.peso
  if (column === undefined) return null
  const title = [rows[options.headerRow - 1], rows[options.headerRow]].map((row) => normalize(row?.[column])).join(" ")
  if (/unit|\bper\b|\beach\b|por (volume|caixa|unid|palete|peca)|kg (un|ctn|pkg|pc|cx|vol|pallet)/.test(title)) return "unidade"
  if (/total/.test(title)) return "linha"

  // A linha de total revela o criterio: soma simples ou soma de peso x quantidade.
  const body = rows.slice(options.headerRow + 1)
  const quantityColumn = options.mapping.quantidade
  let simple = 0
  let multiplied = 0
  for (const row of body) {
    const weight = parseNumber(row[column], options.decimal)
    if (weight === null) continue
    if (isTotalRow(row)) {
      const matches = (value: number) => Math.abs(value - weight) <= weight * 0.002
      if (matches(simple) !== matches(multiplied)) return matches(simple) ? "linha" : "unidade"
      return null
    }
    simple += weight
    multiplied += weight * (quantityColumn === undefined ? 1 : parseNumber(row[quantityColumn], options.decimal) || 0)
  }
  return null
}

/** Sugere como ler a planilha. Tudo pode ser corrigido na tela. */
export function detectOptions(rows: SheetRow[], header?: { headerRow: number, mapping: PackingMapping }): PackingOptions {
  const { headerRow, mapping } = header || findHeader(rows)
  const decimal = detectDecimal(rows)
  const options: PackingOptions = { headerRow, mapping, decimal, unidade: detectUnit(rows, headerRow, mapping, decimal), pesoPor: null }
  return { ...options, pesoPor: detectWeightBasis(rows, options) }
}

export function readPackingList(rows: SheetRow[], options: PackingOptions): PackingResult {
  const { mapping, decimal, headerRow, pesoPor } = options
  const items = new Map<string, PackingItem>()
  const ignoradas: PackingResult["ignoradas"] = []
  let precisaDefinirPeso = false
  const number = (row: SheetRow, field: PackingField) => mapping[field] === undefined ? null : parseNumber(row[mapping[field]], decimal)

  rows.slice(headerRow + 1).forEach((row, index) => {
    const linha = headerRow + index + 2
    const [length, width, height] = readDimensions(row, options)
    const quantity = mapping.quantidade === undefined ? 1 : number(row, "quantidade")
    const weight = number(row, "peso")
    if (!length || !width) {
      const looksLikeCargo = weight !== null || (mapping.quantidade !== undefined && quantity !== null) || length || width
      if (looksLikeCargo && !isTotalRow(row)) ignoradas.push({ linha, motivo: "sem medidas de comprimento e largura" })
      return
    }
    if (!quantity || quantity < 0 || !Number.isInteger(quantity)) {
      ignoradas.push({ linha, motivo: "sem quantidade inteira válida" })
      return
    }
    const hasWeight = weight !== null && weight > 0
    if (hasWeight && quantity > 1 && !pesoPor) precisaDefinirPeso = true
    const unitWeight = !hasWeight ? null : Number((pesoPor === "linha" ? weight / quantity : weight).toFixed(4))
    const name = mapping.nome === undefined ? "" : String(row[mapping.nome] ?? "").replace(/\s+/g, " ").trim().slice(0, 120)
    const item: PackingItem = {
      nome: name || `Volume da linha ${linha}`, quantidade: quantity,
      comprimento_cm: length, largura_cm: width, altura_cm: height, peso_kg: unitWeight,
    }
    const key = JSON.stringify([item.nome, length, width, height, unitWeight])
    const existing = items.get(key)
    if (existing) existing.quantidade += quantity
    else items.set(key, item)
  })
  return { itens: [...items.values()], ignoradas, precisaDefinirPeso }
}

/** Itens importados valem so para esta carga e nao entram no historico de produtos. */
export function toLoadItems(items: PackingItem[], stackLimit: number, batch: string): LoadItem[] {
  return items.map((item, index) => {
    const product = createImportedProduct({
      id: `importado:${batch}:${index + 1}`, nome: item.nome,
      comprimento_cm: item.comprimento_cm, largura_cm: item.largura_cm, altura_cm: item.altura_cm, peso_kg: item.peso_kg,
      empilhavel: stackLimit > 1, limite_empilhamento: Math.max(stackLimit, 1),
    })
    return { ...criarItemCarga(product, item.quantidade), importado: true }
  })
}

export function parseCsv(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, "")
  const firstLine = content.split(/\r?\n/).find((line) => /[;,\t]/.test(line)) || ""
  const separator = [";", "\t", ","].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let index = 0; index < content.length; index += 1) {
    const character = content[index]
    if (quoted) {
      if (character !== '"') cell += character
      else if (content[index + 1] === '"') { cell += '"'; index += 1 }
      else quoted = false
    } else if (character === '"' && !cell) quoted = true
    else if (character === separator) { row.push(cell); cell = "" }
    else if (character === "\n") { rows.push([...row, cell]); row = []; cell = "" }
    else if (character !== "\r") cell += character
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}
