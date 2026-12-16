import { pendentePagar, valorReservado, type ContaPagar } from "@/lib/gestao-contas";
import { getFinanceiroData } from "@/lib/gestao-contas-data";
import { dinheiro } from "@/lib/gestao-types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ContaActions } from "./conta-actions";

const CONTAS_VISIVEIS = 5;
const diasSemana = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
type FinanceiroData = Awaited<ReturnType<typeof getFinanceiroData>>;

export function CalendarioContas({ ano, mes, contas, hoje, fin, parcelasPorGrupo }: {
  ano: number;
  mes: number;
  contas: ContaPagar[];
  hoje: string;
  fin: FinanceiroData;
  parcelasPorGrupo: Map<string, ContaPagar[]>;
}) {
  const primeiroDia = new Date(ano, mes - 1, 1);
  const deslocamento = (primeiroDia.getDay() + 6) % 7;
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const totalCelulas = Math.ceil((deslocamento + diasNoMes) / 7) * 7;
  const porDia = new Map<string, ContaPagar[]>();
  for (const conta of contas) {
    const grupo = porDia.get(conta.vencimento) ?? [];
    grupo.push(conta);
    porDia.set(conta.vencimento, grupo);
  }

  function evento(conta: ContaPagar) {
    const nomeCartao = conta.cartao_id
      ? fin.cartoes.find((cartao) => cartao.id === conta.cartao_id)?.nome ?? "Cartão de crédito"
      : undefined;
    const saldo = pendentePagar(conta);
    const solicitado = valorReservado(fin.solicitacoes, undefined, conta.id);
    const livre = Math.max(0, Math.round((saldo - solicitado) * 100)) / 100;
    const parcelas = conta.parcelamento_id ? (parcelasPorGrupo.get(conta.parcelamento_id) ?? [conta]) : [conta];
    const cor = conta.cancelada
      ? "border-border bg-muted/60 text-muted-foreground"
      : saldo === 0
        ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
        : conta.vencimento < hoje
          ? "border-destructive bg-destructive/5 text-foreground"
          : "border-primary bg-primary/5 text-foreground";
    return <div key={conta.id} title={`${conta.descricao} · ${dinheiro(Number(conta.valor))}${nomeCartao ? ` · Cartão: ${nomeCartao}` : ""}`}>
      <ContaActions conta={conta} contas={fin.contas} livre={livre} solicitado={solicitado}
        categorias={fin.categorias} parcelas={parcelas}
        podeEditarTodas={Boolean(conta.parcelamento_id && parcelas.length === conta.parcelas_total && parcelas.every((parcela) =>
          !parcela.cancelada && !parcela.fechamento_id && Number(parcela.pago) === 0 &&
          !fin.solicitacoes.some((solicitacao) => solicitacao.pagar_id === parcela.id)))}
        calendarLabel={`${conta.descricao} · ${dinheiro(Number(conta.valor))}`}
        calendarCardName={nomeCartao}
        calendarClassName={`h-auto w-full min-w-0 justify-start truncate rounded-md border-l-[3px] px-1.5 py-0.5 text-[11px] leading-4 font-medium shadow-xs transition-all hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring ${cor}`}
      />
    </div>;
  }

  return <>
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm" role="region" aria-label="Calendário mensal de contas a pagar" tabIndex={0}>
      <div className="min-w-[980px]">
        <div className="grid grid-cols-7 border-b bg-muted/40">
          {diasSemana.map((dia) => <div key={dia} className="py-2 text-center text-xs font-semibold tracking-wide text-muted-foreground">{dia}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: totalCelulas }, (_, index) => {
            const numero = index - deslocamento + 1;
            const noMes = numero >= 1 && numero <= diasNoMes;
            const data = new Date(ano, mes - 1, numero);
            const dia = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
            const itens = noMes ? porDia.get(dia) ?? [] : [];
            const total = itens.filter((conta) => !conta.cancelada).reduce((soma, conta) => soma + pendentePagar(conta), 0);
            const atual = dia === hoje;
            const fimSemana = index % 7 >= 5;
            return <div key={dia} className={`min-h-[180px] min-w-0 border-b border-r p-2 last:border-r-0 [&:nth-child(7n)]:border-r-0 ${atual ? "bg-primary/[0.035] ring-1 ring-inset ring-primary/30" : !noMes ? "bg-muted/30" : fimSemana ? "bg-muted/10" : "bg-card"}`}>
              <div className="mb-1 flex items-center justify-between gap-1">
                <time dateTime={dia} aria-current={atual ? "date" : undefined} className={`inline-flex size-6 items-center justify-center rounded-lg text-xs font-semibold ${atual ? "bg-primary text-primary-foreground shadow-sm" : noMes ? "text-foreground" : "text-muted-foreground/40"}`}>
                  {data.getDate()}
                </time>
                {atual ? <span className="text-[10px] font-semibold text-primary">Hoje</span> : itens.length > 0 && <span className="text-[10px] text-muted-foreground">{itens.length} {itens.length === 1 ? "conta" : "contas"}</span>}
              </div>
              {noMes && <>
                <div className="space-y-0.5">
                  {itens.slice(0, CONTAS_VISIVEIS).map(evento)}
                  {itens.length > CONTAS_VISIVEIS && <Popover>
                    <PopoverTrigger render={<button type="button" className="w-full rounded-md px-2 py-1 text-left text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Ver mais ${itens.length - CONTAS_VISIVEIS} contas de ${data.toLocaleDateString("pt-BR")}`} />}>+ {itens.length - CONTAS_VISIVEIS} contas</PopoverTrigger>
                    <PopoverContent className="max-h-96 w-80 space-y-1 overflow-y-auto rounded-xl p-3 shadow-lg" align="start">
                      <p className="mb-2 border-b pb-2 text-xs font-semibold">{data.toLocaleDateString("pt-BR")} · Outras contas</p>
                      {itens.slice(CONTAS_VISIVEIS).map(evento)}
                    </PopoverContent>
                  </Popover>}
                </div>
                {itens.length > 0 && <div className="mt-1 flex flex-wrap items-center justify-between gap-1 border-t border-border/60 pt-1 text-[10px] text-muted-foreground">
                  <span>Pendente</span><span className="font-semibold tabular-nums text-foreground">{dinheiro(total)}</span>
                </div>}
              </>}
            </div>;
          })}
        </div>
      </div>
    </div>
    <p className="mt-2 text-xs text-muted-foreground lg:hidden">Deslize para os lados para ver todos os dias da semana.</p>
    {!contas.length && <p className="pt-3 text-center text-sm text-muted-foreground">Nenhuma conta para os filtros selecionados neste mês.</p>}
  </>;
}

export function LegendaCalendarioContas() {
  return <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground" aria-label="Legenda das situações">
    <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />A vencer</span>
    <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-destructive" />Vencida</span>
    <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" />Paga</span>
  </div>;
}
