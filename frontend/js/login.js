/**
 * LOGIN & AUTHENTICATION CONTROLLER (login.js)
 * Implements:
 * - Secure Password Authentication with Rate Limiting (Progressive delay / Lockout display)
 * - Show/Hide Password visibility toggle
 * - W3C WebAuthn Passkeys / Biometrics integration with server assertions
 * - Master Super Admin first-time setup
 * - Session & JWT management
 */

let isRegistrationLocked = false;
let lockoutTimerInterval = null;

function showAuthTab(tabName) {
  if (tabName === 'setup' && isRegistrationLocked) {
    if (window.Swal) {
      Swal.fire({
        title: 'Master Setup Locked',
        text: 'The system has already been claimed by a master Super Administrator. Registration is locked. Please sign in with your credentials or contact the system owner.',
        icon: 'info',
        confirmButtonColor: '#2563EB'
      });
    } else {
      alert('Master Setup is locked.');
    }
    tabName = 'login';
  }

  const tabs = ['login', 'setup'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-${t}-btn`);
    const pane = document.getElementById(`pane-${t}`);
    if (t === tabName) {
      btn?.classList.add('active');
      if (pane) pane.style.display = 'block';
    } else {
      btn?.classList.remove('active');
      if (pane) pane.style.display = 'none';
    }
  });
}

function lockRegistrationUI() {
  isRegistrationLocked = true;
  const setupBtn = document.getElementById('tab-setup-btn');
  if (setupBtn) {
    setupBtn.innerHTML = '<i class="bi bi-shield-check text-info"></i> Admin Status';
  }
  const setupBanner = document.getElementById('setup-required-notice');
  if (setupBanner) {
    setupBanner.className = 'alert alert-success py-2 px-3 small d-flex align-items-center mb-3';
    setupBanner.innerHTML = '<i class="bi bi-shield-check-fill fs-5 me-2 text-success"></i><div><strong>System Secured:</strong> Master Super Admin is claimed and system is locked. Sign in to your authorized workspace.</div>';
    setupBanner.classList.remove('d-none');
  }
  const setupLinkContainer = document.getElementById('login-setup-link-container');
  if (setupLinkContainer) {
    setupLinkContainer.innerHTML = '<p class="text-muted small mb-0"><i class="bi bi-shield-lock me-1 text-info"></i> Super Admin registered. Sign in with your authorized credentials.</p>';
  }
}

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
  const statusBadge = document.getElementById('backend-status-badge');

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

  // 1. Check health & setup requirement with Spring Boot backend
  if (window.API) {
    const isOnline = await window.API.checkHealth();
    if (statusBadge) {
      if (isOnline) {
        statusBadge.className = 'backend-status-pill status-online';
        statusBadge.innerHTML = '<i class="bi bi-circle-fill" style="font-size:0.45rem;"></i> System Online';
      } else {
        statusBadge.className = 'backend-status-pill status-offline';
        statusBadge.innerHTML = '<i class="bi bi-exclamation-triangle-fill" style="font-size:0.55rem;"></i> Server Offline (8080)';
      }
    }

    try {
      const setupInfo = await window.API.checkSetupStatus();
      if (setupInfo && setupInfo.setupRequired) {
        isRegistrationLocked = false;
        showAuthTab('setup');
        const setupBanner = document.getElementById('setup-required-notice');
        if (setupBanner) setupBanner.classList.remove('d-none');
      } else {
        lockRegistrationUI();
        showAuthTab('login');
      }
    } catch (err) {
      console.warn('Setup status check error:', err);
      showAuthTab('login');
    }
  }

  // 2. Handle Password-Based Login
  const loginForm = document.getElementById('login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const rememberMe = document.getElementById('login-remember-me')?.checked ?? true;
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
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Authenticating…';

      const user = await window.API.login(username, password);

      // Offer biometric/passkey enrollment if supported and not yet registered
      if (window.BiometricAuth && await window.BiometricAuth.isAvailable() && !window.BiometricAuth.hasEnrolledCredential()) {
        try {
          const enrollPrompt = await Swal.fire({
            title: 'Enable Fast Biometric Sign In?',
            html: `
              <div class="text-center p-2">
                <div class="d-flex justify-content-center gap-3 my-3">
                  <i class="bi bi-fingerprint text-info" style="font-size: 2.2rem;" title="Fingerprint / Face ID"></i>
                  <i class="bi bi-laptop text-primary" style="font-size: 2.2rem;" title="Windows Hello"></i>
                  <i class="bi bi-usb-drive text-warning" style="font-size: 2.2rem;" title="USB / NFC Hardware Key"></i>
                </div>
                <h6 class="fw-bold text-white mb-2">Sign in faster with your phone or PC</h6>
                <p class="small text-muted mb-0">Use your fingerprint, Face ID, Windows Hello, or USB security key. Your biometric data never leaves your device.</p>
              </div>
            `,
            background: '#0F172A',
            color: '#F8FAFC',
            showCancelButton: true,
            confirmButtonText: '<i class="bi bi-shield-check me-1"></i> Register This Device',
            cancelButtonText: 'Maybe later',
            confirmButtonColor: '#2563EB',
            cancelButtonColor: '#64748B'
          });

          if (enrollPrompt.isConfirmed) {
            const token = window.API.getAuthToken();
            await window.BiometricAuth.enroll(user.username, token, user.name || user.username, 'My Personal Device', 'any');
            await Swal.fire({
              toast: true,
              position: 'top',
              icon: 'success',
              title: 'Passkey registered successfully!',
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
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-box-arrow-in-right fs-5"></i><span>Sign In to Workspace</span>';
    }
  });

  // 3. Handle Password Reset Modal
  window.openResetPasswordModal = async function() {
    const currentUsername = document.getElementById('login-username')?.value.trim() || '';
    const { value: formValues } = await Swal.fire({
      title: 'Reset Password',
      background: '#0F172A',
      color: '#F8FAFC',
      html: `
        <div class="text-start p-2">
          <p class="small text-muted mb-3">Enter your registered username or email address and new password (minimum 8 characters).</p>
          <div class="mb-3">
            <label class="form-label small fw-bold text-white">Username or Email</label>
            <input id="swal-reset-id" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="${currentUsername}" required>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-bold text-white">New Password</label>
            <input id="swal-reset-pwd" type="password" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="Min 8 characters" required>
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Reset Password',
      confirmButtonColor: '#2563EB',
      cancelButtonColor: '#64748B',
      preConfirm: () => {
        const id = document.getElementById('swal-reset-id').value.trim();
        const pwd = document.getElementById('swal-reset-pwd').value;
        if (!id || !pwd || pwd.length < 8) {
          Swal.showValidationMessage('Please provide your username/email and a password of at least 8 characters.');
          return false;
        }
        return { identifier: id, newPassword: pwd };
      }
    });

    if (formValues) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formValues)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to reset password');

        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'success',
          title: 'Password updated! Please sign in.',
          showConfirmButton: false,
          timer: 3000
        });

        const userField = document.getElementById('login-username');
        const pwdField = document.getElementById('login-password');
        if (userField) userField.value = data.username || formValues.identifier;
        if (pwdField) {
          pwdField.value = formValues.newPassword;
          pwdField.focus();
        }
      } catch (err) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'error',
          title: err.message || 'Could not reset password.',
          timer: 3500
        });
      }
    }
  };

  // 4. Handle Master Super Admin Registration
  const setupForm = document.getElementById('setup-admin-form');
  setupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const fullName = document.getElementById('setup-fullname').value.trim();
    const email = document.getElementById('setup-email').value.trim();
    const username = document.getElementById('setup-username').value.trim();
    const password = document.getElementById('setup-password').value;
    const submitBtn = document.getElementById('btn-setup-submit');

    if (!username || !password || password.length < 8) {
      if (window.Swal) Swal.fire('Invalid Password', 'Master password must be at least 8 characters long.', 'warning');
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Registering Super Admin…';

      await window.API.setupAdmin(username, password, fullName, email);

      if (window.Swal) {
        await Swal.fire({
          title: 'Master Super Admin Created!',
          text: 'Your master administrative account is secured. Please sign in with your credentials.',
          icon: 'success',
          confirmButtonColor: '#2563EB',
          confirmButtonText: 'Proceed to Sign In'
        });
      }

      lockRegistrationUI();
      showAuthTab('login');

      const loginUserInput = document.getElementById('login-username');
      if (loginUserInput) loginUserInput.value = username;
      const loginPassInput = document.getElementById('login-password');
      if (loginPassInput) {
        loginPassInput.value = '';
        loginPassInput.focus();
      }
    } catch (err) {
      if (window.Swal) {
        Swal.fire('Setup Failed', err.message || 'Failed to initialize administrator.', 'error');
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-shield-lock-fill fs-5"></i><span>Register Master Super Admin</span>';
    }
  });

  // 5. Biometric / Passkey Verification (W3C WebAuthn)
  const bioBtn = document.getElementById('btn-biometric-login');
  const bioContainer = document.getElementById('biometric-login-container');
  const bioHint = document.getElementById('biometric-status-hint');

  const checkBiometricSupport = async () => {
    if (!window.BiometricAuth || !(await window.BiometricAuth.isAvailable())) {
      // Hide if browser doesn't support WebAuthn
      if (bioContainer) bioContainer.style.display = 'none';
      return;
    }

    if (window.BiometricAuth.hasEnrolledCredential()) {
      const enrolled = window.BiometricAuth.getEnrolledUser();
      if (bioHint && enrolled) {
        bioHint.innerHTML = `<span class="text-info fw-semibold">Ready:</span> One-touch passkey for <strong>${enrolled.displayName || enrolled.username}</strong>`;
      }
      if (bioBtn) {
        bioBtn.innerHTML = '<i class="bi bi-fingerprint fs-5"></i><span>Sign in with Passkey / Biometrics</span>';
      }
    } else {
      if (bioHint) {
        bioHint.textContent = 'Sign in with password once to enroll your fingerprint or security key on this device.';
      }
    }
  };

  checkBiometricSupport();

  bioBtn?.addEventListener('click', async () => {
    if (!window.BiometricAuth) return;

    if (!window.BiometricAuth.hasEnrolledCredential()) {
      if (window.Swal) {
        Swal.fire({
          title: 'Passkey Not Enrolled',
          html: `<p class="small text-muted mb-0">Please sign in with your username and password first. You can then enroll your fingerprint, Face ID, Windows Hello, or USB security key for fast one-touch login.</p>`,
          icon: 'info',
          background: '#0F172A',
          color: '#F8FAFC',
          confirmButtonColor: '#2563EB',
          confirmButtonText: 'Got It'
        });
      }
      return;
    }

    try {
      bioBtn.disabled = true;
      bioBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span><span>Verifying Biometric Sensor...</span>';

      const authResult = await window.BiometricAuth.authenticate();

      if (authResult.token) {
        window.API.setAuthToken(authResult.token);
      }

      if (window.Swal) {
        await Swal.fire({
          toast: true,
          position: 'top',
          icon: 'success',
          title: `Biometrics verified! Welcome back, ${authResult.fullName || authResult.username}`,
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
          title: err.message || 'Passkey verification cancelled or failed.',
          timer: 3500,
          showConfirmButton: false
        });
      }
    } finally {
      bioBtn.disabled = false;
      await checkBiometricSupport();
    }
  });
});
