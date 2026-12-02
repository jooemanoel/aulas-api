import express from "express";
import cors from "cors";
import { lerChavePublica } from "./autenticacao.js";
import { rotasProgresso } from "./routes/progresso.js";

/**
 * Monta o app. `repo` permite trocar o Firestore pela memória (testes e npm run dev:memoria).
 * O Firestore só é carregado quando usado, para os testes rodarem sem credenciais.
 */
export async function criarApp({ repo } = {}) {
  if (!repo) {
    const { db } = await import("./firebase.js");
    const { criarRepositorioFirestore } = await import("./repositorios.js");
    repo = criarRepositorioFirestore(db);
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(cors());

  app.get("/", (req, res) => {
    res.json({ status: "ok", mensagem: "API Aulas no ar" });
  });

  app.use("/progresso", rotasProgresso({ repo, chavePublica: lerChavePublica() }));

  app.use((req, res) => {
    res.status(404).json({ erro: "Rota não encontrada" });
  });

  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "JSON inválido" });
    if (err.type === "entity.too.large") return res.status(413).json({ erro: "Requisição grande demais" });
    console.error(err);
    // Detalhes de erros internos ficam no log, não na resposta.
    res.status(500).json({ erro: "Erro interno" });
  });

  return app;
}
