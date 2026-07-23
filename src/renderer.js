import './index.css';
import './employee/employee.css';
import {
  signInWithPassword,
  signOut,
  getRestoredSession,
  isSupabaseConfigured,
  supabase,
} from './lib/auth.js';
import { formatAuthErrorForUi, logAuth } from './lib/auth-log.js';
import {
  saveTenantSlug,
  clearTenantSlug,
  normalizeTenantSlug,
  isValidTenantSlug,
  resolveTenantSlug,
  getSavedTenantSlug,
} from './lib/tenant.js';
import { createEmployeeApp } from './employee/shell.js';
import { createHrApp } from './hr/shell.js';

const workspaceView = document.querySelector('#workspace-view');
const loginView = document.querySelector('#login-view');
const submittingView = document.querySelector('#submitting-view');
const employeeView = document.querySelector('#employee-view');
const hrView = document.querySelector('#hr-view');

const workspaceForm = document.querySelector('#workspace-form');
const workspaceSlugInput = document.querySelector('#workspace-slug');
const workspaceError = document.querySelector('#workspace-error');
const loginWorkspaceLabel = document.querySelector('#login-workspace-label');
const changeWorkspaceBtn = document.querySelector('#change-workspace');

const form = document.querySelector('#login-form');
const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const emailError = document.querySelector('#email-error');
const passwordError = document.querySelector('#password-error');
const serverError = document.querySelector('#server-error');
const authDebug = document.querySelector('#auth-debug');
const authDebugLog = document.querySelector('#auth-debug-log');
const copyAuthDebugBtn = document.querySelector('#copy-auth-debug');
const submitBtn = document.querySelector('#submit-btn');
const btnLabel = submitBtn?.querySelector('.btn-label');
const btnLoading = submitBtn?.querySelector('.btn-loading');
const togglePasswordBtn = document.querySelector('#toggle-password');
const iconEye = togglePasswordBtn?.querySelector('.icon-eye');
const iconEyeOff = togglePasswordBtn?.querySelector('.icon-eye-off');

let employeeApp = null;
let hrApp = null;
let bootstrapped = false;
/** Prevents SIGNED_OUT handler from forcing login while switching workspace. */
let suppressSignedOutRedirect = false;

function showView(name) {
  workspaceView.hidden = name !== 'workspace';
  loginView.hidden = name !== 'login';
  submittingView.hidden = name !== 'submitting';
  employeeView.hidden = name !== 'employee';
  hrView.hidden = name !== 'hr';
}

function setFieldError(el, message) {
  if (!el) return;
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function setServerError(message) {
  if (!serverError) return;
  if (message) {
    serverError.textContent = message;
    serverError.hidden = false;
  } else {
    serverError.textContent = '';
    serverError.hidden = true;
  }
}

function setAuthDebug(logText) {
  if (!authDebug || !authDebugLog) return;
  if (logText) {
    authDebugLog.textContent = logText;
    authDebug.hidden = false;
  } else {
    authDebugLog.textContent = '';
    authDebug.hidden = true;
  }
}

function showAuthFailure(err, context = 'login') {
  const formatted = formatAuthErrorForUi(err);
  logAuth(`${context}.ui`, {
    message: formatted.message,
    logText: formatted.logText,
  }, 'error');
  setServerError(formatted.message);
  setAuthDebug(formatted.logText);
}

function setSubmitting(isSubmitting) {
  if (!submitBtn || !btnLabel || !btnLoading) return;
  submitBtn.disabled = isSubmitting;
  emailInput.disabled = isSubmitting;
  passwordInput.disabled = isSubmitting;
  togglePasswordBtn.disabled = isSubmitting;
  btnLabel.hidden = isSubmitting;
  btnLoading.hidden = !isSubmitting;
}

function destroyApps() {
  employeeApp?.destroy();
  employeeApp = null;
  hrApp?.destroy();
  hrApp = null;
}

function refreshLoginWorkspaceLabel() {
  const slug = resolveTenantSlug();
  if (loginWorkspaceLabel) {
    loginWorkspaceLabel.textContent = slug || '—';
  }
}

function goToWorkspaceScreen(prefill = true) {
  if (prefill && workspaceSlugInput) {
    workspaceSlugInput.value = resolveTenantSlug() || '';
  }
  setFieldError(workspaceError, null);
  showView('workspace');
  workspaceSlugInput?.focus();
}

function goToLoginScreen() {
  refreshLoginWorkspaceLabel();
  setServerError(null);
  setAuthDebug(null);
  showView('login');
  emailInput?.focus();
}

async function handleSignOut() {
  destroyApps();
  await signOut();
  form?.reset();
  setServerError(null);
  setAuthDebug(null);
  setFieldError(emailError, null);
  setFieldError(passwordError, null);
  window.location.hash = '';
  // Keep workspace slug; return to login for same company
  if (getSavedTenantSlug()) {
    goToLoginScreen();
  } else {
    goToWorkspaceScreen(false);
  }
}

function routeBySession(session) {
  destroyApps();

  const user = {
    email: session.email,
    fullName: session.fullName,
    id: session.userId,
    tenantRole: session.tenantRole,
  };

  const tenantName = session.tenantName || 'Yusentro';

  if (session.role === 'hr_manager') {
    showView('hr');
    hrApp = createHrApp({
      root: hrView,
      user,
      tenantName,
      tenantId: session.tenantId,
      onSignOut: handleSignOut,
    });
    return;
  }

  showView('employee');
  employeeApp = createEmployeeApp({
    root: employeeView,
    user,
    tenantName,
    tenantId: session.tenantId,
    onSignOut: handleSignOut,
  });
}

function validateLogin(email, password) {
  let ok = true;

  if (!email) {
    setFieldError(emailError, 'Email is required.');
    emailInput?.setAttribute('aria-invalid', 'true');
    ok = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFieldError(emailError, 'Please enter a valid email address.');
    emailInput?.setAttribute('aria-invalid', 'true');
    ok = false;
  } else {
    setFieldError(emailError, null);
    emailInput?.removeAttribute('aria-invalid');
  }

  if (!password) {
    setFieldError(passwordError, 'Password is required.');
    passwordInput?.setAttribute('aria-invalid', 'true');
    ok = false;
  } else {
    setFieldError(passwordError, null);
    passwordInput?.removeAttribute('aria-invalid');
  }

  return ok;
}

async function bootstrap() {
  if (!isSupabaseConfigured) {
    goToWorkspaceScreen(false);
    setFieldError(
      workspaceError,
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.',
    );
    return;
  }

  try {
    const session = await getRestoredSession();
    if (session) {
      // Persist slug from restored session for next launches
      if (session.tenantSlug) {
        saveTenantSlug(session.tenantSlug);
      }
      routeBySession(session);
    } else if (getSavedTenantSlug()) {
      // Only skip to login when the user previously chose a workspace in-app
      goToLoginScreen();
    } else {
      goToWorkspaceScreen(true);
    }
  } catch (err) {
    console.error('[auth] restore failed', err);
    await signOut();
    if (getSavedTenantSlug()) {
      goToLoginScreen();
      showAuthFailure(err, 'restore');
    } else {
      goToWorkspaceScreen(true);
    }
  }

  if (!supabase || bootstrapped) return;
  bootstrapped = true;

  supabase.auth.onAuthStateChange(async (event) => {
    if (event === 'SIGNED_OUT') {
      destroyApps();
      if (suppressSignedOutRedirect) {
        logAuth('signedOut.suppressed', {}, 'info');
        return;
      }
      if (getSavedTenantSlug()) {
        goToLoginScreen();
      } else {
        goToWorkspaceScreen(true);
      }
    }
  });
}

workspaceForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  setFieldError(workspaceError, null);

  const raw = workspaceSlugInput?.value ?? '';
  const normalized = normalizeTenantSlug(raw);

  if (!normalized) {
    setFieldError(workspaceError, 'Workspace ID is required.');
    workspaceSlugInput?.setAttribute('aria-invalid', 'true');
    return;
  }

  if (!isValidTenantSlug(normalized)) {
    setFieldError(
      workspaceError,
      'Use letters, numbers, and hyphens only (e.g. acme or acme-corp).',
    );
    workspaceSlugInput?.setAttribute('aria-invalid', 'true');
    return;
  }

  workspaceSlugInput?.removeAttribute('aria-invalid');
  saveTenantSlug(normalized);
  logAuth('workspace.selected', { tenantSlug: normalized }, 'info');
  goToLoginScreen();
});

changeWorkspaceBtn?.addEventListener('click', async () => {
  const previous = resolveTenantSlug();
  logAuth('workspace.changeClicked', { current: previous }, 'info');
  suppressSignedOutRedirect = true;
  destroyApps();
  form?.reset();
  setServerError(null);
  setAuthDebug(null);
  setFieldError(emailError, null);
  setFieldError(passwordError, null);
  clearTenantSlug();
  if (workspaceSlugInput) {
    workspaceSlugInput.value = '';
    if (previous) {
      workspaceSlugInput.placeholder = previous;
    }
  }
  goToWorkspaceScreen(false);
  try {
    await signOut();
  } finally {
    // Stay on workspace even if SIGNED_OUT fires asynchronously after signOut().
    showView('workspace');
    workspaceSlugInput?.focus();
    window.setTimeout(() => {
      suppressSignedOutRedirect = false;
    }, 100);
  }
});

togglePasswordBtn?.addEventListener('click', () => {
  const showing = passwordInput.type === 'text';
  passwordInput.type = showing ? 'password' : 'text';
  togglePasswordBtn.setAttribute(
    'aria-label',
    showing ? 'Show password' : 'Hide password',
  );
  if (iconEye) iconEye.hidden = !showing;
  if (iconEyeOff) iconEyeOff.hidden = showing;
});

copyAuthDebugBtn?.addEventListener('click', async () => {
  const text = authDebugLog?.textContent ?? '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copyAuthDebugBtn.textContent = 'Copied';
    setTimeout(() => {
      copyAuthDebugBtn.textContent = 'Copy';
    }, 1500);
  } catch (err) {
    logAuth('copyDebug.failed', { error: String(err) }, 'error');
    copyAuthDebugBtn.textContent = 'Copy failed';
    setTimeout(() => {
      copyAuthDebugBtn.textContent = 'Copy';
    }, 1500);
  }
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setServerError(null);
  setAuthDebug(null);

  if (!resolveTenantSlug()) {
    goToWorkspaceScreen(false);
    setFieldError(workspaceError, 'Choose a workspace before signing in.');
    return;
  }

  const email = String(emailInput.value ?? '')
    .trim()
    .toLowerCase();
  const password = String(passwordInput.value ?? '');

  if (!validateLogin(email, password)) return;

  setSubmitting(true);
  showView('submitting');

  try {
    const session = await signInWithPassword(email, password);
    routeBySession(session);
  } catch (err) {
    goToLoginScreen();
    showAuthFailure(err, 'login');
  } finally {
    setSubmitting(false);
  }
});

bootstrap();
