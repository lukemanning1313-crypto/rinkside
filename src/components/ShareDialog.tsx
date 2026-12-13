import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal, toast } from './ui.tsx';
import { Icon } from './Icon.tsx';
import { isLocalHost } from '../store/share.ts';

export function ShareDialog({ url, title, text, photo, onClose }: { url: string; title: string; /** There's a photo that won't travel with it */ photo?: boolean; /** Plain version for a group chat */ text?: string; onClose: () => void }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, [url]);
  const canShare = typeof navigator.share === 'function';
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted">Scan with the iPad or phone camera to open it there, or send the link to your staff. Everything is inside the link: no account needed.</p>
      {photo && <p className="muted">Your photo stays on this device. Send that one separately.</p>}
      {svg ? <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="muted">This one is too big for a QR code. Use the link instead.</p>}
      {isLocalHost() && <p className="warn">You're running the app on this computer only, so other devices can't open this link yet. It works once the app is hosted.</p>}
      <div className="row-actions">
        <button className="btn btn-primary" onClick={async () => { await navigator.clipboard.writeText(url); toast('Link copied'); }}><Icon name="copy" />Copy link</button>
        {canShare && <button className="btn btn-ghost" onClick={() => navigator.share({ title, url }).catch(() => {})}><Icon name="share" />Send…</button>}
      </div>
      {text && (
        <details className="share-text">
          <summary>Or paste it in the group chat</summary>
          <pre>{text}</pre>
          <button className="btn" onClick={async () => { await navigator.clipboard.writeText(text); toast('Practice copied. Paste it anywhere.'); }}><Icon name="copy" />Copy as text</button>
        </details>
      )}
    </Modal>
  );
}
