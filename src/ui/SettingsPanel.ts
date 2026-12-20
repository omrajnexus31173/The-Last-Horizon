/** Shared settings UI used by the main menu and the pause screen. */
import { ACTION_LABELS, keyLabel, type ActionName } from '../core/Settings';
import type { GameUIHost } from './types';
import { escapeHtml } from './DialogueUI';

const actionOrder: ActionName[] = [
  'forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch',
  'interact', 'vehicle', 'camera', 'handbrake', 'map', 'phone', 'pause', 'flashlight',
];

export function renderSettings(container: HTMLElement, host: GameUIHost, opts: { onDone?: () => void } = {}): void {
  const s = host.settings.data;
  const audio = host.audio;
  container.innerHTML = `
    <div class="settings-grid">
      <div>
        <div class="section-title">Video</div>
        <div class="setting">
          <div class="setting-label"><span>Quality preset</span><b id="set-quality-label">${s.graphics.quality.toUpperCase()}</b></div>
          <select id="set-quality">
            <option value="low"${s.graphics.quality === 'low' ? ' selected' : ''}>Low — integrated GPUs / small laptops</option>
            <option value="medium"${s.graphics.quality === 'medium' ? ' selected' : ''}>Medium — recommended</option>
            <option value="high"${s.graphics.quality === 'high' ? ' selected' : ''}>High — discrete GPU</option>
          </select>
        </div>
        <div class="setting">
          <div class="setting-label"><span>Field of view</span><b id="set-fov-label">${s.graphics.fov}°</b></div>
          <input type="range" id="set-fov" min="55" max="100" step="1" value="${s.graphics.fov}" />
        </div>
        <div class="setting">
          <div class="setting-label"><span>Render scale</span><b id="set-scale-label">${Math.round(s.graphics.renderScale * 100)}%</b></div>
          <input type="range" id="set-scale" min="50" max="150" step="5" value="${Math.round(s.graphics.renderScale * 100)}" />
        </div>
        <label class="toggle"><input type="checkbox" id="set-shadows" ${s.graphics.shadows ? 'checked' : ''} /> Shadows</label>
        <label class="toggle"><input type="checkbox" id="set-fps" ${s.graphics.showFps ? 'checked' : ''} /> Show frame rate</label>
        <label class="toggle"><input type="checkbox" id="set-shake" ${s.gameplay.cameraShake ? 'checked' : ''} /> Camera shake</label>

        <div class="section-title">Gameplay</div>
        <div class="setting">
          <div class="setting-label"><span>Mouse sensitivity</span><b id="set-sens-label">${s.gameplay.mouseSensitivity.toFixed(2)}×</b></div>
          <input type="range" id="set-sens" min="20" max="300" step="5" value="${Math.round(s.gameplay.mouseSensitivity * 100)}" />
        </div>
        <div class="setting">
          <div class="setting-label"><span>Time of day speed</span><b id="set-day-label">${s.gameplay.daySpeed.toFixed(2)}×</b></div>
          <input type="range" id="set-day" min="25" max="400" step="25" value="${Math.round(s.gameplay.daySpeed * 100)}" />
        </div>
        <label class="toggle"><input type="checkbox" id="set-invert" ${s.gameplay.invertY ? 'checked' : ''} /> Invert look Y</label>
        <label class="toggle"><input type="checkbox" id="set-controller" ${s.gameplay.controllerEnabled ? 'checked' : ''} /> Gamepad input</label>
        <div class="setting">
          <div class="setting-label"><span>Default camera</span><b>${s.gameplay.defaultCamera === 'first' ? 'FIRST' : 'THIRD'}</b></div>
          <select id="set-camera">
            <option value="third"${s.gameplay.defaultCamera === 'third' ? ' selected' : ''}>Third person</option>
            <option value="first"${s.gameplay.defaultCamera === 'first' ? ' selected' : ''}>First person</option>
          </select>
        </div>
      </div>

      <div>
        <div class="section-title">Audio</div>
        ${slider('set-master', 'Master volume', s.audio.master)}
        ${slider('set-music', 'Music', s.audio.music)}
        ${slider('set-sfx', 'Effects', s.audio.sfx)}
        ${slider('set-amb', 'Ambience', s.audio.ambience)}
        <div class="empty-note" style="margin-top:10px">
          All audio is synthesized at runtime with the Web Audio API (original score and sound design). Audio starts
          after your first interaction with the page.
        </div>

        <div class="section-title">Controls</div>
        <div id="keybind-list"></div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn ghost" id="set-reset-keys">Reset bindings</button>
          <button class="btn ghost" id="set-reset-all">Reset all settings</button>
        </div>
      </div>
    </div>
  `;

  const commit = (): void => {
    host.settings.save();
    host.applySettings();
  };

  container.querySelector<HTMLSelectElement>('#set-quality')!.addEventListener('change', (e) => {
    s.graphics.quality = (e.target as HTMLSelectElement).value as 'low' | 'medium' | 'high';
    const label = container.querySelector('#set-quality-label');
    if (label) label.textContent = s.graphics.quality.toUpperCase();
    commit();
    host.notify('Quality changed — rebuilding environment detail on next load', 'info');
  });
  container.querySelector<HTMLInputElement>('#set-fov')!.addEventListener('input', (e) => {
    s.graphics.fov = Number((e.target as HTMLInputElement).value);
    const label = container.querySelector('#set-fov-label');
    if (label) label.textContent = `${s.graphics.fov}°`;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-scale')!.addEventListener('input', (e) => {
    s.graphics.renderScale = Number((e.target as HTMLInputElement).value) / 100;
    const label = container.querySelector('#set-scale-label');
    if (label) label.textContent = `${Math.round(s.graphics.renderScale * 100)}%`;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-shadows')!.addEventListener('change', (e) => {
    s.graphics.shadows = (e.target as HTMLInputElement).checked;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-fps')!.addEventListener('change', (e) => {
    s.graphics.showFps = (e.target as HTMLInputElement).checked;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-shake')!.addEventListener('change', (e) => {
    s.gameplay.cameraShake = (e.target as HTMLInputElement).checked;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-sens')!.addEventListener('input', (e) => {
    s.gameplay.mouseSensitivity = Number((e.target as HTMLInputElement).value) / 100;
    const label = container.querySelector('#set-sens-label');
    if (label) label.textContent = `${s.gameplay.mouseSensitivity.toFixed(2)}×`;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-day')!.addEventListener('input', (e) => {
    s.gameplay.daySpeed = Number((e.target as HTMLInputElement).value) / 100;
    const label = container.querySelector('#set-day-label');
    if (label) label.textContent = `${s.gameplay.daySpeed.toFixed(2)}×`;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-invert')!.addEventListener('change', (e) => {
    s.gameplay.invertY = (e.target as HTMLInputElement).checked;
    commit();
  });
  container.querySelector<HTMLInputElement>('#set-controller')!.addEventListener('change', (e) => {
    s.gameplay.controllerEnabled = (e.target as HTMLInputElement).checked;
    commit();
  });
  container.querySelector<HTMLSelectElement>('#set-camera')!.addEventListener('change', (e) => {
    s.gameplay.defaultCamera = (e.target as HTMLSelectElement).value === 'first' ? 'first' : 'third';
    host.setCameraMode(s.gameplay.defaultCamera);
    commit();
  });

  const bindAudio = (id: string, key: 'master' | 'music' | 'sfx' | 'ambience', labelId: string): void => {
    container.querySelector<HTMLInputElement>(`#${id}`)!.addEventListener('input', (e) => {
      s.audio[key] = Number((e.target as HTMLInputElement).value) / 100;
      const label = container.querySelector(`#${labelId}`);
      if (label) label.textContent = `${Math.round(s.audio[key] * 100)}%`;
      audio.setVolumes({ ...s.audio });
      host.settings.save();
    });
  };
  bindAudio('set-master', 'master', 'set-master-label');
  bindAudio('set-music', 'music', 'set-music-label');
  bindAudio('set-sfx', 'sfx', 'set-sfx-label');
  bindAudio('set-amb', 'ambience', 'set-amb-label');

  const keyList = container.querySelector('#keybind-list')!;
  const renderKeys = (): void => {
    keyList.innerHTML = actionOrder
      .map(
        (action) =>
          `<div class="keybind-row"><span>${escapeHtml(ACTION_LABELS[action])}</span><button class="keybind-btn" data-action="${action}">${escapeHtml(keyLabel(host.settings.get(action)) || '—')}</button></div>`,
      )
      .join('');
    keyList.querySelectorAll<HTMLButtonElement>('.keybind-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action as ActionName;
        btn.classList.add('listening');
        btn.textContent = 'PRESS KEY';
        const handler = (ev: KeyboardEvent): void => {
          ev.preventDefault();
          ev.stopPropagation();
          window.removeEventListener('keydown', handler, true);
          if (ev.code === 'Escape') {
            renderKeys();
            return;
          }
          host.settings.setKey(action, ev.code);
          host.applySettings();
          renderKeys();
        };
        window.addEventListener('keydown', handler, true);
      });
    });
  };
  renderKeys();

  container.querySelector('#set-reset-keys')!.addEventListener('click', () => {
    host.settings.resetKeybinds();
    renderKeys();
    host.applySettings();
    host.notify('Key bindings reset to defaults', 'info');
  });
  container.querySelector('#set-reset-all')!.addEventListener('click', () => {
    host.settings.reset();
    host.applySettings();
    renderSettings(container, host, opts);
    host.notify('All settings reset', 'info');
  });

  if (host.settings.data.graphics.quality !== s.graphics.quality) {
    host.notify('Quality changes apply after returning to the menu', 'info');
  }
  void opts;
}

function slider(id: string, label: string, value: number): string {
  return `
    <div class="setting">
      <div class="setting-label"><span>${label}</span><b id="${id}-label">${Math.round(value * 100)}%</b></div>
      <input type="range" id="${id}" min="0" max="100" step="1" value="${Math.round(value * 100)}" />
    </div>
  `;
}
