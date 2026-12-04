// Progresso das aulas: validação e mescla.
// A função mesclar() é igual no aulas-mobile (src/nucleo/sincronia.js).
//
// Formato:
//   {
//     aulas: { "<concurso>/<idAula>": { posicao, total, concluida, paragrafo, paragrafos, modo, atualizadoEm } },
//     geral: { ultima, concurso, velocidade, atualizadoEm }
//   }
//
// O id da aula leva o concurso: "cgu-2026/1.4.1-p2" (ver o repositório aulas-conteudo).
// Aulas de revisão têm id "<módulo>.r<n>": "cgu-2026/1.r1".
// "geral.concurso" é o concurso escolhido no app, para web e celular abrirem no mesmo.
//
// Ids antigos (apps até a 1.2, só CGU): "aula_1.1.1_estado_e_legitimidade_roteiro_audio".
// Eles são convertidos ao chegar (ids-antigos.json, copiado do aulas-conteudo) e, para
// esses apps, a resposta volta no formato antigo (ver paraFormatoAntigo).
//
// Cada aula (e o bloco "geral") traz a data da última mudança, em ms. Na mescla, fica
// a versão mais recente de cada uma: ouvir a aula 1 no celular e a aula 2 em outro
// aparelho não apaga nada; a mesma aula nos dois fica com a última posição.

import idsAntigos from "./ids-antigos.json" with { type: "json" };

export class ErroProgresso extends Error {}

const MAX_AULAS = 2000;
const MAX_ID = 120;
const CONCURSO_LEGADO = "cgu-2026";
const CONCURSO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_NOVO = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/(?:\d+\.\d+\.\d+(?:-p\d+)?|\d+\.r\d+)$/;

const paraNovo = new Map(Object.entries(idsAntigos).map(([antigo, id]) => [antigo, `${CONCURSO_LEGADO}/${id}`]));
const paraAntigo = new Map([...paraNovo].map(([antigo, novo]) => [novo, antigo]));

/** Id no formato novo ("cgu-2026/1.1.1"), convertendo o antigo; null se não for reconhecido. */
export function idNovo(id) {
  if (typeof id !== "string" || id.length > MAX_ID) return null;
  if (ID_NOVO.test(id)) return id;
  return paraNovo.get(id) ?? null;
}
// Datas até um dia no futuro são aceitas (relógios de aparelhos adiantados).
const FOLGA_FUTURO = 24 * 60 * 60_000;

const objeto = (v) => v && typeof v === "object" && !Array.isArray(v);
const numero = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

const maisNova = (a, b) => (!a ? b : !b ? a : (b.atualizadoEm ?? 0) > (a.atualizadoEm ?? 0) ? b : a);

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
    // Aula que não existe mais no catálogo: fica sem "ultima", o resto do bloco vale.
    const ultima = idNovo(g.ultima);
    if (ultima) limpo.ultima = ultima;
  }
  if (g.concurso != null) {
    if (typeof g.concurso !== "string" || !CONCURSO.test(g.concurso) || g.concurso.length > 60) throw new ErroProgresso("geral: concurso inválido");
    limpo.concurso = g.concurso;
  } else if (limpo.ultima) {
    // Apps antigos não mandam o concurso: vale o da última aula.
    limpo.concurso = ID_NOVO.exec(limpo.ultima)[1];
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
    const aula = validarAula(id, aulas[id]);
    // Id antigo que não está na tabela (aula que deixou de existir): descartado.
    const novo = idNovo(id);
    if (novo) limpas[novo] = maisNova(limpas[novo], aula);
  }
  return { aulas: limpas, geral: validarGeral(corpo.geral) };
}

/** Converte para o formato novo um progresso já gravado (documentos de antes da mudança). */
export function normalizar(progresso) {
  const aulas = {};
  for (const [id, p] of Object.entries(progresso?.aulas ?? {})) {
    const novo = idNovo(id);
    if (novo) aulas[novo] = maisNova(aulas[novo], p);
  }
  let geral = progresso?.geral ?? null;
  if (geral?.ultima && !ID_NOVO.test(geral.ultima)) {
    const { ultima, ...resto } = geral;
    const nova = idNovo(ultima);
    geral = nova ? { ...resto, ultima: nova, concurso: resto.concurso ?? ID_NOVO.exec(nova)[1] } : resto;
  }
  return { aulas, geral };
}

/** Resposta para os apps até a 1.2: só as aulas da CGU, com os ids antigos. */
export function paraFormatoAntigo(progresso) {
  const aulas = {};
  for (const [id, p] of Object.entries(progresso.aulas)) {
    const antigo = paraAntigo.get(id);
    if (antigo) aulas[antigo] = p;
  }
  let geral = null;
  if (progresso.geral) {
    const { ultima, concurso: _concurso, ...resto } = progresso.geral;
    geral = paraAntigo.has(ultima) ? { ...resto, ultima: paraAntigo.get(ultima) } : resto;
  }
  return { aulas, geral };
}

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
