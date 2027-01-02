import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/tokens.css';
import './styles/global.css';
import './styles/layout.css';
import './styles/library.css';
import './styles/word-game.css';
import './styles/rooms.css';
import './styles/sudoku.css';
import './styles/connect4.css';
import './styles/chess.css';
import './styles/draw.css';
import './styles/countdown-frame.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
