import { defineStore } from 'pinia';
import { ref } from 'vue';
import { generateUUID } from '../utils/uuid';
import { generateKeyPair } from '../utils/crypto';

interface UserInfo {
    display_name?: string;
    [key: string]: unknown;
}

export const useAuthStore = defineStore('auth', () => {
  // Session ID
  const sessionId = ref<string>(sessionStorage.getItem('x_session_id') || '');

  // Keys
  const clientPublicKey = ref<string>(sessionStorage.getItem('client_public_key') || '');
  const clientPrivateKey = ref<string>(sessionStorage.getItem('client_private_key') || '');
  const serverPublicKey = ref<string>(sessionStorage.getItem('server_public_key') || '');

  // Tokens
  const accessToken = ref<string>(sessionStorage.getItem('access_token') || '');
  const refreshToken = ref<string>(sessionStorage.getItem('refresh_token') || '');

  // User Info
  const userInfo = ref<UserInfo | null>(null);

  // Initialize Session
  async function initSession() {
    if (!sessionId.value) {
      sessionId.value = generateUUID();
      sessionStorage.setItem('x_session_id', sessionId.value);
    }

    if (!clientPublicKey.value || !clientPrivateKey.value) {
      const keys = await generateKeyPair();
      clientPublicKey.value = keys.publicKey;
      clientPrivateKey.value = keys.privateKey;
      sessionStorage.setItem('client_public_key', keys.publicKey);
      sessionStorage.setItem('client_private_key', keys.privateKey);
      // Reset server key as we have new client keys
      serverPublicKey.value = '';
      sessionStorage.removeItem('server_public_key');
    }
  }

  function setServerPublicKey(key: string) {
    serverPublicKey.value = key;
    sessionStorage.setItem('server_public_key', key);
  }

  function setTokens(access: string, refresh: string) {
    accessToken.value = access;
    refreshToken.value = refresh;
    sessionStorage.setItem('access_token', access);
    sessionStorage.setItem('refresh_token', refresh);
  }

  function setUser(user: UserInfo) {
    userInfo.value = user;
  }

  function logout() {
    accessToken.value = '';
    refreshToken.value = '';
    userInfo.value = null;
    sessionStorage.removeItem('access_token');
    sessionStorage.removeItem('refresh_token');
    // We keep session_id and keys to avoid re-keying unnecessarily,
    // but typically logout clears user state.
  }

  return {
    sessionId,
    clientPublicKey,
    clientPrivateKey,
    serverPublicKey,
    accessToken,
    refreshToken,
    userInfo,
    initSession,
    setServerPublicKey,
    setTokens,
    setUser,
    logout
  };
});
