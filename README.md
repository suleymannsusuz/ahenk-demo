# Ahenk

Gardırop ve kombin uygulaması. Kurulabilir bir PWA: kıyafetlerini fotoğrafla ekle, havaya uygun kombin al, beğenmezsen tek dokunuşla başkasını iste ve gardırobundan cevap veren asistana sor.

Bu repo bir **prototiptir**. Çalışan kısım `ahenk-demo` klasöründeki yerel demodur.

<p>
  <img src="ahenk-demo/docs/ekran-bugun.jpg" width="23%" alt="Bugün ekranı">
  <img src="ahenk-demo/docs/ekran-kombinler.jpg" width="23%" alt="Kombinler">
  <img src="ahenk-demo/docs/ekran-kombin-detay.jpg" width="23%" alt="Kombin detayı">
  <img src="ahenk-demo/docs/ekran-asistan.jpg" width="23%" alt="Asistan">
</p>

## Demoda neler çalışıyor

- **Bugün:** Seçtiğin şehrin hava durumuna (Sıcak, Ilık, Soğuk) göre kayıtlı kombinlerden öneri. "Başka öner" ve "Bir daha önerme" ile yönlendirilebilir.
- **Gardırop:** Fotoğraf çek veya seç, ad, kategori, renk, tarz ve mevsim gir. Kategoriye göre filtrele, "Kirlide" işaretli parçalar önerilmez.
- **Kombinler:** Elle kombin oluştur veya uygulamaya kurallarla (üst-alt uyumu, mevsim, renk) yeni kombin kurdur. Kombin kartları gerçek fotoğraflarla gösterilir.
- **Asistan:** Gardırobundaki parçalardan kombin önerir, olmayan parça uydurmaz. Gemini anahtarı gerektirir (aşağıya bak).
- **Yedek:** Verileri JSON olarak dışa aktar, aynı dosyayla geri yükle.
- **PWA:** Telefona kurulabilir, uygulama kabuğu çevrimdışı açılır.

## Henüz yok (planda)

Google Takvim bağlantısı, zamanlanmış bildirimler, hesap ve bulut yedeği demoda **bağlı değil**. Veriler yalnızca tarayıcıda (IndexedDB) tutulur.

## Çalıştırma

Gerekli olan tek şey Python 3 (yalnızca standart kütüphane, paket kurulumu yok). Repo kökünden:

```
python -I ahenk-demo/sunucu.py
```

Sonra tarayıcıda `http://localhost:5173` adresini aç. Sunucu yalnızca kendi bilgisayarına bağlanır.

### Asistan için Gemini anahtarı

Asistan olmadan da uygulamanın geri kalanı çalışır. Asistanı açmak için bir Gemini API anahtarı ver, ikisinden biri yeterli:

- Repo köküne (`ahenk-demo` klasörünün bir üstüne) `gemini-anahtar.txt` dosyası koy, içine anahtarı yapıştır.
- Ya da `GEMINI_API_KEY` ortam değişkenini ayarla.

Anahtar tarayıcıya gitmez, sunucu isteği Gemini'ye kendisi aktarır. `gemini-anahtar.txt` `.gitignore` içindedir ve repoya girmez; anahtarını asla commit etme.

### Testler

```
python -I ahenk-demo/sunucu_test.py
```

Tarayıcı testleri için sunucuyu açıp `http://localhost:5173/tests.html` sayfasına git.

## Klasörler

| Klasör | İçerik |
|---|---|
| `ahenk-demo/` | Demo uygulama: saf HTML/CSS/JS ve küçük bir Python sunucusu. Örnek veri ve fotoğraflar dahil. |
| `tanitim/` | Tanıtım filminin üretim araçları ve son video (`ahenk-tanitim-yeni.mp4`). Kullanım: `tanitim/araclar/BENIOKU.md`. |

## Notlar

- **Örnek gardırop:** Demodaki hazır kıyafetler ve kombinler erkek giyimiyle hazırlandı. Kendi kıyafetini ekleyen herkes kendi gardırobunu kurabilir.
- **Fotoğraflar:** `ahenk-demo/photos/` içindeki örnek ürün fotoğraflarının hepsi yapay zekâ ile üretilmiştir. Gerçek bir marka, ürün veya kişi yoktur. Ayrıntı: `ahenk-demo/KAYNAKLAR.md`.
- **Hava verisi:** [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Ücretsiz API yalnızca ticari olmayan kullanım içindir. Sorguda yalnızca şehir adı gider.
- **Tanıtım müziği:** Filmde kullanılan stok müzik lisans nedeniyle repoda yok. Filmi yeniden üretmek istersen `tanitim/film.html` içindeki `MUSIC` yolunu kendi müzik dosyanla değiştir.
- **Lisans:** Henüz belirlenmedi. Lisans eklenene kadar tüm hakları saklıdır.
