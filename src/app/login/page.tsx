import type { Metadata } from "next"
import Image from "next/image"
import { redirect } from "next/navigation"
import { LoginForm } from "@/components/login-form"
import { getAccessMode } from "@/lib/auth/mode"
import { getCurrentUser } from "@/lib/auth/session"

export const metadata: Metadata = { title: "Entrar · Calculadora de Carga" }
export const dynamic = "force-dynamic"

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/")
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-8 border-t-[10px] border-[#FFCC29] bg-[linear-gradient(110deg,#393939,#222222)] px-5 py-12">
    <Image src="/avapex-logo.png" alt="Avapex Transportes" width={540} height={166} unoptimized className="h-auto w-48 sm:w-64" />
    <section className="w-full max-w-sm rounded-xl bg-background p-6 text-foreground shadow-xl">
      <h1 className="mb-5 text-xl font-semibold">Calculadora de Carga</h1>
      {getAccessMode() === "bloqueado"
        ? <p role="alert" className="text-sm">O acesso ainda não foi configurado neste servidor. Preencha as variáveis do Supabase descritas no README.</p>
        : <LoginForm />}
    </section>
  </main>
}
