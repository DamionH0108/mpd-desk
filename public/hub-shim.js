// 审查台注入脚本：控制台托管导读、自测报告时，在页面最前面插入这段。
// 页面照旧调用 localStorage.getItem / setItem / removeItem 存标记；这里把这三个调用接到
// 控制台的标记文件（<单号>-审查/marks.json），不再碰浏览器自己的存储：换浏览器、换端口都不丢，总控也能直接读文件。
// 页面要的初始值由服务端随页面一起给（window.__MPD_MARKS__），所以页面一加载就能同步读到。
(function () {
  var boot = window.__MPD_MARKS__;
  if (!boot || !boot.key) return;
  var store = Object.create(null);
  Object.keys(boot.marks || {}).forEach(function (k) {
    store[k] = String(boot.marks[k]);
  });

  var proto = Storage.prototype;
  var orig = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem };
  var local = null;
  try {
    local = window.localStorage;
  } catch (e) {}
  var isLocal = function (s) {
    return local !== null && s === local;
  };

  var pending = {};
  var timer = null;
  var failed = false;

  function tell(state, extra) {
    try {
      if (window.parent !== window) window.parent.postMessage({ type: 'mpd-marks', key: boot.key, page: boot.page, state: state, extra: extra || null }, location.origin);
    } catch (e) {}
    showBadge(state, extra);
  }

  // 页面单独打开（不在审查台里）时，右下角给个小提示，保存失败要让人看见
  var badge = null;
  function showBadge(state, extra) {
    if (window.parent !== window) return;
    if (state === 'saved' && !failed) {
      if (badge) badge.remove();
      badge = null;
      return;
    }
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;padding:6px 10px;border-radius:8px;font:12px/1.4 system-ui,sans-serif;background:#b42318;color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25)';
      document.body.appendChild(badge);
    }
    badge.textContent = state === 'error' ? '标记没保存上：' + (extra || '控制台连不上') + '（改动还在页面里，下次改动会重试）' : '正在保存标记…';
  }

  function flush() {
    timer = null;
    var changes = pending;
    pending = {};
    if (!Object.keys(changes).length) return;
    tell('saving');
    fetch('/api/marks/' + encodeURIComponent(boot.key), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: boot.page, changes: changes }),
      keepalive: true,
    })
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j && j.error ? j.error : 'HTTP ' + r.status);
          failed = false;
          tell('saved', j.updatedAt);
        });
      })
      .catch(function (e) {
        failed = true;
        // 没存上的改动放回去，下次一起发
        Object.keys(changes).forEach(function (k) {
          if (!(k in pending)) pending[k] = changes[k];
        });
        tell('error', e && e.message);
        if (!timer) timer = setTimeout(flush, 5000);
      });
  }
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }

  proto.getItem = function (k) {
    if (!isLocal(this)) return orig.getItem.call(this, k);
    k = String(k);
    return k in store ? store[k] : null;
  };
  proto.setItem = function (k, v) {
    if (!isLocal(this)) return orig.setItem.call(this, k, v);
    k = String(k);
    v = String(v);
    if (store[k] === v) return;
    store[k] = v;
    pending[k] = v;
    schedule();
  };
  proto.removeItem = function (k) {
    if (!isLocal(this)) return orig.removeItem.call(this, k);
    k = String(k);
    if (!(k in store)) return;
    delete store[k];
    pending[k] = null;
    schedule();
  };

  // 关页面、切走时把没发出去的改动发掉
  window.addEventListener('pagehide', function () {
    if (timer) {
      clearTimeout(timer);
      flush();
    }
  });
})();
