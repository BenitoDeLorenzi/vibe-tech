"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Categoria, Produto } from "@/lib/gestao-types";
import { codigoProduto, dinheiro } from "@/lib/gestao-types";
import { GestaoDialog, ListBadge } from "../ui";
import { excluirProdutosEmMassa } from "../actions";
import { ProdutoForm } from "./produto-form";
import { ExcluirProdutoDialog } from "./excluir-produto-dialog";
import { CircleCheck, CircleMinus } from "lucide-react";

export function ProdutosLista({ produtos, categorias, unidadeId, gestor }: {
  produtos: Produto[];
  categorias: Categoria[];
  unidadeId: string;
  gestor: boolean;
}) {
  const router = useRouter();
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [falhas, setFalhas] = useState<{ id: string; motivo: string }[]>([]);
  const [pending, startTransition] = useTransition();
  const quantidadeSelecionada = produtos.filter((produto) => selecionados.has(produto.id)).length;
  const todosSelecionados = produtos.length > 0 && produtos.every((produto) => selecionados.has(produto.id));

  function alternar(id: string, checked: boolean) {
    setFalhas([]);
    if (checked && quantidadeSelecionada >= 100 && !selecionados.has(id)) {
      toast.error("Selecione no máximo 100 produtos por vez.");
      return;
    }
    setSelecionados((anterior) => {
      const visiveis = new Set(produtos.map((produto) => produto.id));
      const proximo = new Set([...anterior].filter((item) => visiveis.has(item)));
      if (checked) proximo.add(id);
      else proximo.delete(id);
      return proximo;
    });
  }

  function alternarVisiveis(checked: boolean) {
    setFalhas([]);
    if (checked && produtos.length > 100) toast.error("Selecione no máximo 100 produtos por vez.");
    setSelecionados(checked ? new Set(produtos.slice(0, 100).map((produto) => produto.id)) : new Set());
  }

  function excluir() {
    const escolhidos = produtos.filter((produto) => selecionados.has(produto.id));
    if (!escolhidos.length) return;
    startTransition(async () => {
      try {
        const resultado = await excluirProdutosEmMassa(unidadeId, escolhidos.map(({ id, versao }) => ({ id, versao })));
        if (resultado.error) { toast.error(resultado.error); return; }
        setFalhas(resultado.falhas);
        setSelecionados(new Set(resultado.falhas.map(({ id }) => id)));
        setOpen(false);
        if (resultado.excluidos.length) {
          toast.success(`${resultado.excluidos.length} produto${resultado.excluidos.length === 1 ? "" : "s"} excluído${resultado.excluidos.length === 1 ? "" : "s"}.`);
          router.refresh();
        }
        if (resultado.falhas.length) toast.error(`${resultado.falhas.length} produto${resultado.falhas.length === 1 ? " não pôde" : "s não puderam"} ser excluído${resultado.falhas.length === 1 ? "" : "s"}.`);
      } catch {
        toast.error("Não foi possível concluir a exclusão. Tente novamente.");
      }
    });
  }

  return <>
    {gestor && quantidadeSelecionada > 0 && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
      <span className="text-sm">{quantidadeSelecionada} selecionado{quantidadeSelecionada === 1 ? "" : "s"}</span>
      <Button type="button" variant="destructive" size="sm" disabled={pending} onClick={() => setOpen(true)}>
        <Trash2 className="size-4" /> Excluir selecionados
      </Button>
    </div>}
    {falhas.length > 0 && <div role="alert" className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      <p className="font-medium">Alguns produtos não foram excluídos:</p>
      <ul className="mt-1 list-inside list-disc space-y-1">
        {falhas.slice(0, 5).map(({ id, motivo }) => <li key={id}>{produtos.find((produto) => produto.id === id)?.nome ?? "Produto"}: {motivo}</li>)}
      </ul>
      {falhas.length > 5 && <p className="mt-1">Mais {falhas.length - 5} produto(s) não excluído(s).</p>}
    </div>}
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            {gestor && <TableHead className="w-10 px-3">
              <Checkbox aria-label="Selecionar produtos visíveis" checked={todosSelecionados} onCheckedChange={(checked) => alternarVisiveis(checked === true)} />
            </TableHead>}
            <TableHead>Produto</TableHead>
            <TableHead>Categoria</TableHead>
            <TableHead>Fornecedor</TableHead>
            <TableHead>Estoque</TableHead>
            <TableHead className="text-right">Custo médio</TableHead>
            <TableHead className="text-right">Preço de venda</TableHead>
            <TableHead className="text-right">Margem</TableHead>
            <TableHead>Situação</TableHead>
            {gestor && <TableHead className="w-[128px] text-right">Ações</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {produtos.map((produto) => {
            const margem = Number(produto.custo) > 0 && Number(produto.preco) > 0
              ? ((Number(produto.preco) - Number(produto.custo)) / Number(produto.preco)) * 100
              : null;
            return <TableRow key={produto.id} data-state={selecionados.has(produto.id) ? "selected" : undefined}>
            {gestor && <TableCell className="w-10 px-3">
              <Checkbox aria-label={`Selecionar ${produto.nome}`} checked={selecionados.has(produto.id)} onCheckedChange={(checked) => alternar(produto.id, checked === true)} />
            </TableCell>}
            <TableCell>
              <div className="min-w-[180px] font-medium">{produto.nome}</div>
              <div className="text-xs text-muted-foreground">{codigoProduto(produto.codigo)} · {produto.unidade}</div>
            </TableCell>
            <TableCell>{produto.categoria}</TableCell>
            <TableCell>{produto.fornecedor || "—"}</TableCell>
            <TableCell>{produto.controlar_estoque ? "Controlado" : "Não controla"}</TableCell>
            <TableCell className="text-right tabular-nums">{dinheiro(produto.custo)}</TableCell>
            <TableCell className="text-right tabular-nums">{produto.preco === null ? "Não informado" : dinheiro(produto.preco)}</TableCell>
            <TableCell className={`text-right tabular-nums ${margem !== null && margem < 0 ? "text-destructive" : ""}`}>
              {margem === null ? "—" : `${margem.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}
            </TableCell>
            <TableCell><ListBadge icon={produto.ativo ? CircleCheck : CircleMinus} tone={produto.ativo ? "success" : "neutral"}>{produto.ativo ? "Ativo" : "Inativo"}</ListBadge></TableCell>
            {gestor && <TableCell className="text-right"><div className="flex items-center justify-end gap-1">
              <GestaoDialog editing title="Editar produto" label={`Editar ${produto.nome}`} description="Atualize os dados ou inative o produto. O histórico será preservado.">
                <ProdutoForm key={`${produto.id}-${produto.versao}`} unidadeId={unidadeId} categorias={categorias} produto={produto} />
              </GestaoDialog>
              <ExcluirProdutoDialog produto={produto} />
            </div></TableCell>}
          </TableRow>;
          })}
        </TableBody>
      </Table>
    </div>
    <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir {quantidadeSelecionada} produto{quantidadeSelecionada === 1 ? "" : "s"}?</DialogTitle>
          <DialogDescription>A exclusão é definitiva. Produtos com saldo ou histórico não serão excluídos.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Você receberá o resultado de cada produto após a operação.</p>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancelar</Button>
          <Button type="button" variant="destructive" disabled={pending} onClick={excluir}>{pending ? "Excluindo…" : "Excluir produtos"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
