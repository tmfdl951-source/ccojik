/* PWA — 서비스 워커 등록, 설치 버튼, 공유 버튼.
   여기서 터져도 앱 본체는 그대로 돌아가야 한다. */
(function (DESK) {
  'use strict';

  const SHARE_TITLE = '꼬직 DESK';
  const SHARE_TEXT = '퇴근시간도 보고 최애도 옆에 두는 직장인 위젯, 꼬직 DESK';

  let deferred = null;          // beforeinstallprompt 이벤트를 잡아둔다
  let onInstalled = null;       // 설치 끝났을 때 알려줄 콜백

  /** 설치된 앱(독립 창)으로 열렸는지 */
  function standalone() {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: window-controls-overlay)').matches
      || window.navigator.standalone === true;
  }

  /** 설치 버튼을 보여줄 수 있는 상태인지 */
  function canInstall() {
    return !!deferred && !standalone();
  }

  /** 공유할 공개 주소. 설치 창에서도 원래 주소가 나오게 start_url 기준으로 만든다. */
  function shareUrl() {
    return new URL('widget.html', location.href).href;
  }

  function register() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    // file:// 에서는 등록 자체가 안 된다 — 경고만 남기고 넘어간다
    if (location.protocol !== 'https:' && location.hostname !== 'localhost'
      && location.hostname !== '127.0.0.1') {
      return Promise.resolve(null);
    }
    return navigator.serviceWorker.register('sw.js', { scope: './' })
      .catch((err) => {
        console.warn('[꼬직 DESK] 서비스 워커 등록 실패 — 앱은 그대로 씁니다.', err);
        return null;
      });
  }

  /**
   * @param {{ onChange: function, onInstalled: function }} hooks
   *   onChange 는 설치 버튼을 다시 그려야 할 때 불린다.
   */
  function init(hooks) {
    onInstalled = (hooks && hooks.onInstalled) || null;
    const onChange = (hooks && hooks.onChange) || (() => {});

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();           // 브라우저 기본 배너 대신 우리 버튼으로 받는다
      deferred = e;
      onChange();
    });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      onChange();
      if (onInstalled) onInstalled();
    });

    register();
  }

  /** 설치 창 띄우기. 성공하면 true. */
  function install() {
    if (!deferred) return Promise.resolve(false);
    const e = deferred;
    deferred = null;              // prompt 는 한 번만 쓸 수 있다
    return e.prompt()
      .then(() => e.userChoice)
      .then((res) => !!res && res.outcome === 'accepted')
      .catch(() => false);
  }

  /** 공유. 반환값은 'shared' | 'copied' | 'failed' */
  function share() {
    const url = shareUrl();
    if (navigator.share) {
      return navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url })
        .then(() => 'shared')
        .catch((err) => {
          // 사용자가 취소한 건 실패가 아니다
          if (err && err.name === 'AbortError') return 'cancelled';
          return DESK.ui.copyText(url).then((ok) => (ok ? 'copied' : 'failed'));
        });
    }
    return DESK.ui.copyText(url).then((ok) => (ok ? 'copied' : 'failed'));
  }

  DESK.pwa = { init, install, share, canInstall, standalone, shareUrl, SHARE_TEXT };
})(window.DESK);
