// Progresso das aulas sincronizado entre aparelhos (exige login na conta única).
//
//   POST /progresso?v=2   { aulas: { "<concurso>/<idAula>": {...} }, geral: {...} | null }
//     -> { aulas, geral }   (o que o servidor tem, já mesclado com o que chegou)
//
// Sem ?v=2 (apps até a 1.2), a resposta volta com os ids antigos e só as aulas da CGU.
//
// Mandar { aulas: {}, geral: null } só lê. Ver src/progresso.js.
import express from "express";
import { exigirLogin } from "../autenticacao.js";
import { ErroProgresso, paraFormatoAntigo, validarProgresso } from "../progresso.js";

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
      res.json(req.query.v === "2" ? progresso : paraFormatoAntigo(progresso));
    } catch (erro) {
      next(erro); // Express 4 não encaminha sozinho os erros de funções async
    }
  });

  return router;
}
