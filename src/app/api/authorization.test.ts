import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CurrentUser } from "@/lib/auth/session"

const state = vi.hoisted(() => ({ user: null as CurrentUser | null }))
const repository = vi.hoisted(() => Object.fromEntries([
  "listVehicles", "createVehicle", "updateVehicle", "deleteVehicle", "listProducts", "createProduct", "updateProduct", "deleteProduct",
  "listSimulations", "createSimulation", "deleteSimulation",
].map((name) => [name, vi.fn(async () => name.startsWith("list") ? [] : { id: "1" })])))

vi.mock("@/lib/repository", () => repository)
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => state.user }))

import * as calculadora from "./calculadora/route"
import * as produtos from "./produtos/route"
import * as produto from "./produtos/[id]/route"
import * as simulacoes from "./simulacoes/route"
import * as simulacao from "./simulacoes/[id]/route"
import * as veiculos from "./veiculos/route"
import * as veiculo from "./veiculos/[id]/route"

const request = (method: string) => new Request("http://localhost/api", method === "GET" ? {} : { method, body: "{}" })
const params = { params: Promise.resolve({ id: "1" }) }

const usar: [string, () => Promise<Response>][] = [
  ["calcular", () => calculadora.POST(request("POST"))],
  ["listar produtos", () => produtos.GET(request("GET"))],
  ["criar produto", () => produtos.POST(request("POST"))],
  ["editar produto", () => produto.PUT(request("PUT"), params)],
  ["listar simulacoes", () => simulacoes.GET()],
  ["salvar simulacao", () => simulacoes.POST(request("POST"))],
  ["listar veiculos", () => veiculos.GET()],
]
const gerenciar: [string, () => Promise<Response>][] = [
  ["criar veiculo", () => veiculos.POST(request("POST"))],
  ["editar veiculo", () => veiculo.PUT(request("PUT"), params)],
  ["excluir veiculo", () => veiculo.DELETE(request("DELETE"), params)],
  ["excluir produto", () => produto.DELETE(request("DELETE"), params)],
  ["excluir simulacao", () => simulacao.DELETE(request("DELETE"), params)],
]

describe("autorizacao da API", () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([...usar, ...gerenciar])("sem login nao pode %s", async (_, call) => {
    state.user = null
    expect((await call()).status).toBe(401)
    for (const method of Object.values(repository)) expect(method).not.toHaveBeenCalled()
  })

  it.each(gerenciar)("expedicao nao pode %s", async (_, call) => {
    state.user = { email: "a@b.c", papel: "expedicao" }
    expect((await call()).status).toBe(403)
    for (const method of Object.values(repository)) expect(method).not.toHaveBeenCalled()
  })

  it.each(usar)("expedicao pode %s", async (_, call) => {
    state.user = { email: "a@b.c", papel: "expedicao" }
    expect([401, 403]).not.toContain((await call()).status)
  })

  it.each(gerenciar)("gestor pode %s", async (_, call) => {
    state.user = { email: "a@b.c", papel: "gestor" }
    expect([401, 403]).not.toContain((await call()).status)
  })
})
