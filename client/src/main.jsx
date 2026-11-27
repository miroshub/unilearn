import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
// bootstrap styles, bundled with our code so the CSP can stay 'self' for stylesheets (D27)
import 'bootstrap/dist/css/bootstrap.min.css';
import App from './App.jsx';

// security 7.1.4: only the publishable clerk key is in the front end code (OWASP A05)
// its meant to be public. the secret key only lives on the server (server/.env and the render settings)
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// start the react app inside <div id="root"> in index.html with clerk wrapped around it
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ClerkProvider publishableKey={publishableKey}>
      <App />
    </ClerkProvider>
  </StrictMode>
);
