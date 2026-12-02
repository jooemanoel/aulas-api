// Progresso das aulas sincronizado entre aparelhos (exige login na conta única).
//
//   POST /progresso   { aulas: { idAula: {...} }, geral: {...} | null }
//     -> { aulas, geral }   (o que o servidor tem, já mesclado com o que chegou)
//
// Mandar { aulas: {}, geral: null } só lê. Ver src/progresso.js.
import express from "express";
import { exigirLogin } from "../autenticacao.js";
import { ErroProgresso, validarProgresso } from "../progresso.js";

export function rotasProgresso({ repo, chavePublica }) {
  const router = express.Router();

  router.use(express.json({ limit: "512kb" }));

  router.post("/", exigirLogin(chavePublica), async (req, res, next) => {
    try {
      let recebido;
      try {
        recebido = validarProgresso(req.body);
      } catch (erro) {
        if (erro instanceof ErroProgresso) return res.status(400).json({ erro: erro.message });
        throw erro;
      }
      const progresso = await repo.sincronizar(req.usuario.id, recebido);
      res.set("Cache-Control", "no-store");
      res.json(progresso);
    } catch (erro) {
      next(erro); // Express 4 não encaminha sozinho os erros de funções async
    }
  });

  return router;
}
