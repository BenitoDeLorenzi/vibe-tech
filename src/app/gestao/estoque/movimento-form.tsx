"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import type { Produto } from "@/lib/gestao-types";
import { codigoProduto, dinheiro, quantidade } from "@/lib/gestao-types";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormDialogCancel } from "@/components/form-dialog-cancel";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "../currency-input";
import { registrarMovimentacaoLote } from "../actions";

type Tipo = "entrada" | "perda" | "consumo" | "ajuste";
type Item = { quantidade: string; custo_unitario: string };
const custoPadrao = (produto: Produto) => Number(produto.custo) > 0
  ? Number(produto.custo).toFixed(2)
  : "";
const normalizar = (valor: string) =>
  valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function MovimentoForm({ unidadeId, produtos }: { unidadeId: string; produtos: Produto[] }) {
  const id = useId();
  const ref = useRef<HTMLFormElement>(null);
  const loteId = useRef<string | null>(null);
  const router = useRouter();
  const [tipo, setTipo] = useState<Tipo>("entrada");
  const [motivo, setMotivo] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("todas");
  const [itens, setItens] = useState<Record<string, Item>>({});
  const [erro, setErro] = useState("");
  const [pending, setPending] = useState(false);
  const categorias = [...new Set(produtos.map((produto) => produto.categoria))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtrados = produtos.filter((produto) =>
    (categoria === "todas" || produto.categoria === categoria) &&
    (!busca || normalizar(`${produto.nome} ${codigoProduto(produto.codigo)}`).includes(normalizar(busca.trim()))),
  );
  const selecionados = produtos.filter((produto) => itens[produto.id]?.quantidade.trim());
  const conhecidos = tipo === "entrada" ? selecionados.filter((produto) => itens[produto.id].custo_unitario !== "") : [];
  const totalConhecido = conhecidos.reduce((total, produto) =>
    total + Number(itens[produto.id].quantidade) * Number(itens[produto.id].custo_unitario), 0);

  function mudarItem(produto: Produto, campo: keyof Item, valor: string) {
    setItens((anteriores) => ({
      ...anteriores,
      [produto.id]: { ...(anteriores[produto.id] ?? { quantidade: "", custo_unitario: custoPadrao(produto) }), [campo]: valor },
    }));
    setErro("");
  }

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (tipo === "entrada" && Object.values(itens).some((item) => item.custo_unitario && !item.quantidade.trim())) {
      setErro("Informe a quantidade dos produtos que têm custo preenchido."); return;
    }
    if (!selecionados.length || selecionados.length > 100) {
      setErro("Informe a quantidade de 1 a 100 produtos."); return;
    }
    if (motivo.trim().length < 3 || motivo.trim().length > 500) {
      setErro("Informe um motivo entre 3 e 500 caracteres."); return;
    }
    if (fornecedor.trim().length > 120) {
      setErro("O fornecedor deve ter até 120 caracteres."); return;
    }
    for (const produto of selecionados) {
      const item = itens[produto.id];
      const valor = Number(item.quantidade);
      if (!/^-?\d+(\.\d{1,3})?$/.test(item.quantidade) || valor === 0 ||
          Math.abs(valor) > 999999999 || (tipo !== "ajuste" && valor < 0)) {
        setErro(`Confira a quantidade de ${produto.nome}.`); return;
      }
      if (tipo === "entrada" && item.custo_unitario &&
          (!/^\d+(\.\d{1,2})?$/.test(item.custo_unitario) || Number(item.custo_unitario) >= 1e9)) {
        setErro(`Confira o custo de ${produto.nome}.`); return;
      }
    }
    loteId.current ??= crypto.randomUUID();
    setPending(true);
    setErro("");
    try {
      const resultado = await registrarMovimentacaoLote({
        unidadeId, loteId: loteId.current, tipo, motivo: motivo.trim(),
        fornecedor: tipo === "entrada" ? fornecedor.trim() : "",
        itens: selecionados.map((produto) => ({
          produto_id: produto.id,
          quantidade: itens[produto.id].quantidade,
          custo_unitario: tipo === "entrada" ? itens[produto.id].custo_unitario : "",
        })),
      });
      if (resultado.error) { setErro(resultado.error); return; }
      toast.success(resultado.success ?? "Movimentação registrada.");
      router.refresh();
      ref.current?.closest('[data-slot="dialog-content"]')
        ?.querySelector<HTMLElement>('[data-slot="dialog-close"]')?.click();
    } catch {
      setErro("Não foi possível registrar a movimentação. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={ref} noValidate onSubmit={(event) => void salvar(event)} className="flex min-h-0 flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <label htmlFor={id + "tipo"} className="text-sm font-medium">Tipo</label>
          <FormSelect id={id + "tipo"} groupLabel="Tipos de movimentação" value={tipo}
            onValueChange={(valor) => { setTipo(valor as Tipo); setErro(""); }}
            options={[
              { value: "entrada", label: "Entrada / compra" },
              { value: "perda", label: "Perda / quebra" },
              { value: "consumo", label: "Consumo interno" },
              { value: "ajuste", label: "Ajuste de contagem" },
            ]} />
        </div>
        <div className={tipo === "entrada" ? "min-w-0 space-y-1.5" : "min-w-0 space-y-1.5 sm:col-span-2"}>
          <label htmlFor={id + "motivo"} className="text-sm font-medium">Motivo</label>
          <Input id={id + "motivo"} value={motivo} onChange={(event) => setMotivo(event.target.value)}
            placeholder="Ex.: Compra de bebidas ou contagem inicial" maxLength={500} />
        </div>
        {tipo === "entrada" && <div className="min-w-0 space-y-1.5">
          <label htmlFor={id + "fornecedor"} className="text-sm font-medium">Fornecedor (opcional)</label>
          <Input id={id + "fornecedor"} value={fornecedor} onChange={(event) => setFornecedor(event.target.value)}
            placeholder="Nome do fornecedor" maxLength={120} />
        </div>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Buscar produto" value={busca} onChange={(event) => setBusca(event.target.value)}
            placeholder="Buscar nome ou código" className="pl-9" />
        </div>
        <FormSelect groupLabel="Categorias" aria-label="Filtrar por categoria" value={categoria}
          onValueChange={setCategoria} options={[
            { value: "todas", label: "Todas as categorias" },
            ...categorias.map((nome) => ({ value: nome, label: nome })),
          ]} />
      </div>
      <div className="min-h-0 max-h-[40vh] flex-1 overflow-y-auto rounded-lg border">
        <div className="sticky top-0 z-10 hidden grid-cols-[minmax(0,1fr)_110px_135px] gap-3 border-b bg-muted/80 px-3 py-2 text-xs font-medium text-muted-foreground backdrop-blur-sm sm:grid">
          <span>Produto</span><span>Quantidade</span><span>{tipo === "entrada" ? "Custo unitário" : "Saldo atual"}</span>
        </div>
        {filtrados.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</p> :
          filtrados.map((produto) => {
            const item = itens[produto.id] ?? { quantidade: "", custo_unitario: custoPadrao(produto) };
            return <div key={produto.id} className="grid gap-2 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_110px_135px] sm:items-center sm:gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium" title={produto.nome}>{produto.nome}</div>
                <div className="text-xs text-muted-foreground">{codigoProduto(produto.codigo)} · {produto.categoria} · Saldo {quantidade(produto.saldo)} {produto.unidade}{tipo === "entrada" ? ` · Custo atual ${dinheiro(produto.custo)}` : ""}</div>
              </div>
              <div className="space-y-1 sm:space-y-0">
                <label htmlFor={id + produto.id + "q"} className="text-xs text-muted-foreground sm:sr-only">Quantidade de {produto.nome}</label>
                <Input id={id + produto.id + "q"} type="number" step="0.001" inputMode="decimal" value={item.quantidade}
                  onChange={(event) => mudarItem(produto, "quantidade", event.target.value)} placeholder="0" className="tabular-nums" />
              </div>
              {tipo === "entrada" ? <div className="space-y-1 sm:space-y-0">
                <label htmlFor={id + produto.id + "c"} className="text-xs text-muted-foreground sm:sr-only">Custo unitário de {produto.nome} (opcional)</label>
                <CurrencyInput id={id + produto.id + "c"} value={item.custo_unitario}
                  onValueChange={(valor) => mudarItem(produto, "custo_unitario", valor)} />
              </div> : <div className="hidden text-sm text-muted-foreground sm:block">{quantidade(produto.saldo)} {produto.unidade}</div>}
            </div>;
          })}
      </div>
      <p className="text-xs text-muted-foreground">{tipo === "entrada"
        ? "O custo é opcional. Quando informado, a entrada atualiza o custo médio; o valor desta compra permanece no histórico."
        : tipo === "ajuste" ? "Use quantidade positiva para acrescentar ou negativa para retirar." : "Informe quantidades positivas; a baixa será feita automaticamente."}</p>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <div className="mr-auto text-left text-xs text-muted-foreground">
          <strong className="text-foreground">{selecionados.length} produto{selecionados.length === 1 ? "" : "s"}</strong>
          {tipo === "entrada" && <> · {conhecidos.length} com custo · {dinheiro(totalConhecido)} informado</>}
        </div>
        <FormDialogCancel disabled={pending} />
        <Button type="submit" disabled={pending || selecionados.length === 0}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
          {pending ? "Registrando…" : "Registrar movimentação"}
        </Button>
      </DialogFooter>
    </form>
  );
}
