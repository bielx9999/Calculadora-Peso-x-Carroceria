# CALCULADORA DE CARGA

Sistema web para planejamento de cargas de transportadoras. Sugere o menor número de veículos que atende a carga, considerando peso, área de piso e altura, e permite trocar os veículos sugeridos.

## Executar

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000`. Em desenvolvimento, sem credenciais do Supabase, o sistema abre em modo demonstração: sem login e com dados locais em `.data/`.

Em produção, sem o Supabase configurado, o acesso fica bloqueado. Para publicar uma demonstração sem login, defina `MODO_DEMONSTRACAO=true`.

## Supabase

1. Crie um projeto no Supabase.
2. Execute no SQL Editor todos os arquivos de `supabase/migrations`, em ordem numérica. Em um banco já existente, execute apenas os que faltam (os mais recentes são o `007`, o `008` e o `009`).
3. Copie `.env.example` para `.env.local` e preencha as três variáveis do Supabase. Elas precisam existir também durante o `npm run build`.
4. Em Authentication, desative o cadastro de novos usuários (sign-ups).
5. Crie os usuários e defina os perfis, como descrito abaixo.

A `SUPABASE_SERVICE_ROLE_KEY` é usada somente no servidor. Nunca a exponha no navegador ou em commits.

## Usuários e perfis

Crie cada pessoa em Authentication > Users, com e-mail e senha. Depois, libere o acesso no SQL Editor:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"papel": "expedicao"}'::jsonb
where email = 'pessoa@empresa.com';
```

| Perfil | Pode |
|---|---|
| `expedicao` | calcular, importar packing list, salvar e consultar simulações |
| `gestor` | tudo isso, mais cadastrar veículos e excluir registros |

Sem perfil definido, a pessoa não entra. Mudanças de perfil valem na hora no sistema.

## Packing list

Na calculadora, use "Importar packing list" com um arquivo `.xlsx` ou `.csv`. O sistema sugere as colunas, a unidade e se o peso é por volume ou por linha; a equipe confere antes de importar. O arquivo é lido no navegador e os itens não entram no cadastro de produtos.

## Qualidade

```bash
npm run lint
npm test
npm run build
```

Stack: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Supabase, React Hook Form, Zod e Vitest.
