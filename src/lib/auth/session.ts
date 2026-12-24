import "server-only"

import { cache } from "react"
import { redirect } from "next/navigation"
import { getAccessMode } from "@/lib/auth/mode"
import { parseRole, type Role } from "@/lib/auth/roles"
import { createAuthClient } from "@/lib/supabase-auth"

export interface CurrentUser {
  email: string
  papel: Role
  demonstracao?: boolean
}

/** Consulta o Supabase a cada requisicao: usuario removido ou com perfil trocado perde o acesso na hora. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const mode = getAccessMode()
  if (mode === "demonstracao") return { email: "Demonstração", papel: "gestor", demonstracao: true }
  if (mode === "bloqueado") return null
  const supabase = await createAuthClient()
  const { data } = await supabase.auth.getUser()
  const papel = parseRole(data.user?.app_metadata)
  return data.user && papel ? { email: data.user.email || "", papel } : null
})

/** Para paginas: sem acesso, volta ao login. */
export async function requireUser(): Promise<CurrentUser> {
  return await getCurrentUser() || redirect("/login")
}
