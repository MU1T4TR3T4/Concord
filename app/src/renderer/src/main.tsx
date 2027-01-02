import { createRoot } from 'react-dom/client';
import { App } from './App';
import './voice';
import './remote';
import './styles.css';

// Com "www" na frente o site abriria, mas a conta e as chamadas são do endereço principal.
if (location.hostname === 'www.concordgames.com.br') location.replace(location.href.replace('//www.', '//'));
else createRoot(document.getElementById('root')!).render(<App />);
