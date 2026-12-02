// Testes do progresso sincronizado (sem Firestore: repositório em memória).
// Rodar: npm test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import { mesclar, trazNovidade, validarProgresso } from "../src/progresso.js";
import { criarRepositorioMemoria } from "../src/repositorios.js";

const AGORA = Date.now();
const ID = "aula_1.1.1_estado_e_legitimidade_roteiro_audio";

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

  const enviar = (corpo, t = token()) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(corpo) });

  test("exige token válido para o app aulas", async () => {
    assert.equal((await enviar({ aulas: {} }, null)).status, 401);
    assert.equal((await enviar({ aulas: {} }, token(["listas", "fatura", "questoes"]))).status, 401);
  });

  test("dois aparelhos: cada um recebe o progresso do outro", async () => {
    let r = await enviar({ aulas: { a: { posicao: 50, atualizadoEm: AGORA - 5000 } }, geral: null });
    assert.equal(r.status, 200);
    r = await enviar({ aulas: { b: { concluida: true, atualizadoEm: AGORA - 4000 }, a: { posicao: 10, atualizadoEm: AGORA - 9000 } }, geral: null });
    const dados = await r.json();
    assert.equal(dados.aulas.a.posicao, 50);
    assert.equal(dados.aulas.b.concluida, true);
  });

  test("só ler não grava", async () => {
    const antes = repo.gravacoes;
    const r = await enviar({ aulas: {}, geral: null });
    assert.equal(Object.keys((await r.json()).aulas).length, 2);
    assert.equal(repo.gravacoes, antes);
  });

  test("corpo inválido responde 400", async () => {
    assert.equal((await enviar({ aulas: { a: { atualizadoEm: "ontem" } } })).status, 400);
  });
});
