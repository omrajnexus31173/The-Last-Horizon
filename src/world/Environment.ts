/**
 * Sky, sun/moon, time of day, weather and precipitation.
 *
 * The environment owns the clock the rest of the simulation reads: NPC
 * schedules, traffic density, window lighting and shop hours all derive from
 * `hour`, `nightFactor` and `weather`.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { clamp, damp, Rng, smoothstep } from '../core/Utils';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'heavy-rain' | 'fog' | 'storm' | 'snow';

interface Palette {
  hour: number;
  top: string;
  horizon: string;
  sun: string;
  ambient: number;
  sunIntensity: number;
}

const PALETTE: Palette[] = [
  { hour: 0, top: '#04060c', horizon: '#0a0f16', sun: '#33405c', ambient: 0.14, sunIntensity: 0.05 },
  { hour: 5.2, top: '#0d1622', horizon: '#3d3a44', sun: '#6b6a86', ambient: 0.18, sunIntensity: 0.1 },
  { hour: 6.3, top: '#22344c', horizon: '#c08256', sun: '#ffa367', ambient: 0.3, sunIntensity: 0.9 },
  { hour: 8, top: '#3f70a4', horizon: '#c4d3de', sun: '#ffeccd', ambient: 0.6, sunIntensity: 2.5 },
  { hour: 12, top: '#2f74b4', horizon: '#b6cede', sun: '#fffaf0', ambient: 0.78, sunIntensity: 3.4 },
  { hour: 16.5, top: '#3a6f9f', horizon: '#dfc4a4', sun: '#ffe0b4', ambient: 0.64, sunIntensity: 2.7 },
  { hour: 18.8, top: '#2a4364', horizon: '#d08650', sun: '#ff9450', ambient: 0.38, sunIntensity: 1.2 },
  { hour: 20.1, top: '#101a28', horizon: '#5f3f3b', sun: '#8a5a52', ambient: 0.2, sunIntensity: 0.22 },
  { hour: 21.4, top: '#060a12', horizon: '#121a25', sun: '#374662', ambient: 0.15, sunIntensity: 0.07 },
  { hour: 24, top: '#04060c', horizon: '#0a0f16', sun: '#33405c', ambient: 0.14, sunIntensity: 0.05 },
];

const WEATHER_PRESETS: Record<WeatherType, { fog: number; clouds: number; rain: number; wind: number; dark: number }> = {
  clear: { fog: 0.0011, clouds: 0.1, rain: 0, wind: 0.15, dark: 0 },
  cloudy: { fog: 0.0038, clouds: 0.75, rain: 0, wind: 0.35, dark: 0.16 },
  rain: { fog: 0.0075, clouds: 0.9, rain: 0.55, wind: 0.5, dark: 0.34 },
  'heavy-rain': { fog: 0.011, clouds: 1, rain: 1, wind: 0.8, dark: 0.46 },
  fog: { fog: 0.032, clouds: 0.6, rain: 0, wind: 0.12, dark: 0.2 },
  storm: { fog: 0.013, clouds: 1, rain: 1, wind: 1.1, dark: 0.55 },
  snow: { fog: 0.016, clouds: 0.95, rain: 0, wind: 0.4, dark: 0.3 },
};

const hexColor = (c: string): Color => new Color(c);

export class Environment {
  readonly root = new Group();
  readonly sun = new DirectionalLight(0xfff2dc, 2.2);
  readonly hemi = new HemisphereLight(0x9db7d4, 0x3b3a34, 0.9);
  hour = 8.4;
  weather: WeatherType = 'clear';
  weatherBlend = { fog: 0.0016, clouds: 0.12, rain: 0, wind: 0.15, dark: 0 };
  nightFactor = 0;
  timeScale = 1;
  /** Game-minutes per real second. */
  minutesPerSecond = 1;
  private autoWeather = true;
  private weatherTimer = 150;
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly stars: Points<BufferGeometry, PointsMaterial>;
  private readonly sunSprite: Sprite;
  private readonly moonSprite: Sprite;
  private readonly clouds: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private readonly rain: LineSegments;
  private readonly snow: Points<BufferGeometry, PointsMaterial>;
  private readonly rainPositions: Float32Array;
  private readonly rainSpeeds: Float32Array;
  private readonly snowPositions: Float32Array;
  private readonly snowSpeeds: Float32Array;
  private readonly rng = new Rng(99117);
  private readonly tmpSunDir = new Vector3();
  private flashTimer = 0;
  private flash = 0;
  private elapsed = 0;
  private readonly fog: FogExp2;
  private readonly skyTop = new Color();
  private readonly skyHorizon = new Color();
  private readonly sunColor = new Color();
  private readonly fogColor = new Color();
  onThunder?: (intensity: number) => void;

  constructor() {
    this.fog = new FogExp2(0x9fb4c6, 0.002);
    this.root.name = 'environment';

    this.sky = new Mesh(
      new SphereGeometry(2600, 32, 20),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          topColor: { value: new Color('#3a7ab8') },
          horizonColor: { value: new Color('#a9c6dc') },
          sunColor: { value: new Color('#fff3d8') },
          sunDir: { value: new Vector3(0, 1, 0) },
          sunPower: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform vec3 topColor;
          uniform vec3 horizonColor;
          uniform vec3 sunColor;
          uniform vec3 sunDir;
          uniform float sunPower;
          void main() {
            vec3 dir = normalize(vDir);
            float h = clamp(dir.y, -0.2, 1.0);
            float t = pow(clamp(h, 0.0, 1.0), 0.42);
            vec3 col = mix(horizonColor, topColor, t);
            // Warm band hugging the horizon, then the sun halo and disc.
            float haze = pow(1.0 - clamp(h, 0.0, 1.0), 2.5);
            col = mix(col, horizonColor * 1.06, haze * 0.35);
            float sunAmount = max(dot(dir, normalize(sunDir)), 0.0);
            col += sunColor * pow(sunAmount, 6.0) * 0.35 * sunPower;
            col += sunColor * pow(sunAmount, 64.0) * 0.5 * sunPower;
            float disc = smoothstep(0.9985, 0.9995, sunAmount);
            col += sunColor * disc * 2.0 * sunPower;
            // Ground haze below the horizon.
            col = mix(col * 0.72, col, smoothstep(-0.15, 0.06, dir.y));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.root.add(this.sky);

    // Stars.
    const starGeo = new BufferGeometry();
    const starPos = new Float32Array(1600 * 3);
    const srng = new Rng(331);
    for (let i = 0; i < 1600; i++) {
      const v = new Vector3(srng.range(-1, 1), srng.range(0.02, 1), srng.range(-1, 1)).normalize().multiplyScalar(2200);
      starPos[i * 3] = v.x;
      starPos[i * 3 + 1] = v.y;
      starPos[i * 3 + 2] = v.z;
    }
    starGeo.setAttribute('position', new BufferAttribute(starPos, 3));
    this.stars = new Points(
      starGeo,
      new PointsMaterial({ color: 0xdfe8ff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    );
    this.stars.frustumCulled = false;
    this.root.add(this.stars);

    this.sunSprite = new Sprite(
      new SpriteMaterial({
        map: makeGlowTexture('255,238,205'),
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    );
    this.sunSprite.scale.setScalar(150);
    this.root.add(this.sunSprite);

    this.moonSprite = new Sprite(
      new SpriteMaterial({
        map: makeGlowTexture('200,215,245'),
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    this.moonSprite.scale.setScalar(90);
    this.root.add(this.moonSprite);

    // Clouds — large slowly drifting billboards high above the district.
    const cloudTex = makeCloudTexture();
    for (let i = 0; i < 14; i++) {
      const mat = new MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
        fog: false,
        side: 2,
      });
      const cloud = new Mesh(new PlaneGeometry(600, 600), mat);
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(200, 1200);
      cloud.position.set(Math.cos(a) * r, this.rng.range(240, 380), Math.sin(a) * r);
      cloud.rotation.x = -Math.PI / 2;
      cloud.rotation.z = this.rng.range(0, Math.PI * 2);
      cloud.renderOrder = -50;
      this.clouds.push(cloud);
      this.root.add(cloud);
    }

    // Rain streaks.
    const drops = 3200;
    this.rainPositions = new Float32Array(drops * 6);
    this.rainSpeeds = new Float32Array(drops);
    for (let i = 0; i < drops; i++) {
      this.resetRainDrop(i, 0, 0, true);
      this.rainSpeeds[i] = this.rng.range(38, 62);
    }
    const rainGeo = new BufferGeometry();
    rainGeo.setAttribute('position', new BufferAttribute(this.rainPositions, 3));
    this.rain = new LineSegments(
      rainGeo,
      new LineBasicMaterial({ color: 0xa9c3d8, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 10;
    this.root.add(this.rain);

    // Snow.
    const flakes = 2600;
    this.snowPositions = new Float32Array(flakes * 3);
    this.snowSpeeds = new Float32Array(flakes);
    for (let i = 0; i < flakes; i++) {
      this.snowPositions[i * 3] = this.rng.range(-70, 70);
      this.snowPositions[i * 3 + 1] = this.rng.range(0, 45);
      this.snowPositions[i * 3 + 2] = this.rng.range(-70, 70);
      this.snowSpeeds[i] = this.rng.range(1.2, 3.6);
    }
    const snowGeo = new BufferGeometry();
    snowGeo.setAttribute('position', new BufferAttribute(this.snowPositions, 3));
    this.snow = new Points(
      snowGeo,
      new PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.root.add(this.snow);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 260;
    this.sun.shadow.camera.left = -70;
    this.sun.shadow.camera.right = 70;
    this.sun.shadow.camera.top = 70;
    this.sun.shadow.camera.bottom = -70;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.root.add(this.sun, this.sun.target);
    this.root.add(this.hemi);
    this.updateSunAndSky(0, new Vector3());
  }

  get fogRef(): FogExp2 {
    return this.fog;
  }

  setAutoWeather(enable: boolean): void {
    this.autoWeather = enable;
  }

  setWeather(weather: WeatherType, immediate = false): void {
    this.weather = weather;
    if (immediate) this.weatherBlend = { ...WEATHER_PRESETS[weather] };
  }

  setTime(hour: number): void {
    this.hour = ((hour % 24) + 24) % 24;
  }

  /** 0 = deep night, 1 = full daylight. */
  get dayFactor(): number {
    return 1 - this.nightFactor;
  }

  get isWet(): boolean {
    return this.weather === 'rain' || this.weather === 'heavy-rain' || this.weather === 'storm';
  }

  get isStorm(): boolean {
    return this.weather === 'storm';
  }

  update(dt: number, playerPos: Vector3, cameraPos: Vector3): void {
    this.elapsed += dt;
    this.hour = (this.hour + (dt * this.minutesPerSecond * this.timeScale) / 60) % 24;

    // Automatic weather front.
    this.weatherTimer -= dt;
    if (this.autoWeather && this.weatherTimer <= 0) {
      const options: WeatherType[] = ['clear', 'clear', 'cloudy', 'cloudy', 'rain', 'fog', 'heavy-rain', 'storm'];
      this.setWeather(options[Math.floor(this.rng.next() * options.length)]);
      this.weatherTimer = this.rng.range(140, 300);
    }
    const target = WEATHER_PRESETS[this.weather];
    this.weatherBlend.fog = damp(this.weatherBlend.fog, target.fog, 0.7, dt);
    this.weatherBlend.clouds = damp(this.weatherBlend.clouds, target.clouds, 0.7, dt);
    this.weatherBlend.rain = damp(this.weatherBlend.rain, target.rain, 0.9, dt);
    this.weatherBlend.wind = damp(this.weatherBlend.wind, target.wind, 0.7, dt);
    this.weatherBlend.dark = damp(this.weatherBlend.dark, target.dark, 0.7, dt);

    this.updateSunAndSky(dt, playerPos);

    // Storm lightning.
    if (this.weather === 'storm') {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashTimer = this.rng.range(5, 16);
        this.flash = 1;
        this.onThunder?.(this.rng.range(0.5, 1));
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4);
    this.sun.intensity = this.sun.intensity + this.flash * 3;

    // Rain update.
    const rainAmount = this.weatherBlend.rain;
    this.rain.visible = this.isWet && rainAmount > 0.02;
    if (this.rain.visible) {
      const mat = this.rain.material as LineBasicMaterial;
      mat.opacity = 0.22 + rainAmount * 0.3;
      const wind = this.weatherBlend.wind;
      for (let i = 0; i < this.rainSpeeds.length; i++) {
        let x = this.rainPositions[i * 6];
        let y = this.rainPositions[i * 6 + 1];
        let z = this.rainPositions[i * 6 + 2];
        y -= this.rainSpeeds[i] * dt;
        x += wind * 12 * dt;
        if (y < cameraPos.y - 14) {
          this.resetRainDrop(i, cameraPos.x, cameraPos.z, false);
          x = this.rainPositions[i * 6];
          y = this.rainPositions[i * 6 + 1];
          z = this.rainPositions[i * 6 + 2];
        }
        this.rainPositions[i * 6] = x;
        this.rainPositions[i * 6 + 1] = y;
        this.rainPositions[i * 6 + 2] = z;
        this.rainPositions[i * 6 + 3] = x + wind * 0.3;
        this.rainPositions[i * 6 + 4] = y + 0.75 + this.rainSpeeds[i] * 0.02;
        this.rainPositions[i * 6 + 5] = z;
      }
      const attr = this.rain.geometry.getAttribute('position') as BufferAttribute;
      attr.needsUpdate = true;
    }

    this.snow.visible = this.weather === 'snow';
    if (this.snow.visible) {
      const attr = this.snow.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < this.snowSpeeds.length; i++) {
        let y = this.snowPositions[i * 3 + 1] - this.snowSpeeds[i] * dt;
        if (y < cameraPos.y - 6) {
          y = cameraPos.y + 26;
          this.snowPositions[i * 3] = cameraPos.x + this.rng.range(-60, 60);
          this.snowPositions[i * 3 + 2] = cameraPos.z + this.rng.range(-60, 60);
        }
        this.snowPositions[i * 3 + 1] = y;
        this.snowPositions[i * 3] += Math.sin(this.elapsed * 0.7 + i) * dt * 0.6;
      }
      attr.needsUpdate = true;
    }

    // Sky sphere / clouds follow the camera so they never clip the world.
    this.sky.position.copy(cameraPos);
    this.stars.position.copy(cameraPos);
    this.stars.rotation.y = this.elapsed * 0.002;
    for (const cloud of this.clouds) {
      cloud.position.x += this.weatherBlend.wind * dt * 4;
      cloud.position.z += this.weatherBlend.wind * dt * 1.5;
      if (cloud.position.x - cameraPos.x > 1300) cloud.position.x -= 2600;
      if (cloud.position.z - cameraPos.z > 1300) cloud.position.z -= 2600;
      const mat = cloud.material as MeshBasicMaterial;
      mat.opacity = 0.05 + this.weatherBlend.clouds * 0.42;
      mat.color.setRGB(0.82, 0.86, 0.9).multiplyScalar(1 - this.nightFactor * 0.75);
    }

    // Rain slightly lifts the fog and cools the ambient.
    this.fog.density = this.weatherBlend.fog;
    this.fog.color.copy(this.fogColor).lerp(new Color(0x5a6570), this.weatherBlend.dark * 0.4);
  }

  private resetRainDrop(i: number, cx: number, cz: number, randomY: boolean): void {
    const x = cx + this.rng.range(-65, 65);
    const z = cz + this.rng.range(-65, 65);
    const y = randomY ? this.rng.range(0, 45) : 30 + this.rng.range(0, 20);
    this.rainPositions[i * 6] = x;
    this.rainPositions[i * 6 + 1] = y;
    this.rainPositions[i * 6 + 2] = z;
    this.rainPositions[i * 6 + 3] = x;
    this.rainPositions[i * 6 + 4] = y + 0.8;
    this.rainPositions[i * 6 + 5] = z;
  }

  private updateSunAndSky(dt: number, playerPos: Vector3): void {
    const hour = this.hour;
    // Sun arc: rises at 06:00 in the east, sets at 20:00 in the west.
    const dayT = clamp((hour - 6) / 14, 0, 1);
    const altitude = Math.sin(dayT * Math.PI) * 1.05 - 0.05;
    const azimuth = Math.PI * (0.15 + dayT * 0.95);
    this.tmpSunDir.set(Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude), Math.sin(azimuth) * Math.cos(altitude) * 0.55).normalize();

    // Palette interpolation.
    let a = PALETTE[0];
    let b = PALETTE[PALETTE.length - 1];
    for (let i = 0; i < PALETTE.length - 1; i++) {
      if (hour >= PALETTE[i].hour && hour <= PALETTE[i + 1].hour) {
        a = PALETTE[i];
        b = PALETTE[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.hour - a.hour);
    const t = clamp((hour - a.hour) / span, 0, 1);
    this.skyTop.copy(hexColor(a.top)).lerp(hexColor(b.top), t);
    this.skyHorizon.copy(hexColor(a.horizon)).lerp(hexColor(b.horizon), t);
    this.sunColor.copy(hexColor(a.sun)).lerp(hexColor(b.sun), t);
    const ambient = a.ambient + (b.ambient - a.ambient) * t;
    const sunI = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;

    this.nightFactor = clamp(1 - smoothstep(-0.12, 0.22, altitude) * 1.15, 0, 1);
    if (hour > 20.6 || hour < 5.4) this.nightFactor = Math.max(this.nightFactor, 0.92);

    const overcast = clamp(this.weatherBlend.clouds, 0, 1);
    this.skyTop.lerp(new Color(0x5b646d), overcast * 0.55).lerp(new Color(0x0a0e14), this.weatherBlend.dark * 0.6);
    this.skyHorizon.lerp(new Color(0x7f878e), overcast * 0.5).lerp(new Color(0x14181d), this.weatherBlend.dark * 0.55);
    this.sunColor.lerp(new Color(0xa9b6c2), overcast * 0.6);

    const uniforms = this.sky.material.uniforms;
    (uniforms.topColor.value as Color).copy(this.skyTop);
    (uniforms.horizonColor.value as Color).copy(this.skyHorizon);
    (uniforms.sunColor.value as Color).copy(this.sunColor);
    (uniforms.sunDir.value as Vector3).copy(this.tmpSunDir);
    (uniforms.sunPower.value as number) = (1 - overcast * 0.75) * (1 - this.nightFactor * 0.9);

    this.fogColor.copy(this.skyHorizon).lerp(this.skyTop, 0.25);
    this.fog.color.copy(this.fogColor);

    // Sun / moon sprites.
    this.sunSprite.position.copy(this.tmpSunDir).multiplyScalar(1900).add(playerPos);
    this.sunSprite.material.opacity = clamp(1 - overcast * 0.9, 0, 1) * (1 - this.nightFactor);
    this.sunSprite.scale.setScalar(180 + this.nightFactor * 50);
    this.moonSprite.position.copy(this.tmpSunDir).multiplyScalar(-1900).add(playerPos);
    this.moonSprite.material.opacity = this.nightFactor * (1 - overcast * 0.7);
    this.stars.material.opacity = Math.max(0, this.nightFactor - overcast * 0.6) * 0.9;

    // Directional light follows the player so shadows stay sharp.
    const lightDir = this.tmpSunDir.clone();
    if (lightDir.y < 0.02) lightDir.set(-lightDir.x, 0.25, -lightDir.z).normalize();
    this.sun.position.copy(playerPos).add(lightDir.clone().multiplyScalar(120));
    this.sun.target.position.copy(playerPos);
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = sunI * (1 - overcast * 0.55) * (1 - this.nightFactor * 0.72) + this.flash * 2;
    this.hemi.color.copy(this.skyHorizon).lerp(new Color(0xffffff), 0.25);
    this.hemi.groundColor.setRGB(0.12, 0.12, 0.11);
    this.hemi.intensity = ambient * 0.5 * (1 - this.weatherBlend.dark * 0.3) + 0.04;

    void dt;
  }

  dispose(): void {
    this.root.traverse((obj) => {
      const mesh = obj as Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as MeshBasicMaterial | MeshBasicMaterial[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  }
}

function makeGlowTexture(rgb: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.18, `rgba(${rgb},0.95)`);
  g.addColorStop(0.5, `rgba(${rgb},0.25)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeCloudTexture(): CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = new Rng(8123);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const x = size / 2 + rng.range(-70, 70);
    const y = size / 2 + rng.range(-45, 45);
    const r = rng.range(18, 62);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
