// Progresso das aulas: validação e mescla.
// A função mesclar() é igual no aulas-mobile (src/nucleo/sincronia.js).
//
// Formato:
//   {
//     aulas: { "<idAula>": { posicao, total, concluida, paragrafo, paragrafos, modo, atualizadoEm } },
//     geral: { ultima, velocidade, atualizadoEm }
//   }
//
// Cada aula (e o bloco "geral") traz a data da última mudança, em ms. Na mescla, fica
// a versão mais recente de cada uma: ouvir a aula 1 no celular e a aula 2 em outro
// aparelho não apaga nada; a mesma aula nos dois fica com a última posição.

export class ErroProgresso extends Error {}

const MAX_AULAS = 2000;
const MAX_ID = 120;
// Datas até um dia no futuro são aceitas (relógios de aparelhos adiantados).
const FOLGA_FUTURO = 24 * 60 * 60_000;

const objeto = (v) => v && typeof v === "object" && !Array.isArray(v);
const numero = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

function validarData(v, onde) {
  if (!numero(v, 1, Date.now() + FOLGA_FUTURO)) throw new ErroProgresso(`${onde}: atualizadoEm inválido`);
  return Math.round(v);
}

function validarAula(id, a) {
  const onde = `aula "${id.slice(0, 40)}"`;
  if (!objeto(a)) throw new ErroProgresso(`${onde}: formato inválido`);
  const limpa = { atualizadoEm: validarData(a.atualizadoEm, onde) };
  for (const campo of ["posicao", "total", "paragrafo", "paragrafos"]) {
    if (a[campo] == null) continue;
    if (!numero(a[campo], 0, 1e7)) throw new ErroProgresso(`${onde}: ${campo} inválido`);
    limpa[campo] = a[campo];
  }
  if (a.concluida != null) {
    if (typeof a.concluida !== "boolean") throw new ErroProgresso(`${onde}: concluida inválido`);
    limpa.concluida = a.concluida;
  }
  if (a.modo != null) {
    if (a.modo !== "audio" && a.modo !== "voz") throw new ErroProgresso(`${onde}: modo inválido`);
    limpa.modo = a.modo;
  }
  return limpa;
}

function validarGeral(g) {
  if (g == null) return null;
  if (!objeto(g)) throw new ErroProgresso("geral: formato inválido");
  const limpo = { atualizadoEm: validarData(g.atualizadoEm, "geral") };
  if (g.ultima != null) {
    if (typeof g.ultima !== "string" || !g.ultima || g.ultima.length > MAX_ID) throw new ErroProgresso("geral: ultima inválida");
    limpo.ultima = g.ultima;
  }
  if (g.velocidade != null) {
    if (!numero(g.velocidade, 0.25, 4)) throw new ErroProgresso("geral: velocidade inválida");
    limpo.velocidade = g.velocidade;
  }
  return limpo;
}

/** Confere o corpo de POST /progresso e devolve só os campos conhecidos. */
export function validarProgresso(corpo) {
  if (!objeto(corpo)) throw new ErroProgresso("Corpo inválido");
  const aulas = corpo.aulas ?? {};
  if (!objeto(aulas)) throw new ErroProgresso("aulas: formato inválido");
  const ids = Object.keys(aulas);
  if (ids.length > MAX_AULAS) throw new ErroProgresso("Aulas demais");
  const limpas = {};
  for (const id of ids) {
    if (!id || id.length > MAX_ID || id === "__proto__") throw new ErroProgresso("Id de aula inválido");
    limpas[id] = validarAula(id, aulas[id]);
  }
  return { aulas: limpas, geral: validarGeral(corpo.geral) };
}

const maisNova = (a, b) => (!a ? b : !b ? a : (b.atualizadoEm ?? 0) > (a.atualizadoEm ?? 0) ? b : a);

/** Junta dois progressos ficando, em cada aula e no "geral", com o mais recente. */
export function mesclar(a, b) {
  const aulas = { ...(a?.aulas ?? {}) };
  for (const [id, p] of Object.entries(b?.aulas ?? {})) aulas[id] = maisNova(aulas[id], p);
  return { aulas, geral: maisNova(a?.geral ?? null, b?.geral ?? null) };
}

/** true se b traz alguma coisa mais nova que a (então vale gravar). */
export function trazNovidade(a, b) {
  if (b?.geral && (b.geral.atualizadoEm ?? 0) > (a?.geral?.atualizadoEm ?? 0)) return true;
  return Object.entries(b?.aulas ?? {}).some(([id, p]) => (p.atualizadoEm ?? 0) > (a?.aulas?.[id]?.atualizadoEm ?? 0));
}
