import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { getAccessMode } from "@/lib/auth/mode"
import { sessionCookieOptions } from "@/lib/supabase-auth"

function refuse(request: NextRequest) {
  return request.nextUrl.pathname.startsWith("/api/")
    ? NextResponse.json({ error: "Entre no sistema para continuar." }, { status: 401 })
    : NextResponse.redirect(new URL("/login", request.url))
}

/** Renova a sessao e barra quem nao entrou. O perfil e conferido em cada pagina e rota. */
export async function proxy(request: NextRequest) {
  const mode = getAccessMode()
  const isLogin = request.nextUrl.pathname === "/login"
  if (mode === "demonstracao") return NextResponse.next()
  if (mode === "bloqueado") return isLogin ? NextResponse.next() : refuse(request)

  let response = NextResponse.next({ request })
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: sessionCookieOptions(request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "")),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        values.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        values.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value))
      },
    },
  })
  const { data } = await supabase.auth.getClaims()
  if (data?.claims || isLogin) return response

  const refusal = refuse(request)
  // Mantem a limpeza de cookies vencidos.
  response.cookies.getAll().forEach((cookie) => refusal.cookies.set(cookie))
  return refusal
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:ico|png|svg|jpg|jpeg|webp)$).*)"],
}
