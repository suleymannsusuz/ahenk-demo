# Tanıtım filmi araçları

Yalnız Python standart kütüphanesi ve Google Chrome gerekir. Komutlar `tanitim` klasöründe çalıştırılır (uygulama sunucusu hariç).

1. Uygulama sunucusunu aç (`ahenk-demo/sunucu.py`, localhost:5173).
2. Kaydet: `python -I araclar/film_kayit.py kayit`
   Uygulamayı başsız Chrome'da baştan sona kullanır; kareleri `kayit/f/`, zamanları `kayit/kayit.json` dosyasına yazar.
3. Film sunucusunu aç: `python -I -m http.server 5174 --bind 127.0.0.1` (bu klasörde)
4. Taslağı izle: `http://localhost:5174/film.html?oynat` (tıkla: sesli oynat / durdur).
   Kurgu (`SEGS`) onaylanan ilk kayda göre yazılı; yeni kayıtta zamanlar dokunuş ve sahne işaretlerine göre kendiliğinden kaydırılır.
5. Kodla: `python -I araclar/film_kodla.py ahenk-tanitim.mp4`
   WebCodecs ile kare kare H.264 (yazılım kodlayıcı) + AAC; MP4'ü kendisi yazar (moov başta, sabit 30 kare/sn, her saniye anahtar kare).
6. Doğrula: film sayfasında konsoldan `await tara('ahenk-tanitim.mp4')`; `bozukKare` 0 olmalı.

Müzik: AtlasAudio, "Advertising Marketing" (Pixabay lisansı; ticari kullanım serbest, atıf gerekmez).
