/**
 * BIOMETRIC & FINGERPRINT AUTHENTICATION (biometric.js)
 * Implements W3C Web Authentication API (WebAuthn / FIDO2)
 * Supports:
 * - Windows Hello (Fingerprint & Facial Recognition)
 * - Android Biometric (Fingerprint Sensor)
 * - Apple Touch ID & Face ID (iOS / macOS Safari & Chrome)
 */

const BiometricAuth = {
  STORAGE_KEY: 'smart_shop_biometric_cred',

  // Check if browser and device hardware support biometric authentication
  async isAvailable() {
    if (!window.PublicKeyCredential) return false;
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return true;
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

  // Enroll user's device authenticator (Fingerprint/Face ID)
  async enroll(username, userToken, displayName) {
    if (!(await this.isAvailable())) {
      throw new Error('Biometric authentication is not supported or not enabled on this device/browser.');
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const userId = new TextEncoder().encode(username);

    const createCredentialOptions = {
      publicKey: {
        challenge: challenge,
        rp: {
          name: 'Mama Velma Smart Shop',
          id: window.location.hostname
        },
        user: {
          id: userId,
          name: username,
          displayName: displayName || username
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },   // ES256
          { alg: -257, type: 'public-key' }  // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000,
        attestation: 'none'
      }
    };

    const credential = await navigator.credentials.create(createCredentialOptions);
    if (!credential) {
      throw new Error('Fingerprint enrollment was cancelled or failed.');
    }

    const credIdBase64 = this._arrayBufferToBase64(credential.rawId);
    
    // Store safe token pairing locally for fast one-touch login
    const enrollmentData = {
      username: username,
      displayName: displayName || username,
      credentialId: credIdBase64,
      token: userToken,
      enrolledAt: new Date().toISOString()
    };

    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(enrollmentData));
    return enrollmentData;
  },

  // Verify fingerprint / biometric sensor and sign in
  async authenticate() {
    if (!(await this.isAvailable())) {
      throw new Error('Biometric authentication is not available on this device.');
    }

    const enrolled = this.getEnrolledUser();
    if (!enrolled || !enrolled.credentialId) {
      throw new Error('No fingerprint registered on this device yet. Please sign in with password first to enroll.');
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const credIdBuffer = this._base64ToArrayBuffer(enrolled.credentialId);

    const getCredentialOptions = {
      publicKey: {
        challenge: challenge,
        allowCredentials: [{
          id: credIdBuffer,
          type: 'public-key',
          transports: ['internal']
        }],
        userVerification: 'required',
        timeout: 60000
      }
    };

    const assertion = await navigator.credentials.get(getCredentialOptions);
    if (!assertion) {
      throw new Error('Biometric verification cancelled.');
    }

    return enrolled;
  },

  removeEnrollment() {
    localStorage.removeItem(this.STORAGE_KEY);
  },

  // Helper conversions
  _arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  },

  _base64ToArrayBuffer(base64) {
    const binaryString = window.atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
};

window.BiometricAuth = BiometricAuth;
