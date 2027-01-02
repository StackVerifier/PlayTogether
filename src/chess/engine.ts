import {
  INITIAL_FEN,
  PIECE_VALUES,
  type Board,
  type CastlingRights,
  type ChessGameStatus,
  type ChessMove,
  type ChessState,
  type Color,
  type Piece,
  type PieceType,
  type PromotionPiece,
  type Square,
} from './types';

const FILES = 'abcdefgh';
const PROMOTION_PIECES: PromotionPiece[] = ['q', 'r', 'b', 'n'];

const SAN_PIECE_TR: Record<PieceType, string> = {
  p: '',
  n: 'A',
  b: 'F',
  r: 'K',
  q: 'V',
  k: 'Ş',
};

const KNIGHT_OFFSETS: Array<[number, number]> = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const KING_OFFSETS: Array<[number, number]> = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const ORTHOGONAL_DIRS: Array<[number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const DIAGONAL_DIRS: Array<[number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const STARTING_COUNTS: Record<Exclude<PieceType, 'k'>, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
};

const CAPTURE_SORT_ORDER: Array<Exclude<PieceType, 'k'>> = ['q', 'r', 'b', 'n', 'p'];

export function otherColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function isInsideBoard(row: number, col: number): boolean {
  return row >= 0 && row < 8 && col >= 0 && col < 8;
}

export function squareToAlgebraic(sq: Square): string {
  return `${FILES[sq.col] ?? 'a'}${8 - sq.row}`;
}

export function algebraicToSquare(alg: string): Square {
  const clean = alg.trim().toLowerCase();
  if (clean.length !== 2) {
    throw new Error(`Invalid algebraic square: "${alg}"`);
  }
  const col = FILES.indexOf(clean[0] ?? '');
  const rank = Number(clean[1]);
  const row = 8 - rank;
  if (col < 0 || !Number.isInteger(rank) || row < 0 || row > 7) {
    throw new Error(`Invalid algebraic square: "${alg}"`);
  }
  return { row, col };
}

export function cloneBoard(board: Board): Board {
  return board.map((rank) => rank.map((cell) => (cell ? { ...cell } : null)));
}

function boardToPlacement(board: Board): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r += 1) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece) {
        empty += 1;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
      }
    }
    if (empty > 0) {
      rowStr += String(empty);
    }
    rows.push(rowStr);
  }
  return rows.join('/');
}

function castlingToString(castling: CastlingRights): string {
  let out = '';
  if (castling.wK) out += 'K';
  if (castling.wQ) out += 'Q';
  if (castling.bK) out += 'k';
  if (castling.bQ) out += 'q';
  return out || '-';
}

export function toPositionKey(
  board: Board,
  turn: Color,
  castling: CastlingRights,
  enPassantTarget: Square | null,
): string {
  const ep = enPassantTarget ? squareToAlgebraic(enPassantTarget) : '-';
  return `${boardToPlacement(board)} ${turn} ${castlingToString(castling)} ${ep}`;
}

export function parseFen(fen: string): ChessState {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) {
    throw new Error(`Invalid FEN string: "${fen}"`);
  }

  const [placement, turnStr, castleStr, epStr, halfStr = '0', fullStr = '1'] = parts;
  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    throw new Error(`Invalid FEN placement: "${placement}"`);
  }

  const board: Board = [];
  for (let r = 0; r < 8; r += 1) {
    const row: (Piece | null)[] = [];
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        const count = Number(ch);
        for (let i = 0; i < count; i += 1) {
          row.push(null);
        }
      } else {
        const lower = ch.toLowerCase();
        if (lower !== 'p' && lower !== 'n' && lower !== 'b' && lower !== 'r' && lower !== 'q' && lower !== 'k') {
          throw new Error(`Invalid FEN piece char: "${ch}"`);
        }
        row.push({
          color: ch === ch.toUpperCase() ? 'w' : 'b',
          type: lower,
        });
      }
    }
    if (row.length !== 8) {
      throw new Error(`Invalid FEN rank length at row ${r}: "${ranks[r]}"`);
    }
    board.push(row);
  }

  const turn: Color = turnStr === 'b' ? 'b' : 'w';
  const castling: CastlingRights = {
    wK: castleStr.includes('K'),
    wQ: castleStr.includes('Q'),
    bK: castleStr.includes('k'),
    bQ: castleStr.includes('q'),
  };
  const enPassantTarget = epStr && epStr !== '-' ? algebraicToSquare(epStr) : null;
  const halfmoveClock = Number.isFinite(Number(halfStr)) ? Math.max(0, Number(halfStr)) : 0;
  const fullmoveNumber = Number.isFinite(Number(fullStr)) ? Math.max(1, Number(fullStr)) : 1;

  const key = toPositionKey(board, turn, castling, enPassantTarget);

  return {
    board,
    turn,
    castling,
    enPassantTarget,
    halfmoveClock,
    fullmoveNumber,
    positionCounts: { [key]: 1 },
    moveHistory: [],
    lastMove: null,
  };
}

export function createInitialState(): ChessState {
  return parseFen(INITIAL_FEN);
}

export function findKing(board: Board, color: Color): Square | null {
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (piece && piece.color === color && piece.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(board: Board, row: number, col: number, byColor: Color): boolean {
  // Pawn attacks: a white pawn attacks upward (from row+1), a black pawn attacks downward (from row-1)
  const pawnRow = byColor === 'w' ? row + 1 : row - 1;
  if (isInsideBoard(pawnRow, col - 1)) {
    const p = board[pawnRow][col - 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }
  if (isInsideBoard(pawnRow, col + 1)) {
    const p = board[pawnRow][col + 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }

  // Knight attacks
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const nr = row + dr;
    const nc = col + dc;
    if (isInsideBoard(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (const [dr, dc] of KING_OFFSETS) {
    const nr = row + dr;
    const nc = col + dc;
    if (isInsideBoard(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'k') return true;
    }
  }

  // Orthogonal sliders (rook, queen)
  for (const [dr, dc] of ORTHOGONAL_DIRS) {
    let nr = row + dr;
    let nc = col + dc;
    while (isInsideBoard(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal sliders (bishop, queen)
  for (const [dr, dc] of DIAGONAL_DIRS) {
    let nr = row + dr;
    let nc = col + dc;
    while (isInsideBoard(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isInCheck(board: Board, color: Color): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.row, king.col, otherColor(color));
}

function generatePseudoMovesFrom(state: ChessState, row: number, col: number): ChessMove[] {
  const { board, castling, enPassantTarget } = state;
  const piece = board[row][col];
  if (!piece) return [];

  const moves: ChessMove[] = [];
  const from: Square = { row, col };
  const enemy = otherColor(piece.color);

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    const promoRow = piece.color === 'w' ? 0 : 7;

    const pushIfValid = (toRow: number, toCol: number, captured?: Piece, isEnPassant?: boolean) => {
      if (toRow === promoRow) {
        for (const promo of PROMOTION_PIECES) {
          moves.push({
            from,
            to: { row: toRow, col: toCol },
            piece,
            captured,
            promotion: promo,
            isEnPassant,
          });
        }
      } else {
        moves.push({
          from,
          to: { row: toRow, col: toCol },
          piece,
          captured,
          isEnPassant,
        });
      }
    };

    const oneAhead = row + dir;
    if (isInsideBoard(oneAhead, col) && !board[oneAhead][col]) {
      pushIfValid(oneAhead, col);
      const twoAhead = row + dir * 2;
      if (row === startRow && !board[twoAhead][col]) {
        moves.push({
          from,
          to: { row: twoAhead, col },
          piece,
        });
      }
    }

    for (const dc of [-1, 1]) {
      const tc = col + dc;
      if (!isInsideBoard(oneAhead, tc)) continue;
      const target = board[oneAhead][tc];
      if (target && target.color === enemy) {
        pushIfValid(oneAhead, tc, target);
      } else if (enPassantTarget && enPassantTarget.row === oneAhead && enPassantTarget.col === tc) {
        const epPawn = board[row][tc];
        if (epPawn && epPawn.color === enemy && epPawn.type === 'p') {
          pushIfValid(oneAhead, tc, epPawn, true);
        }
      }
    }

    return moves;
  }

  if (piece.type === 'n') {
    for (const [dr, dc] of KNIGHT_OFFSETS) {
      const nr = row + dr;
      const nc = col + dc;
      if (!isInsideBoard(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target || target.color === enemy) {
        moves.push({
          from,
          to: { row: nr, col: nc },
          piece,
          captured: target ?? undefined,
        });
      }
    }
    return moves;
  }

  if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs =
      piece.type === 'b'
        ? DIAGONAL_DIRS
        : piece.type === 'r'
          ? ORTHOGONAL_DIRS
          : [...ORTHOGONAL_DIRS, ...DIAGONAL_DIRS];

    for (const [dr, dc] of dirs) {
      let nr = row + dr;
      let nc = col + dc;
      while (isInsideBoard(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ from, to: { row: nr, col: nc }, piece });
        } else {
          if (target.color === enemy) {
            moves.push({ from, to: { row: nr, col: nc }, piece, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return moves;
  }

  // King
  for (const [dr, dc] of KING_OFFSETS) {
    const nr = row + dr;
    const nc = col + dc;
    if (!isInsideBoard(nr, nc)) continue;
    const target = board[nr][nc];
    if (!target || target.color === enemy) {
      moves.push({
        from,
        to: { row: nr, col: nc },
        piece,
        captured: target ?? undefined,
      });
    }
  }

  // Castling
  const homeRow = piece.color === 'w' ? 7 : 0;
  if (row === homeRow && col === 4 && !isSquareAttacked(board, homeRow, 4, enemy)) {
    const canK = piece.color === 'w' ? castling.wK : castling.bK;
    const rookK = board[homeRow][7];
    if (
      canK &&
      rookK &&
      rookK.color === piece.color &&
      rookK.type === 'r' &&
      !board[homeRow][5] &&
      !board[homeRow][6] &&
      !isSquareAttacked(board, homeRow, 5, enemy) &&
      !isSquareAttacked(board, homeRow, 6, enemy)
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 6 },
        piece,
        isCastle: 'K',
      });
    }

    const canQ = piece.color === 'w' ? castling.wQ : castling.bQ;
    const rookQ = board[homeRow][0];
    if (
      canQ &&
      rookQ &&
      rookQ.color === piece.color &&
      rookQ.type === 'r' &&
      !board[homeRow][1] &&
      !board[homeRow][2] &&
      !board[homeRow][3] &&
      !isSquareAttacked(board, homeRow, 3, enemy) &&
      !isSquareAttacked(board, homeRow, 2, enemy)
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 2 },
        piece,
        isCastle: 'Q',
      });
    }
  }

  return moves;
}

function applyMoveToBoard(board: Board, move: ChessMove): Board {
  const next = cloneBoard(board);
  const movedPiece: Piece = move.promotion
    ? { color: move.piece.color, type: move.promotion }
    : { ...move.piece };

  next[move.from.row][move.from.col] = null;

  if (move.isEnPassant) {
    next[move.from.row][move.to.col] = null;
  }

  next[move.to.row][move.to.col] = movedPiece;

  if (move.isCastle === 'K') {
    const r = move.from.row;
    next[r][5] = next[r][7];
    next[r][7] = null;
  } else if (move.isCastle === 'Q') {
    const r = move.from.row;
    next[r][3] = next[r][0];
    next[r][0] = null;
  }

  return next;
}

export function getLegalMovesFrom(state: ChessState, row: number, col: number): ChessMove[] {
  const piece = state.board[row]?.[col];
  if (!piece || piece.color !== state.turn) return [];

  const pseudo = generatePseudoMovesFrom(state, row, col);
  const legal: ChessMove[] = [];
  for (const move of pseudo) {
    const nextBoard = applyMoveToBoard(state.board, move);
    if (!isInCheck(nextBoard, state.turn)) {
      legal.push(move);
    }
  }
  return legal;
}

export function getLegalMoves(state: ChessState): ChessMove[] {
  const moves: ChessMove[] = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = state.board[r][c];
      if (piece && piece.color === state.turn) {
        const pieceMoves = getLegalMovesFrom(state, r, c);
        for (const m of pieceMoves) {
          moves.push(m);
        }
      }
    }
  }
  return moves;
}

function buildSan(prevState: ChessState, move: ChessMove, nextState: ChessState): string {
  let san = '';

  if (move.isCastle === 'K') {
    san = 'O-O';
  } else if (move.isCastle === 'Q') {
    san = 'O-O-O';
  } else {
    const dest = squareToAlgebraic(move.to);
    const isCapture = Boolean(move.captured || move.isEnPassant);

    if (move.piece.type === 'p') {
      if (isCapture) {
        san += `${FILES[move.from.col]}x`;
      }
      san += dest;
      if (move.promotion) {
        san += `=${SAN_PIECE_TR[move.promotion]}`;
      }
    } else {
      san += SAN_PIECE_TR[move.piece.type];

      // Disambiguate if another same-color, same-type piece can legally reach the destination
      const others = getLegalMoves(prevState).filter(
        (m) =>
          m.piece.type === move.piece.type &&
          m.to.row === move.to.row &&
          m.to.col === move.to.col &&
          (m.from.row !== move.from.row || m.from.col !== move.from.col),
      );

      if (others.length > 0) {
        const sameFile = others.some((m) => m.from.col === move.from.col);
        const sameRank = others.some((m) => m.from.row === move.from.row);
        if (!sameFile) {
          san += FILES[move.from.col];
        } else if (!sameRank) {
          san += String(8 - move.from.row);
        } else {
          san += squareToAlgebraic(move.from);
        }
      }

      if (isCapture) {
        san += 'x';
      }
      san += dest;
    }
  }

  const nextInCheck = isInCheck(nextState.board, nextState.turn);
  if (nextInCheck) {
    const nextLegal = getLegalMoves(nextState);
    san += nextLegal.length === 0 ? '#' : '+';
  }

  return san;
}

export function applyMove(
  state: ChessState,
  move: ChessMove,
  options?: { computeSan?: boolean },
): ChessState {
  const nextBoard = applyMoveToBoard(state.board, move);
  const nextTurn = otherColor(state.turn);

  const castling: CastlingRights = { ...state.castling };
  // Moving king clears both rights
  if (move.piece.type === 'k') {
    if (move.piece.color === 'w') {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  // Moving or capturing on any rook corner clears that corner's castling right
  const clearCorner = (r: number, c: number) => {
    if (r === 7 && c === 7) castling.wK = false;
    if (r === 7 && c === 0) castling.wQ = false;
    if (r === 0 && c === 7) castling.bK = false;
    if (r === 0 && c === 0) castling.bQ = false;
  };
  clearCorner(move.from.row, move.from.col);
  clearCorner(move.to.row, move.to.col);

  // En passant target only exists right after a 2-square pawn push
  let enPassantTarget: Square | null = null;
  if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
    enPassantTarget = {
      row: (move.from.row + move.to.row) / 2,
      col: move.from.col,
    };
  }

  const isReset = move.piece.type === 'p' || Boolean(move.captured) || Boolean(move.isEnPassant);
  const halfmoveClock = isReset ? 0 : state.halfmoveClock + 1;
  const fullmoveNumber = state.turn === 'b' ? state.fullmoveNumber + 1 : state.fullmoveNumber;

  const nextKey = toPositionKey(nextBoard, nextTurn, castling, enPassantTarget);
  const positionCounts: Record<string, number> = {
    ...state.positionCounts,
    [nextKey]: (state.positionCounts[nextKey] ?? 0) + 1,
  };

  const baseRecordedMove: ChessMove = {
    from: { ...move.from },
    to: { ...move.to },
    piece: { ...move.piece },
    ...(move.captured ? { captured: { ...move.captured } } : {}),
    ...(move.promotion ? { promotion: move.promotion } : {}),
    ...(move.isEnPassant ? { isEnPassant: true } : {}),
    ...(move.isCastle ? { isCastle: move.isCastle } : {}),
  };

  const nextState: ChessState = {
    board: nextBoard,
    turn: nextTurn,
    castling,
    enPassantTarget,
    halfmoveClock,
    fullmoveNumber,
    positionCounts,
    moveHistory: state.moveHistory,
    lastMove: baseRecordedMove,
  };

  if (options?.computeSan !== false) {
    const san = buildSan(state, baseRecordedMove, nextState);
    const recorded: ChessMove = { ...baseRecordedMove, san };
    nextState.lastMove = recorded;
    nextState.moveHistory = [...state.moveHistory, recorded];
  } else {
    nextState.moveHistory = [...state.moveHistory, baseRecordedMove];
  }

  return nextState;
}

export function isInsufficientMaterial(board: Board): boolean {
  const minors: Array<{ color: Color; type: PieceType; squareColor: number }> = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      if (piece.type === 'p' || piece.type === 'r' || piece.type === 'q') {
        return false;
      }
      minors.push({ color: piece.color, type: piece.type, squareColor: (r + c) % 2 });
    }
  }

  if (minors.length <= 1) return true;

  if (
    minors.length === 2 &&
    minors[0].type === 'b' &&
    minors[1].type === 'b' &&
    minors[0].color !== minors[1].color &&
    minors[0].squareColor === minors[1].squareColor
  ) {
    return true;
  }

  return false;
}

export function getGameStatus(state: ChessState): ChessGameStatus {
  const legalMoves = getLegalMoves(state);
  const inCheck = isInCheck(state.board, state.turn);

  if (legalMoves.length === 0) {
    return inCheck ? 'checkmate' : 'stalemate';
  }
  if (state.halfmoveClock >= 100) {
    return 'draw-50';
  }

  const key = toPositionKey(state.board, state.turn, state.castling, state.enPassantTarget);
  if ((state.positionCounts[key] ?? 0) >= 3) {
    return 'draw-repetition';
  }

  if (isInsufficientMaterial(state.board)) {
    return 'draw-insufficient';
  }

  return inCheck ? 'check' : 'playing';
}

export function isGameOverStatus(status: ChessGameStatus): boolean {
  return status !== 'playing' && status !== 'check';
}

export function getCapturedAndMaterial(state: ChessState): {
  capturedByWhite: Array<Exclude<PieceType, 'k'>>;
  capturedByBlack: Array<Exclude<PieceType, 'k'>>;
  whiteAdvantage: number;
} {
  const whiteCounts: Record<Exclude<PieceType, 'k'>, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const blackCounts: Record<Exclude<PieceType, 'k'>, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = state.board[r][c];
      if (!piece || piece.type === 'k') continue;
      const val = PIECE_VALUES[piece.type];
      if (piece.color === 'w') {
        whiteCounts[piece.type] += 1;
        whiteMaterial += val;
      } else {
        blackCounts[piece.type] += 1;
        blackMaterial += val;
      }
    }
  }

  const capturedByWhite: Array<Exclude<PieceType, 'k'>> = [];
  const capturedByBlack: Array<Exclude<PieceType, 'k'>> = [];

  for (const type of CAPTURE_SORT_ORDER) {
    const missingBlack = Math.max(0, STARTING_COUNTS[type] - blackCounts[type]);
    for (let i = 0; i < missingBlack; i += 1) {
      capturedByWhite.push(type);
    }
    const missingWhite = Math.max(0, STARTING_COUNTS[type] - whiteCounts[type]);
    for (let i = 0; i < missingWhite; i += 1) {
      capturedByBlack.push(type);
    }
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteMaterial - blackMaterial,
  };
}
