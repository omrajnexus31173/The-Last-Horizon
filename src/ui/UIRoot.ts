/**
 * Interface orchestrator: main menu, pause menu, settings, extras, map,
 * dialogue, mission decisions and notifications.
 *
 * Every button in this file is wired to a real action on the simulation. No
 * decorative or placeholder controls are presented as functional.
 */
import type { GameUIHost } from './types';
import type { CityLayout } from '../world/CityLayout';
import { StaticMap, MapView } from './MapView';
import { HUD } from './HUD';
import { DialogueUI, escapeHtml } from './DialogueUI';
import { renderSettings } from './SettingsPanel';
import { CHARACTERS, CHARACTERS_BY_ID, OFFSTAGE_CHARACTERS } from '../data/characters';
import { FACTIONS, FACTION_ORDER, factionRank } from '../systems/Factions';
import { PROPERTIES, ITEMS } from '../data/economy';
import { VEHICLE_SPECS } from '../data/vehicles';
import { CAMPAIGN_CHAPTERS, ENDINGS } from '../data/missions';
import { formatMoney } from '../core/Utils';
import type { Outfit } from '../entities/PlayerModel';
import { OUTFIT_PRESETS } from '../entities/PlayerModel';

type ScreenName = 'menu' | 'game' | 'pause' | 'settings' | 'extras' | 'multiplayer' | 'none';
type PauseTab =
  | 'map' | 'missions' | 'inventory' | 'character' | 'contacts'
  | 'properties' | 'vehicles' | 'memory' | 'settings' | 'save';

export class UIRoot {
  readonly hud: HUD;
  readonly mapView: MapView;
  readonly dialogue: DialogueUI;
  readonly staticMap: StaticMap;
  private screen: ScreenName = 'none';
  private pauseTab: PauseTab = 'map';
  private settingsReturn: ScreenName = 'menu';
  private extrasTab = 'codex';
  private toastTimer = 0;
  private loadingDone = false;

  constructor(
    private readonly host: GameUIHost,
    private readonly layout: CityLayout,
  ) {
    this.staticMap = new StaticMap(layout);
    this.hud = new HUD(host, this.staticMap);
    this.mapView = new MapView(host, layout, this.staticMap);
    this.dialogue = new DialogueUI();
    this.bindGlobalEvents();
    this.renderMenuState();
    this.renderExtras();
    this.renderMultiplayer();
  }

  // ============================ Screens ============================
  showMainMenu(): void {
    this.setScreen('menu');
    this.renderMenuState();
    this.mapView.close();
    this.hideChoice();
    this.setInputCapture(false);
  }

  showGame(): void {
    this.setScreen('game');
    this.renderMenuState();
    this.setInputCapture(false);
  }

  showPause(tab: PauseTab = 'map'): void {
    this.setScreen('pause');
    this.renderPause(tab);
    this.setInputCapture(false);
  }

  hidePause(): void {
    if (this.screen === 'pause') this.showGame();
  }

  openMap(): void {
    this.mapView.show();
  }

  closeMap(): void {
    this.mapView.close();
  }

  get isMapOpen(): boolean {
    return this.mapView.isOpen();
  }

  get currentScreen(): ScreenName {
    return this.screen;
  }

  get pauseVisible(): boolean {
    return this.screen === 'pause' && !!document.getElementById('screen-pause');
  }

  openSettings(returnTo: ScreenName): void {
    this.settingsReturn = returnTo;
    const body = document.getElementById('settings-body')!;
    renderSettings(body, this.host);
    this.setScreen('settings');
  }

  closeSettings(): void {
    if (this.settingsReturn === 'menu') this.showMainMenu();
    else this.showPause('settings');
  }

  update(dt: number, fps: number): void {
    if (this.screen === 'game') this.hud.update(dt, fps);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) document.getElementById('toast')!.classList.add('hidden');
    }
  }

  notify(text: string, kind: 'info' | 'success' | 'warn' | 'money' | 'objective' = 'info', duration = 4.6): void {
    if (this.screen === 'game') this.hud.notify(text, kind, duration);
    else this.toast(text, duration * 1000);
  }

  toast(text: string, ms = 3200): void {
    const el = document.getElementById('toast')!;
    el.textContent = text;
    el.classList.remove('hidden');
    this.toastTimer = ms / 1000;
  }

  showChoice(
    kicker: string,
    prompt: string,
    options: { label: string; detail?: string }[],
    callback: (index: number) => void,
  ): void {
    const modal = document.getElementById('choice-modal')!;
    document.getElementById('choice-kicker')!.textContent = kicker;
    document.getElementById('choice-prompt')!.textContent = prompt;
    const container = document.getElementById('choice-options')!;
    container.innerHTML = '';
    options.forEach((opt, index) => {
      const btn = document.createElement('button');
      btn.className = 'choice-option';
      btn.innerHTML = `<div class="choice-label">${escapeHtml(opt.label)}</div>${
        opt.detail ? `<div class="choice-detail">${escapeHtml(opt.detail)}</div>` : ''
      }`;
      btn.addEventListener('click', () => {
        this.hideChoice();
        callback(index);
      });
      container.appendChild(btn);
    });
    modal.classList.remove('hidden');
  }

  hideChoice(): void {
    document.getElementById('choice-modal')!.classList.add('hidden');
  }

  get choiceOpen(): boolean {
    return !document.getElementById('choice-modal')!.classList.contains('hidden');
  }

  // ============================ Internals ============================
  private setScreen(screen: ScreenName): void {
    this.screen = screen;
    const map: Record<Exclude<ScreenName, 'none'>, string> = {
      menu: 'screen-menu',
      game: '',
      pause: 'screen-pause',
      settings: 'screen-settings',
      extras: 'screen-extras',
      multiplayer: 'screen-multiplayer',
    };
    for (const id of Object.values(map)) {
      if (!id) continue;
      document.getElementById(id)!.classList.add('hidden');
    }
    if (screen !== 'game' && screen !== 'none') {
      const target = map[screen];
      if (target) document.getElementById(target)?.classList.remove('hidden');
    }
    document.getElementById('hud')!.classList.toggle('hidden', screen !== 'game');
    document.getElementById('screens')!.style.pointerEvents = screen === 'game' ? 'none' : 'auto';
    if (screen !== 'game') {
      this.hud.showPauseHint(false);
      this.hud.setPrompt(null);
    }
  }

  private setInputCapture(capture: boolean): void {
    document.body.dataset.uiCapture = capture ? 'true' : 'false';
  }

  private bindGlobalEvents(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.audio.uiClick();
        switch (btn.dataset.action) {
          case 'continue':
            if (!this.host.continueGame()) {
              this.toast('No readable save found. Start a New Game.');
            }
            break;
          case 'new-game':
            this.confirmNewGame();
            break;
          case 'multiplayer':
            this.setScreen('multiplayer');
            this.renderMultiplayer();
            break;
          case 'settings':
            this.openSettings('menu');
            break;
          case 'extras':
            this.setScreen('extras');
            this.renderExtras();
            break;
          case 'exit':
            this.confirmExit();
            break;
        }
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.audio.uiClick();
        this.showMainMenu();
      });
    });

    document.getElementById('pause-resume')!.addEventListener('click', () => {
      this.host.audio.uiClick();
      this.host.resume();
    });
    document.getElementById('pause-mainmenu')!.addEventListener('click', () => {
      this.host.audio.uiClick();
      this.host.quitToMenu();
    });
    document.getElementById('settings-close')!.addEventListener('click', () => {
      this.host.audio.uiClick();
      this.closeSettings();
    });

    document.querySelectorAll<HTMLButtonElement>('#pause-nav .pause-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.audio.uiClick();
        this.renderPause(btn.dataset.tab as PauseTab);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('#extras-tabs .tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.audio.uiClick();
        this.extrasTab = btn.dataset.tab ?? 'codex';
        this.renderExtras();
      });
    });

    document.getElementById('error-reload')!.addEventListener('click', () => window.location.reload());
    window.addEventListener('keydown', (event) => {
      if (!this.choiceOpen) return;
      const n = Number(event.key);
      if (Number.isInteger(n) && n >= 1 && n <= 6) {
        const buttons = document.querySelectorAll<HTMLButtonElement>('#choice-options .choice-option');
        if (buttons[n - 1]) {
          event.preventDefault();
          buttons[n - 1].click();
        }
      }
    });
  }

  private confirmNewGame(): void {
    const hasSave = this.host.saveSystem.hasAny();
    if (!hasSave) {
      this.host.newGame();
      return;
    }
    this.showChoice(
      'NEW GAME',
      'A save exists in this browser. Start a new profile? Existing save slots are not overwritten until you save again.',
      [
        { label: 'Start New Game', detail: 'Begin the prologue: Five Years Missing.' },
        { label: 'Continue existing save', detail: 'Load the most recent save instead.' },
      ],
      (index) => {
        if (index === 0) this.host.newGame();
        else this.host.continueGame();
      },
    );
  }

  private confirmExit(): void {
    this.showChoice(
      'EXIT GAME',
      'Exit ECLIPSE? Browser tabs can only be closed by a direct action or by the browser itself.',
      [
        { label: 'Close the game tab', detail: 'Attempts to close this tab. If the browser blocks it, close the tab manually.' },
        { label: 'Stay in the menu' },
      ],
      (index) => {
        if (index === 0) this.host.requestExit();
      },
    );
  }

  private renderMenuState(): void {
    const latest = this.host.saveSystem.latestSlot();
    const summary = this.host.saveSystem.list().find((s) => s.slot === latest);
    const detail = document.getElementById('continue-detail')!;
    if (summary && summary.savedAt > 0) {
      const date = new Date(summary.savedAt).toLocaleString();
      detail.textContent = `Ch ${summary.chapter} · ${formatMoney(summary.money)} · ${date}`;
    } else {
      detail.textContent = 'No save found';
    }
    const status = document.getElementById('menu-status')!;
    status.textContent = this.host.audio.ready ? 'AUDIO ONLINE' : 'CLICK TO ENABLE AUDIO';
    const note = document.getElementById('menu-note')!;
    note.textContent = this.host.settings.data.graphics.quality.toUpperCase() + ' QUALITY · ' + (window.devicePixelRatio > 1 ? 'HI-DPI' : 'STANDARD') + ' DISPLAY';
    void CHARACTERS_BY_ID;
  }

  // ============================ Pause tabs ============================
  private renderPause(tab: PauseTab): void {
    this.pauseTab = tab;
    document.querySelectorAll<HTMLButtonElement>('#pause-nav .pause-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.getElementById('pause-kicker')!.textContent = 'PAUSED · ' + this.host.chapterTitle.split('—')[0].trim();
    document.getElementById('pause-title')!.textContent = 'Pause';
    document.getElementById('pause-stats')!.textContent =
      `${this.host.chapterTitle} · ${formatMoney(this.host.economy.money)} · ${this.host.formatPlaytime()} · DAY ${this.host.day}`;
    const content = document.getElementById('pause-content')!;
    content.scrollTop = 0;
    switch (tab) {
      case 'map':
        this.renderMapTab(content);
        break;
      case 'missions':
        this.renderMissionsTab(content);
        break;
      case 'inventory':
        this.renderInventoryTab(content);
        break;
      case 'character':
        this.renderCharacterTab(content);
        break;
      case 'contacts':
        this.renderContactsTab(content);
        break;
      case 'properties':
        this.renderPropertiesTab(content);
        break;
      case 'vehicles':
        this.renderVehiclesTab(content);
        break;
      case 'memory':
        this.renderMemoryTab(content);
        break;
      case 'settings':
        renderSettings(content, this.host);
        break;
      case 'save':
        this.renderSaveTab(content);
        break;
    }
  }

  private renderMapTab(el: HTMLElement): void {
    el.innerHTML = `
      <div class="section-title">District map</div>
      <div class="notice neutral">
        <div class="notice-title">Harborline — Nova City</div>
        <p>The only playable district in this build. Greenvale, Solara Coast, Frostpeak and Redhaven appear on the
        regional map as out-of-service regions and are not represented as playable space.</p>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Open the world map</div>
          <div class="card-sub">Pan, zoom and pick mission markers or waypoints.</div>
          <button class="btn" id="pause-open-map" style="margin-top:12px">Open map</button>
        </div>
        <div class="card">
          <div class="card-title">Position</div>
          <div class="kv"><span>Coordinates</span><span>${Math.round(this.host.player.position.x)}, ${Math.round(this.host.player.position.z)}</span></div>
          <div class="kv"><span>District heat</span><span>${Math.round(this.host.memory.heat('Harborline'))}</span></div>
          <div class="kv"><span>Time</span><span>DAY ${this.host.day}</span></div>
        </div>
      </div>
      <div class="section-title">Landmarks</div>
      <div class="grid-2">
        ${this.layout.landmarks
          .map(
            (lm) => `<div class="card"><div class="card-title">${escapeHtml(lm.name)}</div><div class="card-sub">${escapeHtml(lm.description)}</div></div>`,
          )
          .join('')}
      </div>
    `;
    el.querySelector<HTMLButtonElement>('#pause-open-map')!.addEventListener('click', () => this.openMap());
  }

  private renderMissionsTab(el: HTMLElement): void {
    const missions = this.host.missions;
    const active = missions.activeDef;
    const rt = missions.activeRuntime;
    let activeHtml = '<div class="empty-note">No mission in progress. Available contracts are listed below and marked on the map.</div>';
    if (active && rt) {
      activeHtml = `
        <div class="card">
          <div class="card-row">
            <div>
              <div class="card-title">${escapeHtml(active.title)}</div>
              <div class="card-sub">${escapeHtml(active.chapterTitle)}</div>
            </div>
            <span class="tag amber">ACTIVE</span>
          </div>
          <div style="margin-top:14px">
            ${active.objectives
              .map((obj, i) => {
                const done = rt.completedObjectives.includes(obj.id) || i < rt.stage;
                const current = i === rt.stage;
                return `<div class="list-row">
                  <div class="list-main">
                    <div class="list-title" style="color:${done ? 'var(--text-mute)' : current ? 'var(--text)' : 'var(--text-mute)'}">
                      ${done ? '✓' : current ? '▸' : '·'} ${escapeHtml(obj.title)}${obj.optional ? ' <span class="tag">Optional</span>' : ''}
                    </div>
                    <div class="list-sub">${escapeHtml(obj.hint ?? '')}</div>
                  </div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    const available = missions.availableMissions();
    const completed = missions.state.completed;
    el.innerHTML = `
      <div class="section-title">Current mission</div>
      ${activeHtml}
      <div class="section-title">Available contracts</div>
      ${
        available.length === 0
          ? '<div class="empty-note">No contracts available right now. Progress the story or explore the district.</div>'
          : `<div class="grid-2">${available
              .map(
                (def) => `<div class="card">
                  <div class="card-row"><div class="card-title">${escapeHtml(def.title)}</div><span class="tag ${def.side ? '' : 'amber'}">${def.side ? 'SIDE' : 'STORY'}</span></div>
                  <div class="card-sub">${escapeHtml(def.summary)}</div>
                  <button class="btn ghost" data-start="${def.id}" style="margin-top:10px">Start mission</button>
                </div>`,
              )
              .join('')}</div>`
      }
      <div class="section-title">Campaign — The Blackout Files</div>
      <div class="grid-2">
        ${CAMPAIGN_CHAPTERS.map(
          (ch) => `<div class="card">
            <div class="card-row"><div class="card-title">${ch.number === 0 ? 'Prologue' : `Chapter ${ch.number}`} — ${escapeHtml(ch.title)}</div>
            <span class="tag ${ch.status === 'Playable' ? 'good' : ''}">${ch.status === 'Playable' ? 'PLAYABLE' : 'IN PRODUCTION'}</span></div>
            <div class="card-sub">${escapeHtml(ch.status)}</div>
          </div>`,
        ).join('')}
      </div>
      <div class="section-title">Endings</div>
      <div class="grid-2">
        ${ENDINGS.map(
          (e) => `<div class="card"><div class="card-row"><div class="card-title">${escapeHtml(e.name)}</div><span class="tag">LOCKED</span></div>
            <div class="card-sub">${escapeHtml(e.description)} Not reachable in this build (Chapter 6 is not implemented).</div></div>`,
        ).join('')}
      </div>
      <div class="section-title">Completed</div>
      <div class="card-sub">${completed.length > 0 ? completed.map((id) => escapeHtml(missions.defs.get(id)?.title ?? id)).join(' · ') : 'Nothing completed yet.'}</div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.startMission(btn.dataset.start!);
        this.host.audio.uiConfirm();
        if (this.screen === 'pause') this.host.resume();
      });
    });
  }

  private renderInventoryTab(el: HTMLElement): void {
    const eco = this.host.economy;
    const inv = eco.inventory();
    const entries = eco.state.ledger.slice(0, 10);
    el.innerHTML = `
      <div class="section-title">Wallet</div>
      <div class="grid-2">
        <div class="card"><div class="card-sub">CASH</div><div class="card-title" style="font-family:var(--mono);font-size:22px;color:var(--amber)">${formatMoney(eco.money)}</div></div>
        <div class="card"><div class="card-sub">ITEMS CARRIED</div><div class="card-title" style="font-family:var(--mono);font-size:22px">${inv.reduce((sum, i) => sum + i.count, 0)}</div></div>
      </div>
      <div class="section-title">Inventory</div>
      ${
        inv.length === 0
          ? '<div class="empty-note">Your pockets are empty.</div>'
          : inv
              .map((entry) => {
                const def = ITEMS[entry.id];
                return `<div class="list-row">
                  <div class="list-main">
                    <div class="list-title">${escapeHtml(def.name)} ×${entry.count}</div>
                    <div class="list-sub">${escapeHtml(def.description)}</div>
                  </div>
                  <div class="list-actions">
                    ${def.usable ? `<button class="btn ghost" data-use="${def.id}">Use</button>` : ''}
                    <span class="tag">${def.value > 0 ? formatMoney(def.value) : 'STORY'}</span>
                  </div>
                </div>`;
              })
              .join('')
      }
      <div class="section-title">Transaction ledger</div>
      ${
        entries.length === 0
          ? '<div class="empty-note">No transactions recorded.</div>'
          : entries
              .map(
                (tx) => `<div class="list-row">
                  <div class="list-main"><div class="list-title">${escapeHtml(tx.description)}</div><div class="list-sub">DAY ${tx.day} · ${escapeHtml(tx.category)}</div></div>
                  <span class="tag ${tx.amount >= 0 ? 'good' : 'bad'}">${tx.amount >= 0 ? '+' : '−'}${formatMoney(Math.abs(tx.amount))}</span>
                </div>`,
              )
              .join('')
      }
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-use]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.useItem(btn.dataset.use as never);
        this.renderPause('inventory');
      });
    });
  }

  private renderCharacterTab(el: HTMLElement): void {
    const outfit = this.host.outfit;
    const swatches = (key: keyof Outfit, colors: string[], label: string): string => `
      <div style="margin-top:10px">
        <div class="card-sub" style="font-size:9px;letter-spacing:0.14em">${label}</div>
        <div class="outfit-swatches">
          ${colors
            .map(
              (c) =>
                `<button class="swatch ${outfit[key].toLowerCase() === c.toLowerCase() ? 'active' : ''}" data-color="${c}" data-key="${key}" style="background:${c}" title="${c}"></button>`,
            )
            .join('')}
        </div>
      </div>`;

    el.innerHTML = `
      <div class="section-title">Alex Carter</div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Appearance</div>
          <div class="card-sub">Outfits and colour customisation apply immediately and persist in saves.</div>
          <div class="outfit-swatches" style="margin-top:12px">
            ${OUTFIT_PRESETS.map(
              (p) =>
                `<button class="btn ghost" data-outfit="${p.id}">${escapeHtml(p.name)}</button>`,
            ).join('')}
          </div>
          ${swatches('jacket', ['#3a4048', '#4d5a62', '#22262c', '#6b5c47', '#575f45', '#7a3b36'], 'JACKET')}
          ${swatches('trousers', ['#22252b', '#2c3138', '#171a1e', '#31302c', '#333629'], 'TROUSERS')}
          ${swatches('hair', ['#241c18', '#1f1b18', '#2b211b', '#4a4038', '#6b5b45'], 'HAIR')}
          ${swatches('skin', ['#c39a78', '#a97f5e', '#d0a682', '#8d6a4e', '#6f4e38'], 'SKIN')}
        </div>
        <div class="card">
          <div class="card-title">Camera</div>
          <div class="card-sub">The game remembers your preferred view.</div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn ${this.host.player.cameraMode === 'third' ? '' : 'ghost'}" data-cam="third">Third person</button>
            <button class="btn ${this.host.player.cameraMode === 'first' ? '' : 'ghost'}" data-cam="first">First person</button>
          </div>
          <div class="section-title">Condition</div>
          <div class="kv"><span>Health</span><span>${Math.round(this.host.player.health)} / 100</span></div>
          <div class="kv"><span>Stamina</span><span>${Math.round(this.host.player.stamina)} / 100</span></div>
          <div class="kv"><span>Playtime</span><span>${this.host.formatPlaytime()}</span></div>
          <div class="kv"><span>Distance on foot</span><span>${(this.host.stats.distanceWalked / 1000).toFixed(2)} km</span></div>
          <div class="kv"><span>Distance driven</span><span>${(this.host.stats.distanceDriven / 1000).toFixed(2)} km</span></div>
        </div>
      </div>
      <div class="section-title">Progression</div>
      <div class="grid-3">
        <div class="card"><div class="card-sub">MISSIONS COMPLETED</div><div class="card-title">${this.host.stats.missionsCompleted}</div></div>
        <div class="card"><div class="card-sub">PEOPLE MET</div><div class="card-title">${this.host.stats.peopleMet}</div></div>
        <div class="card"><div class="card-sub">CRASHES</div><div class="card-title">${this.host.stats.crashes}</div></div>
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-outfit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = OUTFIT_PRESETS.find((p) => p.id === btn.dataset.outfit);
        if (!preset) return;
        this.host.setOutfit({ ...preset.outfit });
        this.renderPause('character');
      });
    });
    el.querySelectorAll<HTMLButtonElement>('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key as keyof Outfit;
        const color = btn.dataset.color!;
        this.host.setOutfit({ ...outfit, [key]: color });
        this.renderPause('character');
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.host.setCameraMode(btn.dataset.cam === 'first' ? 'first' : 'third');
        this.renderPause('character');
      });
    });
  }

  private renderContactsTab(el: HTMLElement): void {
    const relations = (id: string): number => this.host.memory.relation(id);
    const bar = (value: number): string => {
      const width = Math.min(50, Math.abs(value) / 2);
      return `<div class="rep-bar"><span class="${value < 0 ? 'negative' : ''}" style="width:${width}%;${value < 0 ? `left:${50 - width}%` : ''}"></span></div>`;
    };
    el.innerHTML = `
      <div class="section-title">Contacts</div>
      ${CHARACTERS.map((c) => {
        const rel = relations(c.id);
        return `<div class="card" style="margin-bottom:10px">
          <div class="card-row">
            <div>
              <div class="card-title">${escapeHtml(c.name)}</div>
              <div class="card-sub">${escapeHtml(c.role)}${c.faction ? ` · ${escapeHtml(FACTIONS[c.faction].name)}` : ''}</div>
            </div>
            <span class="tag ${rel > 10 ? 'good' : rel < -10 ? 'bad' : ''}">${rel > 0 ? '+' : ''}${rel} REL</span>
          </div>
          <div style="margin-top:10px">${bar(rel)}</div>
          <div class="card-sub" style="margin-top:10px">${escapeHtml(c.bio)}</div>
          <div class="kv" style="margin-top:8px"><span>Contact</span><span>${escapeHtml(c.phone)}</span></div>
          <button class="btn ghost" data-wp="${c.x},${c.z}" style="margin-top:10px">Mark on map</button>
        </div>`;
      }).join('')}
      ${OFFSTAGE_CHARACTERS.map(
        (c) => `<div class="card" style="border-style:dashed">
          <div class="card-row"><div class="card-title">${escapeHtml(c.name)}</div><span class="tag">MISSING</span></div>
          <div class="card-sub">${escapeHtml(c.role)}</div>
          <div class="card-sub" style="margin-top:8px">${escapeHtml(c.bio)}</div>
        </div>`,
      ).join('')}
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-wp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [x, z] = btn.dataset.wp!.split(',').map(Number);
        this.host.setWaypoint(x, z);
        this.host.resume();
      });
    });
  }

  private renderPropertiesTab(el: HTMLElement): void {
    const eco = this.host.economy;
    el.innerHTML = `
      <div class="section-title">Owned & available</div>
      ${Object.values(PROPERTIES)
        .map((p) => {
          const owned = eco.ownsProperty(p.id);
          const business = eco.business(p.id);
          return `<div class="card" style="margin-bottom:10px">
            <div class="card-row">
              <div><div class="card-title">${escapeHtml(p.name)}</div>
              <div class="card-sub">${escapeHtml(p.district)} · ${p.kind === 'home' ? 'Residence' : 'Business'}</div></div>
              <span class="tag ${owned ? 'good' : ''}">${owned ? 'OWNED' : formatMoney(p.price)}</span>
            </div>
            <div class="card-sub" style="margin-top:8px">${escapeHtml(p.description)}</div>
            ${p.incomePerDay > 0 ? `<div class="kv"><span>Daily income</span><span>${formatMoney(p.incomePerDay * (business?.level ?? 1))}</span></div>` : ''}
            ${business ? `<div class="kv"><span>Level</span><span>${business.level} · ${formatMoney(business.totalEarned)} earned</span></div>` : ''}
            <div style="display:flex;gap:8px;margin-top:12px">
              ${owned
                ? p.kind === 'home'
                  ? '<button class="btn ghost" data-bed="1">Sleep & save (walk to the bed)</button>'
                  : `<button class="btn ghost" data-upgrade="${p.id}">Upgrade (${formatMoney(6000 * (business?.level ?? 1))})</button>`
                : `<button class="btn" data-buy="${p.id}">Acquire — ${formatMoney(p.price)}</button>`}
              <button class="btn ghost" data-wp="${p.x},${p.z}">Mark on map</button>
            </div>
          </div>`;
        })
        .join('')}
      <div class="empty-note">
        Property income is paid once per in-game day while you are in the district. Business upgrades raise daily
        revenue. The safehouse bed saves your game and advances to the next morning.
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.buyProperty(btn.dataset.buy!);
        this.renderPause('properties');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.upgradeBusiness(btn.dataset.upgrade!);
        this.renderPause('properties');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-bed]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.toast('Walk to the bed in your safehouse and press E to sleep and save.');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-wp]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [x, z] = btn.dataset.wp!.split(',').map(Number);
        this.host.setWaypoint(x, z);
        this.host.resume();
      }),
    );
  }

  private renderVehiclesTab(el: HTMLElement): void {
    el.innerHTML = `
      <div class="section-title">Vehicles in the district</div>
      ${this.host.vehicles
        .map((v) => {
          const active = this.host.currentVehicle?.instanceId === v.instanceId;
          return `<div class="card" style="margin-bottom:10px">
            <div class="card-row">
              <div><div class="card-title">${escapeHtml(v.displayName)}</div>
              <div class="card-sub">${escapeHtml(v.spec.category)} · ${v.spec.maxSpeed * 3.6 | 0} km/h top speed · ${v.spec.description}</div></div>
              <span class="tag ${active ? 'amber' : v.condition < 40 ? 'bad' : ''}">${active ? 'DRIVING' : `${Math.round(v.condition)}%`}</span>
            </div>
            <div class="progress"><span style="width:${Math.round(v.condition)}%;background:${v.condition < 40 ? 'var(--danger)' : 'var(--amber)'}"></span></div>
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
              <button class="btn ghost" data-wp="${v.position.x},${v.position.z}">Mark on map</button>
              <button class="btn ghost" data-repair="${v.instanceId}">Repair (A$150)</button>
              <button class="btn ghost" data-recover="${v.instanceId}">Recover to spawn</button>
              ${v.spec.colors
                .map(
                  (c) =>
                    `<button class="swatch ${v.color.toLowerCase() === c.toLowerCase() ? 'active' : ''}" data-vehcolor="${v.instanceId}" data-color="${c}" style="background:${c}"></button>`,
                )
                .join('')}
            </div>
          </div>`;
        })
        .join('')}
      <div class="section-title">Catalogue</div>
      <div class="grid-2">
        ${Object.values(VEHICLE_SPECS)
          .filter((s) => s.category !== 'bus')
          .map(
            (s) => `<div class="card">
              <div class="card-title">${escapeHtml(s.brand)} ${escapeHtml(s.name)}</div>
              <div class="card-sub">${escapeHtml(s.description)}</div>
              <div class="kv"><span>Top speed</span><span>${Math.round(s.maxSpeed * 3.6)} km/h</span></div>
            </div>`,
          )
          .join('')}
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-wp]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [x, z] = btn.dataset.wp!.split(',').map(Number);
        this.host.setWaypoint(x, z);
        this.host.resume();
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-repair]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.repairVehicle(btn.dataset.repair!);
        this.renderPause('vehicles');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-recover]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.recoverVehicle(btn.dataset.recover!);
        this.renderPause('vehicles');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-vehcolor]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.setVehicleColor(btn.dataset.vehcolor!, btn.dataset.color!);
        this.renderPause('vehicles');
      }),
    );
  }

  private renderMemoryTab(el: HTMLElement): void {
    const memory = this.host.memory;
    const events = memory.recent(26);
    el.innerHTML = `
      <div class="section-title">Faction standing</div>
      ${FACTION_ORDER.map((id) => {
        const def = FACTIONS[id];
        const rep = memory.factionRep(id);
        const width = Math.min(50, Math.abs(rep) / 2);
        return `<div class="rep-row">
          <span style="color:${def.color}">${def.short}</span>
          <div class="rep-bar"><span class="${rep < 0 ? 'negative' : ''}" style="${rep < 0 ? `left:${50 - width}%` : ''};width:${width}%;background:${rep < 0 ? '' : def.color}"></span></div>
          <span class="rep-rank">${factionRank(def, rep)} <b style="color:var(--text-dim)">${rep > 0 ? '+' : ''}${rep}</b></span>
        </div>`;
      }).join('')}
      <div class="grid-2" style="margin-top:16px">
        <div class="card"><div class="card-sub">DISTRICT HEAT</div><div class="card-title">${Math.round(memory.heat('Harborline'))} / 100</div>
          <div class="progress"><span style="width:${memory.heat('Harborline')}%;background:var(--danger)"></span></div>
          <div class="card-sub" style="margin-top:8px">High heat makes pedestrians wary and raises NSD attention.</div>
        </div>
        <div class="card"><div class="card-sub">DECISIONS RECORDED</div><div class="card-title">${memory.countCategory('choice')}</div>
          <div class="card-sub">Story decisions: ${memory.countCategory('story')} · Discoveries: ${memory.countCategory('discovery')}</div>
        </div>
      </div>
      <div class="section-title">Journal</div>
      ${
        events.length === 0
          ? '<div class="empty-note">World Memory is empty. Decisions, discoveries and relationships will appear here.</div>'
          : events
              .map(
                (e) => `<div class="memory-row">
                  <span class="memory-cat">${escapeHtml(e.category)}</span>
                  <span class="memory-day">D${e.day} ${String(e.hour).padStart(2, '0')}:00</span>
                  <span>${escapeHtml(e.summary)}</span>
                </div>`,
              )
              .join('')
      }
      <div class="section-title">Endings discovered</div>
      <div class="card-sub">${memory.state.endingsSeen.length === 0 ? 'None yet — endings are part of Chapter 6 (not in this build).' : memory.state.endingsSeen.join(', ')}</div>
    `;
  }

  private renderSaveTab(el: HTMLElement): void {
    const slots = this.host.saveSystem.list();
    el.innerHTML = `
      <div class="section-title">Save slots</div>
      ${slots
        .map((slot) => {
          const name = slot.slot === 'auto' ? 'Autosave' : `Slot ${slot.slot}`;
          const date = slot.savedAt > 0 ? new Date(slot.savedAt).toLocaleString() : 'Empty';
          return `<div class="card" style="margin-bottom:10px">
            <div class="card-row">
              <div><div class="card-title">${name}</div>
              <div class="card-sub">${date}${slot.savedAt > 0 ? ` · Chapter ${slot.chapter} · ${formatMoney(slot.money)} · ${this.host.formatPlaytime(slot.playtime)}` : ''}</div></div>
              ${slot.corrupt ? '<span class="tag bad">CORRUPT</span>' : slot.savedAt > 0 ? '<span class="tag good">READY</span>' : '<span class="tag">EMPTY</span>'}
            </div>
            <div style="display:flex;gap:8px;margin-top:12px">
              ${slot.slot !== 'auto' ? `<button class="btn" data-save="${slot.slot}" ${slot.corrupt ? 'disabled' : ''}>Save here</button>` : ''}
              <button class="btn ghost" data-load="${slot.slot}" ${slot.savedAt === 0 || slot.corrupt ? 'disabled' : ''}>Load</button>
              ${slot.savedAt > 0 ? `<button class="btn ghost danger" data-delete="${slot.slot}">Delete</button>` : ''}
            </div>
          </div>`;
        })
        .join('')}
      <div class="section-title">Autosave</div>
      <div class="empty-note">
        The game autosaves after every completed mission objective, when you sleep in the safehouse, and every three
        minutes of play. Saves are stored locally in this browser under <code>eclipse.save.v3.*</code> with a backup
        copy kept for corruption recovery.
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-save]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const result = this.host.saveToSlot(btn.dataset.save!);
        this.toast(result.ok ? 'Game saved' : `Save failed: ${result.error ?? 'unknown error'}`);
        this.renderPause('save');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-load]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (this.host.loadFromSlot(btn.dataset.load!)) this.showGame();
        else this.toast('Save could not be loaded.');
      }),
    );
    el.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.host.saveSystem.delete(btn.dataset.delete!);
        this.renderPause('save');
      }),
    );
  }

  // ============================ Extras ============================
  private renderExtras(): void {
    document.querySelectorAll<HTMLButtonElement>('#extras-tabs .tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.extrasTab);
    });
    const body = document.getElementById('extras-body')!;
    if (this.extrasTab === 'codex') {
      body.innerHTML = `
        <div class="section-title">Cast</div>
        ${CHARACTERS.map(
          (c) => `<div class="codex-entry">
            <h3>${escapeHtml(c.name)}</h3>
            <div class="codex-role">${escapeHtml(c.role)}${c.faction ? ` · ${escapeHtml(FACTIONS[c.faction].name)}` : ''}</div>
            <p>${escapeHtml(c.bio)}</p>
            ${c.intro ? `<p style="margin-top:8px;color:var(--text-mute)">${escapeHtml(c.intro)}</p>` : ''}
          </div>`,
        ).join('')}
        ${OFFSTAGE_CHARACTERS.map(
          (c) => `<div class="codex-entry"><h3>${escapeHtml(c.name)}</h3>
          <div class="codex-role">${escapeHtml(c.role)} · ${escapeHtml(c.status)}</div>
          <p>${escapeHtml(c.bio)}</p></div>`,
        ).join('')}
        <div class="section-title">Factions</div>
        ${FACTION_ORDER.map((id) => {
          const f = FACTIONS[id];
          return `<div class="codex-entry"><h3 style="color:${f.color}">${escapeHtml(f.name)}</h3>
            <div class="codex-role">${escapeHtml(f.agenda)}</div>
            <p>${escapeHtml(f.description)}</p>
            <p style="margin-top:8px;color:var(--text-mute)">Known benefits: ${f.rewards.map(escapeHtml).join(' · ')}</p>
          </div>`;
        }).join('')}
        <div class="section-title">Regions of Aurelia</div>
        <div class="grid-2">
          ${['Nova City — Harborline (playable)', 'Greenvale — rural valleys (not built)', 'Solara Coast — marina and resorts (not built)', 'Frostpeak — mountains (not built)', 'Redhaven — industrial frontier (not built)']
            .map((r, i) => `<div class="card"><div class="card-title">${r.split(' — ')[0]}</div><div class="card-sub">${r.split(' — ')[1]}</div><span class="tag ${i === 0 ? 'good' : ''}" style="margin-top:8px">${i === 0 ? 'PLAYABLE' : 'ROADMAP'}</span></div>`)
            .join('')}
        </div>
      `;
    } else if (this.extrasTab === 'controls') {
      body.innerHTML = `
        <div class="section-title">Keyboard & mouse</div>
        <div class="grid-2">
          <div>
            ${[
              ['W A S D', 'Move'],
              ['Shift', 'Sprint (on foot) / throttle (driving)'],
              ['Space', 'Jump / handbrake while driving'],
              ['C', 'Crouch'],
              ['E', 'Interact'],
              ['F', 'Enter / exit vehicle'],
              ['V', 'Switch first / third person'],
              ['M', 'World map'],
              ['L', 'Flashlight'],
              ['Esc', 'Pause menu'],
            ].map(([k, v]) => `<div class="kv"><span>${v}</span><span>${k}</span></div>`).join('')}
          </div>
          <div>
            ${[
              ['Mouse', 'Look / aim'],
              ['Left click', 'Dialogue advance'],
              ['Right click', 'Vehicle camera look-back'],
              ['1 – 4', 'Dialogue choices'],
              ['F5', 'Quick save (slot 1)'],
              ['F9', 'Quick load (slot 1)'],
              ['F1', 'Toggle HUD help'],
            ].map(([k, v]) => `<div class="kv"><span>${v}</span><span>${k}</span></div>`).join('')}
          </div>
        </div>
        <div class="section-title">Gamepad</div>
        <div class="empty-note">Analogue movement and camera on both sticks; A jump, B interact, X camera, Y vehicle,
        Start pause, Back map, LB sprint, LT/RT throttle and brake while driving. Bindings can be changed for keyboard
        in Settings → Controls.</div>
        <div class="section-title">Swimming & harbour</div>
        <div class="empty-note">Walk the promenade to the slipway at the harbour and step into the water to swim.
        Swimming drains stamina when sprinting; press Space to push upward.</div>
      `;
    } else if (this.extrasTab === 'build') {
      body.innerHTML = `
        <div class="notice neutral">
          <div class="notice-title">Build · Milestone 2 — Playable Foundation + Interactive World</div>
          <p>This is a browser-edition prototype of ECLIPSE. It is the real, playable game loop — not a mockup. The
          Unreal Engine 5 PC production is a separate target and is not included in this repository.</p>
        </div>
        <div class="section-title">Implemented</div>
        <div class="grid-2">
          ${[
            'Procedural Harborline district with roads, sidewalks, 100+ buildings, landmarks and collision',
            'First/third person controller with sprint, crouch, jump, swim and camera collision',
            'Drivable vehicles with arcade-sim handling, damage, lights and cameras',
            'Ambient traffic with lane logic, traffic lights and avoidance',
            'Pedestrian crowd with routines, day/night and weather density',
            'Time of day, dynamic weather, rain, storms, fog and lightning',
            'Dialogue system with seven voiced-by-text characters and branching',
            'Data-driven missions (prologue, Chapter 1, three side contracts)',
            'World Memory: decisions, relations, faction reputation, journal',
            'Economy, inventory, properties, businesses and daily income',
            'Safehouse interior, wardrobe, terminal, bed save',
            'Versioned save/load with autosave and backup recovery',
            'Interactive map, full pause menu, settings and rebindable keys',
            'Synthesized original audio: ambience, weather, engine, score',
          ].map((f) => `<div class="card"><div class="card-sub">✓ ${f}</div></div>`).join('')}
        </div>
        <div class="section-title">Not implemented (honest limitations)</div>
        <div class="grid-2">
          ${[
            'Online multiplayer (architecture documented, no networking or servers in this build)',
            'Chapters 2–6 and the four endings',
            'Greenvale, Solara Coast, Frostpeak and Redhaven geometry',
            'Combat, stealth detection and weapon systems',
            'Boats, aircraft and helicopters',
            'Additional interiors beyond the safehouse',
            'Photogrammetry-scale assets — all art is procedural geometry/texture',
            'Unreal Engine 5 PC build and its tooling',
          ].map((f) => `<div class="card"><div class="card-sub">— ${f}</div></div>`).join('')}
        </div>
      `;
    } else {
      body.innerHTML = `
        <div class="section-title">ECLIPSE: THE LAST HORIZON</div>
        <p style="font-size:12px;line-height:1.8;color:var(--text-dim);max-width:640px">
          An original near-future open-world action-adventure set in the fictional country of Aurelia. This browser
          edition is an independent, performance-optimised prototype of the same design — it is not a downgraded
          screenshot reel and it does not pretend to be the Unreal Engine 5 production.
        </p>
        <div class="section-title">Technology</div>
        <div class="kv"><span>Engine</span><span>Three.js (WebGL 2) + TypeScript</span></div>
        <div class="kv"><span>Build</span><span>Vite 7</span></div>
        <div class="kv"><span>Assets</span><span>100% procedural geometry, canvas textures and synthesized audio</span></div>
        <div class="kv"><span>External art / audio</span><span>None</span></div>
        <div class="section-title">Team credit</div>
        <div class="card-sub" style="line-height:1.8">
          Design, world building, engineering and interface implemented for this prototype. Every character, faction,
          vehicle, location, mission and logo in ECLIPSE is original. Existing games were used only as broad quality
          references.
        </div>
        <div class="section-title">Third-party software</div>
        <div class="card-sub">Three.js (MIT), Vite (MIT), TypeScript (Apache-2.0). Fonts fall back to system UI fonts.</div>
      `;
    }
  }

  private renderMultiplayer(): void {
    const body = document.getElementById('multiplayer-body')!;
    body.innerHTML = `
      <div class="notice">
        <div class="notice-title">Not operational in this build</div>
        <p>ECLIPSE multiplayer is not available. This screen is an architecture and status report, not a lobby.
        There is no networking layer, matchmaking, session service or server-authoritative inventory in this build,
        and no player can connect to another player. Nothing here fakes online play.</p>
      </div>
      <div class="section-title">Planned architecture</div>
      <div class="arch-grid">
        ${[
          ['Authentication', 'Supabase Auth', 'Email + OAuth, JWT refresh, device linking. Not wired in this build.'],
          ['Profiles', 'Supabase Postgres', 'Display name, rank, unlocks. Row-level security planned.'],
          ['Session service', 'Game server (dedicated)', 'Authoritative tick, interest management. Not implemented.'],
          ['Free roam sync', 'WebRTC / WebTransport', 'Snapshot interpolation + input rollback. Design only.'],
          ['Matchmaking', 'Edge function', 'Skill + region buckets. Not implemented.'],
          ['Server economy', 'Postgres + RPC', 'Validation and ledgering to prevent client authority. Not implemented.'],
        ].map(
          ([name, tech, note]) => `<div class="arch-item">
            <div class="arch-status">PLANNED · ${tech}</div>
            <div class="arch-name">${name}</div>
            <div class="arch-note">${note}</div>
          </div>`,
        ).join('')}
      </div>
      <div class="section-title">What exists in the repository</div>
      <div class="grid-2">
        <div class="card"><div class="card-title">Database schema draft</div><div class="card-sub">supabase/schema.sql defines profiles, saves, sessions and inventory tables with RLS policies for a future online build. It is not deployed or used by this client.</div></div>
        <div class="card"><div class="card-title">Design document</div><div class="card-sub">docs/MULTIPLAYER.md describes authority model, tick rate, interest management and anti-cheat boundaries.</div></div>
      </div>
      <div class="section-title">Single-player remains fully offline</div>
      <div class="empty-note">Campaign, side missions, saves and the open world work without an internet connection. Online features will be additive, never required.</div>
    `;
  }

  setLoading(status: string, progress: number): void {
    const fill = document.getElementById('loading-fill')!;
    const label = document.getElementById('loading-status')!;
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
    label.textContent = status;
  }

  finishLoading(): void {
    if (this.loadingDone) return;
    this.loadingDone = true;
    const el = document.getElementById('loading')!;
    el.classList.add('done');
    window.setTimeout(() => el.classList.add('hidden'), 800);
  }

  showError(message: string): void {
    document.getElementById('error-overlay')!.classList.remove('hidden');
    document.getElementById('error-message')!.textContent = message;
    this.finishLoading();
  }

  get activeTab(): PauseTab {
    return this.pauseTab;
  }
}
