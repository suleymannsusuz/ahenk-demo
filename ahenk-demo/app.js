import {
  CATEGORIES, SEASONS, STYLES, WEATHER, MAX_FILE_BYTES,
  outfitPieces, outfitSuitsRain, suitsRain, explainOutfit, hasUmbrella, preferredOutfits, isEligible, pickSuggestion, sniffImageType, fitWithin, buildExport, upgradeSample, composeOutfit, assistantItems,
  forecastFor, effectiveWeather, readForecast,
  signature, isWearable, restingIds, dominantColor, defaultName, readExport,
} from './logic.js';
import { sampleState } from './sample.js';

// ---------- depolama (yalnızca bu tarayıcıda) ----------
const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('ahenk-demo', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('kv');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function tx(mode, run) {
  const conn = await db;
  return new Promise((resolve, reject) => {
    const t = conn.transaction('kv', mode);
    const req = run(t.objectStore('kv'));
    t.oncomplete = () => resolve(req.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

let state;
let wardrobeTab = 'items';
let itemFilter = 'Tümü';
let outfitFilter = 'Tümü';
let search = '';

async function save() {
  try {
    await tx('readwrite', (s) => s.put(state, 'state'));
    return true;
  } catch {
    toast('Kaydedilemedi. Tarayıcı depolaması dolu veya kapalı olabilir.');
    return false;
  }
}

// Kayıt başarısız olursa bellekteki durum geri alınır.
async function commit(change) {
  const before = structuredClone(state);
  change();
  if (await save()) return true;
  state = before;
  return false;
}

// ---------- küçük yardımcılar ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const $ = (sel) => document.querySelector(sel);
const uid = () => crypto.randomUUID();
const dayKey = () => new Date().toLocaleDateString('sv-SE');

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

function confirmButton(label, confirmLabel, action) {
  const btn = h('button', { type: 'button', class: 'btn danger' }, label);
  let armed = false;
  btn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      btn.textContent = confirmLabel;
      return;
    }
    action();
  });
  return btn;
}

function picture(item, src) {
  if (!item) return h('div', { class: 'placeholder' }, 'Silinmiş parça');
  if (!src) return h('div', { class: 'placeholder' }, `Fotoğraf yok: ${item.name}`);
  // Örnek fotoğraflar kareye kırpılır; sahibin yüklediği fotoğraf kırpılmaz.
  const img = h('img', {
    src, alt: item.name, loading: 'lazy', class: src.startsWith('data:') ? null : 'cover',
    onerror: () => img.replaceWith(h('div', { class: 'placeholder' }, `Fotoğraf yüklenemedi: ${item.name}`)),
  });
  return img;
}

function collage(outfit) {
  const pieces = outfitPieces(outfit, state.items);
  return h('div', { class: `collage n${Math.min(pieces.length, 6)}` },
    pieces.map(({ item }) => h('figure', {}, picture(item, item?.image))));
}

function pieceList(outfit) {
  return h('ul', { class: 'pieces' }, outfitPieces(outfit, state.items).map(({ item }) =>
    h('li', {}, item ? `${item.category}: ${item.name}` : 'Silinmiş parça')));
}

function chips(name, options, selected, type) {
  return h('div', { class: 'chips' }, options.map((o) =>
    h('label', { class: 'chip' },
      h('input', { type, name, value: o, checked: selected.includes(o) }),
      h('span', {}, o))));
}

// Yatay kaydırılan tek seçimli süzgeç.
function filterBar(label, options, selected, onPick) {
  const bar = h('div', { class: 'filters', role: 'group', 'aria-label': label }, options.map((option) => h('button', {
    type: 'button', class: 'pill', 'aria-pressed': String(option === selected),
    onclick: () => {
      for (const b of bar.children) b.setAttribute('aria-pressed', String(b.textContent === option));
      onPick(option);
    },
  }, option)));
  return bar;
}

function openSheet(title, ...content) {
  const sheet = $('#sheet');
  sheet.replaceChildren(
    h('header', {},
      h('h2', { id: 'sheet-title' }, title),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => sheet.close() }, 'Kapat')),
    ...content);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

// ---------- görsel işleme ----------
async function processPhoto(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('Dosya 10 MB sınırını aşıyor.');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!sniffImageType(head)) throw new Error('Yalnızca JPEG, PNG veya WebP fotoğraf eklenebilir.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Fotoğraf açılamadı. Dosya bozuk olabilir.');
  }
  // Yeniden çizim EXIF ve konum bilgisini dışarıda bırakır.
  const render = (maxEdge) => {
    const size = fitWithin(bitmap.width, bitmap.height, maxEdge);
    const canvas = h('canvas', { width: size.width, height: size.height });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const webp = canvas.toDataURL('image/webp', 0.85);
    // WebP üretemeyen tarayıcıda JPEG kullanılır.
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
  };
  const sample = h('canvas', { width: 48, height: 48 }).getContext('2d', { willReadFrequently: true });
  sample.fillStyle = '#fff';
  sample.fillRect(0, 0, 48, 48);
  sample.drawImage(bitmap, 0, 0, 48, 48);
  const color = dominantColor(sample.getImageData(0, 0, 48, 48).data, 48, 48);
  const result = { image: render(1600), thumb: render(400), color };
  bitmap.close();
  return result;
}

// ---------- kıyafet formu ----------
function itemForm(existing) {
  let photo = existing ? { image: existing.image, thumb: existing.thumb } : { image: null, thumb: null };
  let busy = false;
  let newPhoto = false;
  const preview = h('div', { class: 'preview' });
  const error = h('p', { class: 'error', role: 'alert' });
  const showPreview = () => preview.replaceChildren(
    photo.thumb ? h('img', { src: photo.thumb, alt: 'Seçilen fotoğraf' }) : h('div', { class: 'placeholder' }, 'Fotoğraf yok'));
  showPreview();

  const submit = h('button', { type: 'submit', class: 'btn primary' }, 'Kaydet');
  const file = h('input', {
    type: 'file', id: 'photo', accept: 'image/jpeg,image/png,image/webp',
    onchange: async () => {
      if (!file.files[0]) return;
      busy = true;
      submit.disabled = true;
      error.textContent = 'Fotoğraf hazırlanıyor…';
      try {
        const { color, ...images } = await processPhoto(file.files[0]);
        photo = images;
        newPhoto = true;
        const colorInput = form.querySelector('#color');
        if (!colorInput.value.trim()) colorInput.value = color;
        error.textContent = '';
        showPreview();
      } catch (e) {
        error.textContent = e.message;
        file.value = '';
      }
      busy = false;
      submit.disabled = false;
    },
  });

  const wetBefore = Boolean(existing) && !suitsRain(existing);
  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(form);
      const category = data.get('category');
      const color = data.get('color').trim();
      const record = {
        ...existing, ...photo,
        id: existing?.id || uid(),
        name: data.get('name').trim() || defaultName(color, category),
        category,
        color,
        seasons: data.getAll('season'),
        style: data.get('style'),
        dirty: data.get('dirty') === 'on',
      };
      // Yağmur işareti yalnız sahibin açık tercihi varsa saklanır; yoksa ada bakılır.
      const wet = data.get('wet') === 'on';
      delete record.rainSensitive;
      if (wet) record.rainSensitive = true;
      else if (wetBefore) record.rainSensitive = false;
      // Yalnız “kirlide” işareti değişen örnek parça örnek kalır; içeriği değişen asistana gönderilmez.
      const untouched = existing && !newPhoto && existing.seasons.join() === record.seasons.join()
        && ['name', 'category', 'color', 'style'].every((k) => existing[k] === record[k]);
      record.sample = untouched ? existing.sample : false;
      submit.disabled = true;
      const ok = await commit(() => {
        if (existing) state.items = state.items.map((i) => (i.id === record.id ? record : i));
        else state.items.unshift(record);
      });
      submit.disabled = false;
      if (ok) { $('#sheet').close(); render(); toast('Kaydedildi.'); }
      else error.textContent = 'Kaydedilemedi. Tarayıcı depolaması dolu veya kapalı olabilir.';
    },
  },
    preview,
    h('label', { for: 'photo' }, 'Fotoğraf'), file,
    h('label', { for: 'name' }, 'Ad'),
    h('input', { id: 'name', name: 'name', maxlength: 60, value: existing?.name || '', autocomplete: 'off', placeholder: 'Boş kalırsa renk ve kategori yazılır' }),
    h('label', { for: 'category' }, 'Kategori'),
    h('select', { id: 'category', name: 'category' },
      CATEGORIES.map((c) => h('option', { value: c, selected: existing?.category === c }, c))),
    h('label', { for: 'color' }, 'Renk'),
    h('input', { id: 'color', name: 'color', maxlength: 30, value: existing?.color || '', autocomplete: 'off' }),
    h('fieldset', {}, h('legend', {}, 'Mevsim'), chips('season', SEASONS, existing?.seasons || [], 'checkbox')),
    h('fieldset', {}, h('legend', {}, 'Tarz'), chips('style', STYLES, [existing?.style || 'Günlük'], 'radio')),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'dirty', checked: existing?.dirty }),
      'Kirlide (yıkanana kadar önerilmez)'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'wet', checked: wetBefore }),
      'Islanınca bozulur (yağmurda önerilmez)'),
    error,
    h('div', { class: 'actions' }, submit,
      existing && confirmButton('Sil', 'Silmeyi onayla', async () => {
        if (await commit(() => { state.items = state.items.filter((i) => i.id !== existing.id); })) {
          $('#sheet').close(); render(); toast('Parça silindi.');
        }
      })));
  openSheet(existing ? 'Parçayı düzenle' : 'Parça ekle', form);
}

// ---------- toplu ekleme ----------
const SEASON_CHOICES = [['', 'Her mevsim'], ['Yaz', 'Yaz'], ['İlkbahar,Sonbahar', 'İlkbahar ve sonbahar'], ['Kış', 'Kış']];
const BATCH_LIMIT = 20;

async function batchForm(files) {
  const rows = [];
  const status = h('p', { class: 'muted', role: 'status' }, 'Fotoğraflar hazırlanıyor…');
  const list = h('div', {});
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn primary', disabled: true }, 'Hepsini kaydet');
  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const missing = rows.find((row) => !row.category.value);
      if (missing) { error.textContent = 'Her parça için kategori seç.'; missing.category.focus(); return; }
      submit.disabled = true;
      const records = rows.map((row) => ({
        id: uid(),
        name: defaultName(row.color.value.trim(), row.category.value),
        category: row.category.value,
        color: row.color.value.trim(),
        seasons: row.season.value ? row.season.value.split(',') : [],
        style: 'Günlük',
        image: row.photo.image,
        thumb: row.photo.thumb,
        sample: false,
      }));
      if (await commit(() => { state.items.unshift(...records); })) {
        itemFilter = 'Tümü';
        $('#sheet').close(); render(); toast(`${records.length} parça eklendi.`);
      } else {
        error.textContent = 'Kaydedilemedi. Tarayıcı depolaması dolu olabilir.';
        submit.disabled = false;
      }
    },
  }, status, list, error, h('div', { class: 'actions sticky' }, submit));
  openSheet('Toplu parça ekle', form);

  let failed = 0;
  for (const file of files.slice(0, BATCH_LIMIT)) {
    let photo;
    try {
      photo = await processPhoto(file);
    } catch {
      failed += 1;
      continue;
    }
    const n = rows.length + 1;
    const row = {
      photo,
      category: h('select', { 'aria-label': `${n}. parçanın kategorisi` },
        h('option', { value: '' }, 'Kategori seç'), CATEGORIES.map((c) => h('option', { value: c }, c))),
      color: h('input', { maxlength: 30, value: photo.color, autocomplete: 'off', 'aria-label': `${n}. parçanın rengi` }),
      season: h('select', { 'aria-label': `${n}. parçanın mevsimi` }, SEASON_CHOICES.map(([v, label]) => h('option', { value: v }, label))),
    };
    rows.push(row);
    list.append(h('div', { class: 'batch' },
      h('img', { src: photo.thumb, alt: `${n}. fotoğraf` }),
      h('div', {}, row.category, row.color, row.season)));
  }
  const skipped = Math.max(0, files.length - BATCH_LIMIT);
  status.textContent = [
    `${rows.length} fotoğraf hazır. Kategoriyi seç, rengi kontrol et.`,
    failed && `${failed} dosya açılamadı.`,
    skipped && `Bir seferde en çok ${BATCH_LIMIT} fotoğraf alınır, ${skipped} tanesi atlandı.`,
  ].filter(Boolean).join(' ');
  submit.disabled = rows.length === 0;
}

// ---------- kombin formu ----------
function outfitForm(existing) {
  const picked = new Set(existing?.itemIds.filter((id) => state.items.some((i) => i.id === id)) || []);
  const live = h('div', { 'aria-live': 'polite' });
  const error = h('p', { class: 'error', role: 'alert' });
  const refresh = () => live.replaceChildren(picked.size
    ? collage({ itemIds: [...picked] })
    : h('p', { class: 'muted' }, 'Parça seçtikçe kolaj burada oluşur.'));
  refresh();

  const grid = h('div', { class: 'grid small' }, state.items.map((item) => {
    const btn = h('button', {
      type: 'button', class: 'tile', 'aria-pressed': String(picked.has(item.id)),
      onclick: () => {
        if (picked.has(item.id)) picked.delete(item.id);
        else if (picked.size >= 6) { error.textContent = 'Bir kombinde en çok 6 parça olabilir.'; return; }
        else picked.add(item.id);
        error.textContent = '';
        btn.setAttribute('aria-pressed', String(picked.has(item.id)));
        refresh();
      },
    }, picture(item, item.thumb), h('span', {}, item.name));
    btn.dataset.category = item.category;
    return btn;
  }));
  const present = CATEGORIES.filter((c) => state.items.some((i) => i.category === c));
  const showCategory = (category) => {
    for (const tile of grid.children) tile.hidden = category !== 'Tümü' && tile.dataset.category !== category;
  };
  const first = !existing && present.includes('Üst') ? 'Üst' : 'Tümü';
  showCategory(first);

  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const name = new FormData(form).get('name').trim();
      if (!name) { error.textContent = 'Kombine bir ad ver.'; return; }
      if (picked.size < 2) { error.textContent = 'En az 2 parça seç.'; return; }
      const record = { source: 'elle', lastSuggested: 0, ...existing, id: existing?.id || uid(), name, itemIds: [...picked] };
      const ok = await commit(() => {
        if (existing) state.outfits = state.outfits.map((o) => (o.id === record.id ? record : o));
        else state.outfits.unshift(record);
      });
      if (ok) { $('#sheet').close(); wardrobeTab = 'outfits'; render(); toast('Kombin kaydedildi.'); }
      else error.textContent = 'Kaydedilemedi. Tarayıcı depolaması dolu veya kapalı olabilir.';
    },
  },
    live,
    h('label', { for: 'outfit-name' }, 'Kombin adı'),
    h('input', { id: 'outfit-name', name: 'name', maxlength: 60, value: existing?.name || '', autocomplete: 'off' }),
    filterBar('Kategori', ['Tümü', ...present], first, showCategory),
    grid, error,
    h('div', { class: 'actions sticky' }, h('button', { type: 'submit', class: 'btn primary' }, 'Kombini kaydet'),
      existing && confirmButton('Sil', 'Silmeyi onayla', async () => {
        if (await commit(() => { state.outfits = state.outfits.filter((o) => o.id !== existing.id); })) {
          $('#sheet').close(); render(); toast('Kombin silindi.');
        }
      })));
  openSheet(existing ? 'Kombini düzenle' : 'Kombin oluştur', form);
}

// ---------- hava durumu (Open-Meteo, yalnız şehir adı gider) ----------
let weatherJob = null;
let weatherError = null;

const onToday = () => !['#gardirop', '#asistan', '#ayarlar'].includes(location.hash);

async function fetchForecast(city) {
  const get = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('Hava servisi yanıt vermedi');
    return res.json();
  };
  const found = await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const place = found.results?.[0];
  if (!place) throw new Error('Şehir bulunamadı');
  return readForecast(await get('https://api.open-meteo.com/v1/forecast?daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum'
    + `&timezone=auto&forecast_days=1&latitude=${place.latitude}&longitude=${place.longitude}`));
}

// Günde ve şehir başına bir kez alınır. Hata sonrası bir dakika yeniden denenmez.
function refreshWeather() {
  const recentlyFailed = weatherError?.city === state.city && Date.now() - weatherError.at < 60000;
  if (forecastFor(state, dayKey()) || recentlyFailed) return null;
  weatherJob ||= (async () => {
    const city = state.city;
    try {
      const forecast = await fetchForecast(city);
      if (!await commit(() => { state.forecast = { ...forecast, city, day: dayKey() }; })) throw new Error('Kaydedilemedi');
      weatherError = null;
    } catch (e) {
      weatherError = { city, at: Date.now(), notFound: e.message === 'Şehir bulunamadı' };
    }
    weatherJob = null;
    if (onToday()) render();
  })();
  return weatherJob;
}

// Hava notu, uygulamanın sana konuştuğu kısa bir mesaj gibi yazılır.
const LEAD = {
  soguk: 'Seni sıcak tutacak bir kombin seçtim',
  ilik: 'Bu havaya uygun, rahat bir kombin seçtim',
  sicak: 'Seni serin tutacak, hafif bir kombin seçtim',
};
function advice(outfit, rain) {
  const lead = outfit && LEAD[state.weather];
  if (!lead) return '';
  if (!rain) return ` ${lead}.`;
  if (!hasUmbrella(outfit, state.items)) return ` ${lead}; yağmur için şemsiye almayı unutma.`;
  return state.weather === 'soguk' ? ' Seni sıcak ve kuru tutacak bir kombin seçtim; şemsiyeni unutma.' : ` ${lead}; şemsiyeni unutma.`;
}
const bubble = (icon, ...text) => h('div', { class: 'sohbet hava-notu' }, h('span', { class: 'ik', 'aria-hidden': 'true' }, icon), h('p', {}, ...text));

function weatherNote(outfit) {
  if (state.manualDay === dayKey()) {
    return bubble({ sicak: '☀️', ilik: '⛅', soguk: '🧣' }[state.weather] || '🌤️', `Havayı elle seçtin.${advice(outfit, false)} Yarın yeniden otomatik olur.`);
  }
  const forecast = forecastFor(state, dayKey());
  if (forecast) {
    const rain = forecast.rain ? `, yağmur bekleniyor${forecast.rainChance ? ` (%${forecast.rainChance})` : ''}` : '';
    const icon = forecast.rain ? '☔' : { sicak: '☀️', ilik: '⛅', soguk: '🧣' }[state.weather] || '🌤️';
    // Kaynak satırı bölünmez: satır sonunda tek başına nokta kalmaz.
    return bubble(icon, `Bugün hava ${forecast.min}° ile ${forecast.max}° arasında${rain}.${advice(outfit, forecast.rain)}`,
      h('small', { class: 'kaynak' }, ' Hava: ', h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo')));
  }
  if (!weatherError) return h('p', { class: 'muted hava-notu' }, 'Hava alınıyor…');
  return h('p', { class: 'muted hava-notu' }, weatherError.notFound
    ? `“${state.city}” bulunamadı. Ayarlar’dan şehri düzelt veya havayı elle seç.`
    : 'Hava alınamadı. Listeden elle seçebilirsin.');
}

// ---------- ekranlar ----------
const wetToday = () => forecastFor(state, dayKey())?.rain === true;
const rules = () => ({ blocked: state.blocked || [], resting: restingIds(state.wornLog, state.items, dayKey()), wet: wetToday() });

// “Neden bu?” notu. Elle seçilen havada sıcaklık sayısı gösterilmez.
const reasonFor = (outfit) => explainOutfit(
  outfitPieces(outfit, state.items).map((p) => p.item).filter(Boolean),
  { weather: state.weather, forecast: state.manualDay === dayKey() ? null : forecastFor(state, dayKey()), wet: wetToday() },
);

// Yağmurda şemsiyeli ve yağmura uygun, kuru günde şemsiyesiz kombin varsa bugünün önerisi de ona uymalı;
// öyle kombin yoksa mevcut öneri kalır (sürekli değişmesin).
const rainOk = (o) => {
  if (o.composed) return wetToday() ? outfitSuitsRain(o, state.items) : !hasUmbrella(o, state.items);
  return preferredOutfits(state.outfits, state.items, state.weather, state.blocked, wetToday()).some((x) => x.id === o.id);
};
const wornToday = () => (state.wornLog || []).find((w) => w.day === dayKey());
const isWornToday = (ids) => Boolean(wornToday()) && signature(wornToday().itemIds) === signature(ids);
const withoutToday = () => (state.wornLog || []).filter((w) => w.day !== dayKey());

// G13: günde bir kombin “giyildi” sayılır; yenisi eskisinin yerine geçer.
function wear(ids, today) {
  return commit(() => {
    state.wornLog = [{ day: dayKey(), itemIds: ids }, ...withoutToday()].slice(0, 60);
    state.today = today;
  });
}

function block(ids) {
  return commit(() => { state.blocked = [...new Set([...(state.blocked || []), signature(ids)])]; });
}

const unblock = (ids) => commit(() => { state.blocked = state.blocked.filter((b) => b !== signature(ids)); });

async function suggest(excludeId = null) {
  const next = pickSuggestion(state.outfits, state.items, state.weather, excludeId, rules());
  await commit(() => {
    state.today = next ? { day: dayKey(), id: next.id } : null;
    if (next) state.outfits.find((o) => o.id === next.id).lastSuggested = Date.now();
  });
}

async function compose() {
  const recent = state.recent || [];
  const ids = composeOutfit(state.items, state.weather, [...state.outfits.map((o) => o.itemIds), ...recent], Math.random, rules());
  if (!ids) { toast('Bu havaya uygun temiz üst ve alt (veya tek parça) yok.'); return false; }
  return commit(() => {
    state.today = { day: dayKey(), composed: ids };
    state.recent = [ids, ...recent].slice(0, 40);
  });
}

async function keep(ids, source = 'uretim') {
  const name = outfitPieces({ itemIds: ids }, state.items)
    .filter((p) => ['Tek parça', 'Üst', 'Alt'].includes(p.item?.category))
    .map((p) => p.item.name).join(' + ').slice(0, 60) || 'Yeni kombin';
  const record = { id: uid(), name, itemIds: ids, source, lastSuggested: Date.now() };
  const ok = await commit(() => {
    state.outfits.unshift(record);
    state.today = { day: dayKey(), id: record.id };
  });
  if (ok) { render(); toast('Kombin kaydedildi.'); }
}

async function todayView() {
  const current = () => {
    if (state.today?.day !== dayKey()) return null;
    if (state.today.composed) return { composed: true, name: 'Yeni kombin', itemIds: state.today.composed };
    return state.outfits.find((o) => o.id === state.today.id) || null;
  };
  // Bugün giyilen kombin, hava veya kurallar değişse de ekranda kalır.
  const valid = (o) => o && (isWornToday(o.itemIds)
    || (isEligible(o, state.items, state.weather) && isWearable(o, state.items, state.blocked) && rainOk(o)
      && (!o.composed || o.itemIds.every((id) => state.items.some((i) => i.id === id)))));
  let outfit = current();
  if (!valid(outfit)) {
    if (!(outfit?.composed && await compose())) await suggest();
    outfit = current();
  }
  const manual = state.manualDay === dayKey();
  const weather = h('select', {
    id: 'weather',
    'aria-label': 'Hava',
    onchange: async (e) => {
      const v = e.target.value;
      await commit(() => {
        state.manualDay = v === 'oto' ? null : dayKey();
        if (v !== 'oto') state.weather = v;
      });
      render();
    },
  },
    h('option', { value: 'oto', selected: !manual },
      !manual && state.weather !== 'yok' ? `Otomatik: ${WEATHER[state.weather].label}` : 'Otomatik'),
    Object.entries(WEATHER).map(([k, w]) => h('option', { value: k, selected: manual && state.weather === k }, w.label)));

  const now = new Date();
  const date = `${now.toLocaleDateString('tr-TR', { weekday: 'long' })}, ${now.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}`;
  const hour = now.getHours();
  const greeting = hour < 5 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : hour < 23 ? 'İyi akşamlar' : 'İyi geceler';
  const eligibleCount = state.outfits.filter((o) => isEligible(o, state.items, state.weather) && isWearable(o, state.items, state.blocked)).length;

  const act = (label, cls, run) => h('button', { type: 'button', class: cls, onclick: async () => { await run(); render(); } }, label);

  const card = () => {
    const worn = isWornToday(outfit.itemIds);
    return h('article', { class: 'card today' },
      collage(outfit),
      h('h2', {}, h('small', { class: 'etiket' }, outfit.composed ? 'Parçalarından ürettim'
        : outfit.source === 'ai' ? 'Asistanın önerisi' : 'Bugün için önerim'), outfit.name),
      h('p', { class: 'why' }, h('strong', {}, 'Neden bu? '), reasonFor(outfit)),
      worn
        ? h('div', { class: 'worn' }, h('strong', {}, '✓ Bugün bunu giydin'),
          act('Geri al', 'btn ghost', () => commit(() => { state.wornLog = withoutToday(); })))
        : act('Bugün bunu giyiyorum', 'btn primary wide', () => wear(outfit.itemIds, state.today)),
      h('div', { class: 'pair' }, outfit.composed
        ? [act('Başka kombin', 'btn', compose), h('button', { type: 'button', class: 'btn', onclick: () => keep(outfit.itemIds) }, 'Kaydet')]
        : [eligibleCount > 1 && act('Başka öner', 'btn', () => suggest(outfit.id)), act('Yeni kombin', 'btn', compose)]),
      h('details', {},
        h('summary', {}, 'Parçalar ve seçenekler'),
        pieceList(outfit),
        outfit.composed && eligibleCount > 0 && act('Kayıtlılardan öner', 'btn', () => suggest()),
        !worn && act('Bunu bir daha önerme', 'btn danger', async () => {
          if (await block(outfit.itemIds)) toast('Bu kombin artık önerilmeyecek.');
        })));
  };

  return [
    h('p', { class: 'muted tarih' }, `${date} · ${state.city}`),
    h('div', { class: 'row' }, h('h1', {}, greeting), weather),
    weatherNote(outfit),
    outfit
      ? card()
      : h('div', { class: 'empty' },
        h('p', {}, state.outfits.length ? 'Bu havaya uygun, temiz parçalı kayıtlı kombin yok.' : 'Henüz kayıtlı kombinin yok.'),
        state.items.length > 1 && act('Parçalardan üret', 'btn primary', compose),
        h('button', { type: 'button', class: 'btn', onclick: () => (state.items.length ? outfitForm() : itemForm()) },
          state.items.length ? 'Kombin oluştur' : 'İlk parçanı ekle')),
  ];
}

function itemsList() {
  const present = CATEGORIES.filter((c) => state.items.some((i) => i.category === c));
  const dirty = state.items.filter((i) => i.dirty).length;
  const options = ['Tümü', ...present, ...(dirty ? ['Kirlide'] : [])];
  if (!options.includes(itemFilter)) itemFilter = 'Tümü';
  const results = h('div', {});
  const draw = () => {
    const needle = search.trim().toLocaleLowerCase('tr');
    const found = state.items.filter((i) => (itemFilter === 'Tümü' || (itemFilter === 'Kirlide' ? i.dirty : i.category === itemFilter))
      && `${i.name} ${i.color}`.toLocaleLowerCase('tr').includes(needle));
    results.replaceChildren(found.length
      ? h('div', { class: 'grid small dolap' }, found.map((item) => h('button', {
        type: 'button', class: 'tile', title: item.name, onclick: () => itemForm(item),
      }, picture(item, item.thumb), item.dirty && h('small', { class: 'tag' }, 'Kirlide'))))
      : h('div', { class: 'empty' }, h('p', {}, state.items.length ? 'Eşleşen parça yok.' : 'Gardırobun boş.')));
  };
  draw();
  return [
    filterBar('Kategori', options, itemFilter, (option) => { itemFilter = option; render(); }),
    h('input', {
      type: 'search', value: search, placeholder: 'Ad veya renk ara', 'aria-label': 'Parça ara',
      oninput: (e) => { search = e.target.value; draw(); },
    }),
    itemFilter === 'Kirlide' && h('button', {
      type: 'button', class: 'btn wide',
      onclick: async () => {
        if (await commit(() => { state.items = state.items.map((i) => ({ ...i, dirty: false })); })) { render(); toast('Hepsi temiz.'); }
      },
    }, 'Hepsi yıkandı'),
    results,
  ];
}

function outfitSheet(outfit) {
  const blocked = (state.blocked || []).includes(signature(outfit.itemIds));
  const button = (label, cls, run) => h('button', { type: 'button', class: cls, onclick: run }, label);
  const finish = (message) => { $('#sheet').close(); render(); toast(message); };
  openSheet(outfit.name,
    collage(outfit),
    h('p', { class: 'why' }, reasonFor(outfit)),
    pieceList(outfit),
    h('div', { class: 'actions' },
      button('Bugün bunu giydim', 'btn primary', async () => {
        if (await wear(outfit.itemIds, { day: dayKey(), id: outfit.id })) finish('Bugünün kombini olarak kaydedildi.');
      }),
      button('Düzenle', 'btn', () => outfitForm(outfit)),
      blocked
        ? button('Yeniden öner', 'btn', async () => { if (await unblock(outfit.itemIds)) finish('Bu kombin yeniden önerilecek.'); })
        : button('Bir daha önerme', 'btn danger', async () => { if (await block(outfit.itemIds)) finish('Bu kombin artık önerilmeyecek.'); })));
}

function outfitsList() {
  const isBlocked = (o) => (state.blocked || []).includes(signature(o.itemIds));
  const options = ['Tümü', 'Sıcak', 'Ilık', 'Soğuk', ...(state.outfits.some(isBlocked) ? ['Önerilmeyen'] : [])];
  if (!options.includes(outfitFilter)) outfitFilter = 'Tümü';
  const key = Object.keys(WEATHER).find((k) => WEATHER[k].label === outfitFilter);
  const found = state.outfits.filter((o) => (outfitFilter === 'Önerilmeyen' ? isBlocked(o) : !key || isEligible(o, state.items, key)));
  return [
    filterBar('Hava', options, outfitFilter, (option) => { outfitFilter = option; render(); }),
    found.length
      ? h('div', { class: 'grid' }, found.map((o) => h('button', { type: 'button', class: 'tile outfit', onclick: () => outfitSheet(o) },
        h('div', { class: `mini n${Math.min(o.itemIds.length, 6)}` }, outfitPieces(o, state.items).slice(0, 6).map(({ item }) => h('figure', {}, picture(item, item?.thumb)))),
        h('span', {}, o.name),
        h('small', {}, isBlocked(o) ? 'Önerilmiyor' : `${o.itemIds.length} parça`))))
      : h('div', { class: 'empty' }, h('p', {}, state.outfits.length ? 'Bu süzgeçte kombin yok.' : 'Henüz kombin yok.')),
  ];
}

function wardrobeView() {
  const isItems = wardrobeTab === 'items';
  const tab = (key, label) => h('button', {
    type: 'button', class: 'segment', 'aria-pressed': String(wardrobeTab === key),
    onclick: () => { wardrobeTab = key; render(); },
  }, label);
  const files = h('input', {
    type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp', hidden: true,
    onchange: () => { if (files.files.length) batchForm([...files.files]); files.value = ''; },
  });
  return [
    h('h1', {}, 'Gardırop'),
    h('div', { class: 'segments' }, tab('items', 'Kıyafetler'), tab('outfits', 'Kombinler')),
    isItems
      ? h('section', { class: 'ekle', 'aria-labelledby': 'ekle-baslik' },
        h('span', { class: 'ik', 'aria-hidden': 'true' }, '📷'),
        h('div', {},
          h('h2', { id: 'ekle-baslik' }, 'Kendi parçanı ekle'),
          h('p', {}, 'Dolabındaki bir parçanın fotoğrafını çek; Ahenk onu kombinlerine katsın.'),
          h('div', { class: 'ekle-dugmeler' },
            h('button', { type: 'button', class: 'btn primary', onclick: () => itemForm() }, 'Fotoğraf çek veya seç'),
            h('button', { type: 'button', class: 'btn ghost', onclick: () => files.click() }, 'Birden çok fotoğraf')),
          files))
      : h('button', { type: 'button', class: 'btn primary wide', disabled: state.items.length < 2, onclick: () => outfitForm() }, '+ Kombin oluştur'),
    ...(isItems ? itemsList() : outfitsList()),
  ].filter(Boolean);
}

// ---------- asistan ----------
// Sohbet yalnızca bellekte tutulur, kaydedilmez.
let chat = [];
let asking = false;

async function assistantReady() {
  try {
    const res = await fetch('/api/durum', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    return res.ok && (await res.json()).anahtar === true;
  } catch {
    return false;
  }
}

async function ask(message) {
  if (asking) return;
  const history = chat.filter((m) => m.role !== 'error').slice(-6).map(({ role, text }) => ({ role, text }));
  chat.push({ role: 'user', text: message });
  asking = true;
  await render();
  scrollTo(0, document.body.scrollHeight);
  try {
    const res = await fetch('/api/asistan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history, items: assistantItems(state.items), weather: WEATHER[state.weather].label }),
      signal: AbortSignal.timeout(70000),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.hata);
    chat.push({ role: 'model', text: body.yanit, ids: body.parcalar.filter((id) => state.items.some((i) => i.id === id)) });
  } catch (e) {
    chat.push({ role: 'error', text: e.name === 'Error' && e.message ? e.message : 'Asistana ulaşılamadı.' });
  }
  asking = false;
  if (location.hash === '#asistan') { await render(); scrollTo(0, document.body.scrollHeight); }
}

async function assistantView() {
  if (!await assistantReady()) {
    return [
      h('h1', {}, 'Asistan'),
      h('div', { class: 'card' },
        h('h2', {}, 'Asistan henüz kurulmadı'),
        h('p', {}, 'Gemini anahtarı bulunamadı. Anahtarı gemini-anahtar.txt dosyasına yapıştırıp kaydet, sonra bu sayfayı yenile.'),
        h('button', { type: 'button', class: 'btn primary', disabled: state.items.length < 2, onclick: () => outfitForm() }, 'Elle kombin oluştur')),
    ];
  }
  const bubble = (m) => h('div', { class: `bubble ${m.role}` },
    h('p', {}, m.text),
    m.ids?.length > 0 && [collage({ itemIds: m.ids }), pieceList({ itemIds: m.ids })],
    m.ids?.length > 1 && h('button', { type: 'button', class: 'btn', onclick: () => keep(m.ids, 'ai') }, 'Kombini kaydet'));
  const input = h('input', { id: 'ask', maxlength: 500, autocomplete: 'off', placeholder: 'Ne giyeceğini sor…', 'aria-label': 'Asistana soru' });
  const form = h('form', {
    class: 'ask',
    onsubmit: (event) => {
      event.preventDefault();
      const message = input.value.trim();
      if (message) ask(message);
    },
  }, input, h('button', { type: 'submit', class: 'btn primary', disabled: asking }, 'Sor'));
  return [
    h('h1', {}, 'Asistan'),
    h('p', { class: 'muted' }, 'Deneme: yazdıkların ve örnek parçaların adı, rengi, mevsimi Google Gemini’ye gider. Fotoğraflar ve kendi parçaların gitmez. Kişisel bilgi yazma.'),
    chat.length === 0 && h('div', { class: 'chips' }, ['Yarın iş görüşmem var, ne giyeyim?', 'Süet ceketle ne gider?', 'Hafta sonu için rahat bir kombin öner']
      .map((q) => h('button', { type: 'button', class: 'btn', onclick: () => ask(q) }, q))),
    h('div', { class: 'chat', 'aria-live': 'polite' }, chat.map(bubble), asking && h('div', { class: 'bubble model' }, h('p', {}, 'Düşünüyor…'))),
    form,
  ];
}

// Dosya yoluyla tutulan görseller pakete gömülür; dış bağlantılar bağlantı olarak kalır.
async function embedImages(items) {
  const cache = new Map();
  const embed = (src) => {
    if (!src || /^(data|https):/.test(src)) return src;
    if (!cache.has(src)) {
      cache.set(src, fetch(src).then(async (res) => {
        if (!res.ok) throw new Error(src);
        const blob = await res.blob();
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }));
    }
    return cache.get(src);
  };
  return Promise.all(items.map(async (i) => ({ ...i, image: await embed(i.image), thumb: await embed(i.thumb) })));
}

async function download() {
  let items;
  try {
    items = await embedImages(state.items);
  } catch {
    toast('Dışa aktarılamadı: bir fotoğraf okunamadı.');
    return;
  }
  const blob = new Blob([JSON.stringify(buildExport({ ...state, items }))], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: `ahenk-yedek-${dayKey()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const MAX_BACKUP_BYTES = 60 * 1024 * 1024;

function restoreControl() {
  const message = h('p', { class: 'muted', role: 'status' });
  const confirm = h('div', {});
  const file = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async () => {
      const chosen = file.files[0];
      file.value = '';
      confirm.replaceChildren();
      if (!chosen) return;
      let data;
      try {
        if (chosen.size > MAX_BACKUP_BYTES) throw new Error('büyük');
        data = readExport(JSON.parse(await chosen.text()));
      } catch {
        message.textContent = 'Bu dosya bir Ahenk yedeği değil veya bozuk. Hiçbir şey değişmedi.';
        return;
      }
      message.textContent = `Yedekte ${data.items.length} parça ve ${data.outfits.length} kombin var.`;
      confirm.replaceChildren(confirmButton('Yedeği yükle', 'Mevcut kayıtlar silinecek, onayla', async () => {
        if (await commit(() => { state = { ...sampleState(), ...data }; })) { render(); toast('Yedek yüklendi.'); }
      }));
    },
  });
  return [h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Yedekten geri yükle'), file, message, confirm];
}

async function settingsView() {
  const ai = await assistantReady();
  const city = h('input', {
    id: 'city', maxlength: 40, value: state.city,
    onchange: async (e) => {
      const v = e.target.value.trim();
      if (!v || !await commit(() => { state.city = v; })) { e.target.value = state.city; return; }
      await refreshWeather();
      toast(forecastFor(state, dayKey()) ? 'Şehir kaydedildi.' : 'Şehir kaydedildi ama havası alınamadı.');
      if (location.hash === '#ayarlar') render();
    },
  });
  const connected = {
    'AI (Gemini)': ai && 'Deneme açık',
    'Hava durumu': forecastFor(state, dayKey()) && 'Bağlı',
  };
  const reset = async (next, message) => {
    if (await commit(() => { state = next; })) { render(); toast(message); }
  };
  return [
    h('h1', {}, 'Ayarlar'),
    h('div', { class: 'card' }, h('label', { for: 'city' }, 'Şehir'), city,
      h('p', { class: 'muted' }, 'Hava bilgisi için şehir adı Open-Meteo’ya gönderilir.')),
    h('div', { class: 'card' },
      h('h2', {}, 'Bağlantılar'),
      h('ul', { class: 'status' }, ['AI (Gemini)', 'Hava durumu', 'Google Takvim', 'Bildirimler', 'Hesap ve bulut yedeği'].map((n) =>
        h('li', {}, h('span', {}, n), h('strong', {}, connected[n] || 'Bağlı değil'))))),
    h('div', { class: 'card' },
      h('h2', {}, 'Veriler'),
      h('p', { class: 'muted' }, 'Kayıtlar yalnızca bu tarayıcıda tutulur.'),
      h('button', { type: 'button', class: 'btn', onclick: download }, 'Dışa aktar (JSON)'),
      restoreControl(),
      state.blocked?.length > 0 && h('button', {
        type: 'button', class: 'btn',
        onclick: async () => { if (await commit(() => { state.blocked = []; })) { render(); toast('Hepsi yeniden önerilebilir.'); } },
      }, `Önerilmeyen ${state.blocked.length} kombini geri al`),
      confirmButton('Örnek veriye dön', 'Eklediklerin silinecek, onayla', () => reset(sampleState(), 'Örnek veri yüklendi.')),
      confirmButton('Gardırobu boşalt', 'Her şey silinecek, onayla', () => reset({ ...sampleState(), items: [], outfits: [] }, 'Gardırop boşaltıldı.'))),
  ];
}

const VIEWS = { bugun: todayView, gardirop: wardrobeView, asistan: assistantView, ayarlar: settingsView };

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  const route = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'bugun';
  refreshWeather();
  const current = effectiveWeather(state, dayKey());
  if (current !== state.weather) await commit(() => { state.weather = current; });
  const content = await VIEWS[route]();
  if (token !== renderToken) return;
  // Koşullu parçalar (chat.length === 0 && …) false döndürür; sayfada “false” yazmasın.
  $('#view').replaceChildren(...content.filter((c) => c !== false && c !== null && c !== undefined));
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${route}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

async function start() {
  try {
    state = await tx('readonly', (s) => s.get('state'));
  } catch {
    $('#view').replaceChildren(h('p', { class: 'error' }, 'Tarayıcı depolaması açılamadı.'));
    return;
  }
  if (!state) {
    state = sampleState();
    await save();
  } else {
    const upgraded = upgradeSample(state, sampleState());
    if (upgraded !== state) { state = upgraded; await save(); }
  }
  // Çevrimdışı açılış ve ana ekrana ekleme için; kayıt başarısız olursa uygulama yine çalışır.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
  // Uygulama ertesi gün yeniden öne gelirse tahmin yenilenir.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && onToday()) render(); });
  // Hava kısa sürede gelirse ilk öneri ona göre yapılır; gelmezse ekran bekletilmez.
  await Promise.race([refreshWeather(), new Promise((resolve) => setTimeout(resolve, 2500))]);
  render();
}

start();
