import { Eraser, PaintBucket, Pen, Redo2, Trash2, Undo2 } from 'lucide-react';
import { DRAW_BRUSH_SIZES, DRAW_PALETTE, type DrawTool } from '../../draw/types';

interface DrawToolbarProps {
  tool: DrawTool;
  color: string;
  brushSize: number;
  disabled?: boolean;
  onToolChange: (tool: DrawTool) => void;
  onColorChange: (color: string) => void;
  onBrushSizeChange: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}

export function DrawToolbar({
  tool,
  color,
  brushSize,
  disabled = false,
  onToolChange,
  onColorChange,
  onBrushSizeChange,
  onUndo,
  onRedo,
  onClear,
}: DrawToolbarProps) {
  return (
    <div className="draw-toolbar" role="toolbar" aria-label="Çizim araçları">
      <div className="draw-toolbar-top">
        <div className="draw-tool-group">
          <button
            type="button"
            className={`draw-tool-btn ${tool === 'pen' ? 'active' : ''}`}
            disabled={disabled}
            onClick={() => onToolChange('pen')}
            aria-label="Kalem"
            aria-pressed={tool === 'pen'}
          >
            <Pen size={18} />
          </button>
          <button
            type="button"
            className={`draw-tool-btn ${tool === 'eraser' ? 'active' : ''}`}
            disabled={disabled}
            onClick={() => onToolChange('eraser')}
            aria-label="Silgi"
            aria-pressed={tool === 'eraser'}
          >
            <Eraser size={18} />
          </button>
          <button
            type="button"
            className={`draw-tool-btn ${tool === 'fill' ? 'active' : ''}`}
            disabled={disabled}
            onClick={() => onToolChange('fill')}
            aria-label="Kova doldurma"
            aria-pressed={tool === 'fill'}
          >
            <PaintBucket size={18} />
          </button>
        </div>

        <div className="draw-size-group" aria-label="Fırça kalınlığı">
          {DRAW_BRUSH_SIZES.map((sz, idx) => (
            <button
              key={sz}
              type="button"
              className={`draw-size-btn ${brushSize === sz ? 'active' : ''}`}
              disabled={disabled}
              onClick={() => onBrushSizeChange(sz)}
              aria-label={`Kalınlık ${idx + 1}`}
              aria-pressed={brushSize === sz}
            >
              <span
                className="draw-size-dot"
                style={{
                  width: 6 + idx * 5,
                  height: 6 + idx * 5,
                  backgroundColor: tool === 'eraser' ? '#94A3B8' : color,
                }}
              />
            </button>
          ))}
        </div>

        <div className="draw-tool-group">
          <button
            type="button"
            className="draw-tool-btn"
            disabled={disabled}
            onClick={onUndo}
            aria-label="Geri al"
          >
            <Undo2 size={18} />
          </button>
          <button
            type="button"
            className="draw-tool-btn"
            disabled={disabled}
            onClick={onRedo}
            aria-label="İleri al"
          >
            <Redo2 size={18} />
          </button>
          <button
            type="button"
            className="draw-tool-btn is-danger"
            disabled={disabled}
            onClick={onClear}
            aria-label="Tuvali temizle"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      <div className="draw-palette-row" role="group" aria-label="Renk paleti">
        {DRAW_PALETTE.map((swatch) => (
          <button
            key={swatch}
            type="button"
            className={`draw-swatch-btn ${color === swatch && tool !== 'eraser' ? 'active' : ''}`}
            disabled={disabled}
            style={{ backgroundColor: swatch }}
            aria-label={`Renk ${swatch}`}
            aria-pressed={color === swatch && tool !== 'eraser'}
            onClick={() => {
              onColorChange(swatch);
              if (tool === 'eraser') onToolChange('pen');
            }}
          />
        ))}
      </div>
    </div>
  );
}
