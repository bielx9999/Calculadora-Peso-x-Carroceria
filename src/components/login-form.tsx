"use client"

import { useActionState } from "react"
import { signIn } from "@/app/login/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, {})
  return <form action={action} className="space-y-4">
    <div className="space-y-2"><Label htmlFor="email">E-mail</Label><Input id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email} key={state.email} /></div>
    <div className="space-y-2"><Label htmlFor="senha">Senha</Label><Input id="senha" name="senha" type="password" autoComplete="current-password" required /></div>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    <Button type="submit" disabled={pending} className="w-full bg-[#FFCC29] text-slate-900 hover:bg-[#E6B800]">{pending ? "Entrando..." : "Entrar"}</Button>
    <p className="text-xs text-muted-foreground">Esqueceu a senha? Peça uma nova ao gestor.</p>
  </form>
}
