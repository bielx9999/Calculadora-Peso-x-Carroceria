export type Role = "gestor" | "expedicao"
/** usar: calcular, importar e salvar. gerenciar: alterar veiculos e excluir registros. */
export type Permission = "usar" | "gerenciar"

export const roleLabels: Record<Role, string> = { gestor: "Gestor", expedicao: "Expedição" }

/** Le o perfil de app_metadata, que o proprio usuario nao consegue alterar. Sem perfil, sem acesso. */
export function parseRole(appMetadata: unknown): Role | null {
  const role = (appMetadata as { papel?: unknown } | null | undefined)?.papel
  return role === "gestor" || role === "expedicao" ? role : null
}

export function can(role: Role, permission: Permission): boolean {
  return role === "gestor" || permission === "usar"
}
