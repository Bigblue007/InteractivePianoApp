import { Particle, ParticleContainer, Texture } from 'pixi.js';
import type { VisualFxStyle } from '../schemas/visualConfig.schema';
import { hexToPixiColor } from '../stageLayout';

const PARTICLE_POOL_SIZE = 240;

interface PoolEntry {
  readonly particle: Particle;
  active: boolean;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  baseScale: number;
}

function createSoftCircleTexture(): Texture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const center = size / 2;
    const gradient = ctx.createRadialGradient(center, center, 1, center, center, center);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.45)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

export class ParticleEffectsLayer {
  readonly container: ParticleContainer;
  private readonly texture: Texture;
  private readonly pool: PoolEntry[] = [];
  private cursor = 0;

  constructor() {
    this.texture = createSoftCircleTexture();
    this.container = new ParticleContainer({
      dynamicProperties: {
        position: true,
        color: true,
        vertex: true,
        rotation: false,
        uvs: false,
      },
    });

    for (let index = 0; index < PARTICLE_POOL_SIZE; index += 1) {
      const particle = new Particle({
        texture: this.texture,
        x: -100,
        y: -100,
        scaleX: 0.25,
        scaleY: 0.25,
        anchorX: 0.5,
        anchorY: 0.5,
        alpha: 0,
        tint: 0xffffff,
      });
      this.container.addParticle(particle);
      this.pool.push({
        particle,
        active: false,
        vx: 0,
        vy: 0,
        life: 0,
        decay: 1,
        baseScale: 0.25,
      });
    }
  }

  spawn(x: number, y: number, colorHex: string, fxStyle: VisualFxStyle): void {
    if (fxStyle === 'clean') {
      return;
    }

    const count = fxStyle === 'rich' ? 11 : 5;
    const tint = hexToPixiColor(colorHex);
    const maxScale = fxStyle === 'rich' ? 0.48 : 0.3;

    for (let index = 0; index < count; index += 1) {
      const entry = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;
      if (!entry) {
        continue;
      }

      const scale = 0.16 + Math.random() * maxScale;
      entry.active = true;
      entry.vx = (Math.random() - 0.5) * (fxStyle === 'rich' ? 95 : 65);
      entry.vy = -(38 + Math.random() * (fxStyle === 'rich' ? 110 : 75));
      entry.life = 1;
      entry.decay = 1.4 + Math.random() * 1.1;
      entry.baseScale = scale;

      entry.particle.x = x + (Math.random() - 0.5) * 14;
      entry.particle.y = y;
      entry.particle.scaleX = scale;
      entry.particle.scaleY = scale;
      entry.particle.tint = tint;
      entry.particle.alpha = 0.92;
    }
  }

  update(dtSec: number): number {
    let activeCount = 0;
    for (let index = 0; index < this.pool.length; index += 1) {
      const entry = this.pool[index];
      if (!entry || !entry.active) {
        continue;
      }

      entry.life -= entry.decay * dtSec;
      if (entry.life <= 0) {
        entry.active = false;
        entry.particle.alpha = 0;
        continue;
      }

      entry.particle.x += entry.vx * dtSec;
      entry.particle.y += entry.vy * dtSec;
      entry.particle.alpha = entry.life;
      const scale = entry.baseScale * (0.4 + 0.6 * entry.life);
      entry.particle.scaleX = scale;
      entry.particle.scaleY = scale;
      activeCount += 1;
    }
    return activeCount;
  }

  destroyTexture(): void {
    if (!this.texture.destroyed) {
      this.texture.destroy(true);
    }
  }

  destroy(): void {
    if (!this.container.destroyed) {
      this.container.destroy({ children: true });
    }
    this.destroyTexture();
  }
}
