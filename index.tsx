import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  // StrictMode removed to prevent double-firing of effects in dev which messes with webcam/canvas sometimes
  // but fine for prod. Keeping it off for cleaner MediaPipe init in this demo.
  <App />
);
