import { createClient, type SupabaseClient } from "@supabase/supabase-js"

let serverClient: SupabaseClient | null = null

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
}

/** Acesso aos dados no servidor. As rotas e paginas conferem o usuario antes de usar. */
export function getSupabaseServerClient() {
  if (!isSupabaseConfigured()) return null
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Configure SUPABASE_SERVICE_ROLE_KEY no servidor.")
  if (!serverClient) {
    serverClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return serverClient
}
