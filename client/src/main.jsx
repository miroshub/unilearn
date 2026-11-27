import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
// bootstrap styles bundled with our code so no outside styles are needed
import 'bootstrap/dist/css/bootstrap.min.css';
import App from './App.jsx';

// only the public clerk key is here and the secret key stays on the server
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// start the react app with clerk around it
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ClerkProvider publishableKey={publishableKey}>
      <App />
    </ClerkProvider>
  </StrictMode>
);
