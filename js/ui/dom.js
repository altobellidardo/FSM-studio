/*
 * MooreStudio - Shared DOM helpers.
 *
 * The UI modules are classic scripts sharing one global scope, so these
 * helpers have to live in a single place: three copies of the modal helpers
 * had already drifted apart across features/alphabet, and the toast had
 * ended up inside the geometry module.
 *
 * Loaded before every other module that renders UI.
 */
export const $ = id => document.getElementById(id);

/**
 * Shows a short-lived message in the bottom toast.
 * No-op when the toast markup is absent.
 */
export function showToast(message) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-msg');
  if (!toast || !toastMsg) return;
  toastMsg.textContent = message;
  toast.classList.remove('opacity-0');
  toast.classList.add('opacity-100');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.remove('opacity-100');
    toast.classList.add('opacity-0');
  }, 2200);
}

/** Same intent as showToast; kept as the short name used by the UI modules. */
export function toast(message) {
  showToast(message);
}

/**
 * Reveals a modal container that is hidden through Tailwind's `hidden` class.
 */
export function showModal(element) {
  if (!element) return;
  element.classList.remove('hidden');
  element.classList.add('flex');
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function hideModal(element) {
  if (!element) return;
  element.classList.add('hidden');
  element.classList.remove('flex');
}
