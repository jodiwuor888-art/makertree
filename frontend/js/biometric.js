/**
 * UNIVERSAL BIOMETRIC & FIDO2/WEBAUTHN CLIENT (biometric.js)
 * Implements W3C Web Authentication Standard with Server Challenge Verification.
 * Supports:
 * - Android Fingerprint & BiometricPrompt
 * - iPhone & iPad Face ID / Touch ID
 * - Windows Hello (Fingerprint, Facial Recognition, PIN)
 * - macOS Touch ID & Secure Enclave
 * - External USB/NFC/BLE FIDO2 Security Keys (YubiKey, Titan, Feitian)
 *
 * Privacy Guarantees:
 * - NO raw biometric patterns are EVER sent or stored on the server.
 * - Hardware authenticators verify user biometrics locally on the secure enclave.
 * - Only asymmetric public keys and signature counters are stored on the server.
 */

const BiometricAuth = {
  STORAGE_KEY: 'smart_shop_biometric_device',

  // Check if browser/hardware supports WebAuthn
  async isAvailable() {
    return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  },

  // Check if device has built-in platform sensor (fingerprint, Face ID, Windows Hello)
  async isPlatformSensorAvailable() {
    if (!window.PublicKeyCredential) return false;
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return false;
    } catch {
      return false;
    }
  },

  hasEnrolledCredential() {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      return !!(stored && JSON.parse(stored)?.credentialId);
    } catch {
      return false;
    }
  },

  getEnrolledUser() {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  },

  /**
   * Enroll a new passkey credential with backend verification:
   * 1. Request random challenge from backend /api/auth/passkey/register-challenge
   * 2. Call navigator.credentials.create() locally
   * 3. Send public key and attestation to /api/auth/passkey/register
   */
  async enroll(username, userToken, displayName, deviceName = 'My Device', attachmentMode = 'any') {
    if (!(await this.isAvailable())) {
      throw new Error('WebAuthn Passkeys are not supported on this browser or platform.');
    }

    const baseUrl = (window.API && (window.API.BASE_URL || API_CONFIG?.BASE_URL)) || (typeof API_CONFIG !== 'undefined' ? API_CONFIG.BASE_URL : '/api');
    
    // Step 1: Request cryptographic registration challenge from backend
    const reqHeaders = { 'Content-Type': 'application/json' };
    const effectiveToken = userToken || (window.API && window.API.getAuthToken ? window.API.getAuthToken() : null);
    if (effectiveToken) {
      reqHeaders['Authorization'] = `Bearer ${effectiveToken}`;
    }

    const challengeUrl = `${baseUrl}/auth/passkey/register-challenge?username=${encodeURIComponent(username)}`;
    const challengeRes = await fetch(challengeUrl, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({ username: username })
    });

    if (!challengeRes.ok) {
      const errData = await challengeRes.json().catch(() => ({}));
      console.error('Registration challenge failed:', challengeRes.status, errData);
      throw new Error(errData.error || errData.message || `Could not obtain WebAuthn registration challenge from server (HTTP ${challengeRes.status}).`);
    }

    const challengeData = await challengeRes.json();
    const challengeBytes = this._base64ToArrayBuffer(challengeData.challenge);
    const userIdBytes = new TextEncoder().encode(username);

    // Ensure rp.id is the exact window.location.hostname to prevent WebAuthn domain security error
    const currentHost = window.location.hostname || 'localhost';

    // Dynamic authenticator selection
    const authenticatorSelection = {
      userVerification: 'preferred',
      residentKey: 'preferred'
    };

    if (attachmentMode === 'platform') {
      authenticatorSelection.authenticatorAttachment = 'platform';
    } else if (attachmentMode === 'cross-platform') {
      authenticatorSelection.authenticatorAttachment = 'cross-platform';
    }

    const createOptions = {
      publicKey: {
        challenge: challengeBytes,
        rp: {
          name: challengeData.rpName || 'Mama Velma Smart Shop',
          id: currentHost
        },
        user: {
          id: userIdBytes,
          name: username,
          displayName: displayName || username
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },   // ES256 (standard)
          { alg: -257, type: 'public-key' }, // RS256 (Windows Hello)
          { alg: -8, type: 'public-key' }    // Ed25519
        ],
        authenticatorSelection: authenticatorSelection,
        timeout: 60000,
        attestation: 'none'
      }
    };

    const credential = await navigator.credentials.create(createOptions);
    if (!credential) {
      throw new Error('Passkey registration was cancelled by user.');
    }

    const rawIdBase64 = this._arrayBufferToBase64(credential.rawId);
    const attestationBase64 = credential.response && credential.response.attestationObject
      ? this._arrayBufferToBase64(credential.response.attestationObject)
      : rawIdBase64;

    // Determine device label
    let detectedType = 'Device Passkey';
    if (attachmentMode === 'cross-platform') detectedType = 'Hardware Security Key (USB/NFC)';
    else if (await this.isPlatformSensorAvailable()) detectedType = 'Platform Biometrics (Fingerprint / Face ID / Hello)';

    // Step 3: Register credential on backend
    const regPayload = {
      username: username,
      credentialId: rawIdBase64,
      publicKey: attestationBase64,
      deviceName: deviceName || detectedType,
      authenticatorType: detectedType
    };

    const regRes = await fetch(`${baseUrl}/auth/passkey/register`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${userToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(regPayload)
    });

    if (!regRes.ok) {
      const err = await regRes.json();
      throw new Error(err.error || 'Server rejected passkey registration.');
    }

    const savedDevice = await regRes.json();

    // Cache locally for fast one-touch login
    const localCache = {
      username: username,
      displayName: displayName || username,
      credentialId: rawIdBase64,
      deviceName: deviceName,
      authenticatorType: detectedType,
      enrolledAt: new Date().toISOString()
    };
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(localCache));

    return savedDevice;
  },

  /**
   * Authenticate via Passkey:
   * 1. Get random challenge from backend /api/auth/passkey/auth-challenge
   * 2. Call navigator.credentials.get()
   * 3. Verify assertion on backend /api/auth/passkey/authenticate
   */
  async authenticate() {
    if (!(await this.isAvailable())) {
      throw new Error('WebAuthn is not supported on this browser or platform.');
    }

    const baseUrl = (window.API && (window.API.BASE_URL || API_CONFIG?.BASE_URL)) || (typeof API_CONFIG !== 'undefined' ? API_CONFIG.BASE_URL : '/api');
    const enrolled = this.getEnrolledUser();

    // Step 1: Request authentication challenge
    const challengeUrl = enrolled?.username
      ? `${baseUrl}/auth/passkey/auth-challenge?username=${encodeURIComponent(enrolled.username)}`
      : `${baseUrl}/auth/passkey/auth-challenge`;

    const challengeRes = await fetch(challengeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: enrolled?.username || '' })
    });
    if (!challengeRes.ok) {
      const errData = await challengeRes.json().catch(() => ({}));
      throw new Error(errData.error || errData.message || 'Unable to obtain biometric authentication challenge.');
    }

    const challengeData = await challengeRes.json();
    const challengeBytes = this._base64ToArrayBuffer(challengeData.challenge);

    const currentHost = window.location.hostname || 'localhost';

    const getOptions = {
      publicKey: {
        challenge: challengeBytes,
        rpId: currentHost,
        userVerification: 'preferred',
        timeout: 60000
      }
    };

    // If we have an enrolled credential locally, pass it as allowed
    if (enrolled && enrolled.credentialId) {
      getOptions.publicKey.allowCredentials = [{
        id: this._base64ToArrayBuffer(enrolled.credentialId),
        type: 'public-key',
        transports: ['internal', 'usb', 'nfc', 'ble', 'hybrid']
      }];
    }

    const assertion = await navigator.credentials.get(getOptions);
    if (!assertion) {
      throw new Error('Biometric authentication cancelled.');
    }

    const credIdBase64 = this._arrayBufferToBase64(assertion.rawId);
    const clientDataJSON = this._arrayBufferToBase64(assertion.response.clientDataJSON);
    const authenticatorData = this._arrayBufferToBase64(assertion.response.authenticatorData);
    const signature = this._arrayBufferToBase64(assertion.response.signature);

    // Step 3: Validate assertion with backend
    const authPayload = {
      credentialId: credIdBase64,
      clientDataJSON: clientDataJSON,
      authenticatorData: authenticatorData,
      signature: signature
    };

    const verifyRes = await fetch(`${baseUrl}/auth/passkey/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(authPayload)
    });

    if (!verifyRes.ok) {
      const err = await verifyRes.json();
      throw new Error(err.error || 'Biometric signature verification failed.');
    }

    const authResult = await verifyRes.json();
    
    // Update local cache user details
    const updated = {
      username: authResult.username,
      displayName: authResult.fullName || authResult.username,
      credentialId: credIdBase64,
      role: authResult.role,
      token: authResult.token
    };
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(updated));

    return authResult;
  },

  removeEnrollment() {
    localStorage.removeItem(this.STORAGE_KEY);
  },

  // Binary Conversion Utilities
  _arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  },

  _base64ToArrayBuffer(base64) {
    const binaryString = window.atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
};

window.BiometricAuth = BiometricAuth;
