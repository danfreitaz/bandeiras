const countries = require('./countries.json');
const cities = require('./br-cities.json');
const worldSimilarity = require('./flag-similarity.json');
const citySimilarity = require('./br-cities-similarity.json');
const cityFlagVariants = require('./city-flag-variants.json');

const WORLD = 'world-countries';
const BRASIL = 'br-cities';
const cityEntries = cities.map(city => ({
  ...city,
  code: city.ibgeId,
  label: `${city.name} (${city.uf})`
}));

const catalogs = {
  [WORLD]: {
    label: 'Países do mundo',
    entries: countries,
    byCode: new Map(countries.map(country => [country.code, country])),
    similarity: worldSimilarity,
    historyLimit: countries.length
  },
  [BRASIL]: {
    label: 'Cidades do Brasil',
    entries: cityEntries,
    byCode: new Map(cityEntries.map(city => [city.code, city])),
    similarity: citySimilarity,
    historyLimit: 50
  }
};

function catalogIdOf(room) {
  return room.catalogId ?? WORLD;
}

function flagAsset(catalogId, code) {
  const entry = catalogs[catalogId]?.byCode.get(code);
  if (!entry) return null;
  if (catalogId === WORLD) return {path: '/flags/' + code.toLowerCase() + '.svg', type: 'image/svg+xml'};
  const variant = cityFlagVariants[code];
  return {
    path: variant ? '/flags/br-cities/quiz/' + code + '.png' : entry.assetPath,
    type: entry.mimeType,
    sha256: variant ?? entry.sha256
  };
}

module.exports = {WORLD, BRASIL, catalogs, catalogIdOf, flagAsset};
