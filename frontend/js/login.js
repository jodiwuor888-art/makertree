/**
 * LOGIN & AUTHENTICATION CONTROLLER (login.js)
 * Handles staff sign in, first-run administrator registration,
 * backend health checking, and JWT / session persistence.
 */

let isRegistrationLocked = false;

function showAuthTab(tabName) {
  if (tabName === 'setup' && isRegistrationLocked) {
    if (window.Swal) {
      Swal.fire({
        title: 'Registration Locked',
        text: 'The system has already been claimed by a registered Administrator. Registration is locked. Please sign in or contact your administrator.',
        icon: 'warning',
        confirmButtonColor: '#14213D'
      });
    } else {
      alert('Registration is locked. An administrator already controls the system.');
    }
    tabName = 'login';
  }

  const tabs = ['login', 'setup'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-${t}-btn`);
    const pane = document.getElementById(`pane-${t}`);
    if (t === tabName) {
      btn?.classList.add('active');
      pane?.classList.add('active');
    } else {
      btn?.classList.remove('active');
      pane?.classList.remove('active');
    }
  });
}

function lockRegistrationUI() {
  isRegistrationLocked = true;
  // Keep setup tab accessible so user can see admin status instead of disappearing
  const setupBtn = document.getElementById('tab-setup-btn');
  if (setupBtn) {
    setupBtn.innerHTML = '<i class="bi bi-shield-check text-emerald"></i> Admin Status';
  }
  const setupBanner = document.getElementById('setup-required-notice');
  if (setupBanner) {
    setupBanner.className = 'alert alert-success py-2 px-3 small d-flex align-items-center mb-3';
    setupBanner.innerHTML = '<i class="bi bi-shield-check-fill fs-5 me-2 text-emerald"></i><div><strong>Administrator Claimed:</strong> System is registered and secured. Sign in with your admin or staff credentials.</div>';
    setupBanner.classList.remove('d-none');
  }
  const setupLinkContainer = document.getElementById('login-setup-link-container');
  if (setupLinkContainer) {
    setupLinkContainer.innerHTML = '<p class="text-muted small mb-0"><i class="bi bi-shield-lock me-1 text-emerald"></i> Administrator registered and system secured. Sign in with your credentials.</p>';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const statusBadge = document.getElementById('backend-status-badge');

  // 1. Check health & setup requirement with Spring Boot backend
  if (window.API) {
    const isOnline = await window.API.checkHealth();
    if (statusBadge) {
      if (isOnline) {
        statusBadge.className = 'backend-status-pill status-online';
        statusBadge.innerHTML = '<i class="bi bi-circle-fill" style="font-size:0.5rem;"></i> System Online';
      } else {
        statusBadge.className = 'backend-status-pill status-offline';
        statusBadge.innerHTML = '<i class="bi bi-exclamation-triangle-fill" style="font-size:0.6rem;"></i> Server Offline (Port 8080)';
      }
    }

    try {
      const setupInfo = await window.API.checkSetupStatus();
      const urlParams = new URLSearchParams(window.location.search);
      const requestedTab = urlParams.get('tab');

      if (setupInfo && setupInfo.setupRequired) {
        // First run: Admin registration required
        isRegistrationLocked = false;
        showAuthTab('setup');
        const setupBanner = document.getElementById('setup-required-notice');
        if (setupBanner) setupBanner.classList.remove('d-none');
        
        if (window.Swal && !sessionStorage.getItem('setup_prompt_shown')) {
          sessionStorage.setItem('setup_prompt_shown', 'true');
          Swal.fire({
            title: 'Initial Administrator Setup Required',
            text: 'Welcome to Smart Shop! No administrator account is registered yet. Please register your primary Administrator account to gain full ownership of the system.',
            icon: 'info',
            confirmButtonColor: '#10B981',
            confirmButtonText: 'Register Administrator'
          });
        }
      } else {
        // Admin already registered: LOCK registration completely
        lockRegistrationUI();
        showAuthTab('login');
      }
    } catch (err) {
      console.warn('Could not check setup status:', err);
      showAuthTab('login');
    }
  }

  // 2. Handle Staff Sign In
  const loginForm = document.getElementById('login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = document.getElementById('btn-login-submit');
    const inlineError = document.getElementById('login-inline-error');
    const inlineErrorText = document.getElementById('login-inline-error-text');

    if (inlineError) inlineError.style.display = 'none';

    if (!username || !password) {
      if (inlineError && inlineErrorText) {
        inlineErrorText.textContent = 'Please enter both username and password.';
        inlineError.style.display = 'block';
      }
      if (window.Swal) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'warning',
          title: 'Please enter both username and password.',
          showConfirmButton: false,
          timer: 3000,
          timerProgressBar: true
        });
      }
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Signing in…';

      const user = await window.API.login(username, password);

      // Offer biometric/fingerprint/hardware key enrollment on this device if supported and not yet registered
      if (window.BiometricAuth && await window.BiometricAuth.isAvailable() && !window.BiometricAuth.hasEnrolledCredential()) {
        try {
          const enrollPrompt = await Swal.fire({
            title: 'Enable Fast Sign In?',
            html: `<div class="text-center">
                     <div class="d-flex justify-content-center gap-3 my-2">
                       <i class="bi bi-fingerprint text-emerald" style="font-size: 2.2rem;" title="Fingerprint / Face ID"></i>
                       <i class="bi bi-laptop text-primary" style="font-size: 2.2rem;" title="Windows Hello"></i>
                       <i class="bi bi-usb-drive text-warning" style="font-size: 2.2rem;" title="USB / NFC Hardware Key"></i>
                     </div>
                     <p class="mt-2 mb-1 fw-semibold text-navy">Phone, Laptop or USB Security Key</p>
                     <p class="mb-0 small text-muted">Register your fingerprint, Windows Hello, Face ID, or a physical USB/NFC security key for fast one-touch login.</p>
                   </div>`,
            showCancelButton: true,
            confirmButtonText: '<i class="bi bi-shield-check me-1"></i> Register Hardware / Fingerprint',
            cancelButtonText: 'Skip for now',
            confirmButtonColor: '#10B981',
            cancelButtonColor: '#6B7280'
          });

          if (enrollPrompt.isConfirmed) {
            const token = window.API.getAuthToken();
            const enrolledData = await window.BiometricAuth.enroll(user.username, token, user.name || user.username, 'any');
            await Swal.fire({
              toast: true,
              position: 'top',
              icon: 'success',
              title: `${enrolledData.authenticatorType || 'Hardware'} registered successfully!`,
              timer: 2000,
              showConfirmButton: false
            });
          }
        } catch (bErr) {
          console.warn('Biometric enrollment skipped/failed:', bErr.message);
        }
      } else if (window.Swal) {
        await Swal.fire({
          toast: true,
          position: 'top',
          title: `Welcome back, ${user.name || user.username}!`,
          icon: 'success',
          timer: 1500,
          showConfirmButton: false
        });
      }

      window.location.replace('../index.html');
    } catch (err) {
      const errMsg = err.message || 'Invalid username or password.';

      // 1. Reduced, non-intrusive compact toast popup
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

      // 2. Clear inline alert on the card
      if (inlineError && inlineErrorText) {
        inlineErrorText.textContent = errMsg;
        inlineError.style.display = 'block';
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-box-arrow-in-right fs-5"></i><span>Sign In to POS</span>';
    }
  });

  // 3. Handle Password Reset
  window.openResetPasswordModal = async function() {
    const currentUsername = document.getElementById('login-username')?.value.trim() || '';
    const { value: formValues } = await Swal.fire({
      title: 'Reset Administrator Password',
      html: `
        <div class="text-start p-2">
          <p class="small text-muted mb-3">Enter your administrator username or email and choose a new password (minimum 8 characters).</p>
          <div class="mb-3">
            <label class="form-label small fw-bold">Username or Email</label>
            <input id="swal-reset-id" class="form-control" value="${currentUsername}" required>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-bold">New Password</label>
            <input id="swal-reset-pwd" type="password" class="form-control" placeholder="Min 8 characters" required>
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Reset Password',
      confirmButtonColor: '#10B981',
      cancelButtonColor: '#64748B',
      preConfirm: () => {
        const id = document.getElementById('swal-reset-id').value.trim();
        const pwd = document.getElementById('swal-reset-pwd').value;
        if (!id || !pwd || pwd.length < 8) {
          Swal.showValidationMessage('Please provide your username/email and a password with at least 8 characters.');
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
          title: 'Password updated! Please sign in with your new password.',
          showConfirmButton: false,
          timer: 3500,
          timerProgressBar: true
        });

        const userField = document.getElementById('login-username');
        const pwdField = document.getElementById('login-password');
        if (userField) userField.value = data.username || formValues.identifier;
        if (pwdField) pwdField.value = formValues.newPassword;
        const inlineError = document.getElementById('login-inline-error');
        if (inlineError) inlineError.style.display = 'none';
      } catch (err) {
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'error',
          title: err.message || 'Could not reset password.',
          showConfirmButton: false,
          timer: 3500,
          timerProgressBar: true
        });
      }
    }
  };

  // 3. Handle First-Run Admin Registration
  const setupForm = document.getElementById('setup-admin-form');
  setupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const fullName = document.getElementById('setup-fullname').value.trim();
    const email = document.getElementById('setup-email').value.trim();
    const username = document.getElementById('setup-username').value.trim();
    const password = document.getElementById('setup-password').value;
    const submitBtn = document.getElementById('btn-setup-submit');

    if (!username || !password) {
      if (window.Swal) Swal.fire('Error', 'Username and password are required.', 'warning');
      return;
    }

    if (password.length < 8) {
      if (window.Swal) {
        Swal.fire('Password Too Short', 'Administrator password must be at least 8 characters long.', 'warning');
      }
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Registering admin…';

      await window.API.setupAdmin(username, password, fullName, email);

      if (window.Swal) {
        await Swal.fire({
          title: 'Administrator Created!',
          text: 'Your Administrator account has been successfully initialized. Please sign in with your credentials to access the POS system.',
          icon: 'success',
          confirmButtonColor: '#10B981',
          confirmButtonText: 'Proceed to Sign In'
        });
      }

      // Permanently lock registration on frontend
      lockRegistrationUI();

      // Switch to sign in tab and focus password
      showAuthTab('login');
      const loginUserInput = document.getElementById('login-username');
      if (loginUserInput) {
        loginUserInput.value = username;
      }
      const loginPassInput = document.getElementById('login-password');
      if (loginPassInput) {
        loginPassInput.value = '';
        loginPassInput.focus();
      }
    } catch (err) {
      if (window.Swal) {
        Swal.fire({
          title: 'Setup Failed',
          text: err.message || 'Failed to initialize administrator.',
          icon: 'error',
          confirmButtonColor: '#EF4444'
        });
      } else {
        alert(err.message || 'Setup failed');
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-shield-check fs-5"></i><span>Register Administrator</span>';
    }
  });

  // 4. Biometric / Fingerprint One-Touch Sign In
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
        bioHint.innerHTML = `<span class="text-emerald fw-semibold">Ready:</span> Quick sign in as <strong>${enrolled.displayName || enrolled.username}</strong>`;
      }
      if (bioBtn) {
        bioBtn.innerHTML = '<i class="bi bi-fingerprint fs-5"></i><span>Quick Sign In with Fingerprint</span>';
      }
    } else {
      if (bioHint) {
        bioHint.textContent = 'Sign in with password once to enroll your fingerprint on this device.';
      }
    }
  };

  checkBiometricSupport();

  bioBtn?.addEventListener('click', async () => {
    if (!window.BiometricAuth) return;

    if (!window.BiometricAuth.hasEnrolledCredential()) {
      if (window.Swal) {
        Swal.fire({
          title: 'Fingerprint Not Enrolled',
          html: `<p class="small text-muted mb-0">Please sign in with your username and password first. You will be prompted to enable one-touch Fingerprint login for this device.</p>`,
          icon: 'info',
          confirmButtonColor: '#10B981',
          confirmButtonText: 'Got It'
        });
      }
      return;
    }

    try {
      bioBtn.disabled = true;
      bioBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span><span>Scanning Fingerprint...</span>';

      const enrolled = await window.BiometricAuth.authenticate();

      // Restore session with stored token
      if (enrolled.token) {
        window.API.setAuthToken(enrolled.token);
      }

      if (window.Swal) {
        await Swal.fire({
          toast: true,
          position: 'top',
          icon: 'success',
          title: `Fingerprint verified! Welcome back, ${enrolled.displayName || enrolled.username}`,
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
          title: err.message || 'Fingerprint verification cancelled or failed.',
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
