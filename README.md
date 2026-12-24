# CALCULADORA DE CARGA

Sistema web para planejamento de cargas de transportadoras. Sugere o menor número de veículos que atende a carga, considerando peso, área de piso e altura, e permite trocar os veículos sugeridos.

## Executar

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000`. Sem credenciais do Supabase, o sistema inicia automaticamente com dados demonstrativos mantidos em memória durante a execução.

## Supabase

1. Crie um projeto no Supabase.
2. Execute no SQL Editor todos os arquivos de `supabase/migrations`, em ordem numérica. Em um banco já existente, execute apenas os que faltam (o mais recente é o `007`).
3. Copie `.env.example` para `.env.local` e preencha as três variáveis.
4. Reinicie o servidor de desenvolvimento.

As rotas de API usam a service role somente no servidor. Nunca exponha `SUPABASE_SERVICE_ROLE_KEY` no navegador ou em commits.

## Packing list

Na calculadora, use "Importar packing list" com um arquivo `.xlsx` ou `.csv`. O sistema sugere as colunas, a unidade e se o peso é por volume ou por linha; a equipe confere antes de importar. O arquivo é lido no navegador e os itens não entram no cadastro de produtos.

## Qualidade

```bash
npm run lint
npm test
npm run build
```

Stack: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Supabase, React Hook Form, Zod e Vitest.
