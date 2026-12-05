import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// jsdom has no modal dialog support.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
}
