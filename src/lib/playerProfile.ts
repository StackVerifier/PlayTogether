import {
  AVATAR_PRESETS,
  MAX_PLAYER_NAME_LENGTH,
  MIN_PLAYER_NAME_LENGTH,
  VALID_AVATAR_COLORS,
  VALID_AVATAR_ICONS,
  type AvatarPreset,
} from '../shared/roomContracts';

const PROFILE_STORAGE_KEY = 'playtogether_player_profile';

export interface PlayerProfile {
  displayName: string;
  avatar: string;
  color: string;
  configured: boolean;
}

let memoryProfile: PlayerProfile | null = null;

function readRaw(storage: Storage | undefined): string | null {
  try {
    return storage ? storage.getItem(PROFILE_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function writeRaw(storage: Storage | undefined, value: string): void {
  try {
    storage?.setItem(PROFILE_STORAGE_KEY, value);
  } catch {
    // ignore quota / private-mode storage errors
  }
}

function getLocal(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function getSession(): Storage | undefined {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined;
}

export function normalizePlayerName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYER_NAME_LENGTH).trim();
}

export function isValidPlayerName(name: string): boolean {
  const clean = normalizePlayerName(name);
  if (clean.length < MIN_PLAYER_NAME_LENGTH || clean.length > MAX_PLAYER_NAME_LENGTH) {
    return false;
  }
  return clean.toLocaleLowerCase('tr-TR') !== 'oyuncu';
}

export function pickInitialAvatarPreset(): AvatarPreset {
  const idx = Math.floor(Math.random() * AVATAR_PRESETS.length);
  return AVATAR_PRESETS[idx] ?? AVATAR_PRESETS[0];
}

function parseProfile(raw: string | null): PlayerProfile | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    if (typeof parsed.displayName !== 'string') return null;
    const preset = AVATAR_PRESETS[0];
    const avatar =
      typeof parsed.avatar === 'string' && VALID_AVATAR_ICONS.has(parsed.avatar)
        ? parsed.avatar
        : preset.icon;
    const color =
      typeof parsed.color === 'string' && VALID_AVATAR_COLORS.has(parsed.color)
        ? parsed.color
        : preset.color;
    const displayName = normalizePlayerName(parsed.displayName);
    const configured = Boolean(parsed.configured) && isValidPlayerName(displayName);
    return {
      displayName: configured ? displayName : '',
      avatar,
      color,
      configured,
    };
  } catch {
    return null;
  }
}

export function loadPlayerProfile(): PlayerProfile {
  if (memoryProfile) return memoryProfile;

  const fromLocal = parseProfile(readRaw(getLocal()));
  if (fromLocal) {
    memoryProfile = fromLocal;
    writeRaw(getSession(), JSON.stringify(fromLocal));
    return fromLocal;
  }

  const fromSession = parseProfile(readRaw(getSession()));
  if (fromSession) {
    memoryProfile = fromSession;
    writeRaw(getLocal(), JSON.stringify(fromSession));
    return fromSession;
  }

  // Migrate legacy sessionStorage nickname if it was a valid custom name
  let legacyName = '';
  try {
    const rawLegacy = getSession()?.getItem('playtogether_nickname') ?? '';
    const cleaned = normalizePlayerName(rawLegacy);
    if (isValidPlayerName(cleaned)) {
      legacyName = cleaned;
    }
  } catch {
    // ignore storage errors
  }

  const preset = pickInitialAvatarPreset();
  const initial: PlayerProfile = {
    displayName: legacyName,
    avatar: preset.icon,
    color: preset.color,
    configured: Boolean(legacyName),
  };
  memoryProfile = initial;
  const serialized = JSON.stringify(initial);
  writeRaw(getLocal(), serialized);
  writeRaw(getSession(), serialized);
  return initial;
}

export function savePlayerProfile(input: {
  displayName: string;
  avatar: string;
  color: string;
}): PlayerProfile {
  const cleanName = normalizePlayerName(input.displayName);
  const matchedPreset = AVATAR_PRESETS.find((p) => p.icon === input.avatar) ?? AVATAR_PRESETS[0];
  const avatar = VALID_AVATAR_ICONS.has(input.avatar) ? input.avatar : matchedPreset.icon;
  const color = VALID_AVATAR_COLORS.has(input.color) ? input.color : matchedPreset.color;
  const configured = isValidPlayerName(cleanName);

  const next: PlayerProfile = {
    displayName: cleanName,
    avatar,
    color,
    configured,
  };
  memoryProfile = next;
  const serialized = JSON.stringify(next);
  writeRaw(getLocal(), serialized);
  writeRaw(getSession(), serialized);
  try {
    if (configured) {
      getSession()?.setItem('playtogether_nickname', cleanName);
    } else {
      getSession()?.removeItem('playtogether_nickname');
    }
  } catch {
    // ignore storage errors
  }
  return next;
}
