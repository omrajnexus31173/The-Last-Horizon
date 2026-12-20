import './styles.css';
import { Game } from './game/Game';

function showFatal(message: string): void {
  const overlay = document.getElementById('error-overlay');
  const text = document.getElementById('error-message');
  const loading = document.getElementById('loading');
  if (text) text.textContent = message;
  overlay?.classList.remove('hidden');
  loading?.classList.add('hidden');
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    showFatal('The game canvas element is missing from index.html.');
    return;
  }

  const reload = document.getElementById('error-reload');
  reload?.addEventListener('click', () => window.location.reload());

  const game = new Game(canvas);
  if (import.meta.env.DEV) {
    (window as unknown as { __eclipseGame?: Game }).__eclipseGame = game;
  }
  void game.boot().catch((err: unknown) => {
    console.error('[ECLIPSE] boot failed', err);
    showFatal(
      err instanceof Error
        ? `ECLIPSE failed to start: ${err.message}`
        : 'ECLIPSE failed to start because of an unexpected error.',
    );
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
