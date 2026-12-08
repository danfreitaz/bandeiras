const fs = require('node:fs');
const variants = require('../lib/city-flag-variants.json');
const {WORLD, BRASIL, catalogs} = require('../lib/catalogs');

const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const safeLocalAsset = value => /^\/flags\/br-cities\/\d{7}\.png$/.test(value) ? value : '#';
const safeLink = value => escape(new URL(value).protocol === 'https:' ? value : '#');

fs.writeFileSync('public/catalogs.json', JSON.stringify({
  [WORLD]: catalogs[WORLD].entries.length,
  [BRASIL]: catalogs[BRASIL].entries.length
}));

const records = [...catalogs[BRASIL].entries]
  .sort((a,b) => a.name.localeCompare(b.name, 'pt-BR') || a.uf.localeCompare(b.uf))
  .map(city => `<article class="panel stack" id="${escape(city.ibgeId)}">
    <h2>${escape(city.label)}</h2>
    <p>${escape(city.region)} · ${escape(city.author)}${city.note ? ' · ' + escape(city.note) : ''}</p>
    <p><a href="${safeLink(city.sourcePage)}">Arquivo no Wikimedia Commons</a> ·
      <a href="${safeLink(city.licenseUrl)}">${escape(city.license)}</a></p>
    ${city.restrictions ? '<p class="help">O Commons indica restrições de uso ligadas ao símbolo. Consulte a ficha de origem.</p>' : ''}
    ${variants[city.ibgeId] ? '<p class="help">A versão do jogo remove as inscrições. <a href="'+safeLocalAsset(city.assetPath)+'">Ver a bandeira antes do ajuste</a>.</p>' : ''}
    <p class="help">${escape(city.assetChanges)}${city.attribution && city.attribution !== city.author ? ' ' + escape(city.attribution) : ''}</p>
  </article>`).join('\n');

fs.writeFileSync('public/fontes.html', `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fontes das bandeiras · Bandeiras</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
<header><a class="brand" href="/"><img src="/favicon.svg" alt="">BANDEIRAS</a></header>
<main>
  <section class="panel stack">
    <h1>Fontes das bandeiras</h1>
    <p>Países do mundo · <a href="/flags/SOURCES.md">Créditos do catálogo mundial</a></p>
    <p>Cidades do Brasil · ${catalogs[BRASIL].entries.length} bandeiras. Identificação e população do Censo 2022 do <a href="https://sidra.ibge.gov.br/tabela/4714">IBGE</a>.</p>
  </section>
  <div class="source-list">${records}</div>
</main>
</body>
</html>\n`);
