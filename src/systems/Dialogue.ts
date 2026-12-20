/**
 * Dialogue engine: condition-gated nodes, paged lines and branching options.
 * Effects reuse the mission Effect union so conversations can start missions,
 * change faction standing or trigger World Memory records.
 */
import type { Effect } from './Missions';

export interface DialogueCondition {
  flag?: string;
  noFlag?: string;
  missionComplete?: string;
  missionNotStarted?: string;
  minRelation?: number;
  maxRelation?: number;
  chapter?: number;
}

export interface DialogueOption {
  text: string;
  next?: string;
  effects?: Effect[];
  condition?: DialogueCondition;
  /** Only offered once per save. */
  once?: boolean;
}

export interface DialogueNode {
  id: string;
  /** A node is eligible when its condition passes; first eligible wins for entry. */
  condition?: DialogueCondition;
  lines: { speaker: string; text: string }[];
  options?: DialogueOption[];
  /** Auto-advance target when there are no options. */
  next?: string;
  end?: boolean;
}

export interface DialogueTree {
  npcId: string;
  speaker: string;
  start: string;
  /** Optional alternate entry points chosen by condition, in order. */
  entries?: string[];
  nodes: Record<string, DialogueNode>;
}

export interface DialogueContext {
  hasFlag(flag: string): boolean;
  missionComplete(id: string): boolean;
  missionStarted(id: string): boolean;
  relation(npcId: string): number;
  chapter: number;
  usedOnce(key: string): boolean;
  markOnce(key: string): void;
}

export interface DialogueRuntimeState {
  npcId: string;
  nodeId: string;
  lineIndex: number;
  treeId: string;
}

export interface DialogueCallbacks {
  onShow?: (state: DialogueRuntimeState, node: DialogueNode, optionCount: number) => void;
  onEffect?: (effects: Effect[], source: string) => void;
  onEnd?: () => void;
}

export function conditionPasses(
  cond: DialogueCondition | undefined,
  ctx: DialogueContext,
  npcId?: string,
): boolean {
  if (!cond) return true;
  if (cond.flag && !ctx.hasFlag(cond.flag)) return false;
  if (cond.noFlag && ctx.hasFlag(cond.noFlag)) return false;
  if (cond.missionComplete && !ctx.missionComplete(cond.missionComplete)) return false;
  if (cond.missionNotStarted && ctx.missionStarted(cond.missionNotStarted)) return false;
  if (cond.chapter !== undefined && ctx.chapter < cond.chapter) return false;
  if (cond.minRelation !== undefined && npcId && ctx.relation(npcId) < cond.minRelation) return false;
  return true;
}

export class DialogueSystem {
  active: DialogueRuntimeState | null = null;
  callbacks: DialogueCallbacks = {};
  private trees = new Map<string, DialogueTree>();
  private ctx: DialogueContext;

  constructor(trees: DialogueTree[], ctx: DialogueContext) {
    for (const tree of trees) this.trees.set(tree.npcId, tree);
    this.ctx = ctx;
  }

  setContext(ctx: DialogueContext): void {
    this.ctx = ctx;
  }

  isOpen(): boolean {
    return this.active !== null;
  }

  hasTree(npcId: string): boolean {
    return this.trees.has(npcId);
  }

  tree(npcId: string): DialogueTree | undefined {
    return this.trees.get(npcId);
  }

  /** Choose an entry node: explicit entries first, then condition-matched start. */
  entryNode(tree: DialogueTree): string {
    if (tree.entries) {
      for (const id of tree.entries) {
        const node = tree.nodes[id];
        if (node && conditionPasses(node.condition, this.ctx, tree.npcId)) return id;
      }
    }
    const start = tree.nodes[tree.start];
    if (start && conditionPasses(start.condition, this.ctx, tree.npcId)) return tree.start;
    // Fall back to the first node that passes.
    for (const node of Object.values(tree.nodes)) {
      if (conditionPasses(node.condition, this.ctx, tree.npcId)) return node.id;
    }
    return tree.start;
  }

  open(npcId: string): boolean {
    const tree = this.trees.get(npcId);
    if (!tree) return false;
    const nodeId = this.entryNode(tree);
    this.active = { npcId, nodeId, lineIndex: 0, treeId: tree.npcId };
    this.emit(tree);
    return true;
  }

  current(): { tree: DialogueTree; node: DialogueNode } | null {
    if (!this.active) return null;
    const tree = this.trees.get(this.active.npcId);
    if (!tree) return null;
    const node = tree.nodes[this.active.nodeId];
    if (!node) return null;
    return { tree, node };
  }

  /** Advance past the current line; returns true if the conversation continues. */
  advance(): boolean {
    const state = this.active;
    const current = this.current();
    if (!state || !current) return false;
    if (state.lineIndex < current.node.lines.length - 1) {
      state.lineIndex++;
      this.emit(current.tree);
      return true;
    }
    if (current.node.options && current.node.options.length > 0) {
      // Waiting for the player to choose.
      return true;
    }
    if (current.node.next) {
      this.goto(current.tree, current.node.next);
      return true;
    }
    this.close();
    return false;
  }

  options(): { option: DialogueOption; index: number }[] {
    const current = this.current();
    if (!current?.node.options) return [];
    const out: { option: DialogueOption; index: number }[] = [];
    current.node.options.forEach((option, index) => {
      if (option.condition && !conditionPasses(option.condition, this.ctx, this.active!.npcId)) return;
      if (option.once && this.ctx.usedOnce(`${this.active!.npcId}:${current.node.id}:${index}`)) return;
      out.push({ option, index });
    });
    return out;
  }

  choose(index: number): boolean {
    const current = this.current();
    const state = this.active;
    if (!current || !state) return false;
    const visible = this.options();
    const entry = visible[index];
    if (!entry) return false;
    const { option } = entry;
    const source = `dialogue:${current.tree.npcId}:${current.node.id}:${index}`;
    if (option.effects?.length) this.callbacks.onEffect?.(option.effects, source);
    if (option.once) this.ctx.markOnce(`${current.tree.npcId}:${current.node.id}:${entry.index}`);

    if (option.next) {
      this.goto(current.tree, option.next);
      return true;
    }
    this.close();
    return false;
  }

  private goto(tree: DialogueTree, nodeId: string): void {
    if (!this.active) return;
    const node = tree.nodes[nodeId];
    if (!node) {
      this.close();
      return;
    }
    this.active.nodeId = nodeId;
    this.active.lineIndex = 0;
    this.emit(tree);
  }

  close(): void {
    if (!this.active) return;
    this.active = null;
    this.callbacks.onEnd?.();
  }

  private emit(tree: DialogueTree): void {
    const node = this.current()?.node;
    if (!node || !this.active) return;
    this.callbacks.onShow?.(this.active, node, this.options().length);
    void tree;
  }
}
