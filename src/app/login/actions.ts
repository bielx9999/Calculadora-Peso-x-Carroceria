"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { getAccessMode } from "@/lib/auth/mode"
import { parseRole } from "@/lib/auth/roles"
import { createAuthClient } from "@/lib/supabase-auth"

const credentialsSchema = z.object({ email: z.email().max(254), senha: z.string().min(1).max(200) })

export interface LoginState {
  error?: string
  email?: string
}

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") || "").trim()
  if (getAccessMode() !== "login") return { email, error: "O acesso ainda não foi configurado neste servidor." }
  const parsed = credentialsSchema.safeParse({ email, senha: form.get("senha") })
  if (!parsed.success) return { email, error: "Informe e-mail e senha." }

  const supabase = await createAuthClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.senha })
  if (error) {
    if (error.status === 429) return { email, error: "Muitas tentativas. Aguarde alguns minutos." }
    if (error.code === "invalid_credentials" || error.code === "email_not_confirmed") return { email, error: "E-mail ou senha incorretos." }
    return { email, error: "Não foi possível entrar agora. Tente novamente." }
  }
  if (!parseRole(data.user.app_metadata)) {
    await supabase.auth.signOut({ scope: "local" })
    return { email, error: "Seu usuário ainda não foi liberado. Fale com o gestor." }
  }
  revalidatePath("/", "layout")
  redirect("/")
}

export async function signOut() {
  if (getAccessMode() === "login") {
    const supabase = await createAuthClient()
    await supabase.auth.signOut({ scope: "local" })
  }
  revalidatePath("/", "layout")
  redirect("/login")
}
