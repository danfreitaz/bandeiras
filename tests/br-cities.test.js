const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const engine = require('../lib/engine');
const {WORLD, BRASIL, catalogs, flagAsset} = require('../lib/catalogs');

const cities = catalogs[BRASIL].entries;
const capitals = '1200401 2704302 1600303 1302603 2927408 2304400 5300108 3205309 5208707 2111300 5103403 5002704 3106200 1501402 2507507 4106902 2611606 2211001 2408102 4314902 3304557 1100205 1400100 4205407 3550308 2800308 1721000'.split(' ');
const required = [...capitals, '2910800', '2933307', '2913606'];

test('Brasil has distinct playable flags, the required cities and five or more municipalities per state', () => {
  assert(cities.length >= 300);
  assert.equal(new Set(cities.map(city => city.ibgeId)).size, cities.length);
  assert.equal(new Set(cities.map(city => city.label)).size, cities.length);
  assert.equal(new Set(cities.map(city => city.sha256)).size, cities.length);
  assert.deepEqual(cities.filter(city => city.capital).map(city => city.ibgeId).sort(), capitals.sort());
  for (const code of required) assert(catalogs[BRASIL].byCode.has(code), code);
  const byState = Map.groupBy(cities, city => city.uf);
  const byRegion = Map.groupBy(cities, city => city.region);
  assert.equal(byState.size, 27);
  assert.equal(byRegion.size, 5);
  for (const [uf, entries] of byState) {
    if (uf === 'DF') {
      assert.equal(entries.length, 1);
      assert.equal(entries[0].name, 'Brasília');
      assert.equal(entries[0].kind, 'capital federal');
    } else {
      assert(entries.length >= 5, uf);
    }
  }
  for (const city of cities) {
    assert.match(city.ibgeId, /^\d{7}$/);
    assert.match(city.sourcePage, /^https:\/\/commons\.wikimedia\.org\//);
    assert.match(city.sourceAsset, /^https:\/\/upload\.wikimedia\.org\//);
    assert.match(city.sourceRevision.sha1, /^[a-f0-9]{40}$/);
    assert.match(city.licenseUrl, /^https:\/\//);
    assert(city.author && city.license && city.population > 0 && city.populationReference && city.verifiedAt);
    assert(['easy', 'medium', 'hard'].includes(city.difficulty));
    assert.equal(city.assetPath, '/flags/br-cities/' + city.ibgeId + '.png');
    const original = fs.readFileSync(path.join('public', city.assetPath));
    assert.equal(createHash('sha256').update(original).digest('hex'), city.sha256);
    const {path: assetPath, type, sha256} = flagAsset(BRASIL, city.ibgeId);
    const asset = fs.readFileSync(path.join('public', assetPath));
    assert.equal(type, 'image/png');
    assert.equal(asset.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(asset.readUInt32BE(16), city.width);
    assert.equal(asset.readUInt32BE(20), city.height);
    assert.equal(createHash('sha256').update(asset).digest('hex'), sha256);
  }
});

test('Brasil generates regional decks, isolated choices and fresh flags', () => {
  for (let run = 0; run < 30; run++) {
    for (const total of [10, 50]) {
      const recent = engine.questions(50, [], BRASIL).map(q => q.code);
      const questions = engine.questions(total, [['BR', ...recent]], BRASIL);
      assert.equal(questions.length, total);
      assert.equal(new Set(questions.map(q => q.code)).size, total);
      assert.equal(new Set(questions.map(q => catalogs[BRASIL].byCode.get(q.code).region)).size, 5);
      assert(questions.every(q => !recent.includes(q.code)));
      for (const q of questions) {
        assert.equal(q.catalogId, BRASIL);
        assert.equal(new Set(q.choices.map(choice => choice.label)).size, 4);
        assert.equal(q.choices.filter(choice => choice.id === q.correct && choice.code === q.code).length, 1);
        for (const a of q.choices) {
          const excluded = catalogs[BRASIL].byCode.get(a.code).nearIdenticalFlags;
          assert(q.choices.every(b => !excluded.includes(b.code)));
        }
        assert(q.choices.every(choice => choice.catalogId === BRASIL && catalogs[BRASIL].byCode.has(choice.code)));
      }
    }
  }
  for (const city of cities) {
    const alternatives = catalogs[BRASIL].similarity[city.ibgeId];
    assert(alternatives.length >= 6);
    assert.equal(new Set(alternatives).size, alternatives.length);
    assert(alternatives.every(code => code !== city.ibgeId && catalogs[BRASIL].byCode.has(code)));
  }
});

test('Brasil shows the same choices in a public room, keeps votes private, and reveals the city', () => {
  const now = 100000;
  const {room} = engine.create('ABCD', 'Dan', now, [cities[0].ibgeId], BRASIL);
  engine.join(room, 'Maria', now);
  const [dan,maria] = room.players;
  engine.action(room, dan, 'start', {}, now);
  const q = room.rounds[0];
  const before = engine.view(room, dan, now);
  assert.equal(before.catalogId, BRASIL);
  assert.deepEqual(before.flagHistory, []);
  assert.deepEqual(before.round.choices, engine.view(room, maria, now).round.choices);
  assert(!before.round.correct && !before.round.city && !before.round.nextFlagUrl);
  const wrong = q.choices.find(c => c.id !== q.correct).id;
  engine.action(room, dan, 'vote', {roundId:q.id, choiceId:wrong}, now+100);
  assert.equal(engine.view(room, maria, now).round.myVote, null);
  assert.equal(engine.view(room, maria, now).round.votes, undefined);
  engine.action(room, dan, 'vote', {roundId:q.id, choiceId:q.correct}, now+200);
  engine.reconcile(room, now+15000);
  const revealed = engine.view(room, maria, now+15000).round;
  assert.equal(revealed.votes[dan.id], q.correct);
  assert.equal(revealed.awards[dan.id], 50);
  assert.equal(revealed.city.ibgeId, q.code);
  assert(revealed.nextFlagUrl);
});

test('Brasil solo reveals on selection; unavailable images skip without penalties', () => {
  const now = 100000;
  const {room} = engine.create('ABCD', 'Dan', now, [], BRASIL, true);
  assert.throws(() => engine.join(room, 'Maria', now), /individual/);
  const [player] = room.players;
  engine.action(room, player, 'start', {}, now);
  engine.skipMissingFlag(room, now);
  const skipped = engine.view(room, player, now);
  assert.equal(skipped.round.skipped, true);
  assert.equal(skipped.round.correct, null);
  assert.equal(player.missed, 0);
  assert.equal(player.score, 0);
  assert.deepEqual(skipped.flagHistory, []);
  engine.reconcile(room, now+5000);
  const q = room.rounds[1];
  engine.action(room, player, 'vote', {roundId:q.id, choiceId:q.correct}, now+5000);
  assert.equal(room.phase, 'reveal');
  assert.equal(player.score, 50);
  assert.deepEqual(engine.view(room, player, now).flagHistory, [q.code]);
});

test('rooms persisted before the catalog change default to Países do mundo', () => {
  const now = 100000;
  const {room} = engine.create('ABCD', 'Dan', now);
  delete room.catalogId;
  const [player] = room.players;
  assert.equal(engine.view(room, player, now).catalogId, WORLD);
  engine.action(room, player, 'start', {}, now);
  assert(room.rounds.every(q => /^[A-Z]{2}$/.test(q.code)));
});

test('the game uses the same inscription-free municipal image in the question and reveal', () => {
  const variants = require('../lib/city-flag-variants.json');
  const reviewedAreas = require('../lib/city-flag-inscriptions.json');
  assert.deepEqual(Object.keys(reviewedAreas).sort(), cities.map(city => city.ibgeId).sort());
  assert.deepEqual(Object.keys(variants).sort(), Object.keys(reviewedAreas).filter(id => reviewedAreas[id].length).sort());
  for (const id of ['1200401','1200500','2211001','2408102','2910800','4205407','5103403']) {
    assert(Object.hasOwn(variants, id), id);
  }
  for (const [id, sha256] of Object.entries(variants)) {
    const city = catalogs[BRASIL].byCode.get(id);
    assert(city, id);
    assert.notEqual(sha256, city.sha256);
    assert.equal(flagAsset(BRASIL, id).path, '/flags/br-cities/quiz/' + id + '.png');
  }

  const now = 100000;
  const {room} = engine.create('ABCD', 'Dan', now, [], BRASIL, true);
  const player = room.players[0];
  const deck = engine.questions(catalogs[BRASIL].entries.length, [], BRASIL);
  const [first, second] = ['1200401', '2910800'].map(id => deck.find(q => q.code === id));
  Object.assign(room, {phase:'question', total:2, ends:now+15000, rounds:[first, second]});
  const question = engine.view(room, player, now).round;
  assert.match(question.flagUrl, /&art=sem-texto$/);
  assert.equal(question.correct, undefined);
  engine.action(room, player, 'vote', {roundId:first.id, choiceId:first.correct}, now);
  const revealed = engine.view(room, player, now).round;
  assert.equal(revealed.flagUrl, question.flagUrl);
  assert.match(revealed.nextFlagUrl, /&art=sem-texto$/);
  assert.equal(revealed.correct, first.correct);
});
