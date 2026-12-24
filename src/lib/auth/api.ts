import { can, type Permission } from "@/lib/auth/roles"
import { getCurrentUser } from "@/lib/auth/session"

/** Resposta de recusa para a API, ou null quando o usuario pode seguir. */
export async function denyUnless(permission: Permission): Promise<Response | null> {
  const user = await getCurrentUser()
  if (!user) return Response.json({ error: "Sua sessão terminou. Entre novamente." }, { status: 401 })
  if (!can(user.papel, permission)) return Response.json({ error: "Somente o gestor pode fazer isso." }, { status: 403 })
  return null
}
