/** Conversation panel with speaker, paged lines and numbered choices. */
export interface DialogueOptionView {
  index: number;
  text: string;
}

export interface DialogueView {
  speaker: string;
  text: string;
  progress: string;
  options: DialogueOptionView[];
  hint: string;
}

export class DialogueUI {
  private readonly root = document.getElementById('dialogue')!;
  private readonly speakerEl = document.getElementById('dialogue-speaker')!;
  private readonly textEl = document.getElementById('dialogue-text')!;
  private readonly optionsEl = document.getElementById('dialogue-options')!;
  private readonly portraitEl = document.getElementById('dialogue-portrait')!;
  private readonly hintEl = document.getElementById('dialogue-hint')!;
  private readonly progressEl = document.getElementById('dialogue-progress')!;
  private onChoose: ((index: number) => void) | null = null;

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(view: DialogueView, onChoose: (index: number) => void): void {
    this.root.classList.remove('hidden');
    this.onChoose = onChoose;
    this.speakerEl.textContent = view.speaker;
    this.textEl.textContent = view.text;
    this.portraitEl.textContent = initials(view.speaker);
    this.hintEl.textContent = view.hint;
    this.progressEl.textContent = view.progress;
    this.optionsEl.innerHTML = '';
    for (const option of view.options) {
      const btn = document.createElement('button');
      btn.className = 'dialogue-option';
      btn.innerHTML = `<span class="opt-num">${option.index + 1}</span><span>${escapeHtml(option.text)}</span>`;
      btn.addEventListener('click', () => this.onChoose?.(option.index));
      this.optionsEl.appendChild(btn);
    }
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.onChoose = null;
  }
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter((p) => p.length > 0)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
