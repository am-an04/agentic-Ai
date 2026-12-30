import AccountGate from './components/AccountGate';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AccountGate><App /></AccountGate>
  </React.StrictMode>
);
