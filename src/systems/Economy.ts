/**
 * Player economy: wallet, transaction ledger, inventory, properties and
 * businesses. Every state change goes through a transaction so the ledger in
 * the pause menu is always an honest record.
 */
import { ITEMS, PROPERTIES, type ItemId } from '../data/economy';

export interface LedgerEntry {
  id: string;
  amount: number;
  category: 'mission' | 'business' | 'purchase' | 'repair' | 'service' | 'sale' | 'pickup' | 'property';
  description: string;
  day: number;
  timestamp: number;
}

export interface InventoryEntry {
  id: ItemId;
  count: number;
}

export interface BusinessState {
  id: string;
  level: number;
  lastPayoutDay: number;
  totalEarned: number;
}

export interface EconomyState {
  money: number;
  ledger: LedgerEntry[];
  inventory: InventoryEntry[];
  properties: string[];
  businesses: BusinessState[];
}

export const createEconomyState = (): EconomyState => ({
  money: 1850,
  ledger: [],
  inventory: [
    { id: 'medkit', count: 2 },
    { id: 'coffee', count: 1 },
    { id: 'ticket', count: 1 },
  ],
  properties: ['safehouse'],
  businesses: [],
});

const MAX_LEDGER = 120;

export class Economy {
  state: EconomyState = createEconomyState();
  currentDay = 1;
  onLedger?: (entry: LedgerEntry) => void;

  get money(): number {
    return this.state.money;
  }

  canAfford(amount: number): boolean {
    return this.state.money >= amount;
  }

  /** Positive = income, negative = expense. Refuses to overdraw. */
  transact(amount: number, category: LedgerEntry['category'], description: string): boolean {
    const rounded = Math.round(amount);
    if (rounded < 0 && this.state.money + rounded < 0) return false;
    this.state.money += rounded;
    const entry: LedgerEntry = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amount: rounded,
      category,
      description,
      day: this.currentDay,
      timestamp: Date.now(),
    };
    this.state.ledger.unshift(entry);
    if (this.state.ledger.length > MAX_LEDGER) this.state.ledger.pop();
    this.onLedger?.(entry);
    return true;
  }

  earn(amount: number, description: string, category: LedgerEntry['category'] = 'mission'): void {
    if (amount <= 0) return;
    this.transact(amount, category, description);
  }

  spend(amount: number, description: string, category: LedgerEntry['category'] = 'purchase'): boolean {
    return this.transact(-Math.abs(amount), category, description);
  }

  // ---- Inventory ---------------------------------------------------------
  addItem(id: ItemId, count = 1): void {
    const def = ITEMS[id];
    if (!def) return;
    const entry = this.state.inventory.find((i) => i.id === id);
    if (entry) entry.count = Math.min(def.stack, entry.count + count);
    else this.state.inventory.push({ id, count: Math.min(def.stack, count) });
  }

  removeItem(id: ItemId, count = 1): boolean {
    const entry = this.state.inventory.find((i) => i.id === id);
    if (!entry || entry.count < count) return false;
    entry.count -= count;
    if (entry.count <= 0) this.state.inventory = this.state.inventory.filter((i) => i.id !== id);
    return true;
  }

  hasItem(id: ItemId, count = 1): boolean {
    const entry = this.state.inventory.find((i) => i.id === id);
    return !!entry && entry.count >= count;
  }

  itemCount(id: ItemId): number {
    return this.state.inventory.find((i) => i.id === id)?.count ?? 0;
  }

  inventory(): InventoryEntry[] {
    return this.state.inventory.filter((i) => i.count > 0);
  }

  // ---- Properties / businesses ------------------------------------------
  ownsProperty(id: string): boolean {
    return this.state.properties.includes(id);
  }

  buyProperty(id: string): boolean {
    const def = PROPERTIES[id];
    if (!def || this.ownsProperty(id)) return false;
    if (!this.spend(def.price, `Acquired ${def.name}`, 'property')) return false;
    this.state.properties.push(id);
    if (def.kind === 'business') {
      this.state.businesses.push({ id, level: 1, lastPayoutDay: this.currentDay, totalEarned: 0 });
    }
    return true;
  }

  business(id: string): BusinessState | undefined {
    return this.state.businesses.find((b) => b.id === id);
  }

  upgradeBusiness(id: string): boolean {
    const b = this.business(id);
    if (!b) return false;
    const cost = 6000 * b.level;
    if (!this.spend(cost, `Invested in ${PROPERTIES[id]?.name ?? id}`, 'property')) return false;
    b.level += 1;
    return true;
  }

  /**
   * Called once per in-game day. Returns the total paid out so the caller can
   * notify the player.
   */
  tickDailyIncome(day: number): { total: number; lines: string[] } {
    this.currentDay = day;
    let total = 0;
    const lines: string[] = [];
    for (const b of this.state.businesses) {
      const def = PROPERTIES[b.id];
      if (!def || day <= b.lastPayoutDay) continue;
      const days = Math.min(7, day - b.lastPayoutDay);
      const income = def.incomePerDay * b.level * days;
      b.lastPayoutDay = day;
      b.totalEarned += income;
      total += income;
      lines.push(`${def.name}: +A$${income.toLocaleString('en-US')}`);
    }
    if (total > 0) this.earn(total, 'Business revenue', 'business');
    return { total, lines };
  }

  serialize(): EconomyState {
    return JSON.parse(JSON.stringify(this.state)) as EconomyState;
  }

  deserialize(data: Partial<EconomyState> | null | undefined): void {
    const base = createEconomyState();
    if (!data || typeof data !== 'object') {
      this.state = base;
      return;
    }
    const money = Number(data.money);
    this.state = {
      money: Number.isFinite(money) ? Math.max(0, Math.round(money)) : base.money,
      ledger: Array.isArray(data.ledger)
        ? data.ledger.filter((e) => e && typeof e.description === 'string').slice(0, MAX_LEDGER)
        : [],
      inventory: Array.isArray(data.inventory)
        ? data.inventory.filter((i) => i && i.id in ITEMS && typeof i.count === 'number' && i.count > 0)
        : base.inventory,
      properties: Array.isArray(data.properties)
        ? data.properties.filter((p) => typeof p === 'string' && p in PROPERTIES)
        : base.properties,
      businesses: Array.isArray(data.businesses)
        ? data.businesses.filter((b) => b && typeof b.id === 'string')
        : [],
    };
  }
}
