import { useEffect, useState } from 'react';
import { useStore } from '../store/store.tsx';
import { saveFile } from '../store/share.ts';
import { makeBackup } from '../store/backup.ts';
import { Icon } from './Icon.tsx';
import { Modal } from './ui.tsx';

// Safari clears a website's saved data after about a week without a visit. On the home screen it stays, so that's where a season belongs.
interface PromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let waiting: PromptEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); waiting = e as PromptEvent; window.dispatchEvent(new Event('rinkside:installable')); });

const isApple = () => /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const KEY = 'rinkside:install';

export function InstallHint({ always = false }: { always?: boolean }) {
  const { data } = useStore();
  const [, tick] = useState(0);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(() => { try { return localStorage.getItem(KEY) === 'done'; } catch { return false; } });
  useEffect(() => {
    const on = () => tick((x) => x + 1);
    window.addEventListener('rinkside:installable', on);
    return () => window.removeEventListener('rinkside:installable', on);
  }, []);
  const apple = isApple();
  if (installed() || (!apple && !waiting) || (gone && !always)) return null;
  const done = () => { setOpen(false); setGone(true); try { localStorage.setItem(KEY, 'done'); } catch { /* private mode */ } };
  const start = async () => {
    if (apple) { setOpen(true); return; }
    const p = waiting;
    if (!p) return;
    await p.prompt();
    if ((await p.userChoice).outcome === 'accepted') done();
    waiting = null;
    tick((x) => x + 1);
  };
  const saved = data.plans.length > 0 || data.seasons.length > 0 || data.customDrills.length > 0;
  const backup = async () => void saveFile((await makeBackup(data)).file);
  return (
    <>
      <div className="ask ask-quiet install">
        <Icon name="download" />
        <span><b>Put Rinkside on your home screen.</b> <span>{apple ? 'Safari can clear a site you haven’t opened in a week. The home screen version keeps your season, and opens without signal.' : 'It opens like an app, and without signal at the rink.'}</span></span>
        <button className="btn" onClick={() => void start()}>{apple ? 'Show me how' : 'Add it'}</button>
        {!always && <button className="btn btn-ghost btn-icon" onClick={done} aria-label="Not now"><Icon name="x" size={18} /></button>}
      </div>
      {open && (
        <Modal title="Put it on your home screen" onClose={() => setOpen(false)}>
          <ol className="install-steps">
            {saved && <li><span><b>Save a backup first.</b> The home screen version starts empty, so you’ll bring your plans over.</span><button className="btn" onClick={backup}><Icon name="download" size={18} />Save backup</button></li>}
            <li><span><b>Tap Share</b> <Icon name="share" size={18} /> in Safari. If you don’t see it, tap the three dots first.</span></li>
            <li><span><b>Tap Add to Home Screen</b>, then Add.</span></li>
            <li><span><b>Open Rinkside from your home screen</b> from now on.{saved ? ' Go to Settings, tap Restore a backup, and pick the file you saved.' : ''}</span></li>
          </ol>
          <div className="row-actions"><button className="btn btn-primary btn-lg" onClick={done}>Got it</button></div>
        </Modal>
      )}
    </>
  );
}
