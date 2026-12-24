import { isSupabaseConfigured } from "@/lib/supabase"

/**
 * login: Supabase configurado.
 * demonstracao: sem login e com dados locais; em producao, so quando pedido explicitamente.
 * bloqueado: producao sem Supabase. Melhor fechar do que abrir sem login.
 */
export function getAccessMode(): "login" | "demonstracao" | "bloqueado" {
  if (isSupabaseConfigured()) return "login"
  return process.env.NODE_ENV !== "production" || process.env.MODO_DEMONSTRACAO === "true" ? "demonstracao" : "bloqueado"
}
