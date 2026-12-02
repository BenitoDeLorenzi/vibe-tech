import { Package, CircleCheck, Download } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  getGestaoContext,
  getProdutos,
  getCategorias,
} from "@/lib/gestao-data";
import { codigoProduto } from "@/lib/gestao-types";
import { GestaoShell } from "../gestao-shell";
import { GestaoShowMore } from "../gestao-show-more";
import { gestaoListLimit } from "@/lib/gestao-list-limit";
import {
  Empty,
  Panel,
  MetricBadge,
  SearchToolbar,
} from "../ui";
import { NovoProdutoDialog } from "./novo-produto-dialog";
import { ProdutosLista } from "./produtos-lista";
import { CategoriaFilter } from "./categoria-filter";
export default async function ProdutosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categoria?: string; limite?: string }>;
}) {
  const [{ unidade, gestor }, produtos, categorias, { q, categoria, limite }] = await Promise.all([
    getGestaoContext(),
    getProdutos(),
    getCategorias(),
    searchParams,
  ]);
  const categoriasComProdutos = new Set(produtos.map((produto) => produto.categoria_id));
  const categoriasFiltro = categorias.filter((item) => categoriasComProdutos.has(item.id));
  const categoriaSelecionada = categoria && categoriasComProdutos.has(categoria) ? categoria : undefined;
  const filtrados = produtos.filter(
    (p) =>
      (!categoriaSelecionada || p.categoria_id === categoriaSelecionada) &&
      (!q ||
        [p.nome, p.categoria, p.fornecedor, codigoProduto(p.codigo)]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(q.trim().toLocaleLowerCase("pt-BR"))),
  );
  return (
    <GestaoShell
      title="Produtos"
      icon={Package}
      actions={
        <SearchToolbar
          placeholder="Buscar nome, código, categoria ou fornecedor"
          query={q}
          clearHref={
            categoriaSelecionada
              ? `/gestao/produtos?categoria=${encodeURIComponent(categoriaSelecionada)}`
              : "/gestao/produtos"
          }
          hidden={categoriaSelecionada ? { categoria: categoriaSelecionada } : undefined}
        >
          {categoriasFiltro.length > 0 && <CategoriaFilter categorias={categoriasFiltro} value={categoriaSelecionada} />}
          {gestor && unidade && (
            <NovoProdutoDialog unidadeId={unidade.id} categorias={categorias} />
          )}
        </SearchToolbar>
      }
    >
      <Panel
        title="Produtos cadastrados"
        description="Catálogo e preços de referência do estabelecimento."
        icon={Package}
        metrics={
          <>
            <MetricBadge
              label="Produtos"
              icon={Package}
              value={produtos.length}
            />
            <MetricBadge
              label="Ativos"
              icon={CircleCheck}
              tone="success"
              value={produtos.filter((p) => p.ativo).length}
            />
            {unidade && (
              <Link
                href="/api/gestao/produtos/pdf"
                className={buttonVariants({ variant: "outline", size: "sm" })}
                aria-label="Exportar todos os produtos em PDF"
              >
                <Download aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">Exportar PDF</span>
              </Link>
            )}
          </>
        }
      >
        {!unidade ? (
          <Empty
            title="Selecione um estabelecimento"
            description="Vincule uma empresa com licença vigente para começar."
          />
        ) : filtrados.length ? (
          <>
          <ProdutosLista key={`${q ?? ""}|${categoriaSelecionada ?? ""}`} produtos={filtrados.slice(0, gestaoListLimit(limite))} categorias={categorias} unidadeId={unidade.id} gestor={gestor} />
          <GestaoShowMore shown={Math.min(gestaoListLimit(limite), filtrados.length)} total={filtrados.length} />
          </>
        ) : (
          <Empty
            title={
              q || categoriaSelecionada ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"
            }
            description={
              q || categoriaSelecionada
                ? "Ajuste a busca ou selecione outra categoria."
                : "Use Novo produto para iniciar o catálogo."
            }
          />
        )}
      </Panel>
    </GestaoShell>
  );
}
