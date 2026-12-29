'use strict';
function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let seq = 0;
    const openTimer = setTimeout(() => {
      reject(new Error('WebView CDP connection timeout'));
      socket.close();
    }, 10000);
    socket.addEventListener('open', () => {
      clearTimeout(openTimer);
      resolve({
      call(method, params) {
        if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('WebView CDP connection closed'));
        const id = ++seq;
        return new Promise((ok, fail) => {
          const timer = setTimeout(() => {
            pending.delete(id);
            fail(new Error('CDP timeout: ' + method));
          }, 120000);
          pending.set(id, {ok, fail, timer});
          socket.send(JSON.stringify({id, method, params: params || {}}));
        });
      },
      close() { socket.close(); }
      });
    });
    socket.addEventListener('error', () => {
      clearTimeout(openTimer);
      reject(new Error('无法连接 WebView 调试端口 ' + url));
    });
    socket.addEventListener('close', () => {
      clearTimeout(openTimer);
      reject(new Error('WebView CDP connection closed'));
      for (const slot of pending.values()) {
        clearTimeout(slot.timer);
        slot.fail(new Error('WebView CDP connection closed'));
      }
      pending.clear();
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      const slot = pending.get(message.id);
      if (!slot) return;
      clearTimeout(slot.timer);
      pending.delete(message.id);
      if (message.error) slot.fail(new Error(message.error.message || 'CDP 调用失败'));
      else slot.ok(message.result);
    });
  });
}

module.exports = {connect};
