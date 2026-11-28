/**
 * UNIVERSAL BIOMETRIC & HARDWARE AUTHENTICATION (biometric.js)
 * Implements full W3C Web Authentication standard (WebAuthn / FIDO2)
 *
 * Supported Hardware Authenticators:
 * 1. Mobile Phones:
 *    - Android Fingerprint / BiometricPrompt
 *    - iPhone / iPad Touch ID & Face ID
 * 2. Laptops & Desktop PCs:
 *    - Windows Hello (Fingerprint sensor, PIN & Infrared Facial Recognition)
 *    - Apple Touch ID on MacBook / Magic Keyboard
 * 3. External Physical Hardware Keys:
 *    - USB Security Keys (YubiKey, Feitian, Nitrokey, Google Titan)
 *    - NFC Contactless Smartcards & Security Badges
 *    - Bluetooth (BLE) security tokens
 */

const BiometricAuth = {
  STORAGE_KEY: 'smart_shop_biometric_cred',

  // Check if browser supports WebAuthn
  async isAvailable() {
    return !!(window.PublicKeyCredential && navigator.credentials);
  },

  // Check if platform authenticator (built-in fingerprint/face sensor) exists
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
   * Enroll authenticator:
   * @param {string} username
   * @param {string} userToken
   * @param {string} displayName
   * @param {string} attachmentMode - 'any' (allows hardware USB/NFC or built-in sensor) | 'platform' (phone/laptop sensor) | 'cross-platform' (USB security key)
   */
  async enroll(username, userToken, displayName, attachmentMode = 'any') {
    if (!(await this.isAvailable())) {
      throw new Error('WebAuthn / Biometric authentication is not supported on this browser.');
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const userId = new TextEncoder().encode(username);

    // Build authenticatorSelection dynamically based on target hardware
    const authenticatorSelection = {
      userVerification: 'preferred', // Allows fingerprint, face, or hardware key PIN/touch
      residentKey: 'preferred'
    };

    if (attachmentMode === 'platform') {
      authenticatorSelection.authenticatorAttachment = 'platform'; // Phone/Laptop sensor only
    } else if (attachmentMode === 'cross-platform') {
      authenticatorSelection.authenticatorAttachment = 'cross-platform'; // USB/NFC Hardware Key only
    }
    // If 'any', authenticatorAttachment is omitted so browser presents all available options (USB key, phone via QR/Bluetooth, or laptop fingerprint)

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
          { alg: -7, type: 'public-key' },   // ES256 (standard for mobile & laptops)
          { alg: -257, type: 'public-key' }, // RS256 (Windows Hello & corporate hardware keys)
          { alg: -8, type: 'public-key' }    // Ed25519 (Modern hardware security keys)
        ],
        authenticatorSelection: authenticatorSelection,
        timeout: 60000,
        attestation: 'none'
      }
    };

    const credential = await navigator.credentials.create(createCredentialOptions);
    if (!credential) {
      throw new Error('Biometric or hardware registration was cancelled.');
    }

    const credIdBase64 = this._arrayBufferToBase64(credential.rawId);

    const enrollmentData = {
      username: username,
      displayName: displayName || username,
      credentialId: credIdBase64,
      token: userToken,
      authenticatorType: attachmentMode === 'cross-platform' ? 'Hardware Key (USB/NFC)' : 'Biometric Sensor (Phone/Laptop)',
      enrolledAt: new Date().toISOString()
    };

    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(enrollmentData));
    return enrollmentData;
  },

  // Authenticate using any registered credential (fingerprint, face, or USB/NFC hardware key)
  async authenticate() {
    if (!(await this.isAvailable())) {
      throw new Error('Biometric & Hardware authentication is not available on this browser.');
    }

    const enrolled = this.getEnrolledUser();
    if (!enrolled || !enrolled.credentialId) {
      throw new Error('No biometric or hardware key registered on this device yet. Please sign in with password first to enroll.');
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
          transports: ['internal', 'usb', 'nfc', 'ble', 'hybrid'] // Supports phone sensors, laptops, USB, and NFC
        }],
        userVerification: 'preferred',
        timeout: 60000
      }
    };

    const assertion = await navigator.credentials.get(getCredentialOptions);
    if (!assertion) {
      throw new Error('Authentication cancelled.');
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
