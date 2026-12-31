# PlayTogether

**PlayTogether**, canlı ve pastel renk atmosferine sahip, modern ve mobil uyumlu web tabanlı çevrimiçi oyun platformudur. Bu sürüm iki ana bileşeni üretim kalitesinde (birim testleri, hata yönetimi ve dokümantasyon dahil) sunar:

1. **Tanıtım Sitesi ve Oyun Kütüphanesi:** Ana sayfa (hero banner, Popüler Oyunlar paneli, öne çıkan oyun tanıtımı) ve filtreleme/arama destekli Oyun Kütüphanesi sayfası.
2. **Kelime Oyunu (2–4 Oyunculu):** Standart **15×15 (`A–O × 1–15`)** tahta, **100 harf taşı** (2 adet `BOŞ` / `BLANK` joker dahil), A harfine en yakın taş çekilişiyle başlangıç belirleme, **+50 puan** tam el bonusu, oyun sonu kalan taş ayarlaması ve Türkçe/İngilizce ayrı harf puan tablolarına sahip ilk oynanabilir oyun.

---

## 1. Sayfa Yapısı ve Bileşen Mimarisi

```text
src/
├── App.tsx                             # Uygulama kabuğu ve sayfa yönlendirmesi (Ana Sayfa / Kütüphane / Kelime Oyunu)
├── main.tsx                            # Stil katmanı ve React giriş noktası
├── data/
│   └── games.ts                        # Kütüphane kataloğu (Kelime Oyunu aktif, diğer kartlar Yakında önizlemeli)
├── styles/
│   ├── tokens.css                      # Renk paleti, tipografi, köşe yarıçapları, gölgeler
│   ├── global.css                      # Reset, butonlar, rozetler, modal ve animasyonlar
│   ├── layout.css                      # Üst menü, hero, öne çıkan oyun alanı, footer
│   ├── library.css                     # Oyun kütüphanesi ızgarası ve kart stilleri
│   └── word-game.css                   # 3 sütunlu 15×15 kelime oyunu arenası ve mobil kaydırılabilir tahta
├── game/                               # UI bağımsız saf TypeScript oyun motoru
│   ├── types.ts                        # Tipler (joker/blank, startingDraw, endAdjustments) ve hata kodları
│   ├── config.ts                       # 15×15 tahta çarpanları (A–O × 1–15), TR & EN 100'er taşlık tablolar
│   ├── normalize.ts                    # Türkçe İ/ı duyarlı kelime normalizasyonu ve alfabe kontrolü
│   ├── dictionary.ts                   # Modüler sözlük arayüzü ve fabrika fonksiyonu
│   ├── dictionaries/
│   │   ├── tr.ts                       # Örnek Türkçe kelime listesi (ADET, BAHAR dahil; TDK gibi kısaltmalar hariç)
│   │   └── en.ts                       # Örnek İngilizce kelime listesi
│   ├── validation.ts                   # Sıra, bağlantı, tahta kuralı, joker harf zorunluluğu ve sözlük doğrulaması
│   ├── scoring.ts                      # 2H/3H/2K/3K çarpanları, çapraz kelimeler, 0 P joker ve +50 bonus
│   ├── engine.ts                       # createGame (başlangıç çekilişi), playMove, passTurn, handleTurnTimeout, swapTiles
│   ├── connection.ts                   # Çevrimiçi/çevrimdışı izleyici ve yeniden bağlanma hook'u
│   ├── storage.ts                      # Güvenli localStorage kayıt/yükleme (v2 şema) ve bozuk veri kurtarma
│   └── __tests__/                      # Vitest birim testleri (29 test)
└── components/
    ├── Navbar.tsx                      # Üst navigasyon, arama ve mobil menü
    ├── Footer.tsx                      # Alt bilgi ve hızlı geçişler
    ├── HomePage.tsx                    # Tanıtım ana sayfası
    ├── LibraryPage.tsx                 # Oyun kütüphanesi ve kategori filtresi
    ├── ErrorBoundary.tsx               # Beklenmeyen arayüz hatalarına karşı kurtarma ekranı
    └── word-game/
        ├── WordGamePage.tsx            # Oyun orkestrasyonu, Joker Harf Seçici, zamanlayıcı ve hata şeritleri
        ├── Scoreboard.tsx              # 2–4 oyunculu skor tablosu, başlangıç çekilişi, sıra vurgusu & geçmiş
        ├── GameBoard.tsx               # 15×15 (A–O × 1–15) tahta, renk açıklaması, süre sayacı, raf
        ├── RulesAndScoresPanel.tsx     # Nasıl Oynanır?, Puan Hesaplama Kuralları, TR/EN Harf Tabloları (100 taş)
        ├── GameSetupModal.tsx          # Oyuncu sayısı (2–4), isim, dil ve tur süresi seçimi
        └── GameOverModal.tsx           # Kazanan kutlaması, kalan taş kesintisi/bonusu ve final sıralaması
```

---

## 2. Renk Paleti ve Tipografi Tercihleri

Tasarım tarzı **canlı, cesur ve eğlenceli** bir **pastel** oyun platformu estetiği üzerine kurulmuştur:

- **Zemin:** Yumuşak lavanta (`#F5F2FF`) üzerinde gök mavisi, şeftali ve pastel pembe radyal geçişler
- **Harf Karoları:** Sıcak krem-ahşap gradyan (`#FFF2C6 → #FCE09B`), 3B alt kenarlık (`#D69E43`), **BOŞ (Joker)** taşlar için yumuşak lila tonu (`#FAF5FF → #E9D5FF`)
- **15×15 Tahta Çarpan Kareleri (toplam 61 özel kare):**
  - `3K` — Kelimenin Üç Katı (8 kare): Mercan/Pembe (`#F43F5E`)
  - `2K` — Kelimenin İki Katı (16 kare): Menekşe (`#8B5CF6`)
  - `3H` — Harfin Üç Katı (12 kare): Zümrüt Yeşili (`#10B981`)
  - `2H` — Harfin İki Katı (24 kare): Amber (`#F59E0B`)
  - `★ (H8)` — Merkez Başlangıç Karesi (1 kare, ilk hamlede 2K): Mor–Pembe gradyan
- **Tipografi:** Başlıklar ve oyun göstergelerinde **Fredoka**, gövde metinlerinde **Nunito** (`latin-ext` Türkçe karakter desteği ile).

---

## 3. Kelime Oyunu Kuralları (Fiziksel Oyun Kılavuzu ile Uyumlu)

- **Oyuncu Sayısı:** 2, 3 veya 4 oyuncu.
- **Başlangıç Çekilişi:** Her oyuncu torbadan 1 taş çeker; `BOŞ` (joker) çeken doğrudan, aksi halde alfabede `A` harfine en yakın olan oyuncu ilk başlar. Çekilen taşlar torbaya geri bırakılıp karıştırılır ve her oyuncuya 7 taş dağıtılır.
- **Geçerli Yön ve Bağlantı:** İlk kelime merkezdeki **`H8 (★)`** karesinden geçmeli ve en az 2 harfli olmalıdır. Kelimeler soldan sağa veya yukarıdan aşağı yazılır; çapraz ve sağdan sola kelimeler kabul edilmez. Sonraki hamleler tahtadaki mevcut harflerden en az birine bitişik olmalıdır ve oluşan tüm çapraz kelimeler de anlamlı olmalıdır.
- **İzin Verilmeyen Kelimeler:** Özel isimler (hem özel hem cins isim olan *Bahar* gibi kelimeler hariç), kısaltmalar (ör. *TDK*) ve kesme işaretli kelimeler kabul edilmez.
- **Taş Değişimi & Pas:** Oyuncu rafındaki taşların bir kısmını ya da tamamını torbadaki taşlarla değiştirebilir; ancak değişim yapılan tur puansız pas geçilir. Tüm oyuncular art arda 2 kez pas geçerse oyun sona erer.
- **Oyun Sonu Puan Ayarlaması:** Torba boşaldığında bir oyuncu taşlarını bitirirse (veya herkes art arda 2 kez pas geçerse) oyun biter. Elinde taş kalan her oyuncudan kalan taş puanları düşülür; hiç taşı kalmayan oyuncu varsa diğer oyuncuların kalan taş puan toplamı ona eklenir.

---

## 4. Ayrı Harf Puan Tabloları (100 Taş) ve Puanlama

### Türkçe (TR — 29 harf + 2 BOŞ joker = 100 taş)
| Puan | Harfler (Torba Adedi) |
| ---: | :--- |
| 0 | BOŞ / Joker (2) |
| 1 | A (12), E (8), İ (7), K (7), L (7), R (6), N (5), T (5) |
| 2 | I (4), M (4), O (3), S (3), U (3) |
| 3 | B (2), D (2), Ü (2), Y (2) |
| 4 | C (2), Ç (2), Ş (2), Z (2) |
| 5 | G (1), H (1), P (1) |
| 7 | F (1), Ö (1), V (1) |
| 8 | Ğ (1) |
| 10 | J (1) |

> **Not:** Fiziksel kutudaki kılavuz `"100 Harf taşı"` olarak belirtilmiştir. Tahta üzerindeki küçük tabloda `L` adet bilgisi baskı hatasıyla `4` göründüğünden (toplamı 97'ye düşürür), standart 100 taş dağılımını korumak için `L = 7` kullanılmıştır (`98 harf + 2 BOŞ = 100`).

### English (EN — 26 harf + 2 BLANK joker = 100 taş)
| Puan | Harfler (Torba Adedi) |
| ---: | :--- |
| 0 | BLANK / Joker (2) |
| 1 | E (12), A (9), I (9), O (8), N (6), R (6), T (6), L (4), S (4), U (4) |
| 2 | D (4), G (3) |
| 3 | B (2), C (2), M (2), P (2) |
| 4 | F (2), H (2), V (2), W (2), Y (2) |
| 5 | K (1) |
| 8 | J (1), X (1) |
| 10 | Q (1), Z (1) |

### Puan Formülü (`src/game/scoring.ts`)

1. **Önce harf katları:** `2H` ve `3H` yalnızca yeni konulan taşın puanını çarpar (`BOŞ` joker taşlar her karede **0 puan** getirir).
2. **Sonra kelime katları:** `2K`, ilk hamlede `H8 (★)` ve `3K` tüm kelime toplamını çarpar. Birden fazla kelime çarpanı çarpımsal birleşir (örn. iki `2K` karesi → `×4`).
3. **Çapraz kelimeler:** Aynı hamlede oluşan tüm kesişen kelimeler ayrı ayrı puanlanır ve toplanır.
4. **7 taş bonusu:** Tek elde 7 taşın tamamını kullanan oyuncu, çarpanlar hesaplandıktan sonra **+50 bonus puan** kazanır.

> **Örnek (TR):** `ADET` kelimesinde `A(1)` `2H` karesine ve `T(1)` `3K` karesine gelirse: `(1×2) + 3 + 1 + 1 = 7` puan, ardından `3K` ile `7 × 3 = 21 puan`.

---

## 5. Hata Yönetimi

- **Geçersiz kelime / Kısaltma:** Sözlükte bulunmayan kelimeleri açıkça listeler (`Geçersiz kelime: ...`).
- **BOŞ (Joker) harf seçilmemesi:** `BLANK_LETTER_REQUIRED` hata koduyla engellenir; arayüzde tahtaya bırakırken **BOŞ (Joker) Harf Seç** penceresi otomatik açılır.
- **Sıra dışı hamle:** Aktif oyuncu dışındaki çağrılar `OUT_OF_TURN` koduyla reddedilir.
- **Bağlantı kopması:** Tarayıcının `online`/`offline` olayları dinlenir; ayarlar menüsünden **"Bağlantı Kopmasını Simüle Et"** ile akış test edilebilir. Kopma sırasında hamleler güvenli biçimde duraklatılır ve **"Yeniden Bağlan"** düğmesi sunulur.
- **Bozuk kayıt kurtarma:** `localStorage` kaydı (`v2` şema) doğrulanır; eski 9×9 veya bozuk kayıtlar yeni 15×15 oyunu etkilemez.
- **Beklenmeyen arayüz hataları:** `ErrorBoundary` ile yakalanır.

---

## 6. Kurulum, Çalıştırma ve Testler

```bash
# Bağımlılıkları yükle
npm install

# Geliştirme sunucusunu başlat (http://localhost:5173)
npm run dev

# TypeScript tip kontrolü
npm run typecheck

# Birim testleri çalıştır (Vitest — 29 test)
npm test

# Üretim derlemesi oluştur
npm run build
```

### Test Kapsamı (`src/game/__tests__/`)
- `normalize.test.ts`: Türkçe `i/İ`, `ı/I` dönüşümleri ve alfabe doğrulaması
- `validation.test.ts`: `H8` merkez kare zorunluluğu, 1 harf engeli, `BOŞ` joker harf zorunluluğu, `ADET`/`BAHAR`/`TDK` kuralları, çapraz/boşluklu dizilim, bağlantı ve sıra dışı hamle reddi
- `scoring.test.ts`: TR vs EN harf puanları, `ADET` kılavuz örneği, `0 P` joker davranışı, üst üste `2K × 2K = 4×`, eski taşın tekrar çarpan almaması, çapraz kelimeler ve `+50` tam el bonusu
- `engine.test.ts`: 100 taş torba sayımı (2 joker dahil), A'ya en yakın / BOŞ öncelikli başlangıç çekilişi, 2/3/4 oyunculu kurulum, oyun sonu kalan taş düşümü/eklemesi, taş değişimi ve süre aşımı pas geçişi
