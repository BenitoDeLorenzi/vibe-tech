import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getGestaoContext, getProdutos } from "@/lib/gestao-data";
import { alertaEstoque } from "@/lib/gestao-estoque-alertas";
import { codigoProduto, dinheiro, quantidade } from "@/lib/gestao-types";

export const runtime = "nodejs";

const azul = rgb(0.06, 0.17, 0.22);
const cinza = rgb(0.40, 0.45, 0.48);
const linha = rgb(0.86, 0.89, 0.90);

export async function GET(request: Request) {
  const [{ unidade, empresa }, todos] = await Promise.all([getGestaoContext(), getProdutos()]);
  if (!unidade || !empresa) {
    return new Response("Estabelecimento não encontrado.", { status: 404 });
  }

  const identificacao = `${empresa.nome}  ·  ${unidade.nome}`;
  const categorias = new URL(request.url).searchParams.getAll("categoria");
  const incluirCusto = new URL(request.url).searchParams.get("custo") !== "0";
  const disponiveis = todos.filter((produto) => produto.controlar_estoque);
  if (categorias.some((id) => !disponiveis.some((produto) => produto.categoria_id === id))) {
    return new Response("Categoria não encontrada.", { status: 400 });
  }
  const produtos = categorias.length
    ? disponiveis.filter((produto) => categorias.includes(produto.categoria_id))
    : disponiveis;
  const ordenados = [...produtos].sort((a, b) =>
    a.categoria.localeCompare(b.categoria, "pt-BR", { sensitivity: "base" }) ||
    a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }) ||
    a.codigo - b.codigo,
  );
  const valorTotal = produtos.reduce((soma, produto) =>
    soma + Math.max(0, Number(produto.saldo)) * Number(produto.custo), 0);
  const data = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
  }).format(new Date());

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const largura = 841.89;
  const altura = 595.28;
  const margem = 38;
  const colunas = incluirCusto ? [38, 112, 344, 449, 548, 636, 733] : [38, 112, 405, 535, 665];
  const cabecalhos = incluirCusto
    ? ["Código", "Produto", "Saldo atual", "Mínimo", "C. médio", "Valor est.", "Situação"]
    : ["Código", "Produto", "Saldo atual", "Mínimo", "Situação"];
  const limites = incluirCusto ? [67, 225, 98, 92, 80, 90, 70] : [67, 285, 122, 122, 128];

  function ajustar(texto: string, limite: number, tamanho: number, fonte = regular) {
    if (fonte.widthOfTextAtSize(texto, tamanho) <= limite) return texto;
    let restante = texto;
    while (restante.length && fonte.widthOfTextAtSize(`${restante}...`, tamanho) > limite) {
      restante = restante.slice(0, -1);
    }
    return `${restante}...`;
  }

  function novaPagina() {
    const pagina = pdf.addPage([largura, altura]);
    pagina.drawText("VIBE TECH  /  VIBE GESTÃO", { x: margem, y: altura - 42, size: 10, font: bold, color: azul });
    pagina.drawText("Posição de estoque", { x: margem, y: altura - 73, size: 21, font: bold, color: azul });
    pagina.drawText(ajustar(identificacao, largura - margem * 2, 10), {
      x: margem, y: altura - 92, size: 10, font: regular, color: cinza,
    });
    pagina.drawText(`Gerado em ${data}  ·  ${produtos.length} produto(s)  ·  ${produtos.filter((p) => Number(p.saldo) > 0).length} com estoque${incluirCusto ? `  ·  Valor estimado ${dinheiro(valorTotal)}` : ""}`, {
      x: margem, y: altura - 109, size: 9, font: regular, color: cinza,
    });
    pagina.drawRectangle({ x: margem, y: altura - 145, width: largura - margem * 2, height: 24, color: azul });
    cabecalhos.forEach((titulo, indice) => {
      pagina.drawText(titulo, { x: colunas[indice] + 6, y: altura - 137, size: 8.5, font: bold, color: rgb(1, 1, 1) });
    });
    return pagina;
  }

  let pagina = novaPagina();
  let y = altura - 164;
  let categoriaAnterior: string | null = null;
  if (!ordenados.length) {
    pagina.drawText("Nenhum produto com controle de estoque cadastrado.", {
      x: margem + 8, y: y - 8, size: 10, font: regular, color: cinza,
    });
  }
  for (const [indice, produto] of ordenados.entries()) {
    const categoria = produto.categoria || "Sem categoria";
    const novaCategoria = categoria !== categoriaAnterior;
    if (y < (novaCategoria ? 91 : 58)) {
      pagina = novaPagina();
      y = altura - 164;
      categoriaAnterior = null;
    }
    if (categoria !== categoriaAnterior) {
      pagina.drawRectangle({ x: margem, y: y - 7, width: largura - margem * 2, height: 25, color: rgb(0.89, 0.93, 0.94) });
      pagina.drawText(ajustar(categoria, largura - margem * 2 - 18, 9, bold), {
        x: margem + 8, y: y + 1, size: 9, font: bold, color: azul,
      });
      y -= 29;
      categoriaAnterior = categoria;
    }
    if (indice % 2 === 0) {
      pagina.drawRectangle({ x: margem, y: y - 8, width: largura - margem * 2, height: 26, color: rgb(0.96, 0.97, 0.97) });
    }
    const saldo = Number(produto.saldo);
    const custo = Number(produto.custo);
    const valores = [
      codigoProduto(produto.codigo),
      produto.nome,
      `${quantidade(saldo)} ${produto.unidade}`,
      `${quantidade(Number(produto.minimo))} ${produto.unidade}`,
      ...(incluirCusto ? [dinheiro(custo), dinheiro(Math.max(0, saldo) * custo)] : []),
      alertaEstoque(produto).label,
    ];
    valores.forEach((valor, coluna) => {
      pagina.drawText(ajustar(valor, limites[coluna], 8), {
        x: colunas[coluna] + 6, y, size: 8, font: regular, color: azul,
      });
    });
    pagina.drawLine({ start: { x: margem, y: y - 8 }, end: { x: largura - margem, y: y - 8 }, thickness: 0.4, color: linha });
    y -= 26;
  }

  const paginas = pdf.getPages();
  paginas.forEach((item, indice) => {
    item.drawLine({ start: { x: margem, y: 40 }, end: { x: largura - margem, y: 40 }, thickness: 0.7, color: linha });
    item.drawText("Vibe Gestão · Posição de estoque", { x: margem, y: 25, size: 8, font: regular, color: cinza });
    item.drawText(`${indice + 1} / ${paginas.length}`, { x: largura - margem - 28, y: 25, size: 8, font: regular, color: cinza });
  });
  const bytes = await pdf.save();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="estoque-vibe-gestao.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
