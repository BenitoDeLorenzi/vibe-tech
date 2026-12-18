import Link from "next/link";
import {
  Warehouse,
  History,
  Package,
  TriangleAlert,
  CircleAlert,
} from "lucide-react";
import { getGestaoContext, getProdutos } from "@/lib/gestao-data";
import { quantidade } from "@/lib/gestao-types";
import {
  alertaEstoque,
  ordenarAlertasEstoque,
} from "@/lib/gestao-estoque-alertas";
import { EstoqueStatus } from "./estoque-status";
import { EstoqueFilters } from "./estoque-filters";
import { ExportarProdutosDialog } from "../produtos/exportar-produtos-dialog";

import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MovimentoForm } from "./movimento-form";
import { GestaoShell } from "../gestao-shell";
import { GestaoShowMore } from "../gestao-show-more";
import { gestaoListLimit } from "@/lib/gestao-list-limit";
import { Empty, Panel, GestaoDialog, MetricBadge, SearchToolbar } from "../ui";

export default async function EstoquePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categoria?: string; saldo?: string; limite?: string }>;
}) {
  const { unidade, gestor } = await getGestaoContext();
  const { q, categoria, saldo, limite } = await searchParams;
  const produtos = (await getProdutos()).filter((p) => p.controlar_estoque);
  const categorias = [...new Map(produtos.map((p) => [p.categoria_id, { id: p.categoria_id, nome: p.categoria || "Sem categoria" }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const categoriaSelecionada = categorias.some((item) => item.id === categoria) ? categoria : undefined;
  const saldoSelecionado = saldo === "com" || saldo === "sem" ? saldo : undefined;
  const filtrados = produtos
    .filter(
      (p) =>
        (!categoriaSelecionada || p.categoria_id === categoriaSelecionada) &&
        (saldoSelecionado !== "com" || p.saldo > 0) &&
        (saldoSelecionado !== "sem" || p.saldo <= 0) &&
        (!q || p.nome
          .toLocaleLowerCase("pt-BR")
          .includes(q.trim().toLocaleLowerCase("pt-BR"))),
    )
    .sort(ordenarAlertasEstoque);
  const novo =
    gestor && unidade && produtos.length ? (
      <GestaoDialog
        wide
        contained
        title="Nova movimentação"
        label="Nova movimentação"
        description="Movimente vários produtos de uma vez, com custo e fornecedor da compra quando necessário."
      >
        <MovimentoForm unidadeId={unidade.id} produtos={produtos} />
      </GestaoDialog>
    ) : null;
  return (
    <GestaoShell
      title="Estoque"
      icon={Warehouse}
      actions={
        <SearchToolbar
          placeholder="Buscar produto"
          query={q}
          clearHref={`/gestao/estoque?${new URLSearchParams({
            ...(categoriaSelecionada ? { categoria: categoriaSelecionada } : {}),
            ...(saldoSelecionado ? { saldo: saldoSelecionado } : {}),
          })}`}
          hidden={{
            ...(categoriaSelecionada ? { categoria: categoriaSelecionada } : {}),
            ...(saldoSelecionado ? { saldo: saldoSelecionado } : {}),
          }}
        >
          <div className="hidden xl:block">
            <EstoqueFilters categorias={categorias} categoria={categoriaSelecionada} saldo={saldoSelecionado} />
          </div>
          {novo}
        </SearchToolbar>
      }
    >
      <Panel
        title="Posição de estoque"
        description="Saldos e reposição dos produtos da unidade, com prioridade para os alertas."
        icon={Warehouse}
        metrics={
          <>
            <MetricBadge
              label="Produtos"
              icon={Package}
              value={produtos.length}
            />
            <MetricBadge
              label="Atenção"
              icon={TriangleAlert}
              tone="warning"
              value={
                produtos.filter((p) => alertaEstoque(p).nivel === "atencao")
                  .length
              }
            />
            <MetricBadge
              label="Críticos"
              icon={CircleAlert}
              tone="danger"
              value={
                produtos.filter((p) => alertaEstoque(p).nivel === "critico")
                  .length
              }
            />
            <Link href="/gestao/estoque/movimentacoes" className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Histórico de movimentações">
              <History aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">Histórico</span>
            </Link>
            {unidade && <ExportarProdutosDialog categorias={categorias} tipo="estoque" />}
          </>
        }
      >
        <div className="mb-3 xl:hidden">
          <EstoqueFilters categorias={categorias} categoria={categoriaSelecionada} saldo={saldoSelecionado} />
        </div>
        {filtrados.length ? (
          <>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Produto</TableHead>
                  <TableHead className="text-right">Saldo atual</TableHead>
                  <TableHead className="text-right">Estoque mínimo</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtrados.slice(0, gestaoListLimit(limite)).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="min-w-[220px] font-medium">{p.nome}</div>
                      <div className="text-xs text-muted-foreground">
                        {p.categoria || "Sem categoria"}
                      </div>
                    </TableCell>
                    <TableCell
                      className={
                        "text-right tabular-nums " +
                        (p.saldo < 0 ? "text-destructive" : "")
                      }
                    >
                      {quantidade(p.saldo)} {p.unidade}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {quantidade(p.minimo)} {p.unidade}
                    </TableCell>
                    <TableCell>
                      <EstoqueStatus produto={p} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <GestaoShowMore shown={Math.min(gestaoListLimit(limite), filtrados.length)} total={filtrados.length} />
          </>
        ) : (
          <Empty
            title={q || categoriaSelecionada || saldoSelecionado ? "Nenhum produto encontrado" : "Prepare seu estoque"}
            description={
              q || categoriaSelecionada || saldoSelecionado
                ? "Ajuste a busca ou os filtros."
                : "Cadastre os produtos antes de registrar entradas e saídas."
            }
            href={q || categoriaSelecionada || saldoSelecionado ? undefined : "/gestao/produtos"}
            action="Ir para produtos"
          />
        )}
      </Panel>
    </GestaoShell>
  );
}
