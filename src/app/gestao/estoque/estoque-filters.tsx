"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormSelect } from "@/components/form-select";

export function EstoqueFilters({
  categorias,
  categoria,
  saldo,
}: {
  categorias: { id: string; nome: string }[];
  categoria?: string;
  saldo?: "com" | "sem";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function atualizar(chave: "categoria" | "saldo", valor: string) {
    const query = new URLSearchParams(searchParams.toString());
    query.delete("limite");
    if (valor === "todos") query.delete(chave);
    else query.set(chave, valor);
    const params = query.toString();
    router.push(`/gestao/estoque${params ? `?${params}` : ""}`, { scroll: false });
  }

  return <div className="flex min-w-0 items-center gap-2">
    <div className="w-36 shrink-0 sm:w-44">
      <FormSelect
        aria-label="Filtrar estoque por categoria"
        groupLabel="Categorias"
        value={categoria ?? "todos"}
        options={[
          { value: "todos", label: "Todas as categorias" },
          ...categorias.map((item) => ({ value: item.id, label: item.nome })),
        ]}
        onValueChange={(valor) => atualizar("categoria", valor)}
      />
    </div>
    <div className="w-32 shrink-0 sm:w-40">
      <FormSelect
        aria-label="Filtrar produtos por saldo em estoque"
        groupLabel="Saldo em estoque"
        value={saldo ?? "todos"}
        options={[
          { value: "todos", label: "Todos os saldos" },
          { value: "com", label: "Com estoque" },
          { value: "sem", label: "Sem estoque" },
        ]}
        onValueChange={(valor) => atualizar("saldo", valor)}
      />
    </div>
  </div>;
}
