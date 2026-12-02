// Servidor local (npm start / npm run dev). Na Vercel, o ponto de entrada é api/index.js.
//   npm run dev:memoria -> o progresso fica em memória, sem Firestore. Precisa de CONTAS_CHAVE_PUBLICA.
import { criarApp } from "./app.js";
import { criarRepositorioMemoria } from "./repositorios.js";

const memoria = process.argv.includes("--memoria");
const app = await criarApp(memoria ? { repo: criarRepositorioMemoria() } : {});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}${memoria ? " (progresso em memória)" : ""}`);
});
