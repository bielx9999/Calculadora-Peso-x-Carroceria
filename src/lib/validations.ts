import { z } from "zod"

const positive = z.coerce.number().positive("Informe um valor maior que zero")

export const vehicleSchema = z.object({
  nome: z.string().min(2, "Informe o nome"),
  tipo: z.enum(["fiorino", "van_furgao", "van_bau", "truck", "carreta", "vanderleia"]),
  capacidade_kg: positive,
  comprimento_m: positive,
  largura_m: positive,
  altura_util_m: positive.nullish(),
  ativo: z.boolean().default(true),
})

export const productSchema = z.object({
  nome: z.string().min(2, "Informe o nome"),
  tipo: z.enum(["peca", "palete", "caixa", "tambor", "outro"]),
  sku: z.string().trim().nullable().optional(),
  comprimento_cm: positive,
  largura_cm: positive,
  altura_cm: positive.nullish(),
  peso_kg: positive.nullish(),
  empilhavel: z.boolean().default(false),
  limite_empilhamento: z.coerce.number().int().min(1).default(1),
  fragil: z.boolean().default(false),
  obs: z.string().nullable().optional(),
  ativo: z.boolean().default(true),
})

/** Item de packing list: calculado sem passar pelo cadastro de produtos. */
export const importedProductSchema = productSchema
  .pick({ comprimento_cm: true, largura_cm: true, altura_cm: true, peso_kg: true, empilhavel: true, limite_empilhamento: true })
  .extend({ id: z.string().startsWith("importado:"), nome: z.string().trim().min(1).max(120) })

export const calculationSchema = z.object({
  itens: z.array(z.union([
    z.object({ produto_id: z.string(), quantidade: z.number().int().positive() }),
    z.object({ produto: importedProductSchema, quantidade: z.number().int().positive() }),
  ])).min(1).max(1000),
  peso_total_kg: positive.nullish(),
  frota: z.array(z.string()).min(1).max(200).optional(),
  direcao_distribuicao: z.enum(["lado_a_lado", "horizontal"]).default("lado_a_lado"),
})

export type VehicleInput = z.infer<typeof vehicleSchema>
export type ProductInput = z.infer<typeof productSchema>
