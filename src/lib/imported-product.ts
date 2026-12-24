import type { Product } from "@/types"

type ImportedProduct = Pick<Product, "id" | "nome" | "comprimento_cm" | "largura_cm" | "altura_cm" | "peso_kg" | "empilhavel" | "limite_empilhamento">

/** Completa os campos de cadastro de um item que existe apenas nesta carga. */
export function createImportedProduct(input: ImportedProduct): Product {
  return {
    ...input,
    tipo: "outro", sku: null, fragil: false, obs: null, ativo: true,
    area_unitaria_m2: input.comprimento_cm * input.largura_cm / 10000,
    criado_em: new Date().toISOString(),
  }
}
