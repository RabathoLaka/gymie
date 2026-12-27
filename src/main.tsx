import {createRoot} from 'react-dom/client';
import App from './App';
import { migrateV13 } from './utils/v13Import';
import './index.css';

const result = import.meta.env.VITE_HOUSEHOLD_SERVER === 'true' ? { status:'private', message:'' } : migrateV13();
const root = createRoot(document.getElementById('root')!);
if (result.status === 'error') {
  root.render(<main className="mx-auto max-w-md p-6 bg-white text-slate-900">
    <h1 className="text-xl font-bold">Your data needs attention</h1>
    <p className="my-4">{result.message}</p>
    <button className="min-h-11 rounded-lg bg-blue-600 px-4 text-white" onClick={()=>location.reload()}>Try again</button>
  </main>);
} else root.render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache:'none' }).then(reg => {
    const update = () => { if (navigator.onLine) void reg.update().catch(()=>{}); };
    update();
    document.addEventListener('visibilitychange', () => {if (!document.hidden) update()});
  }).catch(() => window.dispatchEvent(new Event('gymie-offline-unavailable')));
}
