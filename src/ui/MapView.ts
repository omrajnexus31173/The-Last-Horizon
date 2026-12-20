/**
 * Renderer for the static district map plus the interactive full-screen map:
 * pan, zoom, clickable markers, mission start and waypoint selection.
 */
import type { CityLayout } from '../world/CityLayout';
import type { GameUIHost, MapMarker } from './types';
import { PROPERTIES } from '../data/economy';
import { CHARACTERS } from '../data/characters';

const MAP_EXTENT = 300;

export const MARKER_COLORS: Record<MapMarker['kind'], string> = {
  player: '#f4efe2',
  mission: '#d9a95c',
  objective: '#f0c078',
  landmark: '#8fa4ac',
  shop: '#7fd0d8',
  property: '#c9b06a',
  vehicle: '#a8b4ba',
  npc: '#a9c4b1',
  waypoint: '#e8d9b8',
};

export class StaticMap {
  readonly canvas: HTMLCanvasElement;
  readonly size: number;

  constructor(layout: CityLayout, size = 1600) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = size;
    this.draw(layout);
  }

  /** World (-300..300) → static canvas pixels. */
  scale(): number {
    return this.size / (MAP_EXTENT * 2);
  }

  private draw(layout: CityLayout): void {
    const ctx = this.canvas.getContext('2d')!;
    const s = this.size / (MAP_EXTENT * 2);
    const toPx = (v: number): number => (v + MAP_EXTENT) * s;
    ctx.fillStyle = '#0a0f11';
    ctx.fillRect(0, 0, this.size, this.size);

    // Water east of the quay.
    ctx.fillStyle = '#0d1d24';
    ctx.fillRect(toPx(302), 0, this.size, this.size);
    ctx.strokeStyle = 'rgba(127,208,216,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = 0; y < this.size; y += 16) {
      ctx.moveTo(toPx(308), y);
      ctx.lineTo(toPx(308), y + 8);
    }
    ctx.stroke();

    // Sidewalk zones.
    for (const block of layout.blocks) {
      const zone = 33 * s * 2;
      ctx.fillStyle = '#141b1d';
      ctx.fillRect(toPx(block.cx) - zone / 2, toPx(block.cz) - zone / 2, zone, zone);
    }
    // Buildings.
    for (const b of layout.buildings) {
      const w = Math.max(2, b.width * s);
      const d = Math.max(2, b.depth * s);
      ctx.fillStyle = b.style === 'glass' || b.style === 'landmark' ? '#2a363b' : b.style === 'brick' ? '#2c2723' : '#242a2c';
      ctx.fillRect(toPx(b.x) - w / 2, toPx(b.z) - d / 2, w, d);
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.strokeRect(toPx(b.x) - w / 2, toPx(b.z) - d / 2, w, d);
    }
    // Park / plaza.
    for (const block of layout.blocks) {
      if (block.type !== 'park' && block.type !== 'plaza') continue;
      const r = 27 * s;
      ctx.fillStyle = block.type === 'park' ? 'rgba(78,102,66,0.6)' : 'rgba(120,110,88,0.5)';
      ctx.fillRect(toPx(block.cx) - r, toPx(block.cz) - r, r * 2, r * 2);
    }
    // Roads (as bright lines over the block fills).
    ctx.strokeStyle = '#2c3438';
    ctx.lineCap = 'square';
    for (const c of layout.roadCenters) {
      ctx.lineWidth = 14 * s;
      ctx.beginPath();
      ctx.moveTo(toPx(c), 0);
      ctx.lineTo(toPx(c), this.size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, toPx(c));
      ctx.lineTo(this.size, toPx(c));
      ctx.stroke();
    }
    // Lane centre lines.
    ctx.strokeStyle = 'rgba(200,190,160,0.18)';
    ctx.lineWidth = Math.max(1, 0.5 * s);
    ctx.setLineDash([6, 10]);
    for (const c of layout.roadCenters) {
      ctx.beginPath();
      ctx.moveTo(toPx(c), 0);
      ctx.lineTo(toPx(c), this.size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, toPx(c));
      ctx.lineTo(this.size, toPx(c));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Promenade.
    ctx.fillStyle = '#232a2b';
    ctx.fillRect(toPx(268), 0, 34 * s, this.size);

    // Landmark rings.
    for (const lm of layout.landmarks) {
      if (lm.id === 'waterfront') continue;
      ctx.strokeStyle = 'rgba(217,169,92,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toPx(lm.x), toPx(lm.z), 16 * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Boundary.
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    ctx.strokeRect(toPx(layout.bounds.minX), toPx(layout.bounds.minZ), (layout.bounds.maxX - layout.bounds.minX) * s, (layout.bounds.maxZ - layout.bounds.minZ) * s);

    // District label.
    ctx.save();
    ctx.fillStyle = 'rgba(240,236,226,0.14)';
    ctx.font = `600 ${Math.round(14 * s)}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.letterSpacing = '6px';
    ctx.fillText('HARBORLINE', toPx(0), toPx(0) + 5 * s);
    ctx.restore();

    // Out-of-service region note beyond the fence.
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.font = `500 ${Math.round(8 * s)}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('TO GREENVALE — NOT BUILT', toPx(-262), toPx(-262));
    ctx.fillText('TO REDHAVEN — NOT BUILT', toPx(-262), toPx(272));
  }
}

export class MapView {
  private open = false;
  private zoom = 1;
  private centerX = 0;
  private centerZ = 0;
  private dragging = false;
  private lastPointer = { x: 0, y: 0 };
  private selected: MapMarker | null = null;
  private markers: MapMarker[] = [];
  private hoverMarker: MapMarker | null = null;

  constructor(
    private readonly host: GameUIHost,
    private readonly layout: CityLayout,
    private readonly staticMap: StaticMap,
  ) {
    const overlay = document.getElementById('map-overlay')!;
    const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
    const close = document.getElementById('map-close')!;
    const zoomIn = document.getElementById('map-zoom-in')!;
    const zoomOut = document.getElementById('map-zoom-out')!;
    const center = document.getElementById('map-center')!;

    close.addEventListener('click', () => this.close());
    zoomIn.addEventListener('click', () => this.setZoom(this.zoom * 1.35));
    zoomOut.addEventListener('click', () => this.setZoom(this.zoom / 1.35));
    center.addEventListener('click', () => {
      this.centerX = this.host.player.position.x;
      this.centerZ = this.host.player.position.z;
      this.render();
    });

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointerup', (e) => {
      this.dragging = false;
      canvas.releasePointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const local = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const hit = this.pick(local.x, local.y, rect.width, rect.height);
      if (hit) this.select(hit);
    });
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const local = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const wx = this.screenToWorld(local.x, local.y, rect.width, rect.height);
      document.getElementById('map-coords')!.textContent = `${Math.round(wx.x)}, ${Math.round(wx.z)}`;
      if (this.dragging) {
        const s = this.pixelsPerMetre(rect.width);
        this.centerX -= (e.clientX - this.lastPointer.x) / s;
        this.centerZ -= (e.clientY - this.lastPointer.y) / s;
        this.clampCenter();
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.render();
      } else {
        this.hoverMarker = this.pick(local.x, local.y, rect.width, rect.height);
        this.render();
      }
    });
    canvas.addEventListener('pointerleave', () => {
      this.dragging = false;
      this.hoverMarker = null;
      this.render();
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.setZoom(this.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
      },
      { passive: false },
    );
    window.addEventListener('resize', () => {
      if (this.open) this.render();
    });
    void overlay;
  }

  isOpen(): boolean {
    return this.open;
  }

  show(): void {
    const overlay = document.getElementById('map-overlay')!;
    overlay.classList.remove('hidden');
    this.open = true;
    this.centerX = this.host.player.position.x;
    this.centerZ = this.host.player.position.z;
    this.zoom = 1;
    this.buildMarkers();
    this.renderRegions();
    this.renderLegend();
    this.selected = null;
    this.renderDetail();
    this.render();
  }

  close(): void {
    document.getElementById('map-overlay')!.classList.add('hidden');
    this.open = false;
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  private setZoom(z: number): void {
    this.zoom = Math.max(0.55, Math.min(3.4, z));
    this.render();
  }

  private pixelsPerMetre(cssWidth: number): number {
    // Base scale: whole district fits at zoom 1.
    return (cssWidth / (MAP_EXTENT * 2)) * this.zoom;
  }

  private clampCenter(): void {
    this.centerX = Math.max(-320, Math.min(420, this.centerX));
    this.centerZ = Math.max(-320, Math.min(320, this.centerZ));
  }

  private worldToScreen(x: number, z: number, w: number, h: number): { x: number; y: number } {
    const s = this.pixelsPerMetre(w);
    return {
      x: w / 2 + (x - this.centerX) * s,
      y: h / 2 + (z - this.centerZ) * s,
    };
  }

  private screenToWorld(x: number, y: number, w: number, h: number): { x: number; z: number } {
    const s = this.pixelsPerMetre(w);
    return {
      x: this.centerX + (x - w / 2) / s,
      z: this.centerZ + (y - h / 2) / s,
    };
  }

  private buildMarkers(): void {
    const host = this.host;
    const markers: MapMarker[] = [];
    markers.push({
      id: 'player',
      kind: 'player',
      x: host.player.position.x,
      z: host.player.position.z,
      label: 'Alex Carter',
      detail: 'You are here.',
      color: MARKER_COLORS.player,
    });

    // Landmarks.
    for (const lm of this.layout.landmarks) {
      markers.push({
        id: `lm_${lm.id}`,
        kind: lm.id === 'arcade' ? 'shop' : 'landmark',
        x: lm.x,
        z: lm.z,
        label: lm.name,
        detail: lm.description,
        color: lm.id === 'arcade' ? MARKER_COLORS.shop : MARKER_COLORS.landmark,
        action: 'waypoint',
      });
    }

    // Active mission objective.
    const objective = host.missions.objectiveMarker();
    if (objective) {
      markers.push({
        id: 'objective',
        kind: 'objective',
        x: objective.x,
        z: objective.z,
        label: objective.title,
        detail: 'Current active objective.',
        color: MARKER_COLORS.objective,
        action: 'waypoint',
      });
    }

    // Available missions.
    for (const def of host.missions.defs.values()) {
      if (!host.missions.isAvailable(def)) continue;
      const marker = def.marker;
      if (!marker) continue;
      markers.push({
        id: `mission_${def.id}`,
        kind: 'mission',
        x: marker.x,
        z: marker.z,
        label: def.title,
        detail: `${def.summary}${def.side ? '\nSide contract.' : ''}`,
        color: def.markerColor ?? MARKER_COLORS.mission,
        missionId: def.id,
        action: 'mission',
      });
    }

    // Contacts.
    for (const c of CHARACTERS) {
      markers.push({
        id: `npc_${c.id}`,
        kind: 'npc',
        x: c.x,
        z: c.z,
        label: c.name,
        detail: c.role,
        color: MARKER_COLORS.npc,
        action: 'waypoint',
      });
    }

    // Properties.
    for (const prop of Object.values(PROPERTIES)) {
      markers.push({
        id: `prop_${prop.id}`,
        kind: 'property',
        x: prop.x,
        z: prop.z,
        label: prop.name,
        detail: `${prop.description}\n${host.economy.ownsProperty(prop.id) ? 'Owned' : `Price: A$${prop.price.toLocaleString('en-US')}`}`,
        color: MARKER_COLORS.property,
        action: 'property',
      });
    }

    // Player vehicles.
    for (const v of host.vehicles) {
      markers.push({
        id: `veh_${v.instanceId}`,
        kind: 'vehicle',
        x: v.position.x,
        z: v.position.z,
        label: v.displayName,
        detail: `Condition ${Math.round(v.condition)}% · Parked here`,
        color: MARKER_COLORS.vehicle,
        action: 'vehicle',
      });
    }

    this.markers = markers;
  }

  private pick(x: number, y: number, w: number, h: number): MapMarker | null {
    let best: MapMarker | null = null;
    let bestD = 15;
    for (const marker of this.markers) {
      const p = this.worldToScreen(marker.x, marker.z, w, h);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = marker;
      }
    }
    return best;
  }

  private select(marker: MapMarker): void {
    this.selected = marker;
    this.renderDetail();
    this.render();
  }

  private renderDetail(): void {
    const el = document.getElementById('map-detail')!;
    const marker = this.selected;
    if (!marker) {
      el.innerHTML = `<div class="map-detail-title">Select a marker</div><p>Click a marker to inspect it. Mission markers can be started from the map; landmarks and contacts can be set as a waypoint.</p>`;
      return;
    }
    const detail = marker.detail.replace(/\n/g, '<br>');
    let actions = '';
    if (marker.action === 'mission' && marker.missionId) {
      actions = `<button class="btn" data-map-action="mission" data-id="${marker.missionId}">Track mission</button>`;
    } else if (marker.kind !== 'player') {
      actions = `<button class="btn ghost" data-map-action="waypoint" data-x="${marker.x}" data-z="${marker.z}">Set waypoint</button>`;
    }
    el.innerHTML = `<div class="map-detail-title">${marker.label}</div><p>${detail}</p>${actions}`;
    el.querySelectorAll<HTMLButtonElement>('[data-map-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.mapAction;
        if (action === 'mission' && btn.dataset.id) {
          this.host.startMission(btn.dataset.id);
          this.host.notify('Mission tracked — follow the marker', 'info');
          this.close();
        } else if (action === 'waypoint') {
          this.host.setWaypoint(Number(btn.dataset.x), Number(btn.dataset.z));
          this.host.notify('Waypoint set', 'info');
          this.close();
        }
      });
    });
  }

  private renderLegend(): void {
    const legend = document.getElementById('map-legend')!;
    const items: { label: string; color: string }[] = [
      { label: 'You', color: MARKER_COLORS.player },
      { label: 'Mission', color: MARKER_COLORS.mission },
      { label: 'Objective', color: MARKER_COLORS.objective },
      { label: 'Contact', color: MARKER_COLORS.npc },
      { label: 'Landmark', color: MARKER_COLORS.landmark },
      { label: 'Property', color: MARKER_COLORS.property },
    ];
    legend.innerHTML = items
      .map(
        (i) =>
          `<div class="legend-row"><span class="legend-dot" style="background:${i.color}"></span>${i.label}</div>`,
      )
      .join('');
  }

  private renderRegions(): void {
    const el = document.getElementById('map-regions')!;
    const regions = [
      { name: 'Nova City — Harborline', status: 'PLAYABLE', active: true },
      { name: 'Greenvale', status: 'NOT BUILT', active: false },
      { name: 'Solara Coast', status: 'NOT BUILT', active: false },
      { name: 'Frostpeak', status: 'NOT BUILT', active: false },
      { name: 'Redhaven', status: 'NOT BUILT', active: false },
    ];
    el.innerHTML =
      '<div class="section-title">Aurelia</div>' +
      regions
        .map(
          (r) =>
            `<div class="region-row ${r.active ? 'active' : ''}"><span>${r.name}</span><span>${r.status}</span></div>`,
        )
        .join('');
  }

  private render(): void {
    if (!this.open) return;
    const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c0e';
    ctx.fillRect(0, 0, w, h);

    const s = this.pixelsPerMetre(w);
    // Draw the static map at the right scale and offset.
    const srcSize = this.staticMap.size;
    const srcScale = srcSize / (MAP_EXTENT * 2);
    const srcX = (this.centerX - w / 2 / s + MAP_EXTENT) * srcScale;
    const srcY = (this.centerZ - h / 2 / s + MAP_EXTENT) * srcScale;
    const srcW = (w / s) * srcScale;
    const srcH = (h / s) * srcScale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.staticMap.canvas, srcX, srcY, srcW, srcH, 0, 0, w, h);

    // Vignette over the map.
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Markers.
    for (const marker of this.markers) {
      if (marker.kind === 'player') continue;
      const p = this.worldToScreen(marker.x, marker.z, w, h);
      if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) continue;
      const isSelected = this.selected?.id === marker.id;
      const isHover = this.hoverMarker?.id === marker.id;
      ctx.save();
      ctx.translate(p.x, p.y);
      if (marker.kind === 'mission' || marker.kind === 'objective') {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = marker.color;
        ctx.globalAlpha = isSelected || isHover ? 1 : 0.9;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-5, -5, 10, 10);
        if (isSelected) {
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = marker.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(-9, -9, 18, 18);
        }
      } else if (marker.kind === 'npc') {
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = marker.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (marker.kind === 'vehicle') {
        ctx.fillStyle = marker.color;
        ctx.fillRect(-3, -3, 6, 6);
      } else if (marker.kind === 'property') {
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(5, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-5, 0);
        ctx.closePath();
        ctx.strokeStyle = marker.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fillStyle = marker.color;
        ctx.globalAlpha = 0.7;
        ctx.fill();
      }
      if (isSelected || isHover) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#f2eee3';
        ctx.font = '600 10px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(marker.label, 0, -11);
      }
      ctx.restore();
    }

    // Player marker and view cone.
    const player = this.host.player;
    const pp = this.worldToScreen(player.position.x, player.position.z, w, h);
    ctx.save();
    ctx.translate(pp.x, pp.y);
    const heading = -player.yaw;
    ctx.rotate(heading);
    const cone = ctx.createLinearGradient(0, 0, 0, -34);
    cone.addColorStop(0, 'rgba(244,239,226,0.28)');
    cone.addColorStop(1, 'rgba(244,239,226,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -34);
    ctx.lineTo(16, -34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fillStyle = MARKER_COLORS.player;
    ctx.fill();
    ctx.strokeStyle = '#0a0e10';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Scale bar.
    const barMetres = s > 3 ? 50 : 100;
    const barPx = barMetres * s;
    ctx.strokeStyle = 'rgba(240,236,226,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(24, h - 24);
    ctx.lineTo(24 + barPx, h - 24);
    ctx.moveTo(24, h - 28);
    ctx.lineTo(24, h - 20);
    ctx.moveTo(24 + barPx, h - 28);
    ctx.lineTo(24 + barPx, h - 20);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,236,226,0.65)';
    ctx.font = '9px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${barMetres} m`, 24, h - 32);
    void s;
  }
}
