// Testes do progresso sincronizado (sem Firestore: repositório em memória).
// Rodar: npm test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import { idNovo, mesclar, normalizar, paraFormatoAntigo, trazNovidade, validarProgresso } from "../src/progresso.js";
import { criarRepositorioMemoria } from "../src/repositorios.js";

const AGORA = Date.now();
const ID = "cgu-2026/1.1.1";
const ANTIGO = "aula_1.1.1_estado_e_legitimidade_roteiro_audio";
const ANTIGO_P2 = "aula_1.4.1_organizacao_administrativa_parte2_roteiro_audio";
const A = "cgu-2026/1.2.1";
const B = "ms-pss-2026-analista/2.1.1";

describe("mesclar", () => {
  test("fica com a versão mais recente de cada aula", () => {
    const celular = { aulas: { a: { posicao: 100, atualizadoEm: 200 }, b: { posicao: 5, atualizadoEm: 100 } }, geral: { velocidade: 1.5, atualizadoEm: 50 } };
    const outro = { aulas: { a: { posicao: 30, atualizadoEm: 150 }, c: { concluida: true, atualizadoEm: 300 } }, geral: { velocidade: 2, atualizadoEm: 60 } };
    const r = mesclar(celular, outro);
    assert.deepEqual(r.aulas.a.posicao, 100);
    assert.deepEqual(Object.keys(r.aulas).sort(), ["a", "b", "c"]);
    assert.equal(r.geral.velocidade, 2);
  });

  test("trazNovidade só quando algo é mais novo", () => {
    const base = { aulas: { a: { atualizadoEm: 200 } }, geral: { atualizadoEm: 10 } };
    assert.equal(trazNovidade(base, { aulas: { a: { atualizadoEm: 200 } }, geral: null }), false);
    assert.equal(trazNovidade(base, { aulas: { a: { atualizadoEm: 201 } }, geral: null }), true);
    assert.equal(trazNovidade(base, { aulas: {}, geral: { atualizadoEm: 11 } }), true);
  });
});

describe("validarProgresso", () => {
  test("aceita o formato do app e descarta campos desconhecidos", () => {
    const r = validarProgresso({ aulas: { [ID]: { posicao: 12.5, total: 900, modo: "audio", atualizadoEm: AGORA, extra: 1 } }, geral: { ultima: ID, velocidade: 1.25, atualizadoEm: AGORA } });
    assert.deepEqual(r.aulas[ID], { posicao: 12.5, total: 900, modo: "audio", atualizadoEm: AGORA });
    assert.equal(r.geral.velocidade, 1.25);
  });

  test("converte ids antigos e descarta os desconhecidos", () => {
    const r = validarProgresso({
      aulas: { [ANTIGO]: { posicao: 1, atualizadoEm: AGORA - 10 }, [ID]: { posicao: 2, atualizadoEm: AGORA }, aula_9_x: { atualizadoEm: AGORA } },
      geral: { ultima: ANTIGO_P2, atualizadoEm: AGORA },
    });
    assert.deepEqual(Object.keys(r.aulas), [ID]);
    assert.equal(r.aulas[ID].posicao, 2, "fica a mais recente entre o id antigo e o novo");
    assert.equal(r.geral.ultima, "cgu-2026/1.4.1-p2");
    assert.equal(r.geral.concurso, "cgu-2026", "concurso vem da última aula quando não é enviado");
  });

  test("guarda o concurso escolhido", () => {
    const r = validarProgresso({ aulas: {}, geral: { concurso: "ms-pss-2026-analista", atualizadoEm: AGORA } });
    assert.equal(r.geral.concurso, "ms-pss-2026-analista");
    assert.throws(() => validarProgresso({ aulas: {}, geral: { concurso: "CGU 2026", atualizadoEm: AGORA } }));
  });

  test("recusa formatos inválidos", () => {
    const ruins = [
      null,
      { aulas: [] },
      { aulas: { [ID]: { posicao: 1 } } },
      { aulas: { [ID]: { posicao: -1, atualizadoEm: AGORA } } },
      { aulas: { [ID]: { modo: "video", atualizadoEm: AGORA } } },
      { aulas: { [ID]: { atualizadoEm: AGORA + 3 * 24 * 60 * 60_000 } } },
      { aulas: { ["x".repeat(200)]: { atualizadoEm: AGORA } } },
      { aulas: {}, geral: { velocidade: 9, atualizadoEm: AGORA } },
    ];
    for (const r of ruins) assert.throws(() => validarProgresso(r), undefined, JSON.stringify(r)?.slice(0, 80));
  });
});

describe("POST /progresso", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const token = (aud = ["listas", "fatura", "questoes", "aulas"], sub = "MARIA") =>
    jwt.sign({ nome: sub }, privateKey, { algorithm: "ES256", issuer: "contas-api", audience: aud, subject: sub, expiresIn: "1h" });
  let servidor, url, repo;

  before(async () => {
    process.env.CONTAS_CHAVE_PUBLICA = publicKey.export({ type: "spki", format: "pem" }).replace(/\n/g, "\\n");
    const { criarApp } = await import("../src/app.js");
    repo = criarRepositorioMemoria();
    const app = await criarApp({ repo });
    await new Promise((ok) => (servidor = app.listen(0, ok)));
    url = `http://localhost:${servidor.address().port}/progresso`;
  });
  after(() => servidor.close());

  const enviar = (corpo, t = token(), v = "?v=2") =>
    fetch(url + v, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(corpo) });

  test("exige token válido para o app aulas", async () => {
    assert.equal((await enviar({ aulas: {} }, null)).status, 401);
    assert.equal((await enviar({ aulas: {} }, token(["listas", "fatura", "questoes"]))).status, 401);
  });

  test("dois aparelhos: cada um recebe o progresso do outro", async () => {
    let r = await enviar({ aulas: { [A]: { posicao: 50, atualizadoEm: AGORA - 5000 } }, geral: null });
    assert.equal(r.status, 200);
    r = await enviar({ aulas: { [B]: { concluida: true, atualizadoEm: AGORA - 4000 }, [A]: { posicao: 10, atualizadoEm: AGORA - 9000 } }, geral: null });
    const dados = await r.json();
    assert.equal(dados.aulas[A].posicao, 50);
    assert.equal(dados.aulas[B].concluida, true);
  });

  test("só ler não grava", async () => {
    const antes = repo.gravacoes;
    const r = await enviar({ aulas: {}, geral: null });
    assert.equal(Object.keys((await r.json()).aulas).length, 2);
    assert.equal(repo.gravacoes, antes);
  });

  test("corpo inválido responde 400", async () => {
    assert.equal((await enviar({ aulas: { [A]: { atualizadoEm: "ontem" } } })).status, 400);
  });

  test("app antigo (sem ?v=2) envia e recebe ids antigos, só da CGU", async () => {
    const r = await enviar({ aulas: { [ANTIGO]: { posicao: 7, atualizadoEm: AGORA - 3000 } }, geral: { ultima: ANTIGO, velocidade: 1.5, atualizadoEm: AGORA - 3000 } }, token(), "");
    const dados = await r.json();
    assert.equal(dados.aulas[ANTIGO].posicao, 7);
    assert.ok(!(B in dados.aulas) && !(A in dados.aulas), "sem ids novos");
    assert.ok(Object.keys(dados.aulas).every((id) => id.startsWith("aula_")));
    assert.deepEqual(dados.geral, { ultima: ANTIGO, velocidade: 1.5, atualizadoEm: AGORA - 3000 });
    // e o app novo vê a mesma aula com o id novo
    const novo = await (await enviar({ aulas: {}, geral: null })).json();
    assert.equal(novo.aulas[ID].posicao, 7);
    assert.equal(novo.geral.concurso, "cgu-2026");
  });

  test("documento antigo no banco é lido no formato novo", async () => {
    repo.gravarDireto("JOAO", { aulas: { [ANTIGO_P2]: { posicao: 3, atualizadoEm: 10 } }, geral: { ultima: ANTIGO_P2, atualizadoEm: 10 } });
    const dados = await (await enviar({ aulas: {}, geral: null }, token(undefined, "JOAO"))).json();
    assert.deepEqual(dados, { aulas: { "cgu-2026/1.4.1-p2": { posicao: 3, atualizadoEm: 10 } }, geral: { ultima: "cgu-2026/1.4.1-p2", concurso: "cgu-2026", atualizadoEm: 10 } });
  });
});

describe("conversão de ids", () => {
  test("idNovo aceita o formato novo, converte o antigo e recusa o resto", () => {
    assert.equal(idNovo(ID), ID);
    assert.equal(idNovo(ANTIGO), ID);
    assert.equal(idNovo("aula_3.1.1_problemas_e_requisitos"), "cgu-2026/3.1.1");
    assert.equal(idNovo("cgu-2026/1.r1"), "cgu-2026/1.r1", "aula de revisão");
    assert.equal(idNovo("cgu-2026/1.r"), null);
    assert.equal(idNovo("cgu-2026/1.1"), null);
    assert.equal(idNovo("CGU/1.1.1"), null);
    assert.equal(idNovo(null), null);
  });

  test("normalizar e paraFormatoAntigo fazem o caminho de ida e volta", () => {
    const antigo = { aulas: { [ANTIGO]: { posicao: 1, atualizadoEm: 5 } }, geral: { ultima: ANTIGO, velocidade: 2, atualizadoEm: 5 } };
    const novo = normalizar(antigo);
    assert.deepEqual(novo.geral, { ultima: ID, velocidade: 2, concurso: "cgu-2026", atualizadoEm: 5 });
    assert.deepEqual(paraFormatoAntigo({ ...novo, aulas: { ...novo.aulas, [B]: { atualizadoEm: 1 } } }), antigo);
  });
});
