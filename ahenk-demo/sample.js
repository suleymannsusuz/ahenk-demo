// Örnek veri: 56 erkek giyim ürünü (40 giysi ve ayakkabı, 16 aksesuar). Her örnek kombin tam 6 parçadır. Görsellerin hepsi yapay zekâ ile (Gemini) üretilmiş
// stüdyo tarzı ürün fotoğraflarıdır; gerçek bir markaya, ürüne veya kişiye ait değildir.
// Dosyalar photos/ klasöründedir: <no>.jpg (720x900) ve <no>-t.jpg (360x450, küçük önizleme).

export const SAMPLE_VERSION = 8;

const ALL = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'];
const WARM = ['İlkbahar', 'Yaz', 'Sonbahar'];
const MILD = ['İlkbahar', 'Sonbahar'];
const COOL = ['Sonbahar', 'Kış'];
const NOT_SUMMER = ['İlkbahar', 'Sonbahar', 'Kış'];
const WINTER = ['Kış'];
const SUMMER = ['Yaz']; // kısa kollular: ılıkta önerilmez

// [no, ad, kategori, renk, mevsimler, tarz]. Kimlik z<no>, görsel photos/<no>.jpg.
const ITEMS = [
  [4, 'Lacivert kruvaze kaban', 'Dış giyim', 'Lacivert', WINTER, 'Klasik'],
  [11, 'İçi suni kürk bomber ceket', 'Dış giyim', 'Siyah', WINTER, 'Günlük'],
  [14, 'Süslü düğmeli kısa ceket', 'Dış giyim', 'Mavi', MILD, 'Günlük'],
  [15, 'Dolgulu ceket', 'Dış giyim', 'Şarap rengi', WINTER, 'Günlük'],
  [17, 'Kapitoneli gömlek ceket', 'Dış giyim', 'Siyah', MILD, 'Günlük'],
  [21, 'Suni süet ceket', 'Dış giyim', 'Kahverengi', MILD, 'Klasik'],
  [23, 'Şişme mont', 'Dış giyim', 'Siyah', WINTER, 'Spor'],
  [25, 'Dökümlü kısa kollu gömlek', 'Üst', 'Siyah', SUMMER, 'Klasik'],
  [28, 'Nakışlı gömlek', 'Üst', 'Lacivert', SUMMER, 'Günlük'],
  [38, 'Baskılı tişört', 'Üst', 'Siyah', SUMMER, 'Günlük'],
  [41, 'Fermuar yakalı triko polo', 'Üst', 'Siyah', SUMMER, 'Klasik'],
  [42, 'Triko polo', 'Üst', 'Çikolata', SUMMER, 'Klasik'],
  [43, 'Nakışlı polo', 'Üst', 'Koyu yeşil', SUMMER, 'Günlük'],
  [44, 'Boz triko polo', 'Üst', 'Boz kahverengi', SUMMER, 'Günlük'],
  [45, 'Dikey dokulu polo', 'Üst', 'Kirli beyaz', SUMMER, 'Günlük'],
  [46, 'Fermuar yakalı yün kazak', 'Üst', 'Lacivert', COOL, 'Günlük'],
  [52, 'Yünlü kazak', 'Üst', 'Siyah', COOL, 'Günlük'],
  [53, 'Yün karışımlı kazak', 'Üst', 'Antrasit', COOL, 'Klasik'],
  [54, 'Kapüşonlu sweatshirt', 'Üst', 'Siyah', NOT_SUMMER, 'Spor'],
  [58, 'Kontrast dokulu polo', 'Üst', 'Kahverengi', NOT_SUMMER, 'Günlük'],
  [59, 'Bol pantolon', 'Alt', 'Siyah', ALL, 'Spor'],
  [60, 'Chino pantolon', 'Alt', 'Siyah', ALL, 'Klasik'],
  [61, 'Kumaş pantolon', 'Alt', 'Siyah', ALL, 'Günlük'],
  [64, 'Eşofman altı', 'Alt', 'Siyah', ALL, 'Spor'],
  [69, 'Teknik pantolon', 'Alt', 'Lacivert', ALL, 'Günlük'],
  [71, 'Baggy jean', 'Alt', 'Siyah', ALL, 'Günlük'],
  [73, 'Düz kesim jean', 'Alt', 'Siyah', ALL, 'Günlük'],
  [81, 'Chelsea bot', 'Ayakkabı', 'Siyah', NOT_SUMMER, 'Klasik'],
  [82, 'Chelsea bot', 'Ayakkabı', 'Kahverengi', NOT_SUMMER, 'Klasik'],
  [92, 'Minimal spor ayakkabı', 'Ayakkabı', 'Siyah', ALL, 'Spor'],
  [94, 'Retro spor ayakkabı', 'Ayakkabı', 'Beyaz', ALL, 'Spor'],
  [95, 'Eskitme basketbol ayakkabısı', 'Ayakkabı', 'Kahverengi', ALL, 'Spor'],
  [99, 'İnce deri kemer', 'Aksesuar', 'Siyah', ALL, 'Klasik'],
  [101, 'Klasik deri kemer', 'Aksesuar', 'Siyah', ALL, 'Klasik'],
  [104, 'Oval güneş gözlüğü', 'Aksesuar', 'Kaplumbağa', ALL, 'Günlük'],
  [105, 'Metal güneş gözlüğü', 'Aksesuar', 'Mat gümüş', WARM, 'Günlük'],
  [106, 'Kulaklıklı polar şapka', 'Aksesuar', 'Lacivert', WINTER, 'Spor'],
  [107, 'Kulaklıklı kadife şapka', 'Aksesuar', 'Yeşil', WINTER, 'Günlük'],
  [108, 'İşlemeli kep', 'Aksesuar', 'Kahverengi', WARM, 'Spor'],
  [109, 'Püsküllü yün atkı', 'Aksesuar', 'Siyah', WINTER, 'Klasik'],
  [110, 'Klasik gümüş saat', 'Aksesuar', 'Gümüş', ALL, 'Klasik'],
  [111, 'Altın tonlu minimal saat', 'Aksesuar', 'Altın', ALL, 'Klasik'],
  [112, 'Siyah hasır kordonlu saat', 'Aksesuar', 'Siyah', ALL, 'Günlük'],
  [113, 'Lacivert kadranlı kronograf', 'Aksesuar', 'Lacivert', ALL, 'Günlük'],
  [114, 'Dijital spor saat', 'Aksesuar', 'Siyah', ALL, 'Spor'],
  [115, 'Örgü siyah deri bileklik', 'Aksesuar', 'Siyah', ALL, 'Günlük'],
  [116, 'Gümüş zincir bileklik', 'Aksesuar', 'Gümüş', ALL, 'Günlük'],
  [117, 'Deri ve ahşap boncuklu bileklik', 'Aksesuar', 'Kahverengi', ALL, 'Günlük'],
  [118, 'Siyah deri eldiven', 'Aksesuar', 'Siyah', WINTER, 'Klasik'],
  [119, 'Gri yün bere', 'Aksesuar', 'Gri', WINTER, 'Günlük'],
  [120, 'Kareli yün atkı', 'Aksesuar', 'Camel', WINTER, 'Günlük'],
  [121, 'Siyah wayfarer güneş gözlüğü', 'Aksesuar', 'Siyah', ALL, 'Günlük'],
  [122, 'Bej bucket şapka', 'Aksesuar', 'Bej', WARM, 'Günlük'],
  [123, 'Kahverengi deri omuz çantası', 'Aksesuar', 'Kahverengi', ALL, 'Günlük'],
  [124, 'Siyah sırt çantası', 'Aksesuar', 'Siyah', ALL, 'Spor'],
  [125, 'Siyah şemsiye', 'Aksesuar', 'Siyah', ALL, 'Günlük'],
];

// Parça numaraları ürün numaralarıdır (z4 = 4 numaralı ürün).
const OUTFITS = [
  ['Yaz hafta sonu', [45, 69, 94, 104, 113, 122]],
  ['Triko polo şıklığı', [42, 60, 92, 99, 110, 121]],
  ['Rahat gün', [38, 61, 95, 108, 117, 123]],
  ['Yeşil polo ve jean', [43, 73, 94, 105, 116, 124]],
  ['Akşam buluşması', [28, 71, 92, 101, 112, 121]],
  ['Süet ceket ve polo', [21, 58, 60, 82, 99, 111]],
  ['Kısa ceket, baggy jean', [14, 58, 71, 81, 115, 125]],
  ['Gömlek ceketle şehir', [17, 53, 73, 95, 113, 122]],
  ['Gömlek ceket ve sweatshirt', [17, 54, 64, 94, 114, 123]],
  ['Siyah sade', [17, 52, 60, 82, 110, 125]],
  ['Kaban ve yün kazak', [4, 46, 60, 81, 109, 110]],
  ['Kürklü bomber', [11, 52, 73, 82, 117, 125]],
  ['Şişme montla sportif', [23, 54, 59, 92, 106, 114]],
  ['Dolgulu ceket ve jean', [15, 53, 71, 81, 107, 115]],
  ['Lacivert kış klasiği', [4, 52, 60, 81, 101, 112]],
  ['Kirli beyaz ve siyah', [45, 60, 92, 101, 110, 121]],
  ['Lacivert yaz', [28, 69, 94, 104, 113, 124]],
  ['Kısa kollu gömlek ve chino', [25, 60, 94, 105, 116, 122]],
  ['Tişört ve baggy jean', [38, 71, 94, 108, 114, 123]],
  ['Eşofmanla rahat', [45, 64, 92, 108, 115, 124]],
  ['Kahve tonları', [42, 73, 95, 99, 111, 121]],
  ['Boz triko ve jean', [44, 71, 95, 105, 116, 122]],
  ['Siyah triko takım', [41, 61, 92, 104, 112, 123]],
  ['Yeşil polo, lacivert pantolon', [43, 69, 94, 108, 113, 124]],
  ['Gömlek ve bol pantolon', [25, 59, 95, 104, 115, 122]],
  ['Kaban ve antrasit kazak', [4, 53, 73, 82, 109, 110]],
  ['Kaban ve baggy jean', [4, 46, 71, 92, 116, 125]],
  ['Bomber ve fermuarlı kazak', [11, 46, 60, 81, 112, 118]],
  ['Bomber ve sweatshirt', [11, 54, 71, 95, 114, 119]],
  ['Şarap rengi ceket, siyah kazak', [15, 52, 60, 81, 99, 110]],
  ['Dolgulu ceket ve lacivert', [15, 46, 69, 82, 117, 120]],
  ['Şişme mont ve kazak', [23, 52, 73, 81, 109, 115]],
  ['Montla eşofman', [23, 54, 64, 94, 107, 114]],
  ['Soğukta rahat', [11, 58, 59, 92, 106, 117]],
  ['Kahve polo ve bot', [15, 58, 73, 82, 111, 125]],
  ['Süet ceket ve jean', [21, 46, 73, 82, 111, 121]],
  ['Süet ceket ve kazak', [21, 53, 71, 81, 112, 123]],
  ['Denim ceket ve kahve polo', [14, 58, 60, 94, 113, 121]],
  ['Denim ceket ve sweatshirt', [14, 54, 69, 92, 114, 125]],
  ['Gömlek ceket ve yün kazak', [17, 46, 60, 95, 116, 122]],
  ['Süet ceket ve chino', [21, 58, 60, 94, 111, 123]],
  ['Gömlek ceket ve antrasit kazak', [17, 53, 69, 81, 101, 113]],
  ['Sweatshirt ve baggy jean', [17, 54, 71, 92, 108, 115]],
  ['Süet ceket ve siyah kazak', [21, 52, 69, 82, 99, 110]],
  ['Denim ceket ve siyah kazak', [14, 52, 73, 95, 112, 124]],
];

export function sampleState() {
  const items = ITEMS.map(([no, name, category, color, seasons, style]) => ({
    id: `z${no}`, name, category, color, seasons: [...seasons], style,
    image: `photos/${no}.jpg`, thumb: `photos/${no}-t.jpg`, sample: true,
  }));
  const outfits = OUTFITS.map(([name, numbers], n) => ({
    id: `zo${n + 1}`, name, itemIds: numbers.map((i) => `z${i}`), source: 'elle', lastSuggested: 0,
  }));
  return { items, outfits, city: 'İstanbul', weather: 'yok', today: null, sampleVersion: SAMPLE_VERSION };
}
