/* 배선 */
(function (DESK) {
  'use strict';

  function onSettingsChanged() {
    DESK.salary.refresh();
    DESK.calendar.repaint();
  }

  function boot() {
    const state = DESK.store.load();

    DESK.panels.init(onSettingsChanged);
    DESK.salary.init();
    DESK.translator.init();
    DESK.clipboard.init();
    DESK.calendar.init();

    if (!state.onboarded) DESK.panels.showOnboarding();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.DESK);
