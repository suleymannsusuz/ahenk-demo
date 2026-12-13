import { outfitPieces, outfitSuitsRain, suitsRain, explainOutfit, accessoryKind, isUmbrella, hasUmbrella, preferredOutfits, isEligible, pickSuggestion, sniffImageType, fitWithin, buildExport, readExport, upgradeSample, composeOutfit, assistantItems, weatherFromMax, effectiveWeather, readForecast, signature, isWearable, restingIds, accentOf, colorName, dominantColor, defaultName } from './logic.js';
import { sampleState } from './sample.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push(`GEÇTİ  ${name}`);
  } catch (e) {
    results.push(`KALDI  ${name}: ${e.message}`);
  }
}
function equal(a, b) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
}

const s = sampleState();

const numbered = (...ranges) => ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `zo${a + i}`));

test('havaya uymayan kombin elenir', () => {
  const ids = (weather) => s.outfits.filter((o) => isEligible(o, s.items, weather)).map((o) => o.id);
  equal(ids('sicak'), numbered([1, 5], [16, 25]));
  equal(ids('soguk'), numbered([11, 15], [26, 35]));
  equal(ids('ilik'), numbered([6, 10], [36, 45]));
  equal(ids('yok').length, 45);
});
test('en uzun süredir önerilmeyen seçilir', () => {
  const outfits = s.outfits.slice(0, 3).map((o, i) => ({ ...o, lastSuggested: [300, 100, 200][i] }));
  equal(pickSuggestion(outfits, s.items, 'yok').id, 'zo2');
  equal(pickSuggestion(outfits, s.items, 'yok', 'zo2').id, 'zo3');
});
test('tek uygun kombin hariç tutulsa da döner, hiç yoksa boş döner', () => {
  const one = s.outfits.filter((o) => o.id === 'zo12');
  equal(pickSuggestion(one, s.items, 'soguk', 'zo12').id, 'zo12');
  equal(pickSuggestion([], s.items, 'yok'), null);
});
test('sıcaklık eşikleri: 23 ve üstü sıcak, 14 ve üstü ılık, altı soğuk', () => {
  equal([30, 23, 22, 14, 13, -5].map(weatherFromMax), ['sicak', 'sicak', 'ilik', 'ilik', 'soguk', 'soguk']);
});
test('elle seçim o gün geçerli; ertesi gün tahmin, tahmin yoksa mevsim elemesi yok', () => {
  const forecast = { city: 'İzmir', day: '2026-01-02', max: 9, min: 3 };
  const state = { city: 'İzmir', weather: 'sicak', manualDay: '2026-01-01', forecast };
  equal(effectiveWeather(state, '2026-01-01'), 'sicak');
  equal(effectiveWeather(state, '2026-01-02'), 'soguk');
  equal(effectiveWeather(state, '2026-01-03'), 'yok');
  equal(effectiveWeather({ ...state, city: 'Ankara' }, '2026-01-02'), 'yok');
});
test('hava yanıtı yuvarlanır, eksik yanıt reddedilir', () => {
  equal(readForecast({ daily: { temperature_2m_max: [22.6], temperature_2m_min: [11.2] } }), { max: 23, min: 11, rain: false });
  equal(readForecast({ daily: { temperature_2m_max: [9], temperature_2m_min: [4], precipitation_probability_max: [70.4], precipitation_sum: [0.2] } }), { max: 9, min: 4, rain: true, rainChance: 70 });
  equal(readForecast({ daily: { temperature_2m_max: [9], temperature_2m_min: [4], precipitation_probability_max: [20], precipitation_sum: [1.5] } }).rain, true);
  equal(readForecast({ daily: { temperature_2m_max: [9], temperature_2m_min: [4], precipitation_probability_max: [20], precipitation_sum: [0.4] } }).rain, false);
  let failed = false;
  try { readForecast({ daily: { temperature_2m_max: [null] } }); } catch { failed = true; }
  equal(failed, true);
});
test('silinen parça kombinde yer tutucu olarak kalır', () => {
  const pieces = outfitPieces(s.outfits[0], s.items.filter((i) => i.id !== 'z45'));
  equal(pieces.length, 6);
  equal(pieces.at(-1), { id: 'z45', item: null });
});
test('örnek kombinler var olan parçaları kullanır, her parça bir kombinde', () => {
  const known = new Set(s.items.map((i) => i.id));
  const used = new Set(s.outfits.flatMap((o) => o.itemIds));
  equal([...used].filter((id) => !known.has(id)), []);
  equal([...known].filter((id) => !used.has(id)), []);
});

const drawn = (id) => ({ id, sample: true, seasons: [] });
const oldState = () => ({
  items: ['s1', 's3', 's4', 's5', 's6', 's7', 's9', 's10', 's11'].map(drawn),
  outfits: [
    { id: 'k1', name: 'Ofis klasiği', itemIds: ['s7', 's1', 's4', 's9', 's11'] },
    { id: 'k3', name: 'Yaz hafta sonu', itemIds: ['s3', 's6', 's10'] },
  ],
  city: 'İzmir',
  weather: 'yok',
  today: { day: '2026-12-08', id: 'k1' },
});
test('geçiş: dokunulmamış çizim örnekleri yenileriyle değişir', () => {
  const next = upgradeSample(oldState(), s);
  equal(next.items.map((i) => i.id), s.items.map((i) => i.id));
  equal(next.outfits.map((o) => o.id), s.outfits.map((o) => o.id));
  equal([next.city, next.today, next.sampleVersion], ['İzmir', null, 8]);
});
test('örnek görselleri yerel dosyadır, dış bağlantı yok', () => {
  equal(s.items.every((i) => i.image === `photos/${i.id.slice(1)}.jpg` && i.thumb === `photos/${i.id.slice(1)}-t.jpg`), true);
  equal(s.items.length, 56);
});
test('geçiş: 5. sürümde dış bağlantılı fotoğraflar yerel olur, sahibin seçimi kalır', () => {
  const hot = (id, name, extra = {}) => ({ id, name, sample: true, seasons: [], image: 'https://static.example/a.jpg', thumb: 'https://static.example/t.jpg', ...extra });
  const old = {
    items: [hot('z38', 'Yazılı tişört'), hot('z61', 'Benim pantolonum'), hot('z19', 'Suni yünlü ince ceket'),
      hot('z45', 'Dikey dokulu polo', { image: 'data:own' }), { id: 'benim', sample: false, seasons: [], image: 'data:mine' }],
    outfits: [
      { id: 'zo9', name: 'İnce ceket ve sweatshirt', itemIds: ['z19', 'z54', 'z64', 'z94'], lastSuggested: 9 },
      { id: 'zo42', name: 'Benim adım', itemIds: ['z19', 'z53'], lastSuggested: 3 },
    ],
    sampleVersion: 5,
  };
  const next = upgradeSample(old, s);
  const item = (id) => next.items.find((i) => i.id === id);
  equal(next.items.map((i) => i.id).slice(0, 4), ['z38', 'z61', 'z45', 'benim']);
  equal(next.items.length, 4 + 16);
  equal([item('z38').name, item('z38').image, item('z38').thumb], ['Baskılı tişört', 'photos/38.jpg', 'photos/38-t.jpg']);
  equal([item('z61').name, item('z61').image], ['Benim pantolonum', 'photos/61.jpg']);
  equal([item('z45').image, item('benim').image], ['data:own', 'data:mine']);
  equal([next.outfits[0].name, next.outfits[0].itemIds, next.outfits[0].lastSuggested], ['Gömlek ceket ve sweatshirt', s.outfits[8].itemIds, 9]);
  equal([next.outfits[1].name, next.outfits[1].itemIds], ['Benim adım', ['z19', 'z53']]);
  equal(next.sampleVersion, 8);
});
test('geçiş: 6. sürüme saat ve bileklikler eklenir, sahibin değiştirdiği kombin kalır', () => {
  const base = s.items.filter((i) => !['z110', 'z111', 'z112', 'z113', 'z114', 'z115', 'z116', 'z117'].includes(i.id));
  const plain = (id) => ({ ...s.outfits.find((o) => o.id === id), itemIds: s.outfits.find((o) => o.id === id).itemIds.filter((x) => Number(x.slice(1)) < 110) });
  const mine = { ...plain('zo2'), name: 'Benim kombinim', itemIds: ['z42', 'z60'] };
  const next = upgradeSample({ items: base, outfits: [plain('zo1'), mine], sampleVersion: 6, city: 'İzmir' }, s);
  equal(next.items.length, 56);
  equal(next.outfits[0].itemIds, s.outfits[0].itemIds);
  equal([next.outfits[1].name, next.outfits[1].itemIds, next.city, next.sampleVersion], ['Benim kombinim', ['z42', 'z60'], 'İzmir', 8]);
  equal(upgradeSample(next, s) === next, true);
});
test('her örnek kombinde tam bir saat veya bileklik var', () => {
  const watch = new Set(['z110', 'z111', 'z112', 'z113', 'z114', 'z115', 'z116', 'z117']);
  equal(s.outfits.every((o) => o.itemIds.filter((id) => watch.has(id)).length === 1), true);
});
test('geçiş: 8. sürüme yeni aksesuarlar eklenir, örnek kombinler 6 parçaya tamamlanır, sahibinki kalır', () => {
  const v8 = ['z118', 'z119', 'z120', 'z121', 'z122', 'z123', 'z124', 'z125'];
  const sampleItems = s.items.filter((i) => !v8.includes(i.id));
  const saved = { items: [...sampleItems, { id: 'benim', sample: false, seasons: [] }], city: 'İzmir', sampleVersion: 7,
    outfits: [s.outfits[0], s.outfits[6], { ...s.outfits[1], name: 'Benim kombinim', itemIds: ['z42', 'z60', 'benim'] }].map((o, n) => (n < 2 ? { ...o, itemIds: o.itemIds.filter((id) => !v8.includes(id)) } : o)) };
  const next = upgradeSample(saved, s);
  equal(next.items.length, 56 + 1);
  equal(next.outfits[0].itemIds, s.outfits[0].itemIds);
  equal(next.outfits[1].itemIds, s.outfits[6].itemIds);
  equal(next.outfits[2].itemIds, ['z42', 'z60', 'benim']);
  equal([next.city, next.sampleVersion], ['İzmir', 8]);
  equal(upgradeSample(next, s) === next, true);
});
test('aksesuar türü ad çekimine bakmaz: gözlük ve gözlüğü aynı tür', () => {
  const kind = (name) => accessoryKind({ id: 'x', name });
  equal([kind('Oval güneş gözlüğü'), kind('Okuma gözlük'), kind('Kulaklıklı polar şapka'), kind('Gri yün bere'), kind('Kareli yün atkı'),
    kind('Siyah deri eldiven'), kind('İnce deri kemer'), kind('Klasik gümüş saat'), kind('Gümüş zincir bileklik'), kind('Siyah sırt çantası'),
    kind('Siyah şemsiye'), kind('İşlemeli kep')],
  ['sun', 'sun', 'hat', 'hat', 'scarf', 'gloves', 'belt', 'wrist', 'wrist', 'bag', 'umbrella', 'hat']);
  equal(kind('Yüzük'), 'diğer:x');
});
test('her örnek kombin tam 6 parça ve aynı türden iki aksesuar yok', () => {
  equal(s.outfits.every((o) => o.itemIds.length === 6 && new Set(o.itemIds).size === 6), true);
  const acc = (o) => outfitPieces(o, s.items).map((p) => p.item).filter((i) => i.category === 'Aksesuar').map(accessoryKind);
  equal(s.outfits.every((o) => new Set(acc(o)).size === acc(o).length), true);
});
test('örnek kombinler havası için uygun: sıcak, ılık ve soğuk gruplar', () => {
  const group = (n) => ((n >= 1 && n <= 5) || (n >= 16 && n <= 25) ? 'sicak' : (n >= 11 && n <= 15) || (n >= 26 && n <= 35) ? 'soguk' : 'ilik');
  equal(s.outfits.every((o, n) => isEligible(o, s.items, group(n + 1))), true);
});
test('geçiş: sahibin parçası, kombini ve kullandığı çizim korunur', () => {
  const old = oldState();
  old.items.unshift({ id: 'benim', sample: false, seasons: [] });
  old.outfits.unshift({ id: 'kombinim', name: 'Benim', itemIds: ['benim', 's5'] });
  const next = upgradeSample(old, s);
  equal(next.items.slice(0, 2).map((i) => i.id), ['benim', 's5']);
  equal(next.items.length, 2 + s.items.length);
  equal(next.outfits[0].id, 'kombinim');
  equal(next.outfits.length, 1 + s.outfits.length);
});
test('geçiş: boşaltılmış gardırop doldurulmaz, geçiş iki kez uygulanmaz', () => {
  const empty = upgradeSample({ items: [], outfits: [] }, s);
  equal([empty.items, empty.outfits], [[], []]);
  equal(upgradeSample(s, s) === s, true);
});
test('örnek kombinlerin hiçbiri diğerinin aynısı değil', () => {
  equal(new Set(s.outfits.map((o) => [...o.itemIds].sort().join(','))).size, s.outfits.length);
});
test('geçiş: 3. sürüme yeni kombinler eklenir, silinen geri gelmez', () => {
  const saved = { items: s.items, outfits: s.outfits.slice(1, 15), weather: 'sicak', sampleVersion: 3 };
  const next = upgradeSample(saved, s);
  equal([next.outfits.length, next.outfits.some((o) => o.id === 'zo1'), next.weather], [44, false, 'sicak']);
  equal(upgradeSample({ items: [], outfits: [], sampleVersion: 3 }, s).outfits, []);
});
const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const byId = new Map(s.items.map((i) => [i.id, i]));
test('üretilen kombin havaya uyar ve üst, alt, ayakkabı içerir', () => {
  const random = seeded();
  for (const weather of ['sicak', 'ilik', 'soguk', 'yok']) {
    for (let n = 0; n < 100; n += 1) {
      const pieces = composeOutfit(s.items, weather, [], random).map((id) => byId.get(id));
      const has = (c) => pieces.some((p) => p.category === c);
      equal([has('Üst'), has('Alt'), has('Ayakkabı')], [true, true, true]);
      equal(isEligible({ itemIds: pieces.map((p) => p.id) }, s.items, weather), true);
      if (weather === 'sicak') equal(has('Dış giyim'), false);
      if (weather === 'soguk' || weather === 'ilik') equal(has('Dış giyim'), true);
      const [top, bottom] = ['Üst', 'Alt'].map((c) => pieces.find((p) => p.category === c).style);
      equal([top, bottom].includes('Spor') && [top, bottom].includes('Klasik'), false);
    }
  }
});
test('üretim kaçınılan kombini tekrar etmez, parça yetmezse boş döner', () => {
  const few = ['z45', 'z60', 'z69', 'z94'].map((id) => byId.get(id));
  const first = composeOutfit(few, 'sicak', [], seeded());
  const second = composeOutfit(few, 'sicak', [first], seeded());
  equal(first.join() === second.join(), false);
  equal(composeOutfit(few, 'sicak', [first, second], seeded()) !== null, true);
  equal(composeOutfit([byId.get('z94'), byId.get('z45')], 'sicak'), null);
});
test('üretilen sıcak, ılık ve soğuk kombinleri birbirinin yerine geçmez', () => {
  const random = seeded(11);
  for (const weather of ['sicak', 'ilik', 'soguk']) {
    for (let n = 0; n < 100; n += 1) {
      const itemIds = composeOutfit(s.items, weather, [], random);
      equal(['sicak', 'ilik', 'soguk'].filter((w) => isEligible({ itemIds }, s.items, w)), [weather]);
    }
  }
});
test('geçiş: 4. sürümde etiketler ve ılık kombinleri yenilenir, sahibin değişikliği kalır', () => {
  const items = s.items.map((i) => (i.id === 'z41' ? { ...i, seasons: ['İlkbahar', 'Yaz', 'Sonbahar'] }
    : i.id === 'z42' ? { ...i, seasons: ['Sonbahar'] } : i));
  const old = (id, numbers) => ({ id, name: 'eski', itemIds: numbers.map((n) => `z${n}`), lastSuggested: 5 });
  const next = upgradeSample({ items, outfits: [old('zo6', [21, 41, 60, 82, 99]), old('zo7', [14, 45])], sampleVersion: 4 }, s);
  const seasons = (id) => next.items.find((i) => i.id === id).seasons;
  equal([seasons('z41'), seasons('z42')], [['Yaz'], ['Sonbahar']]);
  equal([next.outfits[0].itemIds.includes('z58'), next.outfits[0].lastSuggested, next.outfits[1].name], [true, 5, 'eski']);
  equal(next.outfits.length, 6);
});
test('asistana yalnız örnek parçaların yazılı bilgisi gider', () => {
  const own = { id: 'benim', name: 'Gizli', sample: false, seasons: [], image: 'data:x' };
  const sent = assistantItems([own, s.items[0]]);
  equal(sent.map((i) => i.id), [s.items[0].id]);
  equal(Object.keys(sent[0]), ['id', 'name', 'category', 'color', 'seasons', 'style']);
});
test('dosya biçimi içerikten okunur', () => {
  equal(sniffImageType([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg');
  equal(sniffImageType([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png');
  equal(sniffImageType([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), 'image/webp');
  equal(sniffImageType([0x3c, 0x73, 0x76, 0x67]), null);
});
test('görsel uzun kenar sınırına indirilir, büyütülmez', () => {
  equal(fitWithin(4000, 3000, 1600), { width: 1600, height: 1200 });
  equal(fitWithin(300, 200, 1600), { width: 300, height: 200 });
});
// Uygulama dışa aktarırken dosya yollarını pakete gömer (embedImages); testte de öyle yapılır.
const embedded = { ...s, items: s.items.map((i) => ({ ...i, image: 'data:image/jpeg;base64,AA==', thumb: 'data:image/jpeg;base64,AA==' })) };
test('dışa aktarma paketi geri açılır', () => {
  const back = readExport(JSON.parse(JSON.stringify(buildExport(embedded))));
  equal(back, { items: embedded.items, outfits: s.outfits, city: s.city, wornLog: [], blocked: [] });
});
test('bozuk veya tehlikeli yedek reddedilir', () => {
  const good = buildExport(embedded);
  const bad = [
    { ...good, items: 'x' },
    { ...good, items: [{ ...s.items[0], image: 'javascript:alert(1)' }] },
    { ...good, items: [{ ...s.items[0], category: 'Uydurma' }] },
    { ...good, outfits: [{ id: 'a', name: 'b', itemIds: 'c' }] },
    { ...good, blocked: [1] },
  ];
  for (const pack of bad) {
    let failed = false;
    try { readExport(pack); } catch { failed = true; }
    equal(failed, true);
  }
});
test('tanınmayan paket reddedilir', () => {
  let failed = false;
  try { readExport({ format: 'baska' }); } catch { failed = true; }
  equal(failed, true);
});

test('kirli parçalı ve “bir daha önerme” denen kombin önerilmez', () => {
  const two = s.outfits.slice(0, 2);
  const dirty = s.items.map((i) => (i.id === two[0].itemIds[0] ? { ...i, dirty: true } : i));
  equal(isWearable(two[0], dirty), false);
  equal(pickSuggestion(two, dirty, 'yok').id, two[1].id);
  const blocked = [signature(two[0].itemIds)];
  equal(pickSuggestion(two, s.items, 'yok', two[1].id, { blocked }).id, two[1].id);
  equal(pickSuggestion([two[0]], s.items, 'yok', null, { blocked }), null);
});
test('giyilen üst 3 gün, alt 1 gün dinlenir; ayakkabı ve bugünkü sayılmaz', () => {
  const log = [{ day: '2026-03-10', itemIds: ['z45', 'z60', 'z94'] }];
  const resting = (today) => [...restingIds(log, s.items, today)];
  equal(resting('2026-03-10'), []);
  equal(resting('2026-03-11'), ['z45', 'z60']);
  equal(resting('2026-03-13'), ['z45']);
  equal(resting('2026-03-14'), []);
});
test('dinlenen parçalı kombin yalnız başka seçenek yoksa önerilir', () => {
  const two = s.outfits.slice(0, 2);
  const resting = new Set([two[0].itemIds[0]]);
  equal(pickSuggestion(two, s.items, 'yok', null, { resting }).id, two[1].id);
  equal(pickSuggestion([two[0]], s.items, 'yok', null, { resting }).id, two[0].id);
});
test('üretim kirliyi ve engelliyi kullanmaz, dinleneni mecbur kalınca kullanır', () => {
  const few = ['z45', 'z60', 'z69', 'z94'].map((id) => byId.get(id));
  const random = seeded(3);
  for (let n = 0; n < 30; n += 1) {
    equal(composeOutfit(few.map((i) => (i.id === 'z60' ? { ...i, dirty: true } : i)), 'sicak', [], random).includes('z60'), false);
    equal(composeOutfit(few, 'sicak', [], random, { resting: new Set(['z60']) }).includes('z60'), false);
  }
  equal(composeOutfit(few, 'sicak', [], random, { resting: new Set(['z45']) }) !== null, true);
  const only = ['z45', 'z60', 'z94'];
  equal(composeOutfit(only.map((id) => byId.get(id)), 'sicak', [], random, { blocked: [signature(only)] }), null);
});
test('üretimde iki farklı vurgu rengi bir araya gelmez', () => {
  equal(['Şarap rengi', 'Koyu yeşil', 'Lacivert', 'Siyah'].map(accentOf), ['kirmizi', 'yesil', null, null]);
  const random = seeded(23);
  for (let n = 0; n < 300; n += 1) {
    const accents = composeOutfit(s.items, 'soguk', [], random).map((id) => accentOf(byId.get(id).color)).filter(Boolean);
    equal(new Set(accents).size <= 1, true);
  }
});
test('renk adı tahmini', () => {
  const names = [[10, 10, 10], [245, 245, 242], [128, 128, 128], [30, 35, 65], [60, 110, 200], [110, 70, 40], [215, 200, 170], [190, 30, 40], [40, 130, 60]]
    .map((p) => colorName(...p));
  equal(names, ['Siyah', 'Beyaz', 'Gri', 'Lacivert', 'Mavi', 'Kahverengi', 'Bej', 'Kırmızı', 'Yeşil']);
});
test('fotoğrafta zemin değil ortadaki parçanın rengi okunur', () => {
  const rgba = [];
  for (let y = 0; y < 20; y += 1) {
    for (let x = 0; x < 20; x += 1) rgba.push(...(x > 6 && x < 13 && y > 5 && y < 14 ? [190, 30, 40, 255] : [235, 234, 230, 255]));
  }
  equal(dominantColor(rgba, 20, 20), 'Kırmızı');
  equal(defaultName('Kırmızı', 'Üst'), 'Kırmızı üst');
});

test('yağmura uymayan parçalar: süet, eskitme, beyaz ayakkabı, güneş gözlüğü', () => {
  const sensitive = s.items.filter((i) => !suitsRain(i)).map((i) => i.id).sort();
  equal(sensitive, ['z104', 'z105', 'z121', 'z21', 'z94', 'z95']);
});
test('yağmurda yağmura uygun kombin seçilir, uygunu yoksa yine öneri döner', () => {
  const picks = new Set();
  for (let n = 0; n < 45; n += 1) {
    const outfits = s.outfits.map((o, i) => ({ ...o, lastSuggested: (i * 7 + n) % 45 }));
    picks.add(pickSuggestion(outfits, s.items, 'yok', null, { wet: true }).id);
  }
  equal([...picks].every((id) => outfitSuitsRain(s.outfits.find((o) => o.id === id), s.items)), true);
  const onlyWet = s.outfits.filter((o) => !outfitSuitsRain(o, s.items)).slice(0, 2);
  equal(pickSuggestion(onlyWet, s.items, 'yok', null, { wet: true }) !== null, true);
});
test('yağmurda üretilen kombinde süet, beyaz ayakkabı ve güneş gözlüğü olmaz', () => {
  const random = seeded(5);
  for (const weather of ['sicak', 'ilik', 'soguk']) {
    for (let n = 0; n < 60; n += 1) {
      const ids = composeOutfit(s.items, weather, [], random, { wet: true });
      equal(ids.every((id) => suitsRain(byId.get(id))), true);
    }
  }
});
test('“neden bu?” notu hava, yağmur ve aksesuarı anlatır', () => {
  const pieces = ['z4', 'z46', 'z60', 'z81', 'z109', 'z110'].map((id) => byId.get(id));
  equal(explainOutfit(pieces, { weather: 'soguk', forecast: { max: 7, min: 3 } }),
    '7° soğuk: dış giyim, atkı ve bot sıcak tutar. Klasik gümüş saat kombini tamamlıyor.');
  equal(explainOutfit(pieces, { weather: 'soguk', wet: true }),
    'Soğuk gün: dış giyim, atkı ve bot sıcak tutar. Yağmur ihtimali var: ıslanınca bozulan parça yok. Klasik gümüş saat kombini tamamlıyor.');
  const suede = ['z21', 'z58', 'z95', 'z115'].map((id) => byId.get(id));
  equal(explainOutfit(suede, { weather: 'ilik', forecast: { max: 18, min: 9 }, wet: true }),
    '18° ılık: ince bir katman yeterli. Yağmur ihtimali var, süet ve beyaz parçalara dikkat. Örgü siyah deri bileklik kombini tamamlıyor.');
  equal(explainOutfit([byId.get('z45'), byId.get('z60')], { weather: 'yok' }), 'Hava bilgisi yok, parçalar birbirine uyumlu seçildi.');
  equal(explainOutfit([byId.get('z45'), byId.get('z94')], { weather: 'sicak' }), 'Sıcak gün: hafif ve nefes alan parçalar seçildi.');
});

test('sahibin yağmur işareti addan önce gelir', () => {
  equal(suitsRain({ name: 'Süet bot', category: 'Ayakkabı', color: 'Kahve' }), false);
  equal(suitsRain({ name: 'Süet bot', category: 'Ayakkabı', color: 'Kahve', rainSensitive: false }), true);
  equal(suitsRain({ name: 'Bot', category: 'Ayakkabı', color: 'Siyah', rainSensitive: true }), false);
  equal(suitsRain({ name: 'Bot', category: 'Ayakkabı', color: 'Siyah' }), true);
  const pieces = [{ name: 'Bot', category: 'Ayakkabı', style: 'Günlük', seasons: [], rainSensitive: true }];
  equal(explainOutfit(pieces, { weather: 'ilik', wet: true }),
    'Ilık gün: hafif parçalar yeterli. Yağmur ihtimali var, süet ve beyaz parçalara dikkat. Hepsi günlük tarzda.');
});

test('şemsiye yağmurda gelir: yağmurda şemsiyeli kombin, kuru günde şemsiyesiz kombin öncelikli', () => {
  const umbrellaOutfits = s.outfits.filter((o) => hasUmbrella(o, s.items));
  equal(umbrellaOutfits.length > 0 && umbrellaOutfits.length < 10, true);
  for (const weather of ['ilik', 'soguk']) {
    const wet = preferredOutfits(s.outfits, s.items, weather, [], true);
    equal(wet.every((o) => hasUmbrella(o, s.items) && outfitSuitsRain(o, s.items)), true);
    const dry = preferredOutfits(s.outfits, s.items, weather, [], false);
    equal(dry.some((o) => hasUmbrella(o, s.items)), false);
  }
  equal(isUmbrella(byId.get('z125')), true);
});
test('yağmurda “başka öner”: şemsiyeliler arasında döner, tek şemsiyeli kalınca yağmura uygun diğerine geçer', () => {
  const wet = { wet: true };
  const umbrellaIds = s.outfits.filter((o) => hasUmbrella(o, s.items) && isEligible(o, s.items, 'soguk')).map((o) => o.id);
  equal(umbrellaIds.length >= 2, true);
  const first = pickSuggestion(s.outfits, s.items, 'soguk', null, wet);
  const second = pickSuggestion(s.outfits, s.items, 'soguk', first.id, wet);
  equal([umbrellaIds.includes(first.id), umbrellaIds.includes(second.id), second.id !== first.id], [true, true, true]);
  // Havaya uygun tek şemsiyeli kombin kalırsa “başka öner” yağmura uygun başka bir kombine geçer.
  const only = s.outfits.filter((o) => o.id === umbrellaIds[0] || !hasUmbrella(o, s.items));
  const other = pickSuggestion(only, s.items, 'soguk', umbrellaIds[0], wet);
  equal([other.id !== umbrellaIds[0], outfitSuitsRain(other, s.items), hasUmbrella(other, s.items)], [true, true, false]);
});
test('üretilen kombin mümkünse 6 parça olur, yağmurda şemsiye gelir, kuruda gelmez', () => {
  const random = seeded(11);
  for (const weather of ['sicak', 'ilik', 'soguk']) {
    for (let n = 0; n < 40; n += 1) {
      const ids = composeOutfit(s.items, weather, [], random);
      equal(ids.length >= 5 && ids.length <= 6, true);
      equal(ids.some((id) => isUmbrella(byId.get(id))), false);
      const kinds = ids.map((id) => byId.get(id)).filter((i) => i.category === 'Aksesuar').map(accessoryKind);
      equal(new Set(kinds).size, kinds.length);
    }
  }
  let six = 0;
  for (let n = 0; n < 60; n += 1) {
    const ids = composeOutfit(s.items, 'soguk', [], random, { wet: true });
    equal(ids.some((id) => isUmbrella(byId.get(id))), true);
    equal(ids.every((id) => suitsRain(byId.get(id))), true);
    if (ids.length === 6) six += 1;
  }
  equal(six > 40, true);
});
document.querySelector('#out').textContent = results.join('\n');
