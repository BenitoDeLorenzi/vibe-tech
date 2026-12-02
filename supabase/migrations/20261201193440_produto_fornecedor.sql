-- Fornecedor opcional no catálogo; produtos existentes permanecem sem fornecedor.
alter table public.gestao_produtos
  add column fornecedor text not null default '';

alter table public.gestao_produtos
  add constraint gestao_produtos_fornecedor_tamanho
  check (char_length(fornecedor) <= 120);

-- Mantém compatibilidade com versões publicadas que ainda não enviam fornecedor.
create or replace function gestao_private.catalogo(p_ator uuid,p_acao text,p_dados jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare e uuid; u uuid; v_id uuid; c public.gestao_categorias%rowtype; p public.gestao_produtos%rowtype;
 cat uuid; nome_cat text; controle boolean; anterior jsonb; v_codigo bigint; v_custo numeric;
begin
 u:=(p_dados->>'unidade_id')::uuid;
 select empresa_id into e from public.gestao_unidades where id=u;
 if e is null or gestao_private.papel_gestao(p_ator,e) is distinct from 'gestor' then
   raise exception 'Esta ação exige acesso de gestor à empresa com licença vigente.';
 end if;
 v_id:=nullif(p_dados->>'id','')::uuid;
 if p_acao='categoria' then
   if v_id is not null then
     select * into c from public.gestao_categorias where id=v_id and empresa_id=e for update;
     if not found then raise exception 'Categoria não encontrada nesta empresa.'; end if;
     if c.versao is distinct from (p_dados->>'versao')::integer then raise exception 'Outro usuário alterou a categoria. Atualize a página.'; end if;
     anterior:=to_jsonb(c);
     update public.gestao_categorias set nome=trim(p_dados->>'nome'),descricao=coalesce(p_dados->>'descricao',''),
       ativo=(p_dados->>'ativo')::boolean,versao=versao+1 where id=v_id;
   else
     insert into public.gestao_categorias(empresa_id,nome,descricao,ativo)
       values(e,trim(p_dados->>'nome'),coalesce(p_dados->>'descricao',''),coalesce((p_dados->>'ativo')::boolean,true))
       returning id into v_id;
   end if;
 elsif p_acao='produto' then
   if v_id is not null then
     select * into p from public.gestao_produtos where id=v_id and unidade_id=u for update;
     if not found then raise exception 'Produto não encontrado nesta unidade.'; end if;
     if p.versao is distinct from (p_dados->>'versao')::integer then raise exception 'Outro usuário alterou o produto. Atualize a página.'; end if;
     anterior:=to_jsonb(p);
   end if;
   cat:=nullif(p_dados->>'categoria_id','')::uuid;
   select nome into nome_cat from public.gestao_categorias where id=cat and empresa_id=e
     and (ativo or cat=p.categoria_id) for share;
   if not found then raise exception 'Selecione uma categoria ativa desta empresa.'; end if;
   controle:=coalesce((p_dados->>'controlar_estoque')::boolean,true);
   v_custo:=coalesce(nullif(trim(p_dados->>'custo'),'')::numeric,0);
   if v_custo is null or v_custo::text in ('NaN','Infinity','-Infinity') or v_custo<0 or v_custo>=1000000000 or v_custo<>round(v_custo,2) then
     raise exception 'Informe um custo unitário válido, com até duas casas decimais.';
   end if;
   if char_length(trim(coalesce(p_dados->>'fornecedor',''))) > 120 then
     raise exception 'Use no máximo 120 caracteres para o fornecedor.';
   end if;
   if v_id is not null and (p.unidade is distinct from p_dados->>'unidade' or p.controlar_estoque is distinct from controle)
      and (p.saldo<>0 or exists(select 1 from public.gestao_movimentos where produto_id=v_id)
      or exists(select 1 from public.gestao_fechamentos where unidade_id=u and itens @> jsonb_build_array(jsonb_build_object('produto_id',v_id)))) then
     raise exception 'A unidade e o controle de estoque não podem mudar após movimentações ou uso em fechamentos. Cadastre outro produto.';
   end if;
   if v_id is null then
     if nullif(p_dados->>'reserva_id','') is not null then
       delete from gestao_private.codigos_reservados where id=(p_dados->>'reserva_id')::uuid
         and usuario_id=p_ator and unidade_id=u and criado_em>=now()-interval '1 day'
         returning codigo into v_codigo;
       if v_codigo is null then raise exception 'Código indisponível. Abra novamente o cadastro para gerar outro código.'; end if;
     else
       v_codigo:=nextval('public.gestao_produtos_codigo_seq');
     end if;
     insert into public.gestao_produtos(codigo,empresa_id,unidade_id,nome,categoria,categoria_id,unidade,custo,preco,minimo,controlar_estoque,observacoes,ativo,fornecedor) overriding system value
     values(v_codigo,e,u,trim(p_dados->>'nome'),nome_cat,cat,p_dados->>'unidade',v_custo,
       nullif(trim(p_dados->>'preco'),'')::numeric,case when controle then (p_dados->>'minimo')::numeric else 0 end,
       controle,coalesce(p_dados->>'observacoes',''),coalesce((p_dados->>'ativo')::boolean,true),trim(coalesce(p_dados->>'fornecedor',''))) returning id into v_id;
   else
     update public.gestao_produtos set nome=trim(p_dados->>'nome'),categoria=nome_cat,categoria_id=cat,
       unidade=p_dados->>'unidade',custo=v_custo,preco=nullif(trim(p_dados->>'preco'),'')::numeric,
       minimo=case when controle then (p_dados->>'minimo')::numeric else 0 end,controlar_estoque=controle,
       observacoes=coalesce(p_dados->>'observacoes',''),ativo=(p_dados->>'ativo')::boolean,
       fornecedor=case when p_dados ? 'fornecedor' then trim(coalesce(p_dados->>'fornecedor','')) else p.fornecedor end,
       versao=versao+1 where id=v_id;
   end if;
 else raise exception 'Operação de cadastro inválida.'; end if;
 insert into public.gestao_auditoria(empresa_id,usuario_id,acao,registro_id,dados)
 values(e,p_ator,p_acao,v_id,jsonb_build_object('anterior',anterior,'solicitacao',p_dados));
 return v_id;
end $$;
