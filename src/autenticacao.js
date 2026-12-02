// Login pela conta única (contas-api).
//
// Esta API não emite tokens nem guarda senhas: só confere, com a chave PÚBLICA da
// contas-api, se o token foi assinado por ela e se vale para o app "aulas".
// Com a chave pública ninguém consegue criar um token, então ela não é segredo.
import jwt from "jsonwebtoken";

const EMISSOR = "contas-api";
const APP = "aulas";

/** Na Vercel e no .env as quebras de linha da chave chegam como "\n" literal. */
export function lerChavePublica(valor = process.env.CONTAS_CHAVE_PUBLICA) {
  return valor ? valor.replace(/\\n/g, "\n").trim() : null;
}

/** Middleware: exige "Authorization: Bearer <token>" e coloca a conta em req.usuario. */
export function exigirLogin(chavePublica) {
  return (req, res, next) => {
    // Sem a chave configurada, ninguém entra: falha fechada.
    if (!chavePublica) {
      return res.status(503).json({ erro: "Login desativado: CONTAS_CHAVE_PUBLICA não configurada no servidor" });
    }
    const [tipo, token] = (req.get("authorization") ?? "").split(" ");
    if (tipo !== "Bearer" || !token) return res.status(401).json({ erro: "Faça login para continuar" });
    try {
      // O algoritmo é fixado: impede "alg: none" e tokens HS256 assinados com a chave pública.
      const dados = jwt.verify(token, chavePublica, { algorithms: ["ES256"], issuer: EMISSOR, audience: APP });
      req.usuario = { id: dados.sub, nome: dados.nome };
      next();
    } catch {
      res.status(401).json({ erro: "Sessão expirada. Faça login novamente" });
    }
  };
}
