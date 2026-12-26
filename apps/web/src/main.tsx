import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import markUrl from '@assets/brand/peryton-mark.svg';
import './styles/global.scss';
import { App } from './App';

const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (iconLink) {
  iconLink.href = markUrl;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
