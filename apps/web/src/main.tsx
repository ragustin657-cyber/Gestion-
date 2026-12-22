import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/charts/styles.css';
import { createTheme, MantineProvider, type MantineColorsTuple } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './auth/AuthContext';

// Bordó de la marca: el tono 6 es el principal (botones, enlaces, selección) y el 8 el de la barra superior
const bordo: MantineColorsTuple = ['#fcecee', '#f3d4d8', '#e6a7af', '#d97884', '#ce5061', '#c3364a', '#a52a3c', '#8a2232', '#701b29', '#56131f'];
const tema = createTheme({ primaryColor: 'bordo', colors: { bordo }, defaultRadius: 'sm', fontFamily: 'Inter, system-ui, sans-serif' });
const consultas = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={tema}>
      <Notifications position="top-right" />
      <QueryClientProvider client={consultas}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
