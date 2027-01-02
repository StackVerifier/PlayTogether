import type { Language } from '../game/types';
import type { RoomVisibility } from '../shared/roomContracts';

export type DrawCategory = 'mixed' | 'animals' | 'objects' | 'food' | 'nature' | 'actions';
export type DrawWordCategory = Exclude<DrawCategory, 'mixed'>;
export type DrawDifficulty = 'easy' | 'medium' | 'hard';
export type DrawPhase = 'lobby' | 'picking' | 'drawing' | 'round-end' | 'game-end';
export type DrawTool = 'pen' | 'eraser' | 'fill';

export interface DrawStrokeOp {
  kind: 'stroke';
  id: string;
  tool: 'pen' | 'eraser';
  color: string;
  widthNorm: number;
  points: number[];
}

export interface DrawFillOp {
  kind: 'fill';
  id: string;
  color: string;
  x: number;
  y: number;
}

export type DrawControlOp = { kind: 'undo' } | { kind: 'redo' } | { kind: 'clear' };

export type DrawOp = DrawStrokeOp | DrawFillOp | DrawControlOp;

export interface DrawWordOption {
  word: string;
  difficulty: DrawDifficulty;
  category: DrawWordCategory;
}

export interface DrawPlayer {
  uid: string;
  displayName: string;
  avatar: string;
  color: string;
  score: number;
  roundScore: number;
  hasGuessed: boolean;
  guessedAt?: number;
  joinedAt: number;
}

export interface DrawFeedItem {
  id: string;
  kind: 'guess' | 'correct' | 'system' | 'guessed-chat';
  senderUid?: string;
  senderName?: string;
  text: string;
  createdAt: number;
}

export interface DrawReaction {
  id: string;
  senderUid: string;
  senderName: string;
  emoji: string;
  createdAt: number;
}

export interface DrawRoomSettings {
  language: Language;
  category: DrawCategory;
  maxPlayers: number;
  roundsTotal: number;
  targetScore: number | null;
  drawDurationSec: number;
  customWords: string[];
}

export interface DrawRoomView {
  roomId: string;
  title: string;
  visibility: RoomVisibility;
  hostUid: string;
  phase: DrawPhase;
  settings: DrawRoomSettings;
  effectiveTargetScore: number;
  targetScoreMode: 'auto' | 'custom';
  players: DrawPlayer[];
  roundNumber: number;
  turnIndex: number;
  drawerUid: string | null;
  phaseEndsAt: number | null;
  phaseDurationMs?: number | null;
  serverNow: number;
  wordHint: string | null;
  wordLength: number;
  wordCategory: string | null;
  secretWord: string | null;
  wordChoices: DrawWordOption[] | null;
  lastRoundWord: string | null;
  feed: DrawFeedItem[];
  version: number;
}

export interface DrawPublicRoomSummary {
  roomId: string;
  title: string;
  phase: DrawPhase;
  playerCount: number;
  maxPlayers: number;
  language: Language;
  category: DrawCategory;
  roundsTotal: number;
  effectiveTargetScore: number;
  targetScoreMode: 'auto' | 'custom';
  updatedAt: number;
}

export interface DrawCreateRoomRequest {
  title?: string;
  visibility: RoomVisibility;
  language?: Language;
  category?: DrawCategory;
  maxPlayers?: number;
  roundsTotal?: number;
  targetScore?: number | null;
  drawDurationSec?: number;
  customWords?: string[] | string;
  displayName?: string;
  avatar?: string;
  color?: string;
}

export interface DrawCreateRoomResponse {
  room: DrawRoomView;
  inviteToken: string | null;
}

export interface DrawJoinRoomResponse {
  room: DrawRoomView;
  inviteToken: string | null;
}

export interface DrawSnapshotResponse {
  room: DrawRoomView;
  drawOps: DrawOp[];
  inviteToken: string | null;
}

export interface DrawGuessResponse {
  result: 'exact' | 'close' | 'miss' | 'chat';
  room: DrawRoomView;
}

export const DRAW_CANVAS_WIDTH = 960;
export const DRAW_CANVAS_HEIGHT = 720;

export const DRAW_PALETTE: string[] = [
  '#232730', // Mürekkep siyahı
  '#64748B', // Arduvaz gri
  '#FFFFFF', // Beyaz
  '#D64550', // Mercan kırmızı
  '#EF7B6A', // Pastel mercan
  '#F2994A', // Turuncu
  '#F2C94C', // Amber sarı
  '#2C9A6E', // Zümrüt yeşili
  '#7CC0A3', // Adaçayı
  '#2E8F9B', // Turkuaz
  '#4B9CD3', // Gökyüzü mavisi
  '#4E47A8', // Çivit mor
  '#9B8FD9', // Lavanta
  '#C85A9E', // Ahududu pembe
  '#8C5A3C', // Sıcak kahve
  '#F4C6A8', // Şeftali ten
];

export const DRAW_BRUSH_SIZES = [0.005, 0.011, 0.022, 0.042] as const;

export const DRAW_REACTIONS = ['👏', '😂', '🔥', '😮'] as const;

export const DRAW_CATEGORY_LABELS: Record<DrawCategory, string> = {
  mixed: 'Karma',
  animals: 'Hayvanlar',
  objects: 'Nesneler',
  food: 'Yiyecekler',
  nature: 'Doğa',
  actions: 'Eylemler',
};

export const DRAW_DIFFICULTY_LABELS: Record<DrawDifficulty, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor',
};
