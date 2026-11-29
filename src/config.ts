import type { ImportMetaEnv } from 'vite';

declare global {
  interface ImportMetaEnv {
    readonly VITE_API_BASE_URL?: string;
  }
}

// A separate deploy must explicitly point at its Yandex Cloud API.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
