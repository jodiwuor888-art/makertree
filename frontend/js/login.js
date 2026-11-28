/**
 * LOGIN & AUTHENTICATION CONTROLLER (login.js)
 * Dedicated to Admin Authentication:
 * - Password Authentication (Username/Email & Password)
 * - Biometric / Passkey Authentication (W3C WebAuthn / FIDO2)
 * - Rate Limiting & Lockout Handling
 */

let lockoutTimerInterval = null;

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
      lockoutText.innerHTML = `${message || 'Too many failed login attempts.'} <strong>Locked for ${formatted}</strong>.`;
      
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

  // 1. Password-Based Authentication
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

      const user = await window.API.login(username, password);

      // Offer biometric/passkey enrollment if supported and not yet registered on this browser
      if (window.BiometricAuth && await window.BiometricAuth.isAvailable() && !window.BiometricAuth.hasEnrolledCredential()) {
        try {
          const enrollPrompt = await Swal.fire({
            title: 'Enable Biometric Authentication?',
            html: `
              <div class="text-center p-2">
                <div class="d-flex justify-content-center gap-3 my-3">
                  <i class="bi bi-fingerprint text-info" style="font-size: 2.2rem;" title="Fingerprint / Face ID"></i>
                  <i class="bi bi-laptop text-primary" style="font-size: 2.2rem;" title="Windows Hello"></i>
                  <i class="bi bi-shield-check text-success" style="font-size: 2.2rem;" title="Passkey"></i>
                </div>
                <h6 class="fw-bold text-white mb-2">Sign in faster next time</h6>
                <p class="small text-muted mb-0">Use your fingerprint, Face ID, or Windows Hello. Your biometric credentials remain securely on this device.</p>
              </div>
            `,
            background: '#0F172A',
            color: '#F8FAFC',
            showCancelButton: true,
            confirmButtonText: '<i class="bi bi-fingerprint me-1"></i> Register Biometrics',
            cancelButtonText: 'Skip for now',
            confirmButtonColor: '#2563EB',
            cancelButtonColor: '#64748B'
          });

          if (enrollPrompt.isConfirmed) {
            const token = window.API.getAuthToken();
            await window.BiometricAuth.enroll(user.username, token, user.name || user.username, 'Admin Device', 'any');
            await Swal.fire({
              toast: true,
              position: 'top',
              icon: 'success',
              title: 'Biometric passkey registered successfully!',
              timer: 2000,
              showConfirmButton: false
            });
          }
        } catch (bErr) {
          console.warn('Biometric enrollment skipped:', bErr.message);
        }
      }

      window.location.replace('../index.html');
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
        submitBtn.innerHTML = '<i class="bi bi-box-arrow-in-right fs-5"></i><span>Sign In with Password</span>';
      }
    }
  });

  // 2. Biometric / Passkey Authentication (W3C WebAuthn)
  const bioBtn = document.getElementById('btn-biometric-login');
  const bioContainer = document.getElementById('biometric-login-container');
  const bioHint = document.getElementById('biometric-status-hint');

  const checkBiometricSupport = async () => {
    if (!window.BiometricAuth || !(await window.BiometricAuth.isAvailable())) {
      if (bioContainer) bioContainer.style.display = 'none';
      return;
    }

    if (window.BiometricAuth.hasEnrolledCredential()) {
      const enrolled = window.BiometricAuth.getEnrolledUser();
      if (bioHint && enrolled) {
        bioHint.innerHTML = `<span class="text-info fw-semibold">Biometrics active:</span> Passkey for <strong>${enrolled.displayName || enrolled.username}</strong>`;
      }
      if (bioBtn) {
        bioBtn.innerHTML = '<i class="bi bi-fingerprint fs-5"></i><span>Sign in with Biometrics</span>';
      }
    } else {
      if (bioHint) {
        bioHint.textContent = 'Supports Android Fingerprint, Apple Face/Touch ID, Windows Hello & Security Keys';
      }
    }
  };

  await checkBiometricSupport();

  bioBtn?.addEventListener('click', async () => {
    if (!window.BiometricAuth) return;

    if (!window.BiometricAuth.hasEnrolledCredential()) {
      if (window.Swal) {
        Swal.fire({
          title: 'Biometrics Not Yet Enrolled',
          html: `<p class="small text-muted mb-0">Please sign in with your password once. You will be prompted to register your fingerprint or device passkey for instant access.</p>`,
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
      bioBtn.disabled = true;
      bioBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span><span>Scanning Biometrics...</span>';

      const authResult = await window.BiometricAuth.authenticate();

      if (authResult.token) {
        window.API.setAuthToken(authResult.token);
      }

      if (window.Swal) {
        await Swal.fire({
          toast: true,
          position: 'top',
          icon: 'success',
          title: `Biometric authentication verified! Welcome back, ${authResult.fullName || authResult.username}`,
          timer: 1500,
          showConfirmButton: false
        });
      }

      window.location.replace('../index.html');
    } catch (err) {
      if (window.Swal) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'warning',
          title: err.message || 'Biometric authentication cancelled or failed.',
          timer: 3500,
          showConfirmButton: false
        });
      }
    } finally {
      bioBtn.disabled = false;
      await checkBiometricSupport();
    }
  });

  // =========================================================================
  // REGISTER NEW SHOP FORM
  // =========================================================================
  const registerShopForm = document.getElementById('register-shop-form');
  if (registerShopForm) {
    registerShopForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const name = document.getElementById('reg-shop-name').value.trim();
      const ownerName = document.getElementById('reg-owner-name').value.trim();
      const ownerEmail = document.getElementById('reg-owner-email').value.trim();
      const ownerPhone = document.getElementById('reg-owner-phone').value.trim();
      const username = document.getElementById('reg-username').value.trim();
      const password = document.getElementById('reg-password').value;

      const errorEl = document.getElementById('register-inline-error');
      const errorText = document.getElementById('register-inline-error-text');
      const submitBtn = document.getElementById('btn-register-submit');

      if (errorEl) errorEl.style.display = 'none';

      if (!name || !ownerName || !ownerEmail || !ownerPhone || !username || !password) {
        if (errorEl && errorText) {
          errorText.textContent = 'Please fill in all required fields.';
          errorEl.style.display = 'block';
        }
        return;
      }

      try {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Creating Account...';

        await window.API.registerShop({
          name,
          ownerName,
          ownerEmail,
          ownerPhone,
          username,
          password,
          businessType: 'Retail Store'
        });

        if (window.Swal) {
          await Swal.fire({
            title: 'Shop Account Created!',
            html: `Welcome, <strong>${ownerName}</strong>! Your shop <em>${name}</em> has been successfully registered. You are now signed in.`,
            icon: 'success',
            confirmButtonColor: '#10B981',
            confirmButtonText: 'Go to My Dashboard'
          });
        }

        window.location.replace('../index.html');

      } catch (err) {
        if (errorEl && errorText) {
          errorText.textContent = err.message || 'Shop registration failed. Please try again.';
          errorEl.style.display = 'block';
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-shop-window fs-5"></i> <span>Create My Shop Account</span>';
      }
    });
  }
});
