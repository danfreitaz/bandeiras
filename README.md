# Bandeiras — Arena Global
Quiz de identificação de 195 países, 1–6 operadores, salas anônimas, 10–50 rodadas, pontuação individual por acerto conforme quantidade de acertadores: 50, 30, 20, 15, 10 ou 5 pontos (de 1 a 6). Respostas erradas valem zero.
## Execução
Node 22+, npm ci, npm run build, npx vercel dev. Configure DATABASE_URL (Neon/PostgreSQL), execute migrations/001.sql. Vercel: framework Other, build npm run build, output public.
O pacote original de 254 bandeiras Flagpedia é versionado em assets/flags.zip e extraído localmente na compilação, sem consultas a CDNs durante o jogo. Veja public/flags/SOURCES.md. Mapa decorativo derivado de https://github.com/datasets/geo-countries (Natural Earth).
## Arquitetura
Frontend HTML/CSS/JS leve; API Node.js serverless; estado de sala JSONB bloqueado por SELECT FOR UPDATE. Pontuação e relógio no servidor; sessão anônima com token aleatório e hash; polling adaptativo. As salas expiram logicamente após 24h. Não há sistema de contas.
## Testes
npm test: geração, catálogo, divisão 0–6, capacidade, voto imutável, sigilo, avanço mínimo, partida de 50 rodadas e revanche.

## Publicação
Domínio atribuído: https://bandeiras-quiz.vercel.app (as quatro primeiras opções já estavam ocupadas).
