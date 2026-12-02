// Onde fica o progresso sincronizado.
//
// Firestore:
//   aulas_usuarios/{NOME}  { aulas: { "<idAula>": {...} }, geral: {...}, atualizadoEm }
//
// {NOME} é o id da conta única (contas-api), o mesmo dos outros apps.
// Um documento por usuário: cada sincronização custa 1 leitura e, se houver novidade, 1 gravação.
// Os ids das aulas têm pontos e barra ("cgu-2026/1.1.1"): o mapa é sempre gravado inteiro com set(),
// porque em update() o ponto seria lido como caminho de campo.
import { mesclar, normalizar, trazNovidade } from "./progresso.js";

const vazio = () => ({ aulas: {}, geral: null });
// Documentos gravados antes dos ids com concurso são convertidos na leitura; a próxima
// gravação já sai no formato novo.
const doDocumento = (dados) => (dados ? normalizar(dados) : vazio());

export function criarRepositorioFirestore(db) {
  const ref = (usuarioId) => db.collection("aulas_usuarios").doc(usuarioId);

  return {
    async sincronizar(usuarioId, recebido) {
      const documento = ref(usuarioId);
      // Transação: dois aparelhos sincronizando juntos não apagam a mudança um do outro.
      return db.runTransaction(async (t) => {
        const snap = await t.get(documento);
        const atual = doDocumento(snap.exists ? snap.data() : null);
        if (!trazNovidade(atual, recebido)) return atual;
        const novo = mesclar(atual, recebido);
        t.set(documento, { ...novo, atualizadoEm: new Date() });
        return novo;
      });
    },
  };
}

/** Mesma interface, em memória: para os testes e o npm run dev:memoria. */
export function criarRepositorioMemoria() {
  const docs = new Map();
  let gravacoes = 0;
  return {
    get gravacoes() {
      return gravacoes;
    },
    /** Para os testes: grava um documento como se viesse do Firestore. */
    gravarDireto(usuarioId, dados) {
      docs.set(usuarioId, structuredClone(dados));
    },
    async sincronizar(usuarioId, recebido) {
      const atual = docs.has(usuarioId) ? normalizar(docs.get(usuarioId)) : vazio();
      if (!trazNovidade(atual, recebido)) return structuredClone(atual);
      const novo = mesclar(atual, recebido);
      docs.set(usuarioId, structuredClone(novo));
      gravacoes++;
      return structuredClone(novo);
    },
  };
}
