/**
 * Player settings: persisted separately from save games so preferences survive
 * across profiles. Also holds the rebindable action/key map.
 */
import { clamp } from './Utils';

export type CameraMode = 'third' | 'first';
export type QualityLevel = 'low' | 'medium' | 'high';

export type ActionName =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'interact'
  | 'vehicle'
  | 'camera'
  | 'pause'
  | 'map'
  | 'phone'
  | 'handbrake'
  | 'horn'
  | 'flashlight';

export interface GraphicsSettings {
  quality: QualityLevel;
  shadows: boolean;
  /** Renderer resolution scale applied on top of devicePixelRatio. */
  renderScale: number;
  fov: number;
  motionBlur: boolean;
  showFps: boolean;
}

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
}

export interface GameplaySettings {
  mouseSensitivity: number;
  invertY: boolean;
  defaultCamera: CameraMode;
  /** Game-minutes per real second. 1 = 1 in-game minute per real second. */
  daySpeed: number;
  controllerEnabled: boolean;
  cameraShake: boolean;
}

export interface SettingsData {
  version: number;
  graphics: GraphicsSettings;
  audio: AudioSettings;
  gameplay: GameplaySettings;
  keybinds: Record<ActionName, string>;
}

export const DEFAULT_KEYBINDS: Record<ActionName, string> = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  crouch: 'KeyC',
  interact: 'KeyE',
  vehicle: 'KeyF',
  camera: 'KeyV',
  pause: 'Escape',
  map: 'KeyM',
  phone: 'KeyP',
  handbrake: 'Space',
  horn: 'KeyH',
  flashlight: 'KeyL',
};

export const ACTION_LABELS: Record<ActionName, string> = {
  forward: 'Move forward',
  back: 'Move backward',
  left: 'Strafe left',
  right: 'Strafe right',
  sprint: 'Sprint / throttle',
  jump: 'Jump',
  crouch: 'Crouch',
  interact: 'Interact',
  vehicle: 'Enter / exit vehicle',
  camera: 'Switch camera',
  pause: 'Pause menu',
  map: 'World map',
  phone: 'Phone / contacts',
  handbrake: 'Handbrake (vehicle)',
  horn: 'Horn (vehicle)',
  flashlight: 'Flashlight',
};

export const KEY_DISPLAY: Record<string, string> = {
  ShiftLeft: 'Shift',
  ShiftRight: 'R Shift',
  Space: 'Space',
  Escape: 'Esc',
  ControlLeft: 'Ctrl',
  AltLeft: 'Alt',
  Tab: 'Tab',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

export const keyLabel = (code: string): string => {
  if (KEY_DISPLAY[code]) return KEY_DISPLAY[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
};

const STORAGE_KEY = 'eclipse.settings.v1';

export const defaultSettings = (): SettingsData => ({
  version: 1,
  graphics: {
    quality: 'medium',
    shadows: true,
    renderScale: 1,
    fov: 64,
    motionBlur: true,
    showFps: false,
  },
  audio: { master: 0.8, music: 0.55, sfx: 0.8, ambience: 0.7 },
  gameplay: {
    mouseSensitivity: 1,
    invertY: false,
    defaultCamera: 'third',
    daySpeed: 1,
    controllerEnabled: true,
    cameraShake: true,
  },
  keybinds: { ...DEFAULT_KEYBINDS },
});

export class Settings {
  data: SettingsData = defaultSettings();

  load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SettingsData>;
      this.data = mergeSettings(defaultSettings(), parsed);
    } catch {
      this.data = defaultSettings();
    }
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage full / private mode — settings simply won't persist */
    }
  }

  get(key: ActionName): string {
    return this.data.keybinds[key] ?? DEFAULT_KEYBINDS[key];
  }

  setKey(action: ActionName, code: string): void {
    // Prevent duplicate bindings stealing a key from another action.
    for (const [other, bound] of Object.entries(this.data.keybinds)) {
      if (bound === code && other !== action) {
        this.data.keybinds[other as ActionName] = '';
      }
    }
    this.data.keybinds[action] = code;
    this.save();
  }

  resetKeybinds(): void {
    this.data.keybinds = { ...DEFAULT_KEYBINDS };
    this.save();
  }

  reset(): void {
    this.data = defaultSettings();
    this.save();
  }
}

/** Defensive merge — unknown/missing keys fall back to defaults, bad values clamped. */
export function mergeSettings(base: SettingsData, incoming: Partial<SettingsData>): SettingsData {
  const out: SettingsData = {
    version: 1,
    graphics: { ...base.graphics, ...(incoming.graphics ?? {}) },
    audio: { ...base.audio, ...(incoming.audio ?? {}) },
    gameplay: { ...base.gameplay, ...(incoming.gameplay ?? {}) },
    keybinds: { ...base.keybinds, ...(incoming.keybinds ?? {}) },
  };
  out.graphics.renderScale = clamp(Number(out.graphics.renderScale) || 1, 0.5, 1.5);
  out.graphics.fov = clamp(Number(out.graphics.fov) || 64, 55, 100);
  out.audio.master = clamp(Number(out.audio.master) || 0, 0, 1);
  out.audio.music = clamp(Number(out.audio.music) || 0, 0, 1);
  out.audio.sfx = clamp(Number(out.audio.sfx) || 0, 0, 1);
  out.audio.ambience = clamp(Number(out.audio.ambience) || 0, 0, 1);
  out.gameplay.mouseSensitivity = clamp(Number(out.gameplay.mouseSensitivity) || 1, 0.2, 3);
  out.gameplay.daySpeed = clamp(Number(out.gameplay.daySpeed) || 1, 0.25, 8);
  if (out.gameplay.defaultCamera !== 'first' && out.gameplay.defaultCamera !== 'third') {
    out.gameplay.defaultCamera = 'third';
  }
  if (!['low', 'medium', 'high'].includes(out.graphics.quality)) out.graphics.quality = 'medium';
  return out;
}
