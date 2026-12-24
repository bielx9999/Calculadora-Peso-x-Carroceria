import { AlertTriangle } from "lucide-react"

export function LoadWarnings({ warnings }: { warnings?: string[] }) {
  if (!warnings?.length) return null
  return <ul className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">{warnings.map((warning) => <li key={warning} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />{warning}</li>)}</ul>
}
