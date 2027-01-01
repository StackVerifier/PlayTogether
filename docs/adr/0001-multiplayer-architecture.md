# ADR 0001: Gerçek Zamanlı Çok Oyunculu Mimari ve Teknoloji Kararı

- **Durum:** Kabul edildi
- **Tarih:** 2027-01-01
- **İlgili Issue'lar:** [#1](https://github.com/StackVerifier/PlayTogether/issues/1), [#2](https://github.com/StackVerifier/PlayTogether/issues/2), [#3](https://github.com/StackVerifier/PlayTogether/issues/3), [#4](https://github.com/StackVerifier/PlayTogether/issues/4), [#5](https://github.com/StackVerifier/PlayTogether/issues/5), [#6](https://github.com/StackVerifier/PlayTogether/issues/6)

## 1. Bağlam

PlayTogether başlangıçta Vercel üzerinde statik olarak yayınlanan, tek cihazda sırayla oynanan (React 19 + TypeScript + Vite) bir kelime oyunu olarak geliştirildi. Oyun kuralları (`src/game/`) arayüzden büyük ölçüde ayrılmış durumdaydı.

Hedefimiz, aynı saf oyun motorunu koruyarak farklı cihazlardaki **2–4 oyuncunun** aynı odaya katılıp güvenilir, gerçek zamanlı ve sunucu otoriteli biçimde oynayabilmesini sağlamaktır.

## 2. Değerlendirilen Mimari Alternatifler

| Seçenek | Artıları | Eksileri | Maliyet & Operasyon Varsayımı |
| :--- | :--- | :--- | :--- |
| **A. Cloud Run (Express) + Firestore Enterprise + Firebase Auth** *(Seçilen)* | Mevcut TypeScript oyun motoru doğrudan sunucuda çalışır; tek konteynerde hem SPA hem API sunulur; `onSnapshot` ile gerçek zamanlı yayın ve istemciye kapalı özel koleksiyonlar; sıfıra ölçeklenir. | Soğuk başlatma (`cold start`) olabilir; bellek içi rate limiter tek örnek (`--max=1`) altında etkilidir, çoklu örnekte Redis/Cloud Armor gerekir. | Google Cloud Starter Tier / Firestore ücretsiz kota kapsamında başlangıç maliyeti **\$0**. Tek servis yönetimi, düşük operasyon yükü. |
| **B. Vercel (Frontend) + Harici WebSocket Sunucusu + Redis/Postgres** | Düşük gecikmeli ikili WS iletişimi; frontend CDN üzerinde kalır. | İki ayrı barındırma platformu, CORS/cookie yönetimi, WS bağlantı kopması ve durum ölçekleme yükü, ek veritabanı maliyeti. | Başlangıç için aylık sabit maliyet + daha yüksek operasyon ve dağıtım karmaşıklığı. |
| **C. Yalnızca İstemci + Firestore Rules (Sunucusuz)** | Ayrı backend gerektirmez. | Kelime doğrulama, taş torbası sırası, jokerler, skor hesabı ve `commandId` idempotency kuralları istemciye bırakılamaz; hile ve yarış durumlarına açık. | Düşük maliyet, ancak **sunucu otoritesi gereksinimini karşılamaz**. |

## 3. Karar

**Seçenek A** seçilmiştir:
- **Barındırma (Vercel vs. Cloud Run):** Önceki statik Vercel dağıtımı yerine, hem Vite üretim çıktısını (`dist/`) hem de otoriteli oyun API'sini (`server.mjs`) aynı origin altında sunan **Google Cloud Run** (`europe-west2`) kullanılır. Bu karar CORS karmaşasını ortadan kaldırır ve `main` dalındaki tek bir build ile tüm uygulamayı çalıştırır.
- **Mevcut `vercel.json`:** Statik tanıtım/demo önizlemeleri için bozulmadan bırakılır; ancak canlı çok oyunculu sürümün birincil dağıtım hedefi Cloud Run'dır.

## 4. Kimlik, Oturum ve Konuk Oyuncu UX Kararı

- **Varsayılan model (sıfır giriş engeli):** Sunucu imzalı **Misafir Oturumu** (`POST /api/guest/session` → HMAC-SHA256 imzalı `gt.*` token, tarayıcı `localStorage` önbelleğinde 30 gün saklanır). Kullanıcı Google hesabıyla giriş yapmak zorunda kalmadan **tek tıkla oda kurabilir, davet linkiyle katılabilir ve mini sohbeti kullanabilir**.
- **İsteğe bağlı Google ile Giriş:** Navbar'daki Google düğmesi üzerinden isteğe bağlı olarak kullanılabilir; Google oturumu açıldığında sunucu `adminAuth.verifyIdToken(...)` ile doğrular ve istemci doğrudan Firestore `onSnapshot` dinleyicilerini kullanır.
- **Misafir gerçek zamanlı senkronizasyonu:** Misafir oturumlarında `firestore.rules` gevşetilmez. Bunun yerine istemci `GET /api/rooms/:roomId/stream` (kimliği doğrulanmış SSE akışı) üzerinden oda, kendi özel taş rafı ve mini sohbet güncellemelerini anlık alır; akış kesilirse `/api/rooms/:roomId/snapshot?includeMessages=1` ile 3 saniyelik yedek yoklama devreye girer.
- **Vercel uyumluluğu:** `vercel.json` içindeki `/api/:path*` rewrite kuralı tüm API/SSE isteklerini Cloud Run sunucusuna yönlendirir; bu nedenle Vercel önizleme veya özel alan adlarında `auth/unauthorized-domain` hatası yaşanmaz.
- **Özel oda güvenliği:** Özel odalar 192-bit kriptografik `inviteToken` üretir. Sunucu `room_secrets/{roomId}` içinde SHA-256 özetini tutar ve katılımda `crypto.timingSafeEqual` ile doğrular. Geçerli davet bağlantısı olmayan istekler `403 INVITE_REQUIRED` alır.

## 5. Mimari Diyagram

```mermaid
flowchart LR
    Client["React + Vite İstemci"]
    Auth["Firebase Auth (İsteğe bağlı Google)"]
    API["Express Sunucu (Cloud Run)"]
    Engine["Saf Oyun Motoru (src/game/)"]
    DB[("Firestore Enterprise")]

    Client -->|"1a. Misafir oturumu (localStorage)"| API
    Client -->|"1b. İsteğe bağlı Google girişi"| Auth
    Client -->|"2. REST Komut + Bearer (gt.* / ID Token)"| API
    API -->|"verifyGuestToken / verifyIdToken"| Auth
    API -->|"Hamle doğrulama & puanlama"| Engine
    API -->|"Atomik transaction (version + commandId)"| DB
    API -->|"3a. SSE akışı (misafir: room/rack/chat)"| Client
    DB -->|"3b. onSnapshot (Google kullanıcısı)"| Client
```

## 6. Veri Modeli, Gizlilik Ayrımı ve Paylaşılan Sözleşmeler

- **Paylaşılan sözleşmeler:** `src/shared/roomContracts.ts` hem istemci (`src/`) hem sunucu (`server/`) tarafından kullanılan tek kaynaktır (`CONTRACT_VERSION = 1`).
- **Gizlilik ve yetki ayrımı:**
  - `rooms/{roomId}`: Açık oda meta verisi, tahta, skorlar, hamle geçmişi, `version`, `turnStartedAt`, `bagCount`, `messageCount`. **Taş torbası (`bag: []`) ve oyuncu rafları (`rack: []`) bu belgede asla tutulmaz.**
  - `rooms/{roomId}/racks/{playerUid}`: Yalnızca ilgili oda üyesinin tekil `get` ile okuyabildiği özel taş rafı.
  - `rooms/{roomId}/messages/{messageId}`: Oda üyelerine özel geçici mini sohbet (oda kapanınca tamamen silinir; en fazla 200 mesaj).
  - `room_engine/{roomId}`: İstemcilere tamamen kapalı (`allow read, write: if false`). Sıralı taş torbası ve son 50 işlenen `commandId` kaydını tutar.
  - `room_secrets/{roomId}`: İstemcilere tamamen kapalı. Özel oda davet doğrulama verisini tutar.

## 7. Sunucu Otoritesi, Sürümleme, Idempotency ve Zamanlayıcı

- İstemci asla skor, yeni tahta durumu veya sıra bilgisi gönderemez; yalnızca komut (`start`, `play`, `pass`, `swap`, `shuffle`, `timeout`) gönderir.
- Her durum değişikliği Firestore transaction içinde:
  - Monoton artan `version` üretir; istemcinin `expectedVersion` değeri uyuşmazsa `409 VERSION_CONFLICT` ve `currentVersion` döner.
  - `commandId` değeri `room_engine/{roomId}.processedCommands` içinde varsa hamleyi **ikinci kez uygulamadan** `{ room, deduplicated: true }` döner.
- Tur zamanlayıcısı sunucudaki `turnStartedAt` alanına bağlıdır; `shuffle`, `sendChatMessage` ve `leaveRoom` işlemleri bu zamanlayıcıyı **sıfırlamaz**. İstemci `serverNow` farkıyla kalan süreyi gösterir; süre dolduğunda aktif oyuncu `0 sn`'de, diğer üyeler `0 sn + 2 sn` yedek gecikmeyle `timeout` tetikleyebilir (sunucu yine `now - turnStartedAt >= turnDurationSec * 1000` kuralını kesin uygular).

## 8. Kalıcılık, Yaşam Döngüsü ve Yeniden Bağlanma

- Sayfa yenileme veya mobil sekme değiştirme `leaveRoom` **tetiklemez** (`pagehide` otomatik çıkış kaldırıldı). Aktif oda bilgisi URL + `sessionStorage` ile korunur; istemci `/api/rooms/:roomId/snapshot` ile el sıkışıp oyuncuyu aynı sıraya ve kendi özel rafına geri getirir.
- Bağlantı yönetimi (`src/game/connection.ts`) gerçek sunucu heartbeat ve üstel geri çekilme + jitter (`1s → 2s → 4s → 8s → 15s`, maks. 5 otomatik deneme) uygular. Oda kapatıldıysa (`404`/`403`) döngü durur ve kullanıcıya temiz **"Oda Kapatıldı"** ekranı gösterilir.
- Kasıtlı çıkışta (`Odadan Ayrıl` / `Odayı Kapat ve Sil`) veya son üye ayrıldığında oda belgesi transaction içinde silinir ve ardından `messages`, `racks`, `room_engine`, `room_secrets` tamamen temizlenir.
- Terk edilmiş odalar için `expiresAt` (`2 saat` hareketsizlik) TTL'i uygulanır; süresi dolan odalar liste/katılım/snapshot sırasında temizlenir.

## 9. Güvenlik ve PII Minimizasyonu

- Uç nokta bazlı kayan pencereli hız sınırlaması (`server/rateLimit.ts`): açık oda listesi `60/dk`, oda kurma `15/dk`, katılma/davet denemesi `20/dk`, hamle `60/dk`, sohbet `30/dk`.
- Tüm `roomId` değerleri `^[a-zA-Z0-9_-]{1,64}$`, `commandId` değerleri `^[a-zA-Z0-9_-]{8,128}$` kalıbıyla doğrulanır.
- `displayName` e-posta ön ekinden türetilmez (`'Oyuncu'` varsayılanı veya kullanıcının seçtiği takma ad).
- İstemci hata loglarında (`src/lib/firebase.ts`) e-posta ve provider bilgileri yazdırılmaz.

## 10. Lokal Geliştirme ve Üretim Dağıtımı

- **Lokal geliştirme:**
  - `npm run typecheck` — TypeScript kontrolü
  - `npm test` — Vitest birim ve servis testleri
  - `npm run build` — `tsc -b`, Vite `dist/` ve `esbuild` `server.mjs` derlemesi
  - `npm start` — Üretim sunucusunu `http://localhost:8080` üzerinde başlatır
- **Üretim dağıtımı (Cloud Run):**
  - `npm run build && npm prune --omit=dev`
  - `gcloud alpha run deploy playtogether --source . --no-build --base-image=nodejs24 --run-upload --region=europe-west2 --allow-unauthenticated --max=1 --no-cpu-boost`
