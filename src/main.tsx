import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import { Crash } from './components/Crash.tsx';
import { StoreProvider } from './store/store.tsx';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
    <StoreProvider>
      <App />
    </StoreProvider>
    </Crash>
  </StrictMode>,
);

if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Ask the browser to keep the coach's seasons instead of clearing them when storage runs low.
void navigator.storage?.persist?.().catch(() => false);
