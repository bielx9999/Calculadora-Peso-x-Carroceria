-- Perfis de acesso: app_metadata.papel = 'gestor' ou 'expedicao'.
-- Usuario autenticado sem perfil nao acessa nada.
drop policy if exists "usuarios autenticados gerenciam veiculos" on public.veiculos;
drop policy if exists "usuarios autenticados gerenciam produtos" on public.produtos;
drop policy if exists "usuarios autenticados gerenciam simulacoes" on public.simulacoes;
drop policy if exists "usuarios autenticados gerenciam itens" on public.simulacao_itens;

create or replace function public.papel_atual() returns text
language sql stable security invoker set search_path = ''
as $$ select auth.jwt() -> 'app_metadata' ->> 'papel' $$;

create policy "equipe consulta veiculos" on public.veiculos for select to authenticated
  using ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "gestor gerencia veiculos" on public.veiculos for all to authenticated
  using ((select public.papel_atual()) = 'gestor') with check ((select public.papel_atual()) = 'gestor');

create policy "equipe consulta produtos" on public.produtos for select to authenticated
  using ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "equipe cadastra produtos" on public.produtos for insert to authenticated
  with check ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "equipe edita produtos" on public.produtos for update to authenticated
  using ((select public.papel_atual()) in ('gestor', 'expedicao')) with check ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "gestor exclui produtos" on public.produtos for delete to authenticated
  using ((select public.papel_atual()) = 'gestor');

create policy "equipe consulta simulacoes" on public.simulacoes for select to authenticated
  using ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "equipe salva simulacoes" on public.simulacoes for insert to authenticated
  with check ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "gestor gerencia simulacoes" on public.simulacoes for all to authenticated
  using ((select public.papel_atual()) = 'gestor') with check ((select public.papel_atual()) = 'gestor');

create policy "equipe consulta itens" on public.simulacao_itens for select to authenticated
  using ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "equipe salva itens" on public.simulacao_itens for insert to authenticated
  with check ((select public.papel_atual()) in ('gestor', 'expedicao'));
create policy "gestor gerencia itens" on public.simulacao_itens for all to authenticated
  using ((select public.papel_atual()) = 'gestor') with check ((select public.papel_atual()) = 'gestor');
