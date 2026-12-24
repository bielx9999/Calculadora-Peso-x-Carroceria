import { describe, expect, it } from "vitest"
import { can, parseRole } from "./roles"

describe("perfil do usuario", () => {
  it("aceita somente perfis definidos pelo gestor em app_metadata", () => {
    expect(parseRole({ papel: "gestor" })).toBe("gestor")
    expect(parseRole({ papel: "expedicao" })).toBe("expedicao")
    for (const metadata of [undefined, null, {}, { papel: "admin" }, { papel: ["gestor"] }]) expect(parseRole(metadata)).toBeNull()
  })

  it("limita a expedicao ao uso diario", () => {
    expect(can("expedicao", "usar")).toBe(true)
    expect(can("expedicao", "gerenciar")).toBe(false)
    expect(can("gestor", "usar")).toBe(true)
    expect(can("gestor", "gerenciar")).toBe(true)
  })
})
