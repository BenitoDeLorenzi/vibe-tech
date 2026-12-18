import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getGestaoContext, getProdutos } from "@/lib/gestao-data";
import { codigoProduto, dinheiro } from "@/lib/gestao-types";

export const runtime = "nodejs";

const azul = rgb(0.06, 0.17, 0.22);
const cinza = rgb(0.40, 0.45, 0.48);
const linha = rgb(0.86, 0.89, 0.90);

export async function GET(request: Request) {
  const [{ unidade, empresa }, produtos] = await Promise.all([
    getGestaoContext(),
    getProdutos(),
  ]);
  if (!unidade || !empresa) {
    return new Response("Estabelecimento não encontrado.", { status: 404 });
  }
  const parametros = new URL(request.url).searchParams;
  const categorias = parametros.getAll("categoria");
  if (categorias.some((id) => !produtos.some((produto) => produto.categoria_id === id))) {
    return new Response("Categoria não encontrada.", { status: 400 });
  }
  const incluirCusto = parametros.get("custo") !== "0";
  const selecionados = categorias.length
    ? produtos.filter((produto) => categorias.includes(produto.categoria_id))
    : produtos;
  const identificacao = `${empresa.nome}  ·  ${unidade.nome}`;
  const ordenados = [...selecionados].sort((a, b) =>
    a.categoria.localeCompare(b.categoria, "pt-BR", { sensitivity: "base" }) ||
    a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }) ||
    a.codigo - b.codigo,
  );

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const largura = 841.89;
  const altura = 595.28;
  const margem = 38;
  const colunas = incluirCusto ? [38, 110, 318, 442, 512, 584, 661, 723] : [38, 110, 355, 505, 615, 723];
  const cabecalhos = incluirCusto
    ? ["Código", "Produto", "Fornecedor", "Estoque", "C. médio", "Preço", "Margem", "Situação"]
    : ["Código", "Produto", "Fornecedor", "Estoque", "Preço", "Situação"];
  const limites = incluirCusto ? [68, 198, 112, 62, 64, 68, 54, 75] : [68, 235, 140, 100, 98, 75];
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(new Date());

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
    pagina.drawText("Catálogo de produtos", { x: margem, y: altura - 73, size: 21, font: bold, color: azul });
    pagina.drawText(ajustar(identificacao, largura - margem * 2, 10), {
      x: margem, y: altura - 92, size: 10, font: regular, color: cinza,
    });
    pagina.drawText(`Gerado em ${data}  ·  ${selecionados.length} produto(s)`, {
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
  for (const [indice, produto] of ordenados.entries()) {
    const novaCategoria = produto.categoria !== categoriaAnterior;
    if (y < (novaCategoria ? 91 : 58)) {
      pagina = novaPagina();
      y = altura - 164;
      categoriaAnterior = null;
    }
    if (produto.categoria !== categoriaAnterior) {
      pagina.drawRectangle({ x: margem, y: y - 7, width: largura - margem * 2, height: 25, color: rgb(0.89, 0.93, 0.94) });
      pagina.drawText(ajustar(produto.categoria, largura - margem * 2 - 18, 9, bold), {
        x: margem + 8, y: y + 1, size: 9, font: bold, color: azul,
      });
      y -= 29;
      categoriaAnterior = produto.categoria;
    }
    if (indice % 2 === 0) {
      pagina.drawRectangle({ x: margem, y: y - 8, width: largura - margem * 2, height: 26, color: rgb(0.96, 0.97, 0.97) });
    }
    const custo = Number(produto.custo);
    const preco = Number(produto.preco);
    const margemPercentual = custo > 0 && preco > 0
      ? `${(((preco - custo) / preco) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`
      : "-";
    const valores = [
      codigoProduto(produto.codigo),
      produto.nome,
      produto.fornecedor || "-",
      produto.controlar_estoque ? "Controlado" : "Não controla",
      ...(incluirCusto ? [dinheiro(custo)] : []),
      produto.preco == null ? "-" : dinheiro(preco),
      ...(incluirCusto ? [margemPercentual] : []),
      produto.ativo ? "Ativo" : "Inativo",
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
    item.drawText("Vibe Gestão · Catálogo de produtos", { x: margem, y: 25, size: 8, font: regular, color: cinza });
    item.drawText(`${indice + 1} / ${paginas.length}`, { x: largura - margem - 28, y: 25, size: 8, font: regular, color: cinza });
  });
  const bytes = await pdf.save();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="produtos-vibe-gestao.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
