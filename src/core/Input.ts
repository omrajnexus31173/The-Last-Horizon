/**
 * Input abstraction: keyboard + mouse (pointer lock) + gamepad.
 * Gameplay code queries semantic actions, never raw key codes, so rebinding
 * and controller support stay centralized.
 */
import { type ActionName, type Settings, keyLabel } from './Settings';

export interface InputAxisState {
  moveX: number;
  moveZ: number;
  lookX: number;
  lookY: number;
}

interface GamepadBind {
  button: number;
  action: ActionName;
}

const GAMEPAD_BUTTONS: GamepadBind[] = [
  { button: 0, action: 'jump' },
  { button: 1, action: 'interact' },
  { button: 2, action: 'camera' },
  { button: 3, action: 'vehicle' },
  { button: 9, action: 'pause' },
  { button: 8, action: 'map' },
  { button: 4, action: 'sprint' },
  { button: 6, action: 'crouch' },
];

export class Input {
  readonly keysDown = new Set<string>();
  readonly pressedThisFrame = new Set<string>();
  readonly releasedThisFrame = new Set<string>();
  mouseDelta = { x: 0, y: 0 };
  wheelDelta = 0;
  pointerLocked = false;
  usingGamepad = false;
  /** True while a mouse button is held on the canvas (pointer-lock fallback). */
  dragging = false;
  /**
   * Browsers can emit a single huge `mousemove` on the frame pointer lock
   * engages. Ignoring input briefly keeps the view from snapping to the sky
   * the instant the player clicks "New Game".
   */
  private lookGraceUntil = 0;
  /** Window in which the browser's pointer-capture re-centring spike is ignored. */
  private lockSpikeUntil = 0;
  /** Absolute time (ms) until which all look input is dropped. */
  private lookSuspendedUntil = 0;

  /** Set while a text field or rebinding UI owns the keyboard. */
  textCapture = false;

  constructor(
    private settings: Settings,
    private readonly target: HTMLElement,
  ) {}

  get isTouch(): boolean {
    return window.matchMedia('(pointer: coarse)').matches;
  }

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    this.target.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.target.addEventListener('contextmenu', (e) => e.preventDefault());
    this.target.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.textCapture) return;
    // Avoid page scroll / browser find on Space and slashes while playing.
    if (['Space', 'Tab', 'Slash'].includes(e.code)) e.preventDefault();
    if (!this.keysDown.has(e.code)) this.pressedThisFrame.add(e.code);
    this.keysDown.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
    this.releasedThisFrame.add(e.code);
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.dragging = false;
    this.mouseDelta = { x: 0, y: 0 };
  };

  private onPointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.target;
    if (this.pointerLocked && !wasLocked) {
      // Discard the position delta the browser reports when the cursor is
      // captured; otherwise the camera jumps by the distance from wherever
      // the pointer happened to be to the centre of the canvas.
      this.lookGraceUntil = performance.now() + 180;
      // Chromium reports the cursor's move to the canvas centre as a single
      // large delta up to a second after capture; keep ignoring spikes that
      // size so a click never swings the camera at the sky.
      this.lockSpikeUntil = performance.now() + 1500;
      this.mouseDelta.x = 0;
      this.mouseDelta.y = 0;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    // Pointer lock is the primary path; drag-look keeps the game usable when
    // an embedding iframe refuses pointer lock.
    if (!this.pointerLocked && !this.dragging) return;
    if (performance.now() < this.lookSuspendedUntil) return;
    if (this.pointerLocked && performance.now() < this.lookGraceUntil) return;
    if (this.pointerLocked && performance.now() < this.lockSpikeUntil && (Math.abs(e.movementX) > 120 || Math.abs(e.movementY) > 120)) return;
    // Clamp per-event deltas: some drivers report thousands of pixels for a
    // single move, which would whip the camera around.
    this.mouseDelta.x += Math.max(-220, Math.min(220, e.movementX));
    this.mouseDelta.y += Math.max(-220, Math.min(220, e.movementY));
  };

  /** Look input is available either through pointer lock or a held drag. */
  get pointerLook(): boolean {
    return this.pointerLocked || this.dragging;
  }

  private onMouseDown = (e: MouseEvent): void => {
    this.dragging = true;
    if (e.button === 2) this.pressedThisFrame.add('Mouse2');
    if (e.button === 0) this.pressedThisFrame.add('Mouse0');
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.dragging = false;
    if (e.button === 2) this.releasedThisFrame.add('Mouse2');
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.pointerLocked) e.preventDefault();
    this.wheelDelta += e.deltaY;
  };

  /**
   * Drop mouse-look for a moment (used when play starts) so the cursor
   * recentre that follows pointer capture cannot spin the camera.
   */
  suspendLook(seconds: number): void {
    this.lookSuspendedUntil = performance.now() + seconds * 1000;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
  }

  requestPointerLock(): void {
    if (this.pointerLocked) return;
    try {
      const p = this.target.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* Pointer lock may be rejected if not triggered by a gesture. */
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(action: ActionName): boolean {
    const code = this.settings.get(action);
    if (code && this.keysDown.has(code)) return true;
    if (this.settings.data.gameplay.controllerEnabled) {
      for (const bind of GAMEPAD_BUTTONS) {
        if (bind.action === action && this.gamepadButton(bind.button)) return true;
      }
    }
    return false;
  }

  wasPressed(action: ActionName): boolean {
    return this.wasPressedCode(this.settings.get(action));
  }

  wasPressedCode(code: string): boolean {
    return !!code && this.pressedThisFrame.has(code);
  }

  wasPressedAny(...codes: string[]): boolean {
    return codes.some((c) => this.pressedThisFrame.has(c));
  }

  label(action: ActionName): string {
    return keyLabel(this.settings.get(action));
  }

  private gamepad(): Gamepad | null {
    if (!this.settings.data.gameplay.controllerEnabled || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (pad && pad.connected) return pad;
    }
    return null;
  }

  private gamepadButton(index: number): boolean {
    const pad = this.gamepad();
    const b = pad?.buttons[index];
    return !!b && (b.pressed || b.value > 0.5);
  }

  /** Normalized analogue movement, combining keyboard and gamepad. */
  movement(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.isDown('forward')) z += 1;
    if (this.isDown('back')) z -= 1;
    if (this.isDown('right')) x += 1;
    if (this.isDown('left')) x -= 1;
    const pad = this.gamepad();
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.16 || Math.abs(ay) > 0.16) {
        x += ax;
        z -= ay;
        this.usingGamepad = true;
      }
    }
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  /** Look input in "pixels" so mouse and stick share sensitivity maths. */
  look(): { x: number; y: number } {
    let x = this.mouseDelta.x;
    let y = this.mouseDelta.y;
    const pad = this.gamepad();
    if (pad) {
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.abs(rx) > 0.14 || Math.abs(ry) > 0.14) {
        x += rx * 14;
        y += ry * 14;
      }
    }
    return { x, y };
  }

  /** Called at the end of each frame. */
  endFrame(): void {
    this.pressedThisFrame.clear();
    this.releasedThisFrame.clear();
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    this.wheelDelta = 0;
  }

  clearHeldKeys(): void {
    this.keysDown.clear();
  }
}
