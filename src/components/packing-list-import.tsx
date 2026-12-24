"use client"

import { useMemo, useRef, useState } from "react"
import { AlertTriangle, FileSpreadsheet } from "lucide-react"
import { toast } from "sonner"
import type { LoadItem } from "@/types"
import { detectOptions, parseCsv, readPackingList, toLoadItems, type PackingField, type PackingOptions, type PackingUnit, type SheetRow } from "@/lib/packing-list"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })
const MAX_FILE_SIZE = 10 * 1024 * 1024
const MAX_ITEMS = 500
const PREVIEW_ROWS = 50
const NONE = "nenhuma"

const fields: { value: PackingField, label: string }[] = [
  { value: "nome", label: "Produto" },
  { value: "quantidade", label: "Quantidade de volumes" },
  { value: "comprimento", label: "Comprimento" },
  { value: "largura", label: "Largura" },
  { value: "altura", label: "Altura" },
  { value: "medidas", label: "Medidas juntas (C×L×A)" },
  { value: "peso", label: "Peso" },
]

interface Sheet {
  sheet: string
  data: SheetRow[]
}

async function readFile(file: File): Promise<Sheet[]> {
  const extension = file.name.split(".").pop()?.toLowerCase()
  if (file.size > MAX_FILE_SIZE) throw new Error("O arquivo passa de 10 MB.")
  if (extension === "xls") throw new Error("Arquivo .xls antigo. Abra no Excel e salve como .xlsx.")
  if (extension === "csv") {
    const content = await file.arrayBuffer()
    let text: string
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(content) }
    catch { text = new TextDecoder("windows-1252").decode(content) }
    return [{ sheet: "CSV", data: parseCsv(text) }]
  }
  if (extension !== "xlsx") throw new Error("Use um arquivo .xlsx ou .csv.")
  const { default: readExcelFile } = await import("read-excel-file/browser")
  try { return await readExcelFile(file) as Sheet[] }
  catch { throw new Error("Não foi possível abrir a planilha. Confira se ela não está protegida por senha.") }
}

function columnName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnName(Math.floor(index / 26) - 1) + columnName(index % 26)
}

interface PackingListImportProps {
  hasItems: boolean
  onImport: (items: LoadItem[], replace: boolean) => void
}

export function PackingListImport({ hasItems, onImport }: PackingListImportProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState("")
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [options, setOptions] = useState<PackingOptions | null>(null)
  const [stackLimit, setStackLimit] = useState(1)
  const [reading, setReading] = useState(false)

  const rows = useMemo(() => sheets[sheetIndex]?.data || [], [sheets, sheetIndex])
  const result = useMemo(() => options ? readPackingList(rows, options) : null, [rows, options])
  const columns = useMemo(() => {
    const count = rows.reduce((highest, row) => Math.max(highest, row.length), 0)
    return Array.from({ length: count }, (_, index) => {
      const title = options ? String(rows[options.headerRow]?.[index] ?? rows[options.headerRow - 1]?.[index] ?? "").trim() : ""
      return { index, label: title ? `${columnName(index)} · ${title.slice(0, 40)}` : columnName(index) }
    })
  }, [rows, options])

  async function openFile(file: File) {
    setReading(true)
    try {
      const loaded = await readFile(file)
      const detected = loaded.map(({ data }) => detectOptions(data))
      // Abre na aba com mais colunas reconhecidas.
      const best = detected.reduce((winner, item, index) => Object.keys(item.mapping).length > Object.keys(detected[winner].mapping).length ? index : winner, 0)
      if (!loaded[best]?.data.length) throw new Error("A planilha está vazia.")
      setFileName(file.name)
      setSheets(loaded)
      setSheetIndex(best)
      setOptions(detected[best])
      setStackLimit(1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o arquivo.")
    } finally {
      setReading(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  function close() {
    setOptions(null)
    setSheets([])
  }

  function changeSheet(index: number) {
    setSheetIndex(index)
    setOptions(detectOptions(sheets[index].data))
  }

  function changeColumn(field: PackingField, value: string) {
    if (!options) return
    const mapping = { ...options.mapping }
    if (value === NONE) delete mapping[field]
    else mapping[field] = Number(value)
    // Medidas juntas e separadas sao formas alternativas.
    if (value !== NONE && field === "medidas") { delete mapping.comprimento; delete mapping.largura; delete mapping.altura }
    if (value !== NONE && ["comprimento", "largura", "altura"].includes(field)) delete mapping.medidas
    const pesoPor = field === "peso" || field === "quantidade" ? detectOptions(rows, { headerRow: options.headerRow, mapping }).pesoPor : options.pesoPor
    setOptions({ ...options, mapping, pesoPor })
  }

  function changeHeader(value: number) {
    if (!options || !Number.isInteger(value) || value < 1 || value > rows.length) return
    setOptions({ ...options, headerRow: value - 1 })
  }

  function confirm(replace: boolean) {
    if (!result) return
    onImport(toLoadItems(result.itens, stackLimit, crypto.randomUUID()), replace)
    close()
  }

  const items = result?.itens || []
  const units = items.reduce((total, item) => total + item.quantidade, 0)
  const weight = items.reduce((total, item) => total + (item.peso_kg || 0) * item.quantidade, 0)
  const withoutWeight = items.filter((item) => !item.peso_kg).length
  const withoutHeight = items.filter((item) => !item.altura_cm).length
  const largest = items.reduce<typeof items[number] | null>((winner, item) => !winner || item.comprimento_cm * item.largura_cm > winner.comprimento_cm * winner.largura_cm ? item : winner, null)
  const weightTitle = options?.mapping.peso === undefined ? "" : columns[options.mapping.peso]?.label || ""
  const blocked = !items.length || items.length > MAX_ITEMS || Boolean(result?.precisaDefinirPeso) || !Number.isInteger(stackLimit) || stackLimit < 1
  const notices = [
    items.length > MAX_ITEMS && `São ${items.length} itens diferentes; o limite é ${MAX_ITEMS}. Divida a planilha.`,
    withoutWeight > 0 && `${withoutWeight} item(ns) sem peso. Informe o peso total da carga depois de importar.`,
    withoutHeight > 0 && `${withoutHeight} item(ns) sem altura. A altura do veículo não será conferida para eles.`,
    /l[ií]q|\bnet\b|\bn\.?w\b/i.test(weightTitle) && "A coluna escolhida parece ser o peso líquido. Para o veículo, use o peso bruto se houver.",
  ].filter((notice): notice is string => Boolean(notice))

  return <>
    <input ref={inputRef} type="file" accept=".xlsx,.csv,.xls" className="hidden" aria-label="Arquivo do packing list" onChange={(event) => { const file = event.target.files?.[0]; if (file) void openFile(file) }} />
    <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => inputRef.current?.click()}><FileSpreadsheet className="h-4 w-4" />{reading ? "Lendo..." : "Importar packing list"}</Button>

    <Dialog open={options !== null} onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>Conferir packing list</DialogTitle><DialogDescription className="break-all">{fileName}</DialogDescription></DialogHeader>
        {options && result && <div className="min-w-0 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {sheets.length > 1 && <Choice label="Aba" value={`${sheetIndex}`} onChange={(value) => changeSheet(Number(value))} options={sheets.map((sheet, index) => ({ value: `${index}`, label: sheet.sheet }))} />}
            <div className="space-y-1.5"><Label htmlFor="packing-header" className="text-xs">Linha dos títulos</Label><Input id="packing-header" type="number" min="1" max={rows.length} value={options.headerRow + 1} onChange={(event) => changeHeader(Number(event.target.value))} /></div>
            {fields.map((field) => <Choice key={field.value} label={field.label} value={`${options.mapping[field.value] ?? NONE}`} onChange={(value) => changeColumn(field.value, value)} options={[{ value: NONE, label: "Não usar" }, ...columns.map((column) => ({ value: `${column.index}`, label: column.label }))]} />)}
            <Choice label="Unidade das medidas" value={options.unidade} onChange={(value) => setOptions({ ...options, unidade: value as PackingUnit })} options={[{ value: "mm", label: "Milímetros" }, { value: "cm", label: "Centímetros" }, { value: "m", label: "Metros" }]} />
            <Choice label="Formato dos números" value={options.decimal} onChange={(value) => setOptions({ ...options, decimal: value as "," | "." })} options={[{ value: ",", label: "1.234,56" }, { value: ".", label: "1,234.56" }]} />
            {options.mapping.peso !== undefined && <Choice label="O peso da coluna é" value={options.pesoPor || ""} placeholder="Escolha" invalid={result.precisaDefinirPeso} onChange={(value) => setOptions({ ...options, pesoPor: value as "unidade" | "linha" })} options={[{ value: "unidade", label: "De cada volume" }, { value: "linha", label: "Total da linha" }]} />}
            <div className="space-y-1.5"><Label htmlFor="packing-stack" className="text-xs">Unidades por pilha</Label><Input id="packing-stack" type="number" min="1" step="1" value={stackLimit || ""} onChange={(event) => setStackLimit(Number(event.target.value))} /><p className="text-xs text-muted-foreground">{stackLimit > 1 ? "Vale para todos os itens." : "1 = não empilhar"}</p></div>
          </div>

          {result.precisaDefinirPeso && <p role="alert" className="flex gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />O arquivo não deixa claro se o peso é de cada volume ou o total da linha. Escolha em &quot;O peso da coluna é&quot;.</p>}
          {result.ignoradas.length > 0 && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm"><p className="font-semibold">{result.ignoradas.length} linha(s) não serão importadas:</p><ul className="mt-1 max-h-28 list-inside list-disc overflow-y-auto">{result.ignoradas.map((row) => <li key={row.linha}>Linha {row.linha}: {row.motivo}</li>)}</ul></div>}
          {notices.length > 0 && <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>}

          {items.length ? <div className="space-y-2">
            <p className="text-sm font-medium">{number.format(units)} volumes · {result.precisaDefinirPeso ? "peso a definir" : `${number.format(weight)} kg`}{largest && ` · maior volume: ${number.format(largest.comprimento_cm / 100)} × ${number.format(largest.largura_cm / 100)} m`}</p>
            <div className="max-h-72 overflow-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>Produto</TableHead><TableHead>Qtd.</TableHead><TableHead>Medidas (cm)</TableHead><TableHead>Peso por volume</TableHead></TableRow></TableHeader><TableBody>{items.slice(0, PREVIEW_ROWS).map((item, index) => <TableRow key={index}><TableCell className="max-w-64 truncate" title={item.nome}>{item.nome}</TableCell><TableCell>{number.format(item.quantidade)}</TableCell><TableCell>{[item.comprimento_cm, item.largura_cm, item.altura_cm].map((size) => size ? number.format(size) : "?").join(" × ")}</TableCell><TableCell>{result.precisaDefinirPeso ? "A definir" : item.peso_kg ? `${number.format(item.peso_kg)} kg` : "Sem peso"}</TableCell></TableRow>)}</TableBody></Table></div>
            {items.length > PREVIEW_ROWS && <p className="text-xs text-muted-foreground">Mostrando {PREVIEW_ROWS} de {items.length} itens. Todos serão importados.</p>}
          </div> : <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum item encontrado. Confira a linha dos títulos e escolha as colunas de medidas.</p>}
        </div>}
        <DialogFooter><Button type="button" variant="outline" onClick={close}>Cancelar</Button>{hasItems && <Button type="button" variant="outline" disabled={blocked} onClick={() => confirm(false)}>Somar à carga atual</Button>}<Button type="button" disabled={blocked} onClick={() => confirm(true)}>{hasItems ? "Substituir a carga" : `Importar ${items.length} item(ns)`}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}

function Choice({ label, value, options, onChange, placeholder, invalid }: { label: string, value: string, options: { value: string, label: string }[], onChange: (value: string) => void, placeholder?: string, invalid?: boolean }) {
  return <div className="min-w-0 space-y-1.5"><Label className="text-xs">{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full" aria-label={label} aria-invalid={invalid}><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
}
