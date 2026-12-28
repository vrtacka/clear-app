import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import './styles/app.css';
import { App } from './App';
import { registerServiceWorker } from './pwa';
import { start } from './state/store';

createRoot(document.getElementById('root')!).render(<App />);
void start();
void registerServiceWorker();
