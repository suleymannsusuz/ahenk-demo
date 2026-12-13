// Arayüzden bağımsız kurallar. tests.js bu dosyayı sınar.

export const CATEGORIES = ['Dış giyim', 'Üst', 'Tek parça', 'Alt', 'Ayakkabı', 'Aksesuar'];
export const SEASONS = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'];
export const STYLES = ['Spor', 'Günlük', 'Klasik'];
export const WEATHER = {
  yok: { label: 'Hava bilgisi yok', seasons: null },
  sicak: { label: 'Sıcak', seasons: ['Yaz'] },
  ilik: { label: 'Ilık', seasons: ['İlkbahar', 'Sonbahar'] },
  soguk: { label: 'Soğuk', seasons: ['Kış'] },
};
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// G05: günün en yüksek sıcaklığı hava durumuna çevrilir.
export function weatherFromMax(max) {
  if (max >= 23) return 'sicak';
  return max >= 14 ? 'ilik' : 'soguk';
}

export function forecastFor(state, day) {
  const f = state.forecast;
  return f && f.day === day && f.city === state.city ? f : null;
}

// Elle seçim yalnız seçildiği gün geçerlidir. Bugünün tahmini yoksa mevsim elemesi yapılmaz.
export function effectiveWeather(state, day) {
  if (state.manualDay === day) return state.weather;
  const forecast = forecastFor(state, day);
  return forecast ? weatherFromMax(forecast.max) : 'yok';
}

export function readForecast(data) {
  const max = data?.daily?.temperature_2m_max?.[0];
  const min = data?.daily?.temperature_2m_min?.[0];
  if (!Number.isFinite(max) || !Number.isFinite(min)) throw new Error('Hava yanıtı okunamadı');
  // Yağmur: olasılık %50 ve üstü veya 1 mm ve üstü yağış. Bu alanlar yoksa yağmur yok sayılır.
  const chance = data.daily.precipitation_probability_max?.[0];
  const sum = data.daily.precipitation_sum?.[0];
  const rain = (Number.isFinite(chance) && chance >= 50) || (Number.isFinite(sum) && sum >= 1);
  return { max: Math.round(max), min: Math.round(min), rain, ...(Number.isFinite(chance) ? { rainChance: Math.round(chance) } : {}) };
}

// Yağmurda bozulan veya anlamsız kalan parçalar. Sahibin işareti (rainSensitive) varsa o geçerlidir;
// yoksa ada bakılır: süet, nubuk, eskitme, beyaz ayakkabı, güneş gözlüğü.
const lower = (s) => String(s ?? '').toLocaleLowerCase('tr');
export function suitsRain(item) {
  if (item.rainSensitive === true) return false;
  if (item.rainSensitive === false) return true;
  const name = lower(item.name);
  return !(/süet|nubuk|eskitme|güneş gözlüğü/.test(name) || (item.category === 'Ayakkabı' && /beyaz/.test(lower(item.color))));
}

export function outfitPieces(outfit, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const rank = (p) => (p.item ? CATEGORIES.indexOf(p.item.category) : CATEGORIES.length);
  return outfit.itemIds
    .map((id) => ({ id, item: byId.get(id) || null }))
    .sort((a, b) => rank(a) - rank(b));
}

// G11: mevsim etiketi olan bir parça havaya uymuyorsa kombin elenir.
export function isEligible(outfit, items, weather) {
  const wanted = WEATHER[weather]?.seasons;
  if (!wanted) return true;
  return outfitPieces(outfit, items).every(
    ({ item }) => !item || item.seasons.length === 0 || item.seasons.some((s) => wanted.includes(s)),
  );
}

// Aksesuar türü: bir kombinde aynı türden iki parça olmaz (iki gözlük, iki şapka gibi); saat ve bileklik tek tür sayılır.
const KINDS = [['umbrella', /şemsiye/], ['sun', /gözlü[kğ]/], ['hat', /şapka|bere|\bkep\b/], ['scarf', /atkı/],
  ['gloves', /eldiven/], ['belt', /kemer/], ['wrist', /saat|bileklik/], ['bag', /çanta/]];
export function accessoryKind(item) {
  const name = lower(item.name);
  return KINDS.find(([, pattern]) => pattern.test(name))?.[0] || `diğer:${item.id}`;
}
export const isUmbrella = (item) => accessoryKind(item) === 'umbrella';
export const hasUmbrella = (outfit, items) => outfitPieces(outfit, items).some(({ item }) => item && isUmbrella(item));

export const outfitSuitsRain = (outfit, items) => outfitPieces(outfit, items).every(({ item }) => !item || suitsRain(item));

export const signature = (ids) => [...ids].sort().join(',');

// G14: “bir daha önerme” denen kombin ve kirlideki parçayı içeren kombin önerilmez.
export function isWearable(outfit, items, blocked = []) {
  return !blocked.includes(signature(outfit.itemIds))
    && outfitPieces(outfit, items).every(({ item }) => !item?.dirty);
}

// G13: üst ve tek parça 3 gün, alt 1 gün dinlenir. Bugün giyilen sayılmaz.
const REST_DAYS = { Üst: 3, 'Tek parça': 3, Alt: 1 };

export function restingIds(wornLog, items, today) {
  const category = new Map(items.map((i) => [i.id, i.category]));
  const age = (day) => Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
  return new Set((wornLog || []).flatMap(({ day, itemIds }) =>
    itemIds.filter((id) => age(day) > 0 && age(day) <= (REST_DAYS[category.get(id)] || 0))));
}

// G11: en uzun süredir önerilmeyen önceliklidir. Dinlenen parçalı kombin yalnız başka seçenek yoksa gelir.
// wet: yağmur bekleniyorsa yağmura uygun kombinler önceliklidir; hiç yoksa hepsi aday kalır.
// Aday kademeleri. Yağmurda: yağmura uygun ve şemsiyeli, sonra yağmura uygun olanlar. Kuru günde: şemsiyesizler.
// Son kademe her zaman havaya uygun tüm giyilebilir kombinlerdir.
function outfitTiers(outfits, items, weather, blocked = [], wet = false) {
  const fits = outfits.filter((o) => isEligible(o, items, weather) && isWearable(o, items, blocked));
  const tiers = wet
    ? [fits.filter((o) => outfitSuitsRain(o, items) && hasUmbrella(o, items)), fits.filter((o) => outfitSuitsRain(o, items))]
    : [fits.filter((o) => !hasUmbrella(o, items))];
  return [...tiers, fits];
}

export const preferredOutfits = (outfits, items, weather, blocked = [], wet = false) =>
  outfitTiers(outfits, items, weather, blocked, wet).find((list) => list.length) || [];

export function pickSuggestion(outfits, items, weather, excludeId = null, { blocked = [], resting = new Set(), wet = false } = {}) {
  const other = (list) => list.filter((o) => o.id !== excludeId);
  // “Başka öner”: önce en öncelikli kademede başka kombin aranır, yoksa bir sonraki kademeye geçilir.
  const tiers = outfitTiers(outfits, items, weather, blocked, wet);
  const rest = (list) => list.filter((o) => !o.itemIds.some((id) => resting.has(id)));
  const tier = tiers.find((list) => other(list).length) || tiers.find((list) => list.length) || [];
  const pool = [other(rest(tier)), other(tier), rest(tier), tier].find((list) => list.length) || [];
  return [...pool].sort((x, y) => (x.lastSuggested || 0) - (y.lastSuggested || 0))[0] || null;
}

// G12: parçalardan kurallarla kombin üretme (AI yok).
const clash = (a, b) => (a === 'Spor' && b === 'Klasik') || (a === 'Klasik' && b === 'Spor');

// Siyah, beyaz, gri, lacivert, mavi, kahve, bej ve haki her şeyle gider. Diğerleri “vurgu” rengidir
// ve bir kombinde iki farklı vurgu rengi bulunmaz.
const ACCENTS = [
  ['kirmizi', /kırmızı|bordo|şarap/], ['yesil', /yeşil|zeytin/], ['sari', /sarı|hardal/],
  ['turuncu', /turuncu|kiremit/], ['mor', /mor|lila/], ['pembe', /pembe/],
];
export function accentOf(color) {
  const text = String(color || '').toLocaleLowerCase('tr');
  return ACCENTS.find(([, pattern]) => pattern.test(text))?.[0] || null;
}
const colorClash = (a, b) => Boolean(accentOf(a) && accentOf(b) && accentOf(a) !== accentOf(b));

function draw(items, weather, random, wet = false) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  // Hava bilgisi yoksa parçalar birbiriyle uyumlu olsun diye bir mevsim durumu seçilir.
  const profile = WEATHER[weather]?.seasons ? weather : pick(['sicak', 'ilik', 'soguk']);
  const wanted = WEATHER[profile].seasons;
  const fitting = (category) => items.filter((i) => i.category === category
    && (i.seasons.length === 0 || i.seasons.some((s) => wanted.includes(s))));
  const chosen = [];
  // Spor ile klasik ve iki farklı vurgu rengi karışmaz. Uyumlusu yoksa zorunlu parçada herhangi biri alınır, aksesuar atlanır.
  const add = (category, optional = false) => {
    const all = fitting(category);
    const matching = all.filter((i) => chosen.every((c) => !clash(c.style, i.style) && !colorClash(c.color, i.color)));
    const pool = matching.length || optional ? matching : all;
    if (pool.length) chosen.push(pick(pool));
  };

  const pair = fitting('Üst').length > 0 && fitting('Alt').length > 0;
  if (fitting('Tek parça').length && (!pair || random() < 0.2)) add('Tek parça');
  else if (pair) { add('Üst'); add('Alt'); }
  else return null;
  add('Ayakkabı');
  if (profile !== 'sicak') add('Dış giyim');
  // Aksesuarlarla kombin 6 parçaya tamamlanır (en az 1, en çok 3). Aynı türden ikinci aksesuar olmaz.
  // Şemsiye yalnız yağmurda gelir ve yağmurda mümkünse ilk seçilir.
  const kinds = new Set();
  const accessories = fitting('Aksesuar').filter((i) => wet || !isUmbrella(i));
  const extra = Math.min(3, Math.max(1, 6 - chosen.length));
  for (let n = 0; n < extra; n += 1) {
    const free = accessories.filter((i) => !kinds.has(accessoryKind(i))
      && chosen.every((c) => !clash(c.style, i.style) && !colorClash(c.color, i.color)));
    const umbrellas = wet && n === 0 ? free.filter(isUmbrella) : [];
    const pool = umbrellas.length ? umbrellas : free;
    if (!pool.length) break;
    const next = pick(pool);
    kinds.add(accessoryKind(next));
    chosen.push(next);
  }
  return chosen.length >= 2 ? chosen.map((c) => c.id) : null;
}

// avoid: kayıtlı veya yakın zamanda gösterilmiş parça listeleri. Başka seçenek yoksa tekrar edilir.
// blocked (“bir daha önerme”) ve kirlideki parça hiç kullanılmaz; dinlenen parça yalnız mecbur kalınca.
export function composeOutfit(items, weather, avoid = [], random = Math.random, { blocked = [], resting = new Set(), wet = false } = {}) {
  const seen = new Set(avoid.map(signature));
  const clean = items.filter((i) => !i.dirty);
  const dry = wet ? clean.filter(suitsRain) : [];
  // Yağmurda önce yağmura uygun parçalardan denenir; olmazsa tüm parçalara dönülür.
  const pools = [...(wet ? [dry.filter((i) => !resting.has(i.id)), dry] : []), clean.filter((i) => !resting.has(i.id)), clean];
  let repeat = null;
  for (const pool of pools) {
    for (let n = 0; n < 60; n += 1) {
      const ids = draw(pool, weather, random, wet);
      if (!ids || blocked.includes(signature(ids))) continue;
      if (!seen.has(signature(ids))) return ids;
      repeat = ids;
    }
    if (repeat) return repeat;
  }
  return null;
}

// “Neden bu?” notu: kombinin hava, yağmur ve aksesuar bağlamında neden seçildiğini kısa anlatır.
// forecast yalnız otomatik havada verilir (elle seçilen havada sıcaklık sayısı gösterilmez).
export function explainOutfit(pieces, { weather = 'yok', forecast = null, wet = false } = {}) {
  const parts = [];
  const names = pieces.map((i) => lower(i.name));
  const has = (re) => names.some((n) => re.test(n));
  const outer = pieces.some((i) => i.category === 'Dış giyim');
  const label = WEATHER[weather]?.label;
  const head = forecast ? `${forecast.max}° ${lower(label)}` : `${label} gün`;
  if (weather === 'soguk') {
    const warm = [outer && 'dış giyim', has(/atkı/) && 'atkı', has(/şapka|bere/) && 'şapka', has(/eldiven/) && 'eldiven', has(/bot/) && 'bot'].filter(Boolean);
    parts.push(`${head}: ${warm.length ? `${warm.join(', ').replace(/, ([^,]*)$/, ' ve $1')} sıcak tutar` : 'kalın parçalar seçildi'}.`);
  } else if (weather === 'ilik') {
    parts.push(`${head}: ${outer ? 'ince bir katman yeterli' : 'hafif parçalar yeterli'}.`);
  } else if (weather === 'sicak') {
    parts.push(`${head}: hafif ve nefes alan parçalar seçildi.`);
  } else {
    parts.push('Hava bilgisi yok, parçalar birbirine uyumlu seçildi.');
  }
  if (wet) {
    parts.push(pieces.some(isUmbrella) ? 'Yağmur ihtimali var: şemsiye de yanında.'
      : pieces.every(suitsRain) ? 'Yağmur ihtimali var: ıslanınca bozulan parça yok.'
        : 'Yağmur ihtimali var, süet ve beyaz parçalara dikkat.');
  }
  const accessory = pieces.find((i) => accessoryKind(i) === 'wrist');
  if (accessory) parts.push(`${accessory.name} kombini tamamlıyor.`);
  const styles = new Set(pieces.map((i) => i.style).filter(Boolean));
  if (styles.size === 1) parts.push(`Hepsi ${lower([...styles][0])} tarzda.`);
  return parts.slice(0, 3).join(' ');
}

// G03: asistana yalnız temiz örnek parçaların yazılı bilgisi gider.
// Fotoğraflar ve sahibin eklediği veya değiştirdiği parçalar gitmez.
export function assistantItems(items) {
  return items.filter((i) => i.sample === true && !i.dirty)
    .map(({ id, name, category, color, seasons, style }) => ({ id, name, category, color, seasons, style }));
}

// Fotoğraftaki baskın rengin adı. Kaba bir tahmindir, kullanıcı değiştirebilir.
export function colorName(r, g, b) {
  const [max, min] = [Math.max(r, g, b) / 255, Math.min(r, g, b) / 255];
  const light = (max + min) / 2;
  const chroma = max - min;
  if (light < 0.12) return 'Siyah';
  if (chroma < 0.08) return light < 0.22 ? 'Siyah' : light > 0.8 ? 'Beyaz' : 'Gri';
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const sector = max === x ? ((y - z) / chroma + 6) % 6 : max === y ? (z - x) / chroma + 2 : (x - y) / chroma + 4;
  const hue = sector * 60;
  if (hue < 15 || hue >= 345) return light < 0.32 ? 'Bordo' : 'Kırmızı';
  if (hue < 65) {
    if (light < 0.4) return hue < 48 ? 'Kahverengi' : 'Haki';
    if (light > 0.6 && chroma < 0.35) return 'Bej';
    return hue < 40 ? 'Turuncu' : 'Sarı';
  }
  if (hue < 170) return light < 0.38 && chroma < 0.25 ? 'Haki' : 'Yeşil';
  if (hue < 260) return light < 0.3 ? 'Lacivert' : 'Mavi';
  return hue < 295 ? 'Mor' : 'Pembe';
}

// rgba: canvas piksel dizisi. Kenarlar zemin sayılır; ortadaki zeminden farklı piksellerin rengi sayılır.
export function dominantColor(rgba, width, height) {
  const at = (x, y) => [0, 1, 2].map((c) => rgba[(y * width + x) * 4 + c]);
  const border = [];
  for (let x = 0; x < width; x += 1) border.push(at(x, 0), at(x, height - 1));
  for (let y = 0; y < height; y += 1) border.push(at(0, y), at(width - 1, y));
  const ground = [0, 1, 2].map((c) => border.map((p) => p[c]).sort((a, b) => a - b)[border.length >> 1]);
  const middle = [];
  for (let y = Math.floor(height * 0.2); y < height * 0.8; y += 1) {
    for (let x = Math.floor(width * 0.2); x < width * 0.8; x += 1) middle.push(at(x, y));
  }
  const apart = middle.filter((p) => p.reduce((sum, v, c) => sum + Math.abs(v - ground[c]), 0) > 45);
  const pixels = apart.length > middle.length * 0.08 ? apart : middle;
  const counts = {};
  for (const p of pixels) {
    const name = colorName(...p);
    counts[name] = (counts[name] || 0) + 1;
  }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
}

export const defaultName = (color, category) => `${color || 'Yeni'} ${category.toLocaleLowerCase('tr')}`;

// Dosya biçimi uzantıdan değil içerikten okunur.
export function sniffImageType(bytes) {
  const at = (offset, sig) => sig.every((v, i) => bytes[offset + i] === v);
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return null;
}

export function fitWithin(width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// 3. ve 4. sürümde parçalar aynıdır. Ilık ile sıcağı ayıran mevsim etiketleri ve ılık kombinleri yenilenir.
// Sahibin değiştirdiği etiket veya kombine dokunulmaz, silinen örnek geri gelmez.
const SHORT_SLEEVED = ['z25', 'z28', 'z38', 'z41', 'z42', 'z43', 'z44', 'z45'];
const WARM_JACKETS = ['z11', 'z15'];
const OLD_MILD = {
  zo6: '21,41,60,82,99', zo7: '14,58,71,81', zo8: '17,44,73,95', zo9: '19,54,64,94', zo10: '17,25,60,82',
  zo36: '21,45,73,82', zo37: '21,53,71,81', zo38: '14,45,60,94', zo39: '14,38,69,92', zo40: '17,44,60,95', zo41: '19,43,60,94',
};

function refreshSample(saved, fresh) {
  const wasDefault = (i) => (SHORT_SLEEVED.includes(i.id) && i.seasons.join() === 'İlkbahar,Yaz,Sonbahar')
    || (WARM_JACKETS.includes(i.id) && i.seasons.join() === 'Sonbahar,Kış');
  const byId = new Map(fresh.items.map((i) => [i.id, i]));
  const items = saved.items.map((i) => (i.sample && wasDefault(i) ? { ...i, seasons: [...byId.get(i.id).seasons] } : i));

  const unchanged = (o) => OLD_MILD[o.id] === o.itemIds.map((id) => id.slice(1)).sort((a, b) => a - b).join();
  const newer = new Map(fresh.outfits.map((o) => [o.id, o]));
  const outfits = saved.outfits.map((o) => (unchanged(o)
    ? { ...o, name: newer.get(o.id).name, itemIds: newer.get(o.id).itemIds }
    : o));
  const have = new Set(items.map((i) => i.id));
  const firstNew = saved.sampleVersion === 3 ? 16 : 42;
  const added = fresh.outfits.filter((o) => Number(o.id.slice(2)) >= firstNew
    && o.itemIds.every((id) => have.has(id) || V7_NEW.includes(id) || V8_NEW.includes(id)));
  return { ...saved, items, outfits: [...outfits, ...added], today: null, sampleVersion: 5 };
}

// 6. sürüm: dış bağlantıdan gösterilen örnek fotoğraflar yerel dosyalarla değişir.
// Sahibin kendi seçtiği fotoğraf ve adlar kalır; kaldırılan 19 numaralı ürünün kombinleri yenilenir.
const RENAMED_V6 = { z28: 'Balık nakışlı gömlek', z38: 'Yazılı tişört', z44: 'Fermuarlı triko polo', z59: 'Bol eşofman altı', z61: 'Jogger pantolon' };
const OLD_WITH_Z19 = { zo9: '19,54,64,94', zo41: '19,58,60,94', zo42: '19,53,69,81,101' };

function upgradePhotos(saved, fresh) {
  const byId = new Map(fresh.items.map((i) => [i.id, i]));
  const isSampleZ = (i) => i.sample === true && /^z\d+$/.test(i.id);
  const items = saved.items
    .filter((i) => !isSampleZ(i) || byId.has(i.id))
    .map((i) => {
      if (!isSampleZ(i)) return i;
      const next = byId.get(i.id);
      const hotlink = typeof i.image === 'string' && i.image.startsWith('https://');
      return {
        ...i,
        name: i.name === RENAMED_V6[i.id] ? next.name : i.name,
        ...(hotlink ? { image: next.image, thumb: next.thumb } : {}),
      };
    });
  const newer = new Map(fresh.outfits.map((o) => [o.id, o]));
  const sameAsOld = (o) => OLD_WITH_Z19[o.id] === o.itemIds.map((id) => id.slice(1)).sort((a, b) => a - b).join();
  const outfits = saved.outfits.map((o) => (sameAsOld(o)
    ? { ...o, name: newer.get(o.id).name, itemIds: [...newer.get(o.id).itemIds] }
    : o));
  return { ...saved, items, outfits, sampleVersion: 6 };
}

// 7. sürüm: 5 saat ve 3 bileklik eklenir; dokunulmamış örnek kombinlere uygun olan eklenir.
const V7_NEW = ['z110', 'z111', 'z112', 'z113', 'z114', 'z115', 'z116', 'z117'];

function addWatches(saved, fresh) {
  const have = new Set(saved.items.map((i) => i.id));
  const items = [...saved.items, ...fresh.items.filter((i) => V7_NEW.includes(i.id) && !have.has(i.id))];
  const newer = new Map(fresh.outfits.map((o) => [o.id, o]));
  // Sahibin değiştirdiği kombine dokunulmaz: yalnız örnek parçalarıyla birebir aynı olanlar yenilenir.
  // Güncel örnek kombin = eski parçalar + saat/bileklik + 8. sürümde eklenenler. Saatsiz hâlinin başı sahibinkiyle aynıysa yenilenir.
  const untouched = (o, n) => {
    const base = n ? n.itemIds.filter((id) => !V7_NEW.includes(id)) : [];
    return o.itemIds.length >= 4 && o.itemIds.length <= base.length && o.itemIds.every((id, k) => id === base[k]);
  };
  const outfits = saved.outfits.map((o) => (untouched(o, newer.get(o.id)) ? { ...o, itemIds: [...newer.get(o.id).itemIds] } : o));
  return { ...saved, items, outfits, sampleVersion: 7 };
}

// 8. sürüm: 8 yeni aksesuar eklenir, 45 örnek kombin tam 6 parçaya tamamlanır (yalnız parça eklenir, çıkarılmaz).
// Sahibin değiştirdiği kombine dokunulmaz: yalnız parçaları örnekteki ilk parçalarla birebir aynı olanlar tamamlanır.
const V8_NEW = ['z118', 'z119', 'z120', 'z121', 'z122', 'z123', 'z124', 'z125'];

function addAccessories(saved, fresh) {
  const have = new Set(saved.items.map((i) => i.id));
  const items = [...saved.items, ...fresh.items.filter((i) => V8_NEW.includes(i.id) && !have.has(i.id))];
  const newer = new Map(fresh.outfits.map((o) => [o.id, o]));
  const untouched = (o, n) => n && o.itemIds.length >= 4 && o.itemIds.length <= n.itemIds.length
    && o.itemIds.every((id, k) => id === n.itemIds[k]);
  const outfits = saved.outfits.map((o) => (untouched(o, newer.get(o.id)) ? { ...o, itemIds: [...newer.get(o.id).itemIds] } : o));
  return { ...saved, items, outfits, sampleVersion: fresh.sampleVersion };
}

// Kayıtlı eski örnekleri (çizimler s…, ilk fotoğraflar e…) yeni örneklerle değiştirir.
// Sahibin kendi parçaları ve kombinleri, kombinlerinde kullandığı eski örneklerle korunur.
export function upgradeSample(saved, fresh) {
  if (saved.sampleVersion >= fresh.sampleVersion) return saved;
  if (saved.sampleVersion >= 3 && saved.sampleVersion <= 7) {
    let state = saved;
    if (state.sampleVersion <= 4) state = refreshSample(state, fresh);
    if (state.sampleVersion === 5) state = upgradePhotos(state, fresh);
    if (state.sampleVersion === 6) state = addWatches(state, fresh);
    return addAccessories(state, fresh);
  }
  const oldId = (id) => /^[se]\d+$/.test(id);
  const isOld = (i) => i.sample === true && oldId(i.id);
  // Eski örneği kalmamış gardırop bilerek boşaltılmıştır, doldurulmaz.
  if (!saved.items.some(isOld)) return { ...saved, sampleVersion: fresh.sampleVersion };

  const ownOutfits = saved.outfits.filter((o) => !/^[ko]\d+$/.test(o.id) || !o.itemIds.every(oldId));
  const used = new Set(ownOutfits.flatMap((o) => o.itemIds));
  const ownItems = saved.items.filter((i) => !isOld(i) || used.has(i.id));
  return {
    ...saved,
    items: [...ownItems, ...fresh.items],
    outfits: [...ownOutfits, ...fresh.outfits],
    today: null,
    sampleVersion: fresh.sampleVersion,
  };
}

export function buildExport(state, now = new Date()) {
  return {
    format: 'ahenk-export',
    version: 1,
    exportedAt: now.toISOString(),
    items: state.items,
    outfits: state.outfits,
    preferences: { city: state.city },
    wornLog: state.wornLog || [],
    blocked: state.blocked || [],
  };
}

// G07: paket dışarıdan gelen veridir; beklenen biçimde değilse hiçbir şey yüklenmez.
export function readExport(pack) {
  const text = (v) => typeof v === 'string';
  const texts = (v) => Array.isArray(v) && v.every(text);
  const image = (v) => v === null || v === undefined || (text(v) && /^(data:image\/(jpeg|png|webp);|https:\/\/)/.test(v));
  const ok = pack?.format === 'ahenk-export' && pack.version === 1
    && Array.isArray(pack.items) && pack.items.every((i) => text(i?.id) && text(i.name) && CATEGORIES.includes(i.category)
      && texts(i.seasons) && image(i.image) && image(i.thumb))
    && Array.isArray(pack.outfits) && pack.outfits.every((o) => text(o?.id) && text(o.name) && texts(o.itemIds))
    && text(pack.preferences?.city)
    && (pack.wornLog === undefined || (Array.isArray(pack.wornLog) && pack.wornLog.every((w) => text(w?.day) && texts(w.itemIds))))
    && (pack.blocked === undefined || texts(pack.blocked));
  if (!ok) throw new Error('Tanınmayan paket');
  return {
    items: pack.items, outfits: pack.outfits, city: pack.preferences.city,
    wornLog: pack.wornLog || [], blocked: pack.blocked || [],
  };
}
