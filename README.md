# Bandeiras — Arena Global
Quiz de identificação com 195 países e 301 bandeiras no catálogo Cidades do Brasil. Partidas solo e salas anônimas de até seis operadores, com 10–50 rodadas e pontuação individual por acerto conforme a quantidade de acertadores (50, 30, 20, 15, 10 ou 5 pontos, de 1 a 6). Respostas erradas valem zero.
## Execução
Node 22+, npm ci, npm run build, npx vercel dev. Configure DATABASE_URL (Neon/PostgreSQL), execute migrations/001.sql. Vercel: framework Other, build npm run build, output public.
O pacote original de 254 bandeiras Flagpedia é versionado em assets/flags.zip e extraído localmente na compilação, sem consultas a CDNs durante o jogo. Veja public/flags/SOURCES.md. Mapa decorativo derivado de https://github.com/datasets/geo-countries (Natural Earth).
## Arquitetura
Frontend HTML/CSS/JS leve; API Node.js serverless; estado de sala JSONB bloqueado por SELECT FOR UPDATE. Pontuação e relógio no servidor; sessão anônima com token aleatório e hash; polling adaptativo. As salas expiram logicamente após 24h. Não há sistema de contas.
## Testes
`npm test` verifica os dois catálogos, os arquivos municipais e seus checksums, as alternativas, a diversidade regional, os votos alteráveis durante a rodada, a pontuação e a compatibilidade com salas antigas.

## Publicação
Domínio atribuído: https://bandeiras-quiz.vercel.app (as quatro primeiras opções já estavam ocupadas).

## Cidades do Brasil

O catálogo tem as 26 capitais estaduais, Brasília e cidades como Feira de Santana, Vitória da Conquista, Ilhéus, Santos, Araraquara, Petrolina, Parintins e Gramado. Brasília usa a bandeira do Distrito Federal e o identificador IBGE 5300108.

| Região | Total | Por UF |
| --- | ---: | --- |
| Norte | 45 | AC 5, AM 7, AP 5, PA 9, RO 6, RR 5, TO 8 |
| Nordeste | 85 | AL 8, BA 15, CE 11, MA 9, PB 8, PE 10, PI 7, RN 9, SE 8 |
| Centro-Oeste | 40 | DF 1, GO 14, MS 11, MT 14 |
| Sudeste | 76 | ES 13, MG 20, RJ 18, SP 25 |
| Sul | 55 | PR 18, RS 19, SC 18 |

A curadoria priorizou capitais, polos regionais e população dentro de cada UF no [Censo Demográfico 2022, tabela 4714](https://sidra.ibge.gov.br/tabela/4714). O [manifesto municipal](lib/br-cities.json) reúne os motivos da seleção, a identificação, os arquivos de origem, a revisão por hash e os créditos e licenças individuais. A identificação visual foi cruzada com a infocaixa do município ou com a ficha e a categoria do Commons. O [registro de descartes](lib/br-cities-rejections.json) guarda candidatos rejeitados e os motivos. A página `/fontes.html` é gerada pelo build.

As bandeiras municipais são distribuídas como PNGs locais, com os originais referenciados no Commons. Para restaurar arquivos ausentes, execute `python scripts/import-city-flags.py --cache /caminho/para/cache [ID_IBGE ...]` com Pillow, lxml e Inkscape. O script compara o hash da origem e o do PNG antes de restaurar o ativo. O build usa os PNGs versionados.

O jogo usa [versões sem inscrições](lib/city-flag-variants.json) quando a bandeira traz letras, siglas, datas ou lemas. A mesma versão aparece na pergunta e na revelação. As imagens de referência permanecem disponíveis na página de fontes com os créditos de cada arquivo. Para regenerar as versões do jogo a partir das áreas revisadas, execute `python scripts/render-city-flag-variants.py` em um ambiente com OpenCV e NumPy. O build usa as imagens versionadas.

O [ranking de alternativas](lib/br-cities-similarity.json) é pré-calculado por `python scripts/rank-city-flags.py` com Pillow e NumPy. As alternativas usam cores e estrutura visual, com ajustes de curadoria e exclusão de pares quase idênticos. As rodadas cobrem as cinco regiões, priorizam bandeiras que ainda não apareceram no histórico recente da sessão e usam uma distribuição inicial de dificuldade de 30% fácil, 50% média e 20% difícil, ajustada ao acervo disponível. O nome das cidades aparece sempre com a UF nas alternativas.

O catálogo e a opção solo ficam no JSONB existente. Salas anteriores usam Países do mundo por padrão. Cada partida Brasil em sala guarda seu histórico, e o solo usa histórico separado no navegador. Para reverter um deploy, o Vercel pode restaurar a versão anterior sem restaurar o banco. Salas Brasil criadas nesta versão devem expirar antes de servir o tráfego dessas salas com uma versão anterior.
