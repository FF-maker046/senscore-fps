/* SensCore 前端统一 API 与通用工具封装 */

window.SensAPI = (function () {
  async function request(method, path, body = undefined) {
    const opts = {
      method,
      headers: { "Content-Type": "application/json" },
    };
    if (body !== undefined) {
      opts.body = JSON.stringify(body);
    }
    const resp = await fetch(path, opts);
    let data = null;
    try {
      data = await resp.json();
    } catch (_) {
      data = null;
    }
    if (!resp.ok) {
      const msg = (data && (data.detail || data.message)) || `请求失败 (${resp.status})`;
      if (Array.isArray(msg)) {
        const fields = msg.map((item) => item.loc?.at(-1)).filter(Boolean);
        throw new Error(`请检查输入参数 ${fields.join("、")}`);
      }
      throw new Error(msg);
    }
    return data;
  }

  function toast(message, type = "info") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  async function copyText(text, label = "内容") {
    try {
      await navigator.clipboard.writeText(text);
      toast(`已复制${label}`, "ok");
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (_) {
        copied = false;
      } finally {
        ta.remove();
      }
      if (copied) toast(`已复制${label}`, "ok");
      else toast("复制失败，请检查剪贴板权限或手动复制", "err");
    }
  }

  function confirmModal(title, bodyHtml, okText = "确认执行") {
    return new Promise((resolve) => {
      const backdrop = document.getElementById("confirmModal");
      const titleEl = document.getElementById("confirmTitle");
      const bodyEl = document.getElementById("confirmBody");
      const okBtn = document.getElementById("confirmOkBtn");
      const cancelBtn = document.getElementById("confirmCancelBtn");

      titleEl.textContent = title;
      bodyEl.innerHTML = bodyHtml;
      okBtn.textContent = okText;
      backdrop.classList.remove("hidden");

      const cleanup = (result) => {
        backdrop.classList.add("hidden");
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        backdrop.onclick = null;
        resolve(result);
      };

      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
      backdrop.onclick = (e) => {
        if (e.target === backdrop) cleanup(false);
      };
    });
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  return {
    get: (p) => request("GET", p),
    post: (p, b) => request("POST", p, b),
    put: (p, b) => request("PUT", p, b),
    del: (p) => request("DELETE", p),
    toast,
    copyText,
    confirmModal,
    esc,
  };
})();
