import { BookOpen, Calculator, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BINGO_BONUS, LETTER_TABLES } from '../../game/config';
import { getDefaultDictionary } from '../../game/dictionary';
import type { Language, LetterSpec } from '../../game/types';

interface RulesAndScoresPanelProps {
  activeLanguage: Language;
}

function groupByPoints(specs: LetterSpec[]): Array<{ points: number; letters: LetterSpec[] }> {
  const map = new Map<number, LetterSpec[]>();
  for (const spec of specs) {
    const existing = map.get(spec.points) ?? [];
    existing.push(spec);
    map.set(spec.points, existing);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([points, letters]) => ({ points, letters }));
}

export function RulesAndScoresPanel({ activeLanguage }: RulesAndScoresPanelProps) {
  const [tableLang, setTableLang] = useState<Language>(activeLanguage);
  const [scoringOpen, setScoringOpen] = useState(false);

  useEffect(() => {
    setTableLang(activeLanguage);
  }, [activeLanguage]);

  const groupedLetters = useMemo(() => groupByPoints(LETTER_TABLES[tableLang]), [tableLang]);
  const sampleWords = useMemo(
    () => getDefaultDictionary(tableLang).getSampleWords(8),
    [tableLang],
  );
  const dictSize = useMemo(() => getDefaultDictionary(tableLang).size, [tableLang]);

  return (
    <aside className="rules-column" aria-label="Kurallar ve harf puanları">
      {/* Nasıl Oynanır? */}
      <div className="panel-card">
        <div className="panel-title">
          <span className="panel-title-left">
            <BookOpen size={18} color="#6D4AFF" />
            Nasıl Oynanır?
          </span>
        </div>

        <ul className="rules-list">
          <li>
            <strong>Başlangıç:</strong> 2–4 oyuncu torbadan birer taş çeker; <code>BOŞ</code> çeken
            veya <code>A</code> harfine en yakın olan ilk başlar. Her oyuncu 7 taş alır (toplam 100 taş).
          </li>
          <li>
            İlk kelime 15×15 tahtanın merkezindeki <strong>H8 (★)</strong> karesinden geçmeli ve en
            az 2 harfli olmalıdır.
          </li>
          <li>
            Kelimeler yalnızca soldan sağa veya yukarıdan aşağı oluşturulur; çapraz ve sağdan sola
            kelime kabul edilmez.
          </li>
          <li>
            <strong>İzin Verilmeyenler:</strong> Özel isimler (hem cins hem özel olan{' '}
            <em>Bahar</em> gibi kelimeler hariç), kısaltmalar (ör. <em>TDK</em>) ve kesme işaretli
            kelimeler kullanılamaz.
          </li>
          <li>
            İstediğin taşları değiştirebilirsin; değişim yapılan tur puansız pas geçilir.
          </li>
        </ul>

        <button
          id="scoring-rules-toggle"
          type="button"
          className="btn btn-soft btn-sm scoring-guide-toggle"
          aria-expanded={scoringOpen}
          onClick={() => setScoringOpen((prev) => !prev)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Calculator size={15} />
            Puan Hesaplama Kuralları
          </span>
          {scoringOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {scoringOpen && (
          <div id="scoring-guide-body" className="scoring-guide-body">
            <p>
              • <strong>Önce Harf Çarpanı:</strong> <code>2H</code> (Harfin 2 Katı) ve{' '}
              <code>3H</code> (Harfin 3 Katı) yalnızca yeni konulan taşın puanını çarpar.
            </p>
            <p>
              • <strong>Sonra Kelime Çarpanı:</strong> <code>2K</code>, ilk hamlede{' '}
              <code>H8 ★</code> ve <code>3K</code> tüm kelime toplamını çarpar. İki kez{' '}
              <code>2K</code> karesi geçilirse toplam <strong>4×</strong> çarpılır.
            </p>
            <p>
              • <strong>BOŞ (Joker) Taşlar:</strong> Her harfin yerine geçer ancak her karede{' '}
              <strong>0 puan</strong> değerindedir.
            </p>
            <p>
              • <strong>7 Taş Bonusu:</strong> Tek elde 7 taşın tamamını kullanan oyuncu çarpanlar
              hesaplandıktan sonra <strong>+{BINGO_BONUS} bonus puan</strong> kazanır!
            </p>
            <p>
              • <strong>Oyun Sonu Ayarı:</strong> Elinde taş kalanlardan kalan taş puanları düşülür;
              tüm taşlarını bitiren oyuncu varsa diğerlerinin kalan puan toplamı ona eklenir.
            </p>
            <div className="scoring-example">
              Örnek (TR): <strong>ADET</strong> → A(1×2=2) + D(3) + E(1) + T(1) = 7 puan.{' '}
              <code>3K</code> karesiyle 7×3 = <strong>21 puan!</strong>
            </div>
          </div>
        )}
      </div>

      {/* Harf Puanları (TR / EN Ayrı Tablolar) */}
      <div className="panel-card">
        <div className="panel-title">
          <span className="panel-title-left">
            <Sparkles size={18} color="#EC4899" />
            Harf Puanları (100 Taş)
          </span>
        </div>

        <div className="lang-tabs" role="tablist" aria-label="Harf puan tablosu dili">
          <button
            id="letter-tab-tr"
            type="button"
            role="tab"
            aria-selected={tableLang === 'tr'}
            className={`lang-tab ${tableLang === 'tr' ? 'active' : ''}`}
            onClick={() => setTableLang('tr')}
          >
            Türkçe (TR)
          </button>
          <button
            id="letter-tab-en"
            type="button"
            role="tab"
            aria-selected={tableLang === 'en'}
            className={`lang-tab ${tableLang === 'en' ? 'active' : ''}`}
            onClick={() => setTableLang('en')}
          >
            English (EN)
          </button>
        </div>

        <div id={`letter-table-${tableLang}`} className="letter-table-groups" role="tabpanel">
          {groupedLetters.map((group) => (
            <div key={group.points} className="letter-point-group">
              <span className="point-chip">{group.points} P</span>
              <div className="mini-tiles-wrap">
                {group.letters.map((item) => (
                  <span
                    key={item.letter}
                    className={`mini-tile ${item.isBlank ? 'is-blank' : ''}`}
                    title={
                      item.isBlank
                        ? `Joker taş: 0 puan (${item.count} adet)`
                        : `${item.letter}: ${item.points} puan (${item.count} adet)`
                    }
                  >
                    {item.letter}
                    <small>×{item.count}</small>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="sample-words-box">
          <div className="sample-words-title">
            Örnek {tableLang === 'tr' ? 'Türkçe' : 'İngilizce'} kelimeler ({dictSize} kayıtlı kelime):
          </div>
          <div className="sample-words-chips">
            {sampleWords.map((word) => (
              <span key={word} className="sample-word-chip">
                {word}
              </span>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
