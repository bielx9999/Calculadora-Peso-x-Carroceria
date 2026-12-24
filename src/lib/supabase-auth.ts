import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { cookies, headers } from "next/headers"

/** O navegador nunca le a sessao: todo o login passa pelo servidor. */
export function sessionCookieOptions(forwardedProtocol: string | null): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: forwardedProtocol?.split(",")[0].trim() === "https" }
}

/** Cliente com a sessao do usuario, para login, saida e conferencia de acesso. */
export async function createAuthClient() {
  const store = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: sessionCookieOptions((await headers()).get("x-forwarded-proto")),
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try { values.forEach(({ name, value, options }) => store.set(name, value, options)) }
        catch { /* Paginas nao gravam cookies; o proxy renova a sessao. */ }
      },
    },
  })
}
