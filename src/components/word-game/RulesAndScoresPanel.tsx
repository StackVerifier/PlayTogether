import { BookOpen, Calculator, ChevronDown, ChevronUp, Table2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BINGO_BONUS, LETTER_TABLES } from '../../game/config';
import type { Language, LetterSpec } from '../../game/types';

interface RulesAndScoresPanelProps {
  activeLanguage: Language;
  mode?: 'full' | 'rules' | 'scores';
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

export function RulesAndScoresPanel({ activeLanguage, mode = 'full' }: RulesAndScoresPanelProps) {
  const [tableLang, setTableLang] = useState<Language>(activeLanguage);
  const [scoringOpen, setScoringOpen] = useState(mode === 'rules');

  useEffect(() => {
    setTableLang(activeLanguage);
  }, [activeLanguage]);

  const groupedLetters = useMemo(() => groupByPoints(LETTER_TABLES[tableLang]), [tableLang]);

  const showRules = mode === 'full' || mode === 'rules';
  const showScores = mode === 'full' || mode === 'scores';

  return (
    <aside
      className={mode === 'full' ? 'rules-column' : 'rules-sheet-body'}
      aria-label="Kurallar ve harf puanları"
    >
      {/* Nasıl Oynanır? */}
      {showRules && (
        <div className={mode === 'full' ? 'panel-card' : 'sheet-section'}>
          {mode === 'full' && (
            <div className="panel-title">
              <span className="panel-title-left">
                <BookOpen size={18} color="var(--violet-500)" />
                Nasıl Oynanır?
              </span>
            </div>
          )}

          <ul className="rules-list">
            <li>
              <strong>Başlangıç:</strong> 2–4 oyuncu torbadan birer taş çeker; <code>BOŞ</code>{' '}
              çeken veya <code>A</code> harfine en yakın olan ilk başlar.
            </li>
            <li>
              İlk kelime 15×15 tahtanın merkezindeki <strong>H8 (★)</strong> karesinden geçmeli ve
              en az 2 harfli olmalıdır.
            </li>
            <li>
              Kelimeler soldan sağa veya yukarıdan aşağı oluşturulur; çapraz ve sağdan sola kelime
              kabul edilmez.
            </li>
            <li>
              Özel isimler (<em>Bahar</em> gibi cins isim olanlar hariç), kısaltmalar (<em>TDK</em>)
              ve kesme işaretli kelimeler kullanılamaz.
            </li>
            <li>
              Rafındaki taşı seçip kareye tıkla ya da sürükle. Değişim yapılan tur puansız pas
              geçilir.
            </li>
          </ul>

          <button
            id={mode === 'full' ? 'scoring-rules-toggle' : 'sheet-scoring-rules-toggle'}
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
            <div
              id={mode === 'full' ? 'scoring-guide-body' : 'sheet-scoring-guide-body'}
              className="scoring-guide-body"
            >
              <p>
                • <strong>Önce Harf Katları:</strong> <code>2H</code> ve <code>3H</code> yalnızca
                yeni konulan taşın puanını çarpar.
              </p>
              <p>
                • <strong>Sonra Kelime Katları:</strong> <code>2K</code>, ilk hamlede{' '}
                <code>H8 ★</code> ve <code>3K</code> tüm kelimeyi çarpar. İki <code>2K</code> karesi{' '}
                <strong>4×</strong> eder.
              </p>
              <p>
                • <strong>BOŞ (Joker):</strong> Her harfin yerine geçer ancak her karede{' '}
                <strong>0 puan</strong> değerindedir.
              </p>
              <p>
                • <strong>7 Taş Bonusu:</strong> Çarpanlardan sonra <strong>+{BINGO_BONUS} puan</strong>{' '}
                eklenir.
              </p>
              <p>
                • <strong>Oyun Sonu:</strong> Kalan taş puanları düşülür; taşlarını bitirene
                diğerlerinin toplamı eklenir.
              </p>
              <div className="scoring-example">
                <strong>ADET</strong> → A(1×2=2) + D(3) + E(1) + T(1) = 7 puan. <code>3K</code> ile
                7×3 = <strong>21 puan</strong>.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Harf Puanları — Tabular Aligned Grid (Örnek kelimeler kaldırıldı) */}
      {showScores && (
        <div className={mode === 'full' ? 'panel-card' : 'sheet-section'}>
          {mode === 'full' && (
            <div className="panel-title">
              <span className="panel-title-left">
                <Table2 size={18} color="var(--sage-600)" />
                Harf Puanları (100 Taş)
              </span>
            </div>
          )}

          <div className="lang-tabs" role="tablist" aria-label="Harf puan tablosu dili">
            <button
              id={mode === 'full' ? 'letter-tab-tr' : 'sheet-letter-tab-tr'}
              type="button"
              role="tab"
              aria-selected={tableLang === 'tr'}
              className={`lang-tab ${tableLang === 'tr' ? 'active' : ''}`}
              onClick={() => setTableLang('tr')}
            >
              Türkçe (TR)
            </button>
            <button
              id={mode === 'full' ? 'letter-tab-en' : 'sheet-letter-tab-en'}
              type="button"
              role="tab"
              aria-selected={tableLang === 'en'}
              className={`lang-tab ${tableLang === 'en' ? 'active' : ''}`}
              onClick={() => setTableLang('en')}
            >
              English (EN)
            </button>
          </div>

          <div
            id={mode === 'full' ? `letter-table-${tableLang}` : `sheet-letter-table-${tableLang}`}
            className="score-table"
            role="table"
            aria-label={`${tableLang === 'tr' ? 'Türkçe' : 'İngilizce'} harf puan tablosu`}
          >
            <div className="score-table-head" role="row">
              <span role="columnheader">Puan</span>
              <span role="columnheader">Harf × Adet</span>
            </div>

            {groupedLetters.map((group) => (
              <div key={group.points} className="score-table-row" role="row">
                <span className="score-table-pts" role="rowheader">
                  {group.points} P
                </span>
                <div className="score-table-cells" role="cell">
                  {group.letters.map((item) => (
                    <span
                      key={item.letter}
                      className={`score-cell-tile ${item.isBlank ? 'is-blank' : ''}`}
                      title={
                        item.isBlank
                          ? `Joker taş: 0 puan (${item.count} adet)`
                          : `${item.letter}: ${item.points} puan (${item.count} adet)`
                      }
                    >
                      <span className="cell-letter">
                        {item.isBlank ? (tableLang === 'tr' ? 'BOŞ' : 'JOK') : item.letter}
                      </span>
                      <span className="cell-count">×{item.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
