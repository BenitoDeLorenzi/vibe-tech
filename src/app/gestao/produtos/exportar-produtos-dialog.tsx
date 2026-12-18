"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ExportarProdutosDialog({ categorias, tipo = "produtos" }: { categorias: { id: string; nome: string }[]; tipo?: "produtos" | "estoque" }) {
  const [open, setOpen] = useState(false);
  const [categoriasSelecionadas, setCategoriasSelecionadas] = useState<string[]>(() => categorias.map((item) => item.id));
  const [incluirCusto, setIncluirCusto] = useState(true);
  const parametros = new URLSearchParams();
  for (const id of categoriasSelecionadas) parametros.append("categoria", id);
  if (!incluirCusto) parametros.set("custo", "0");
  const url = `/api/gestao/${tipo}/pdf${parametros.size ? `?${parametros}` : ""}`;
  const todasSelecionadas = categoriasSelecionadas.length === categorias.length;

  function alternarCategoria(id: string, marcada: boolean) {
    setCategoriasSelecionadas((atuais) => marcada ? [...atuais, id] : atuais.filter((item) => item !== id));
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" aria-label="Exportar produtos em PDF" onClick={() => setOpen(true)}>
        <Download aria-hidden="true" className="size-4" />
        <span className="hidden sm:inline">Exportar PDF</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Exportar {tipo === "estoque" ? "estoque" : "produtos"}</DialogTitle>
            <DialogDescription>Escolha os dados que serão incluídos no PDF.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 py-1">
            <div className="grid gap-2">
              <span className="text-sm font-medium">Categorias</span>
              <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border p-2">
                <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted/50">
                  <Checkbox checked={todasSelecionadas} onCheckedChange={(valor) => setCategoriasSelecionadas(valor === true ? categorias.map((item) => item.id) : [])} />
                  Todas as categorias
                </label>
                {categorias.map((item) => (
                  <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted/50">
                    <Checkbox checked={categoriasSelecionadas.includes(item.id)} onCheckedChange={(valor) => alternarCategoria(item.id, valor === true)} />
                    {item.nome}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
              <Checkbox checked={incluirCusto} onCheckedChange={(valor) => setIncluirCusto(valor === true)} aria-label="Incluir valores de custo no PDF" />
              <span className="grid gap-1 text-sm">
                <span className="font-medium">{tipo === "estoque" ? "Incluir custo médio e valor estimado" : "Incluir custo médio e margem"}</span>
                <span className="text-muted-foreground">Desmarque para ocultar os valores de custo no PDF.</span>
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            {categoriasSelecionadas.length > 0 || categorias.length === 0 ? (
              <a href={url} className={buttonVariants()} onClick={() => setOpen(false)}>
                <Download aria-hidden="true" className="size-4" /> Exportar PDF
              </a>
            ) : (
              <Button type="button" disabled>Exportar PDF</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
