-- Cada item permanece no histórico individual, com a referência da operação conjunta.
alter table public.gestao_movimentos
  add column lote_id uuid,
  add column fornecedor text,
  add column saldo_antes numeric,
  add column saldo_depois numeric,
  add column custo_medio_antes numeric,
  add column custo_medio_depois numeric;

alter table public.gestao_movimentos
  add constraint gestao_movimentos_fornecedor_tamanho
  check (fornecedor is null or char_length(fornecedor) <= 120);

create unique index gestao_movimentos_lote_produto_idx
  on public.gestao_movimentos(lote_id, produto_id)
  where lote_id is not null;

create index gestao_movimentos_lote_idx
  on public.gestao_movimentos(unidade_id, lote_id)
  where lote_id is not null;

create function public.gestao_registrar_movimentacao_lote(
  p_ator uuid, p_unidade uuid, p_lote uuid, p_tipo text,
  p_motivo text, p_fornecedor text, p_itens jsonb
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_empresa uuid;
  v_item jsonb;
  v_produto public.gestao_produtos%rowtype;
  v_id uuid;
  v_quantidade numeric;
  v_custo numeric;
  v_custo_medio numeric;
  v_fornecedor text := nullif(trim(p_fornecedor), '');
begin
  select u.empresa_id into v_empresa
    from public.gestao_unidades u
    join public.empresas e on e.id = u.empresa_id and e.status = 'active'
    where u.id = p_unidade;
  if v_empresa is null or gestao_private.papel_gestao(p_ator, v_empresa) is distinct from 'gestor' then
    raise exception 'Esta ação exige acesso de gestor à empresa com licença vigente.';
  end if;
  if p_lote is null then raise exception 'Identificador da movimentação inválido.'; end if;
  if p_tipo not in ('entrada', 'perda', 'consumo', 'ajuste') then
    raise exception 'Tipo de movimentação inválido.';
  end if;
  if p_motivo is null or char_length(trim(p_motivo)) not between 3 and 500 then
    raise exception 'Informe um motivo entre 3 e 500 caracteres.';
  end if;
  if v_fornecedor is not null and (p_tipo <> 'entrada' or char_length(v_fornecedor) > 120) then
    raise exception 'Informe um fornecedor válido, com até 120 caracteres, somente nas entradas.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 100 then
    raise exception 'Selecione entre 1 e 100 produtos.';
  end if;
  if (select count(*) <> count(distinct value->>'produto_id') from jsonb_array_elements(p_itens)) then
    raise exception 'A movimentação contém produtos repetidos.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_lote::text, 0));
  if exists(select 1 from public.gestao_movimentos where lote_id = p_lote) then
    if exists(select 1 from public.gestao_movimentos where lote_id = p_lote and (unidade_id <> p_unidade or criado_por <> p_ator)) then
      raise exception 'Identificador de movimentação já utilizado.';
    end if;
    return p_lote;
  end if;

  -- Bloqueia os produtos em ordem estável, inclusive quando dois lançamentos concorrem.
  for v_id in
    select (value->>'produto_id')::uuid
      from jsonb_array_elements(p_itens)
      order by 1
  loop
    perform 1 from public.gestao_produtos
      where id = v_id and unidade_id = p_unidade and controlar_estoque
      for update;
    if not found then raise exception 'Produto não encontrado ou sem controle de estoque.'; end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_itens) loop
    select * into v_produto from public.gestao_produtos
      where id = (v_item->>'produto_id')::uuid and unidade_id = p_unidade;
    v_quantidade := nullif(trim(v_item->>'quantidade'), '')::numeric;
    if v_quantidade is null or v_quantidade = 0 or abs(v_quantidade) > 999999999
       or v_quantidade <> round(v_quantidade, 3)
       or v_quantidade::text in ('NaN','Infinity','-Infinity')
       or (p_tipo <> 'ajuste' and v_quantidade < 0) then
      raise exception 'Quantidade inválida para %.', v_produto.nome;
    end if;
    v_custo := nullif(trim(v_item->>'custo_unitario'), '')::numeric;
    if v_custo is not null and (
      p_tipo <> 'entrada' or v_custo < 0 or v_custo >= 1000000000
      or v_custo <> round(v_custo, 2)
      or v_custo::text in ('NaN','Infinity','-Infinity')
    ) then raise exception 'Custo unitário inválido para %.', v_produto.nome; end if;
    if p_tipo in ('perda','consumo') then v_quantidade := -v_quantidade; end if;

    v_custo_medio := v_produto.custo;
    if p_tipo = 'entrada' and v_custo is not null then
      v_custo_medio := round(
        (greatest(v_produto.saldo, 0) * v_produto.custo + v_quantidade * v_custo)
        / (greatest(v_produto.saldo, 0) + v_quantidade), 2
      );
    end if;

    insert into public.gestao_movimentos(
      empresa_id, unidade_id, produto_id, quantidade, tipo, motivo, criado_por,
      custo_unitario, lote_id, fornecedor, saldo_antes, saldo_depois,
      custo_medio_antes, custo_medio_depois
    ) values (
      v_empresa, p_unidade, v_produto.id, v_quantidade, p_tipo, trim(p_motivo), p_ator,
      v_custo, p_lote, v_fornecedor, v_produto.saldo, v_produto.saldo + v_quantidade,
      v_produto.custo, v_custo_medio
    );
    update public.gestao_produtos set
      saldo = saldo + v_quantidade,
      custo = v_custo_medio,
      versao = versao + case when custo is distinct from v_custo_medio then 1 else 0 end
      where id = v_produto.id;
  end loop;

  insert into public.gestao_auditoria(empresa_id, usuario_id, acao, registro_id, dados)
  values(v_empresa, p_ator, 'movimento_lote', p_lote,
    jsonb_build_object('unidade_id', p_unidade, 'tipo', p_tipo, 'motivo', trim(p_motivo),
      'fornecedor', v_fornecedor, 'itens', p_itens));
  return p_lote;
end $$;

revoke all on function public.gestao_registrar_movimentacao_lote(uuid,uuid,uuid,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.gestao_registrar_movimentacao_lote(uuid,uuid,uuid,text,text,text,jsonb)
  to service_role;

-- Estornos de entradas com custo recompõem a média anterior apenas se nada foi
-- movimentado depois. Assim o histórico não é reavaliado retroativamente.
create or replace function public.gestao_estornar_movimento(p_ator uuid,p_unidade uuid,p_movimento uuid,p_motivo text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare e uuid; m public.gestao_movimentos%rowtype; p public.gestao_produtos%rowtype; r uuid;
begin
 select empresa_id into e from public.gestao_unidades where id=p_unidade;
 if e is null or gestao_private.papel_gestao(p_ator,e) is distinct from 'gestor' then
   raise exception 'Esta ação exige acesso de gestor à empresa com licença vigente.';
 end if;
 if p_motivo is null or length(trim(p_motivo)) not between 3 and 500 then
   raise exception 'Informe uma justificativa entre 3 e 500 caracteres.';
 end if;
 select * into m from public.gestao_movimentos where id=p_movimento and unidade_id=p_unidade for update;
 if not found then raise exception 'Movimentação não encontrada nesta unidade.';end if;
 if m.tipo not in ('entrada','perda','consumo','ajuste') or m.fechamento_id is not null or m.estorno_de is not null then
   raise exception 'Somente movimentações manuais podem ser estornadas aqui. Para vendas, reabra o fechamento correspondente.';
 end if;
 select id into r from public.gestao_movimentos where estorno_de=m.id;
 if r is not null then return r;end if;
 if m.estornado_em is not null then raise exception 'Esta movimentação já foi estornada.';end if;
 select * into p from public.gestao_produtos where id=m.produto_id and unidade_id=p_unidade for update;
 if not found then raise exception 'Produto não encontrado nesta unidade.';end if;
 if m.quantidade>0 and p.saldo-m.quantidade<0 then
   raise exception 'O estorno deixaria o estoque negativo. Confira e regularize as movimentações relacionadas antes de estornar.';
 end if;
 if m.custo_medio_antes is distinct from m.custo_medio_depois
    and exists(select 1 from public.gestao_movimentos x where x.produto_id=m.produto_id and x.id<>m.id and x.created_at>=m.created_at) then
   raise exception 'Esta entrada alterou o custo médio e há movimentações posteriores. Regularize com um novo ajuste.';
 end if;
 insert into public.gestao_movimentos(empresa_id,unidade_id,produto_id,quantidade,tipo,motivo,criado_por,estorno_de,custo_unitario,fornecedor,custo_medio_antes,custo_medio_depois,saldo_antes,saldo_depois)
 values(e,p_unidade,m.produto_id,-m.quantidade,'estorno',trim(p_motivo),p_ator,m.id,m.custo_unitario,m.fornecedor,p.custo,
   case when m.custo_medio_antes is distinct from m.custo_medio_depois then m.custo_medio_antes else p.custo end,p.saldo,p.saldo-m.quantidade)
 returning id into r;
 update public.gestao_produtos set saldo=saldo-m.quantidade,
   custo=case when m.custo_medio_antes is distinct from m.custo_medio_depois then m.custo_medio_antes else custo end,
   versao=versao+case when m.custo_medio_antes is distinct from m.custo_medio_depois and custo is distinct from m.custo_medio_antes then 1 else 0 end
   where id=m.produto_id;
 update public.gestao_movimentos set estornado_em=now(),estornado_por=p_ator where id=m.id;
 insert into public.gestao_auditoria(empresa_id,usuario_id,acao,registro_id,dados)
 values(e,p_ator,'estornar_movimento',r,jsonb_build_object('anterior',to_jsonb(m),'movimento_original',m.id,'motivo',trim(p_motivo),'saldo_anterior',p.saldo,'saldo_atual',p.saldo-m.quantidade));
 return r;
end $$;
