/**
 * UNIFIED ENTERPRISE AUTHENTICATION CONTROLLER (login.js)
 * Implements:
 * - One login page for all user roles (Super Admin, Shop Owner, Junior Admin, Cashier)
 * - Dynamic Role-Based Redirection:
 *     Super Admin -> System Control Center (pages/super-admin.html)
 *     Shop Owner  -> Shop Owner Dashboard (index.html)
 *     Junior Admin-> Assigned Shop Dashboard (index.html)
 * - FIDO2 / WebAuthn Biometric & Passkey Authentication (Fingerprint, Face ID, Windows Hello)
 * - Multi-Factor Authentication (MFA / 2FA) with 6-digit auto-advancing inputs
 * - Brute-force rate limiting with real-time countdown timer
 * - Multi-device passkey enrollment prompts
 * - Secure password reset with instant feedback
 */

let lockoutTimerInterval = null;
let pendingMfaData = null;

/**
 * Handle role-based redirect based on backend user payload
 */
function handleRoleRedirect(user) {
  const role = (user && user.role) ? user.role.toUpperCase() : 'CASHIER';
  const isPagesDir = window.location.pathname.includes('/pages/');

  if (role === 'SUPER_ADMIN') {
    window.location.replace(isPagesDir ? 'super-admin.html' : 'pages/super-admin.html');
  } else {
    // Shop Owner (ADMIN), Junior Admin, Cashier
    window.location.replace(isPagesDir ? '../index.html' : 'index.html');
  }
}

/**
 * Handle rate limit lockout countdown banner
 */
function handleLockout(retryAfterSeconds, message) {
  const lockoutBanner = document.getElementById('login-lockout-banner');
  const lockoutText = document.getElementById('lockout-message-text');
  const submitBtn = document.getElementById('btn-login-submit');

  if (lockoutBanner && lockoutText) {
    lockoutBanner.style.display = 'block';
    let remaining = retryAfterSeconds || 900;

    if (lockoutTimerInterval) clearInterval(lockoutTimerInterval);

    const updateTimer = () => {
      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;
      const formatted = `${minutes}m ${seconds < 10 ? '0' : ''}${seconds}s`;
      lockoutText.innerHTML = `${message || 'Account temporarily protected.'} <strong>Locked for ${formatted}</strong>.`;

      if (submitBtn) submitBtn.disabled = true;

      if (remaining <= 0) {
        clearInterval(lockoutTimerInterval);
        lockoutBanner.style.display = 'none';
        if (submitBtn) submitBtn.disabled = false;
      }
      remaining--;
    };

    updateTimer();
    lockoutTimerInterval = setInterval(updateTimer, 1000);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  // Password Visibility Toggle
  const togglePwdBtn = document.getElementById('btn-toggle-password');
  const pwdInput = document.getElementById('login-password');
  const toggleIcon = document.getElementById('pwd-toggle-icon');

  if (togglePwdBtn && pwdInput && toggleIcon) {
    togglePwdBtn.addEventListener('click', () => {
      const isPwd = pwdInput.type === 'password';
      pwdInput.type = isPwd ? 'text' : 'password';
      toggleIcon.className = isPwd ? 'bi bi-eye-slash text-info' : 'bi bi-eye';
    });
  }

  // =========================================================================
  // 1. PASSWORD SIGN IN FLOW
  // =========================================================================
  const loginForm = document.getElementById('login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('login-username')?.value.trim();
    const password = document.getElementById('login-password')?.value;
    const submitBtn = document.getElementById('btn-login-submit');
    const inlineError = document.getElementById('login-inline-error');
    const inlineErrorText = document.getElementById('login-inline-error-text');

    if (inlineError) inlineError.style.display = 'none';

    if (!username || !password) {
      if (inlineError && inlineErrorText) {
        inlineErrorText.textContent = 'Please enter both username and password.';
        inlineError.style.display = 'block';
      }
      return;
    }

    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Authenticating…';
      }

      const res = await window.API.login(username, password);

      // Check if MFA is required (e.g. for Super Admin or enrolled accounts)
      if (res && res.mfaRequired) {
        pendingMfaData = res;
        showMfaChallenge(res);
        return;
      }

      // Successful direct authentication
      await handleAuthSuccess(res);

    } catch (err) {
      console.error('Login error:', err);
      let errMsg = err.message || 'Invalid username or password.';

      if (err.status === 429 || (errMsg && errMsg.includes('locked'))) {
        handleLockout(900, errMsg);
      }

      if (inlineError && inlineErrorText) {
        inlineErrorText.textContent = errMsg;
        inlineError.style.display = 'block';
      }

      if (window.Swal) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'error',
          title: errMsg,
          showConfirmButton: false,
          timer: 3500,
          timerProgressBar: true
        });
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-box-arrow-in-right fs-5"></i><span>Sign In to Platform</span>';
      }
    }
  });

  // =========================================================================
  // 2. BIOMETRIC & FIDO2 / WEBAUTHN PASSKEY AUTHENTICATION
  // =========================================================================
  const scannerTrigger = document.getElementById('scanner-trigger');
  const touchBiometricBtn = document.getElementById('btn-touch-biometric');
  const scannerTitle = document.getElementById('scanner-title');
  const scannerSubtitle = document.getElementById('scanner-subtitle');
  const scannerIcon = document.getElementById('scanner-icon');

  const checkBiometricStatus = async () => {
    if (!window.BiometricAuth || !(await window.BiometricAuth.isAvailable())) {
      if (touchBiometricBtn) touchBiometricBtn.style.display = 'none';
      if (scannerSubtitle) scannerSubtitle.textContent = 'Biometrics not supported on this browser';
      return;
    }

    if (window.BiometricAuth.hasEnrolledCredential()) {
      const user = window.BiometricAuth.getEnrolledUser();
      if (scannerTitle) scannerTitle.textContent = `Welcome, ${user.displayName || user.username}`;
      if (scannerSubtitle) scannerSubtitle.innerHTML = '<span class="text-info fw-semibold">Passkey Ready</span> • Touch sensor to sign in';
      if (touchBiometricBtn) touchBiometricBtn.innerHTML = '<i class="bi bi-fingerprint me-1"></i> Quick Biometric Sign In';
    } else {
      if (scannerSubtitle) scannerSubtitle.textContent = 'Sign in with password once to register biometrics';
    }
  };

  await checkBiometricStatus();

  const triggerBiometricScan = async () => {
    if (!window.BiometricAuth) return;

    if (!window.BiometricAuth.hasEnrolledCredential()) {
      if (window.Swal) {
        Swal.fire({
          title: 'Enroll Biometric Passkey',
          html: `<p class="small text-muted mb-0">Sign in with your password first. You will then be prompted to register your fingerprint, Face ID, or Windows Hello for instant one-touch sign-in.</p>`,
          icon: 'info',
          background: '#0F172A',
          color: '#F8FAFC',
          confirmButtonColor: '#2563EB',
          confirmButtonText: 'Understood'
        });
      }
      return;
    }

    try {
      if (scannerTitle) scannerTitle.textContent = 'Scanning Sensor...';
      if (scannerIcon) scannerIcon.className = 'bi bi-arrow-repeat spinner-border spinner-border-sm text-info';

      const authResult = await window.BiometricAuth.authenticate();

      if (scannerTitle) scannerTitle.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill me-1"></i> Verified</span>';

      if (authResult.token) {
        window.API.setAuthToken(authResult.token);
      }

      await handleAuthSuccess({
        role: authResult.role || (authResult.user && authResult.user.role) || 'ADMIN',
        username: authResult.username,
        name: authResult.fullName || authResult.username
      });

    } catch (err) {
      console.warn('Biometric auth cancelled/failed:', err);
      if (scannerTitle) scannerTitle.textContent = 'Biometric Passkey Sign-In';
      if (window.Swal) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'warning',
          title: err.message || 'Biometric authentication was cancelled.',
          timer: 3500,
          showConfirmButton: false
        });
      }
    } finally {
      if (scannerIcon) scannerIcon.className = 'bi bi-fingerprint';
      await checkBiometricStatus();
    }
  };

  scannerTrigger?.addEventListener('click', triggerBiometricScan);
  touchBiometricBtn?.addEventListener('click', triggerBiometricScan);

  // =========================================================================
  // 3. MFA / 2FA VERIFICATION LOGIC
  // =========================================================================
  const mfaInputs = document.querySelectorAll('.mfa-digit-input');
  mfaInputs.forEach((input, index) => {
    input.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val.length === 1 && index < mfaInputs.length - 1) {
        mfaInputs[index + 1].focus();
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && index > 0) {
        mfaInputs[index - 1].focus();
      }
    });

    // Support pasting full 6-digit code
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const paste = (e.clipboardData || window.clipboardData).getData('text').trim();
      if (/^\d{6}$/.test(paste)) {
        paste.split('').forEach((digit, i) => {
          if (mfaInputs[i]) mfaInputs[i].value = digit;
        });
        mfaInputs[5].focus();
      }
    });
  });

  const mfaForm = document.getElementById('mfa-verify-form');
  mfaForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = Array.from(mfaInputs).map(i => i.value).join('');
    const mfaError = document.getElementById('mfa-inline-error');
    const mfaErrorText = document.getElementById('mfa-inline-error-text');
    const mfaSubmitBtn = document.getElementById('btn-mfa-submit');

    if (mfaError) mfaError.style.display = 'none';

    if (code.length !== 6) {
      if (mfaError && mfaErrorText) {
        mfaErrorText.textContent = 'Please enter all 6 digits.';
        mfaError.style.display = 'block';
      }
      return;
    }

    try {
      if (mfaSubmitBtn) {
        mfaSubmitBtn.disabled = true;
        mfaSubmitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Verifying Code...';
      }

      const mfaToken = pendingMfaData ? pendingMfaData.mfaToken : null;
      const username = pendingMfaData ? pendingMfaData.username : null;

      const user = await window.API.verifyMfa(mfaToken, code, username);
      await handleAuthSuccess(user);

    } catch (err) {
      if (mfaError && mfaErrorText) {
        mfaErrorText.textContent = err.message || 'Verification code failed. Please check your authenticator clock.';
        mfaError.style.display = 'block';
      }
    } finally {
      if (mfaSubmitBtn) {
        mfaSubmitBtn.disabled = false;
        mfaSubmitBtn.innerHTML = '<i class="bi bi-check-circle-fill fs-5"></i><span>Verify & Continue</span>';
      }
    }
  });

  document.getElementById('btn-cancel-mfa')?.addEventListener('click', () => {
    switchTab('tab-signin');
  });

  function showMfaChallenge(res) {
    switchTab('tab-mfa');
    setTimeout(() => {
      document.getElementById('mfa-1')?.focus();
    }, 200);
  }

  // =========================================================================
  // 4. POST-AUTHENTICATION & ENROLLMENT OFFER
  // =========================================================================
  async function handleAuthSuccess(user) {
    // Check if biometric enrollment can be offered
    if (window.BiometricAuth && await window.BiometricAuth.isAvailable() && !window.BiometricAuth.hasEnrolledCredential()) {
      try {
        const enrollPrompt = await Swal.fire({
          title: 'Register Biometric Access?',
          html: `
            <div class="text-center p-2">
              <div class="d-flex justify-content-center gap-3 my-3">
                <i class="bi bi-fingerprint text-info" style="font-size: 2.4rem;" title="Fingerprint / Touch ID"></i>
                <i class="bi bi-person-bounding-box text-primary" style="font-size: 2.4rem;" title="Face ID"></i>
                <i class="bi bi-shield-check text-success" style="font-size: 2.4rem;" title="FIDO2 Security Key"></i>
              </div>
              <h6 class="fw-bold text-white mb-2">Instant One-Touch Sign-In</h6>
              <p class="small text-muted mb-0">Use your device sensor (Face ID, Fingerprint, or Windows Hello). Your cryptographic passkey remains secure on this device.</p>
            </div>
          `,
          background: '#0F172A',
          color: '#F8FAFC',
          showCancelButton: true,
          confirmButtonText: '<i class="bi bi-fingerprint me-1"></i> Register My Device',
          cancelButtonText: 'Skip for now',
          confirmButtonColor: '#2563EB',
          cancelButtonColor: '#64748B'
        });

        if (enrollPrompt.isConfirmed) {
          const token = window.API.getAuthToken();
          await window.BiometricAuth.enroll(user.username, token, user.name || user.username, 'Primary Device', 'any');
          await Swal.fire({
            toast: true,
            position: 'top',
            icon: 'success',
            title: 'Biometric passkey enrolled successfully!',
            timer: 1800,
            showConfirmButton: false
          });
        }
      } catch (bErr) {
        console.warn('Biometric enrollment skipped:', bErr.message);
      }
    }

    // Role-based redirect
    handleRoleRedirect(user);
  }

  // =========================================================================
  // 5. REGISTER NEW SHOP
  // =========================================================================
  const registerForm = document.getElementById('register-shop-form');
  registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = document.getElementById('reg-shop-name')?.value.trim();
    const ownerName = document.getElementById('reg-owner-name')?.value.trim();
    const ownerEmail = document.getElementById('reg-owner-email')?.value.trim();
    const ownerPhone = document.getElementById('reg-owner-phone')?.value.trim();
    const username = document.getElementById('reg-username')?.value.trim();
    const password = document.getElementById('reg-password')?.value;

    const errorEl = document.getElementById('register-inline-error');
    const errorText = document.getElementById('register-inline-error-text');
    const submitBtn = document.getElementById('btn-register-submit');

    if (errorEl) errorEl.style.display = 'none';

    if (!name || !ownerName || !ownerEmail || !ownerPhone || !username || !password) {
      if (errorEl && errorText) {
        errorText.textContent = 'Please complete all required fields.';
        errorEl.style.display = 'block';
      }
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Creating Store...';

      const res = await window.API.registerShop({
        shopName: name,
        ownerName: ownerName,
        email: ownerEmail,
        phoneNumber: ownerPhone,
        username: username,
        password: password,
        businessType: 'Retail Store'
      });

      if (window.Swal) {
        await Swal.fire({
          title: 'Shop Registered Successfully!',
          html: `Welcome <strong>${ownerName}</strong>! Your shop <em>${name}</em> is now ready.`,
          icon: 'success',
          confirmButtonColor: '#10B981',
          confirmButtonText: 'Proceed to Dashboard'
        });
      }

      handleRoleRedirect(res.user || { role: 'ADMIN' });

    } catch (err) {
      if (errorEl && errorText) {
        errorText.textContent = err.message || 'Registration failed. Username or email may already be registered.';
        errorEl.style.display = 'block';
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-shop-window fs-5"></i><span>Create My Shop Account</span>';
    }
  });

  // =========================================================================
  // 6. PASSWORD RESET
  // =========================================================================
  const resetForm = document.getElementById('reset-password-form');
  resetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const identifier = document.getElementById('reset-identifier')?.value.trim();
    const newPassword = document.getElementById('reset-new-password')?.value;
    const confirmPassword = document.getElementById('reset-confirm-password')?.value;

    const errorEl = document.getElementById('reset-inline-error');
    const errorText = document.getElementById('reset-inline-error-text');
    const submitBtn = document.getElementById('btn-reset-submit');

    if (errorEl) errorEl.style.display = 'none';

    if (newPassword !== confirmPassword) {
      if (errorEl && errorText) {
        errorText.textContent = 'Passwords do not match. Please re-enter.';
        errorEl.style.display = 'block';
      }
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Updating...';

      await window.API.resetPassword(identifier, newPassword);

      if (window.Swal) {
        await Swal.fire({
          title: 'Password Updated!',
          text: 'Your password has been securely reset. Please sign in with your new password.',
          icon: 'success',
          confirmButtonColor: '#2563EB',
          confirmButtonText: 'Go to Sign In'
        });
      }

      switchTab('tab-signin');
      document.getElementById('login-username').value = identifier;
      document.getElementById('login-password').value = '';

    } catch (err) {
      if (errorEl && errorText) {
        errorText.textContent = err.message || 'Password reset failed.';
        errorEl.style.display = 'block';
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-shield-check fs-5"></i><span>Update Password</span>';
    }
  });

  function switchTab(targetId) {
    const triggerBtn = document.querySelector(`[data-bs-target="#${targetId}"]`);
    if (triggerBtn) {
      triggerBtn.click();
    } else {
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('show', 'active'));
      const target = document.getElementById(targetId);
      if (target) target.classList.add('show', 'active');
    }
  }
});
