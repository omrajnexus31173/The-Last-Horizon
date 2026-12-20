/**
 * In-game HUD: vitals, compass, objective tracker, minimap, contextual prompt,
 * vehicle telemetry, notifications and subtitle barks.
 */
import type { GameUIHost, NotificationKind } from './types';
import { formatClock, clamp } from '../core/Utils';
import type { StaticMap } from './MapView';
import { MARKER_COLORS } from './MapView';

interface Notification {
  el: HTMLDivElement;
  life: number;
}

export class HUD {
  private readonly root = document.getElementById('hud')!;
  private readonly healthBar = document.getElementById('bar-health') as HTMLSpanElement;
  private readonly staminaBar = document.getElementById('bar-stamina') as HTMLSpanElement;
  private readonly clockEl = document.getElementById('clock')!;
  private readonly weatherEl = document.getElementById('weather')!;
  private readonly moneyEl = document.getElementById('money')!;
  private readonly objectiveCount = document.getElementById('objective-count')!;
  private readonly stanceEl = document.getElementById('status-stance')!;
  private readonly weatherStatusEl = document.getElementById('status-weather')!;
  private readonly districtEl = document.getElementById('status-district')!;
  private readonly objectiveCard = document.getElementById('objective-card')!;
  private readonly objectiveKicker = document.getElementById('objective-kicker')!;
  private readonly objectiveTitle = document.getElementById('objective-title')!;
  private readonly objectiveHint = document.getElementById('objective-hint')!;
  private readonly objectiveExtra = document.getElementById('objective-extra')!;
  private readonly promptEl = document.getElementById('hud-prompt')!;
  private readonly promptKey = document.getElementById('prompt-key')!;
  private readonly promptLabel = document.getElementById('prompt-label')!;
  private readonly vehicleEl = document.getElementById('hud-vehicle')!;
  private readonly speedValue = document.getElementById('speed-value')!;
  private readonly vehicleName = document.getElementById('vehicle-name')!;
  private readonly vehicleCondition = document.getElementById('vehicle-condition') as HTMLSpanElement;
  private readonly vehicleSub = document.getElementById('vehicle-sub')!;
  private readonly notifications = document.getElementById('hud-notifications')!;
  private readonly subtitleEl = document.getElementById('hud-subtitle')!;
  private readonly wantedEl = document.getElementById('hud-wanted')!;
  private readonly heatValue = document.getElementById('heat-value')!;
  private readonly fpsEl = document.getElementById('hud-fps')!;
  private readonly keysEl = document.getElementById('hud-keys')!;
  private readonly compass = document.getElementById('compass-canvas') as HTMLCanvasElement;
  private readonly compassHeading = document.getElementById('compass-heading')!;
  private readonly minimap = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private readonly damageFlash = document.getElementById('damage-flash')!;
  private readonly pauseHint = document.getElementById('pause-hint')!;
  private active: Notification[] = [];
  private subtitleTimer = 0;
  private minimapTimer = 0;
  private lastHealth = 100;
  private lastSun = '';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private keysHidden = false;

  constructor(
    private readonly host: GameUIHost,
    private readonly staticMap: StaticMap,
  ) {}

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) this.pauseHint.classList.add('hidden');
  }

  showPauseHint(show: boolean): void {
    this.pauseHint.classList.toggle('hidden', !show);
  }

  setKeysHintVisible(visible: boolean): void {
    if (visible === !this.keysHidden) return;
    this.keysHidden = !visible;
    this.keysEl.classList.toggle('fade', !visible);
  }

  notify(text: string, kind: NotificationKind = 'info', duration = 4.6): void {
    const el = document.createElement('div');
    el.className = `notification ${kind}`;
    el.textContent = text;
    this.notifications.appendChild(el);
    this.active.push({ el, life: duration });
    while (this.active.length > 4) {
      const oldest = this.active.shift()!;
      oldest.el.remove();
    }
  }

  subtitle(text: string, seconds = 3.5): void {
    this.subtitleEl.textContent = text;
    this.subtitleEl.classList.remove('hidden');
    this.subtitleTimer = seconds;
  }

  flashDamage(intensity = 1): void {
    this.damageFlash.style.opacity = String(clamp(intensity, 0, 1));
    window.setTimeout(() => {
      this.damageFlash.style.opacity = '0';
    }, 260);
  }

  setPrompt(prompt: { key: string; label: string } | null): void {
    if (!prompt) {
      this.promptEl.classList.add('hidden');
      return;
    }
    this.promptEl.classList.remove('hidden');
    this.promptKey.textContent = prompt.key;
    this.promptLabel.textContent = prompt.label;
  }

  update(dt: number, fps: number): void {
    const host = this.host;
    const player = host.player;
    const env = host.environment;

    // Vitals.
    this.healthBar.style.width = `${clamp(player.health, 0, 100)}%`;
    this.staminaBar.style.width = `${clamp(player.stamina, 0, 100)}%`;
    if (player.health < this.lastHealth - 1) {
      this.flashDamage(Math.min(1, (this.lastHealth - player.health) / 30));
    }
    this.lastHealth = player.health;

    const stance = player.swimming ? 'SWIMMING' : player.crouching ? 'CROUCHED' : player.sprinting ? 'SPRINTING' : player.inVehicle ? 'DRIVING' : 'STANDING';
    this.stanceEl.textContent = stance;
    const wf = weatherLabel(env.weather);
    this.weatherStatusEl.textContent = wf;
    this.districtEl.textContent = player.position.x > 290 ? 'HARBOUR' : 'HARBORLINE';
    this.clockEl.textContent = formatClock(env.hour);
    this.weatherEl.textContent = wf;
    this.moneyEl.textContent = `A$${host.economy.money.toLocaleString('en-US')}`;
    this.objectiveCount.textContent = `DAY ${host.day} · ${host.chapterTitle.split('—')[0].trim()}`;

    // Objective card.
    const objective = host.missions.currentObjective;
    const def = host.missions.activeDef;
    if (objective && def) {
      this.objectiveCard.classList.remove('empty');
      this.objectiveKicker.textContent = def.side ? `SIDE CONTRACT · ${def.title.toUpperCase()}` : def.chapterTitle;
      this.objectiveTitle.textContent = objective.title;
      this.objectiveHint.textContent = objective.hint ?? '';
      const rt = host.missions.activeRuntime;
      const timeLimit = objective.timeLimit;
      const remaining = timeLimit && rt ? Math.max(0, Math.ceil(timeLimit - rt.stageElapsed)) : null;
      this.objectiveExtra.textContent = remaining !== null ? `TIME REMAINING ${formatTime(remaining)}` : '';
    } else {
      this.objectiveCard.classList.add('empty');
      const available = host.missions.availableMissions();
      this.objectiveKicker.textContent = 'FREE ROAM · HARBORLINE';
      this.objectiveTitle.textContent = available.length > 0 ? 'Explore the district — new leads are marked on your map' : 'Explore Harborline';
      this.objectiveHint.textContent = 'Press M for the map · E to interact · F to drive';
      this.objectiveExtra.textContent = available.length > 0 ? `${available.length} CONTRACT${available.length > 1 ? 'S' : ''} AVAILABLE` : '';
    }

    // Vehicle panel.
    const vehicle = host.currentVehicle;
    if (vehicle) {
      this.vehicleEl.classList.remove('hidden');
      this.speedValue.textContent = String(Math.round(vehicle.speedKmh));
      this.vehicleName.textContent = `${vehicle.spec.brand} ${vehicle.spec.name}`;
      this.vehicleCondition.style.width = `${clamp(vehicle.condition, 0, 100)}%`;
      this.vehicleSub.textContent = `CONDITION ${Math.round(vehicle.condition)}%`;
    } else {
      this.vehicleEl.classList.add('hidden');
    }

    // Heat.
    const heat = host.memory.heat('Harborline');
    if (heat > 8) {
      this.wantedEl.classList.remove('hidden');
      this.heatValue.textContent = String(Math.round(heat));
    } else {
      this.wantedEl.classList.add('hidden');
    }

    // Compass + minimap at limited rate.
    this.drawCompass();
    this.minimapTimer -= dt;
    if (this.minimapTimer <= 0) {
      this.minimapTimer = 0.09;
      this.drawMinimap();
    }

    // Notifications.
    for (let i = this.active.length - 1; i >= 0; i--) {
      const n = this.active[i];
      n.life -= dt;
      if (n.life < 0.6) n.el.classList.add('out');
      if (n.life <= 0) {
        n.el.remove();
        this.active.splice(i, 1);
      }
    }

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitleEl.classList.add('hidden');
    }

    // FPS.
    this.fpsAccum += fps;
    this.fpsFrames++;
    if (this.fpsFrames >= 20) {
      const avg = Math.round(this.fpsAccum / this.fpsFrames);
      this.fpsEl.textContent = `${avg} FPS`;
      this.fpsEl.classList.toggle('hidden', !host.settings.data.graphics.showFps);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
    void this.lastSun;
  }

  private drawCompass(): void {
    const ctx = this.compass.getContext('2d')!;
    const w = this.compass.width;
    const h = this.compass.height;
    ctx.clearRect(0, 0, w, h);
    const yaw = this.host.player.yaw;
    const heading = ((-yaw * 180) / Math.PI + 360) % 360;
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const pxPerDeg = w / 150;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Centre marker.
    ctx.fillStyle = 'rgba(217,169,92,0.95)';
    ctx.beginPath();
    ctx.moveTo(w / 2, h - 6);
    ctx.lineTo(w / 2 - 4, h - 12);
    ctx.lineTo(w / 2 + 4, h - 12);
    ctx.closePath();
    ctx.fill();

    for (let deg = -75; deg <= 75; deg += 5) {
      const absolute = (heading + deg + 360) % 360;
      const x = w / 2 + deg * pxPerDeg;
      const isCardinal = absolute % 45 < 0.001 || Math.abs(absolute % 45 - 45) < 0.001;
      const fade = 1 - Math.abs(deg) / 90;
      ctx.globalAlpha = fade * 0.9;
      if (isCardinal) {
        ctx.strokeStyle = '#e9e5dc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, h - 16);
        ctx.lineTo(x, h - 24);
        ctx.stroke();
        const index = Math.round(absolute / 45) % 8;
        ctx.fillStyle = cardinals[index] === 'N' ? '#d9a95c' : '#cfcdc5';
        ctx.font = index % 2 === 0 ? '600 15px Helvetica, Arial, sans-serif' : '500 10px Helvetica, Arial, sans-serif';
        ctx.fillText(cardinals[index], x, h - 34);
      } else {
        ctx.strokeStyle = 'rgba(230,228,220,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, h - 17);
        ctx.lineTo(x, h - 21);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    const rounded = Math.round(heading);
    const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    this.compassHeading.textContent = `${labels[Math.round(rounded / 45) % 8]} ${rounded.toString().padStart(3, '0')}°`;
  }

  private drawMinimap(): void {
    const ctx = this.minimap.getContext('2d')!;
    const size = this.minimap.width;
    const player = this.host.player;
    const radiusMetres = 78;
    const scale = size / (radiusMetres * 2);

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#080c0e';
    ctx.fillRect(0, 0, size, size);

    const srcScale = this.staticMap.size / 600;
    const srcX = (player.position.x - radiusMetres + 300) * srcScale;
    const srcY = (player.position.z - radiusMetres + 300) * srcScale;
    const srcW = radiusMetres * 2 * srcScale;
    ctx.drawImage(this.staticMap.canvas, srcX, srcY, srcW, srcW, 0, 0, size, size);

    const toScreen = (x: number, z: number): { x: number; y: number } => ({
      x: size / 2 + (x - player.position.x) * scale,
      y: size / 2 + (z - player.position.z) * scale,
    });

    const drawDot = (x: number, z: number, color: string, r = 5, diamond = false): void => {
      const p = toScreen(x, z);
      // Clamp to the edge so distant objectives stay visible.
      const dx = p.x - size / 2;
      const dy = p.y - size / 2;
      const dist = Math.hypot(dx, dy);
      const maxDist = size / 2 - 12;
      if (dist > maxDist) {
        p.x = size / 2 + (dx / dist) * maxDist;
        p.y = size / 2 + (dy / dist) * maxDist;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      if (diamond) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = color;
        ctx.fillRect(-r, -r, r * 2, r * 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.restore();
    };

    const objectiveMarker = this.host.missions.objectiveMarker();
    if (objectiveMarker) drawDot(objectiveMarker.x, objectiveMarker.z, MARKER_COLORS.objective, 6, true);
    for (const def of this.host.missions.availableMissions()) {
      if (!def.marker) continue;
      drawDot(def.marker.x, def.marker.z, def.markerColor ?? MARKER_COLORS.mission, 4.5, true);
    }
    for (const v of this.host.vehicles) {
      if (v === this.host.currentVehicle) continue;
      drawDot(v.position.x, v.position.z, MARKER_COLORS.vehicle, 2.6);
    }
    const waypoint = this.host.waypoint;
    if (waypoint) drawDot(waypoint.x, waypoint.z, MARKER_COLORS.waypoint, 4, true);

    // Player arrow (north up).
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = MARKER_COLORS.player;
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 4;
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // North tick.
    ctx.fillStyle = 'rgba(233,229,220,0.6)';
    ctx.font = '600 12px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 17);
  }
}

function weatherLabel(weather: string): string {
  switch (weather) {
    case 'clear':
      return 'CLEAR';
    case 'cloudy':
      return 'OVERCAST';
    case 'rain':
      return 'RAIN';
    case 'heavy-rain':
      return 'HEAVY RAIN';
    case 'fog':
      return 'FOG';
    case 'storm':
      return 'STORM';
    case 'snow':
      return 'SNOW';
    default:
      return weather.toUpperCase();
  }
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
