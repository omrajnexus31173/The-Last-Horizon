/**
 * Universal interaction system: proximity + facing + line-of-sight checks,
 * one contextual prompt at a time, and a single E press to act.
 */
import type { CollisionWorld } from '../physics/Collision';

export type InteractionKind =
  | 'talk'
  | 'vehicle'
  | 'door'
  | 'examine'
  | 'use'
  | 'shop'
  | 'collect'
  | 'save';

export interface Interactable {
  id: string;
  kind: InteractionKind;
  label: string | (() => string);
  x: number;
  y: number;
  z: number;
  radius: number;
  enabled?: () => boolean;
  /** Optional: characters are at head height, doors at 1.2 m, pickups at 0.3 m. */
  aimY?: number;
  onInteract: () => void;
}

export interface InteractionTarget {
  item: Interactable;
  label: string;
  distance: number;
}

export class InteractionSystem {
  private items = new Map<string, Interactable>();
  current: InteractionTarget | null = null;

  register(item: Interactable): void {
    this.items.set(item.id, item);
  }

  unregister(id: string): void {
    this.items.delete(id);
  }

  clear(): void {
    this.items.clear();
  }

  get(id: string): Interactable | undefined {
    return this.items.get(id);
  }

  all(): Interactable[] {
    return [...this.items.values()];
  }

  /**
   * @param player position of the player's feet
   * @param yaw camera yaw (forward = -sin(yaw), -cos(yaw))
   */
  update(
    playerX: number,
    playerY: number,
    playerZ: number,
    yaw: number,
    collision: CollisionWorld,
  ): InteractionTarget | null {
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    let best: InteractionTarget | null = null;
    let bestScore = Infinity;
    const eyeY = playerY + 1.55;

    for (const item of this.items.values()) {
      if (item.enabled && !item.enabled()) continue;
      const dx = item.x - playerX;
      const dz = item.z - playerZ;
      const distance = Math.hypot(dx, dz);
      if (distance > item.radius) continue;
      const aimY = item.aimY ?? item.y + 1.1;
      const dy = aimY - eyeY;
      const flat = Math.max(0.001, Math.hypot(dx, dz));
      const dot = (dx / flat) * fwdX + (dz / flat) * fwdZ;
      // Very close interactions ignore facing so the prompt never feels stuck.
      if (distance > 1.4 && dot < 0.15) continue;
      // Line of sight from the player's eye to the interaction point.
      if (!collision.lineOfSight(playerX, eyeY, playerZ, item.x, aimY, item.z)) {
        // Allow pickups on the ground to be reached when the obstruction check
        // is marginal (e.g. a low kerb); otherwise skip.
        if (distance > 1.8) continue;
      }
      const score = distance - dot * 0.6 + Math.min(2, Math.abs(dy) * 0.18);
      if (score < bestScore) {
        bestScore = score;
        best = {
          item,
          label: typeof item.label === 'function' ? item.label() : item.label,
          distance,
        };
      }
    }
    this.current = best;
    return best;
  }

  interact(): boolean {
    if (!this.current) return false;
    this.current.item.onInteract();
    return true;
  }
}
