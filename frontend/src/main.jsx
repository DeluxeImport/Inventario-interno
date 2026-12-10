import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import Toasts from './components/common/Toasts.jsx';
import BarraProgreso from './components/common/BarraProgreso.jsx';
import { ConfirmProvider } from './hooks/useConfirm.jsx';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/500.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './styles/index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ConfirmProvider>
      <BarraProgreso />
      <App />
      <Toasts />
    </ConfirmProvider>
  </React.StrictMode>
);
