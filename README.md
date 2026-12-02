# aulas-api

API do app **Aulas** ([aulas-mobile](https://github.com/jooemanoel/aulas-mobile)), em https://aulas-api.vercel.app: guarda o progresso de cada aula para continuar de onde parou
em outro aparelho. Express + Firestore (firebase-admin), publicada na Vercel.

O login é o da conta única ([contas-api](https://github.com/jooemanoel/contas-api)): esta API só confere,
com a chave pública, se o token foi assinado pela contas-api e se tem `aulas` no `aud`.
Sem login o app funciona do mesmo jeito, só que o progresso fica no aparelho.

## Rota

| Método | Rota | O quê |
| --- | --- | --- |
| POST | `/progresso?v=2` | `{ aulas: { "<concurso>/<idAula>": {...} }, geral }` → `{ aulas, geral }`, já mesclado |

O id da aula leva o concurso (`cgu-2026/1.4.1-p2`), como no catálogo do [aulas-conteudo](https://github.com/jooemanoel/aulas-conteudo).
O conteúdo das aulas (concursos, catálogos, roteiros, resumos e áudios) não passa por esta API: os apps leem direto do aulas-conteudo.

Cada aula (e o bloco `geral`, com a última aula, o concurso escolhido e a velocidade) traz `atualizadoEm` em ms.
O servidor fica, em cada aula, com a versão mais recente, e devolve tudo o que tem.
Mandar `{ aulas: {}, geral: null }` só lê. A gravação só acontece se chegou algo mais novo.

Firestore: um documento por usuário em `aulas_usuarios/{NOME}`.

### Compatibilidade com os apps até a 1.2

Eles usavam ids sem concurso (`aula_1.1.1_estado_e_legitimidade_roteiro_audio`) e chamam `/progresso` sem `?v=2`.
A API converte esses ids ao receber (`src/ids-antigos.json`, cópia do aulas-conteudo) e devolve a resposta no formato antigo, só com as aulas da CGU.
Documentos gravados antes da mudança são convertidos na leitura e saem no formato novo na próxima gravação.
Quando ninguém mais usar a 1.2, dá para remover a conversão.

## Rodar

```sh
npm install
cp .env.example .env  # e preencha
npm run dev           # http://localhost:3002, Firestore real
npm run dev:memoria   # progresso em memória
npm test
```
