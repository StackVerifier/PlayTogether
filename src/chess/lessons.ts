import { algebraicToSquare, getLegalMovesFrom } from './engine';
import {
  INITIAL_FEN,
  type ChessLearningMatch,
  type ChessMove,
  type ChessState,
  type PromotionPiece,
} from './types';

export function getMoveMatchingAlg(
  state: ChessState,
  fromAlg: string,
  toAlg: string,
  promotion?: PromotionPiece,
): ChessMove | null {
  try {
    const from = algebraicToSquare(fromAlg);
    const to = algebraicToSquare(toAlg);
    const legal = getLegalMovesFrom(state, from.row, from.col);
    return (
      legal.find(
        (m) =>
          m.to.row === to.row &&
          m.to.col === to.col &&
          (!promotion || m.promotion === promotion),
      ) ?? null
    );
  } catch {
    return null;
  }
}

export const CHESS_LEARNING_MATCHES: ChessLearningMatch[] = [
  {
    id: 'learn-1',
    matchNumber: 1,
    title: 'Maç 1: Temel Hamleler ve Açılış',
    shortTitle: 'Maç 1 • Açılış',
    subtitle: 'Merkez kontrolü, taş gelişimi ve kısa rok',
    summary:
      'Piyon, at, fil ve şahın temel hareketlerini uygulamalı olarak öğren; 7 rehberli açılış hamlesinin ardından maçı canlı koç eşliğinde bitir.',
    initialFen: INITIAL_FEN,
    playerColor: 'w',
    aiLevel: 1,
    guidedSteps: [
      {
        id: 'l1-s1',
        conceptTitle: 'Merkez Kontrolü (Piyon)',
        pieceRule: 'Piyon: Düz ilerler, çapraz taş alır. İlk hamlede 2 kare çıkabilir.',
        prompt: 'Oyuna merkezi alarak başla! e2 piyonunu e4 karesine sür.',
        targetFrom: 'e2',
        targetTo: 'e4',
        successText: 'Harika başlangıç! e4 piyonu merkezi kontrol eder ve vezir ile filin önünü açar.',
        aiReply: {
          from: 'e7',
          to: 'e5',
          note: 'YZ de e5 oynayarak merkezden pay aldı.',
        },
      },
      {
        id: 'l1-s2',
        conceptTitle: 'At Gelişimi (L Hareketi)',
        pieceRule: 'At: L şeklinde (2+1 kare) hareket eder ve taşların üzerinden atlayabilir.',
        prompt: 'Şimdi g1 atını f3 karesine geliştir ve rakibin e5 piyonuna baskı kur.',
        targetFrom: 'g1',
        targetTo: 'f3',
        successText: 'Süper! Atlar merkeze yakınken çok daha etkilidir ve e5 piyonunu tehdit eder.',
        aiReply: {
          from: 'b8',
          to: 'c6',
          note: 'YZ, e5 piyonunu korumak için b8 atını c6 karesine geliştirdi.',
        },
      },
      {
        id: 'l1-s3',
        conceptTitle: 'Fil ve Çapraz Baskı',
        pieceRule: 'Fil: Kendi rengindeki çaprazlarda önünde taş yoksa sınırsız ilerler.',
        prompt: 'f1 filini c4 karesine çıkararak rakibin zayıf f7 noktasına nişan al.',
        targetFrom: 'f1',
        targetTo: 'c4',
        successText: 'Mükemmel! c4 fili doğrudan f7 karesine bakar ve kısa rok için yolu boşaltır.',
        aiReply: {
          from: 'f8',
          to: 'c5',
          note: 'YZ de kendi filini c5 karesine geliştirerek merkeze baskı kurdu.',
        },
      },
      {
        id: 'l1-s4',
        conceptTitle: 'Kısa Rok (Şah Güvenliği)',
        pieceRule: 'Rok: Şah ve kale oynamadıysa, araları boşsa ve tehdit yoksa şah 2 kare kayar.',
        prompt: 'Şahını güvene al! e1 şahını g1 karesine götürerek kısa rok (O-O) yap.',
        targetFrom: 'e1',
        targetTo: 'g1',
        successText: 'Tebrikler! Kısa rok ile şahını köşeye güvene aldın ve kaleyi merkeze bağladın.',
        aiReply: {
          from: 'd7',
          to: 'd6',
          note: 'YZ, d6 piyonuyla e5 karesini sağlamlaştırdı.',
        },
      },
      {
        id: 'l1-s5',
        conceptTitle: 'Merkez Planı (Piyon Desteği)',
        pieceRule: 'Piyon Zinciri: Birbirini çaprazdan koruyan piyonlar sağlam bir duvar oluşturur.',
        prompt: 'd2 → d4 hamlesini hazırlamak için c2 piyonunu c3 karesine sür.',
        targetFrom: 'c2',
        targetTo: 'c3',
        successText: 'Akıllıca! c3 piyonu birazdan d4 sürüşüne güçlü bir destek verecek.',
        aiReply: {
          from: 'a7',
          to: 'a6',
          note: 'YZ kenarda yavaş bir hamle (a6) yaptı; bu da sana merkezde fırsat veriyor.',
        },
      },
      {
        id: 'l1-s6',
        conceptTitle: 'Merkezde Çifte Saldırı',
        pieceRule: 'Tempo: Rakip taşın hem konumunu bozan hem gelişim kazandıran hamleler çok değerlidir.',
        prompt: 'd2 piyonunu d4 karesine sürerek hem e5 piyonuna hem c5 filine saldır!',
        targetFrom: 'd2',
        targetTo: 'd4',
        successText: 'Harika! Tek hamlede iki farklı hedefe baskı kurarak oyunu kontrol altına aldın.',
        aiReply: {
          from: 'e5',
          to: 'd4',
          note: 'YZ merkezdeki gerilimi kırmak için e5xd4 ile piyonu aldı.',
        },
      },
      {
        id: 'l1-s7',
        conceptTitle: 'Geri Alma & Merkez Hakimiyeti',
        pieceRule: 'Değişim: Taş kaybedildiğinde merkezi piyonla geri almak güçlü bir ikili kurar.',
        prompt: 'c3 piyonu ile d4 karesindeki siyah piyonu al ve merkezi ele geçir!',
        targetFrom: 'c3',
        targetTo: 'd4',
        successText: 'Bravo! e4 ve d4 piyonların yan yana merkezi domine ediyor ve filine saldırıyor.',
        aiReply: {
          from: 'c5',
          to: 'b6',
          note: 'YZ filini tehlikeden kaçıp b6 karesine çekti.',
        },
      },
    ],
    freePlayIntro:
      'Açılış dersini harika tamamladın! Artık sıra sende: kalan taşlarını (at ve fil) geliştir, kalelerini oyuna sok ve koçunun anlık ipuçlarıyla bu maçı şah matla bitirmeye çalış.',
    completionTips: [
      'Açılışta e4/d4 gibi merkez piyonlarıyla alan kazan.',
      'Vezirden önce atlarını ve fillerini oyuna sok.',
      'İlk 10 hamle içinde rok atarak şahını güvene al.',
    ],
  },
  {
    id: 'learn-2',
    matchNumber: 2,
    title: 'Maç 2: Taktikler, Savunma ve Şah Mat',
    shortTitle: 'Maç 2 • Taktikler',
    subtitle: 'Açmazdan kurtulma, tempo saldırısı ve 7. yatay kale baskısı',
    summary:
      'Açmazı kırma, taşları koruma, kaleyi açık hatta getirme ve 7. yatay baskısıyla mat ağı kurmayı 6 taktik adımda uygula; sonra YZ’ye karşı maçı tamamla.',
    initialFen: 'r2q1rk1/ppp2ppp/2n5/2b1P3/2B3b1/5N2/PP3PPP/R1BQ1RK1 w - - 0 11',
    playerColor: 'w',
    aiLevel: 2,
    guidedSteps: [
      {
        id: 'l2-s1',
        conceptTitle: 'Açmazı Boz (Savunma)',
        pieceRule: 'Açmaz: Rakip fil/kale bir taşını arkasındaki daha değerli taşa (vezir/şah) bağlar.',
        prompt: 'g4 fili f3 atını vezire açmaza almış. h2 piyonunu h3 sürerek fili sorgula!',
        targetFrom: 'h2',
        targetTo: 'h3',
        successText: 'Harika savunma! h3 hamlesi rakip fili karar vermeye zorlar ve şahına hava deliği açar.',
        aiReply: {
          from: 'g4',
          to: 'h5',
          note: 'YZ filini h5 karesine çekip açmazı sürdürmeye çalıştı.',
        },
      },
      {
        id: 'l2-s2',
        conceptTitle: 'Açmazdan Çık & Kaleleri Bağla',
        pieceRule: 'Vezir: Yatay, dikey ve çaprazda sınırsız ilerler; taşları korur ve bağlantı kurar.',
        prompt: 'd1 vezirini e2 karesine alarak atını açmazdan kurtar ve e5 piyonunu destekle.',
        targetFrom: 'd1',
        targetTo: 'e2',
        successText: 'Çok temiz! Artık f3 atın serbest, d hattı açık ve kalelerin birbirine bağlanmaya hazır.',
        aiReply: {
          from: 'f8',
          to: 'e8',
          note: 'YZ, e8 karesiyle e5 piyonuna baskı kurmaya başladı.',
        },
      },
      {
        id: 'l2-s3',
        conceptTitle: 'Taşını Koru & Geliştir',
        pieceRule: 'Profilaksi: Saldırmadan önce rakibin tehdit ettiği kendi taşını güvenli biçimde koru.',
        prompt: 'e5 piyonu tehdit altında. c1 filini f4 karesine geliştirerek onu koru!',
        targetFrom: 'c1',
        targetTo: 'f4',
        successText: 'Mükemmel! Hem son hafif taşını geliştirdin hem e5 piyonunu sağlam biçimde savundun.',
        aiReply: {
          from: 'c5',
          to: 'b6',
          note: 'YZ filini b6 karesine çekti ama d hattını boş bıraktı.',
        },
      },
      {
        id: 'l2-s4',
        conceptTitle: 'Kaleyi Açık Hatta Getir',
        pieceRule: 'Kale: Üzerinde piyon olmayan açık hatlarda çok güçlüdür ve uzak kareleri kontrol eder.',
        prompt: 'a1 kaleni d1 karesine yerleştirerek açık d hattına hakim ol ve vezire baskı kur!',
        targetFrom: 'a1',
        targetTo: 'd1',
        successText: 'Harika taktik hamle! Kale açık hattan rakip vezire doğrudan nişan aldı.',
        aiReply: {
          from: 'd8',
          to: 'e7',
          note: 'YZ vezirini saldırıdan kaçıp e7 karesine çekti.',
        },
      },
      {
        id: 'l2-s5',
        conceptTitle: 'Korumalı Tempo Saldırısı',
        pieceRule: 'Tempo Kazancı: Rakibin değerli taşına saldırarak ona savunma hamlesi zorlatırsın.',
        prompt: 'f4 filini g5 karesine sürerek rakip vezire tempo ile saldır!',
        targetFrom: 'f4',
        targetTo: 'g5',
        successText: 'Süper! f3 atın fili korurken vezire saldırarak büyük bir hareket üstünlüğü kazandın.',
        aiReply: {
          from: 'e7',
          to: 'f8',
          note: 'YZ vezirini f8 karesine geri çekmek zorunda kaldı.',
        },
      },
      {
        id: 'l2-s6',
        conceptTitle: '7. Yatay Kale İstilası',
        pieceRule: '7. Yatay: Rakip piyonların ve şahın arkasındaki bu yatayda kale mat ağı kurar.',
        prompt: 'd1 kaleni d7 karesine indirerek rakip kampın kalbine gir!',
        targetFrom: 'd1',
        targetTo: 'd7',
        successText: 'Harika! Kalen artık 7. yatayda c7 ve f7 piyonlarını tehdit ediyor; hücum zamanı!',
        aiReply: {
          from: 'a8',
          to: 'c8',
          note: 'YZ pasif bir savunma (Kc8) oynadı. Avantaj tamamen sende!',
        },
      },
    ],
    freePlayIntro:
      'Taktik hazırlık tamam! Kalen 7. yatayda, fillerin aktif ve şahın güvende. Şimdi koçunun değerlendirmeleriyle rakibin zayıf noktalarına baskı kurup şah mata git!',
    completionTips: [
      'Açmazları kırmadan önce mutlaka vezir ve şah hattını kontrol et.',
      'Açık dikey hatları kalelerinle erkenden ele geçir.',
      'Bir hamle yapmadan önce rakibin son hamlesinin hangi taşı tehdit ettiğine bak.',
    ],
  },
];
