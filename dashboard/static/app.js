(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function toast(message) {
    let el = $('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('on'), 1800);
  }

  function followPointer(e) {
    document.body.style.setProperty('--mx', `${e.clientX}px`);
    document.body.style.setProperty('--my', `${e.clientY}px`);
  }

  function countUp(el) {
    const target = Number(el.dataset.count || 0);
    const start = performance.now();
    const dur = 700;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function sparkline(canvas) {
    const values = (canvas.dataset.values || '2,4,3,6,5,8,7').split(',').map(Number);
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / (max - min || 1)) * (h - 12) - 6;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#7dd3fc');
    grad.addColorStop(1, '#9d8cff');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  function bars(canvas) {
    const values = (canvas.dataset.values || '4,7,5,9,6,8').split(',').map(Number);
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const max = Math.max(...values, 1);
    const gap = 8;
    const bw = (w - gap * values.length) / values.length;
    values.forEach((v, i) => {
      const bh = (v / max) * (h - 8);
      const x = i * (bw + gap) + 4;
      const y = h - bh;
      ctx.fillStyle = i === values.length - 1 ? '#c4d4ff' : '#2a3148';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, 6);
      else ctx.rect(x, y, bw, bh);
      ctx.fill();
    });
  }

  function donut(canvas) {
    const parts = (canvas.dataset.parts || '1,1').split(',').map(Number);
    const colors = ['#9d8cff', '#7dd3fc', '#5ee9b5', '#fbbf24'];
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const size = Math.min(canvas.clientWidth, canvas.clientHeight);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    const total = parts.reduce((a, b) => a + b, 0) || 1;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 10;
    let start = -Math.PI / 2;
    parts.forEach((part, i) => {
      const slice = (part / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, start + slice);
      ctx.strokeStyle = colors[i % colors.length];
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.stroke();
      start += slice;
    });
  }

  function charts() {
    $$('canvas[data-chart="spark"]').forEach(sparkline);
    $$('canvas[data-chart="bars"]').forEach(bars);
    $$('canvas[data-chart="donut"]').forEach(donut);
  }

  function tabs() {
    const wrap = $('[data-tabs]');
    if (!wrap) return;
    const buttons = $$('[data-tab]', wrap);
    const panes = $$('.pane');
    const saved = localStorage.getItem('modu-tab');
    const show = (id) => {
      buttons.forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
      panes.forEach((p) => p.classList.toggle('on', p.id === id));
      localStorage.setItem('modu-tab', id);
    };
    buttons.forEach((b) => b.addEventListener('click', () => {
      show(b.dataset.tab);
      history.replaceState(null, '', `#${b.dataset.tab}`);
    }));
    const hash = (location.hash || '').replace('#', '');
    const first = buttons[0]?.dataset.tab;
    const pick = buttons.some((b) => b.dataset.tab === hash)
      ? hash
      : (buttons.some((b) => b.dataset.tab === saved) ? saved : first);
    show(pick);
  }

  function copyInvite() {
    $$('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const value = btn.dataset.copy;
        try {
          await navigator.clipboard.writeText(value);
          toast('복사했어요');
        } catch {
          toast('복사를 다시 시도해 주세요');
        }
      });
    });
  }

  function filterServers() {
    const input = $('[data-filter]');
    if (!input) return;
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      $$('[data-server]').forEach((card) => {
        card.style.display = card.dataset.server.includes(q) ? '' : 'none';
      });
    });
  }

  function mobileNav() {
    const btn = $('[data-menu]');
    const nav = $('.nav-pill');
    if (!btn || !nav) return;
    btn.addEventListener('click', () => nav.classList.toggle('open'));
  }

  function flashOut() {
    $$('.flash').forEach((el) => {
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(-8px)';
        setTimeout(() => el.remove(), 300);
      }, 2800);
    });
  }

  function copyCode() {
    $$('[data-copy-code]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = document.querySelector(btn.dataset.copyCode);
        if (!target) return;
        try {
          await navigator.clipboard.writeText(target.textContent);
          toast('코드를 복사했어요');
        } catch {
          toast('복사를 다시 시도해 주세요');
        }
      });
    });
  }

  function tryApi() {
    $$('[data-try]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const box = btn.closest('.endpoint, .api-card')?.querySelector('[data-result]');
        if (box) box.textContent = '불러오는 중...';
        try {
          const res = await fetch(btn.dataset.try);
          const data = await res.json();
          if (box) box.textContent = JSON.stringify(data, null, 2);
        } catch (err) {
          if (box) box.textContent = String(err);
        }
      });
    });
  }

  document.addEventListener('mousemove', followPointer);
  document.addEventListener('DOMContentLoaded', () => {
    $$('[data-count]').forEach(countUp);
    charts();
    tabs();
    copyInvite();
    filterServers();
    mobileNav();
    flashOut();
    copyCode();
    tryApi();
    docsSpy();
    window.addEventListener('resize', charts);
  });
})();

function docsSpy() {
  const links = [...document.querySelectorAll('.docs-side a[href^="#"]')];
  if (!links.length) return;
  const seen = new Map();
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        seen.set(entry.target.id, entry.isIntersecting);
      });
      const active = [...seen.entries()].reverse().find(([, on]) => on)?.[0];
      if (!active) return;
      links.forEach((link) => link.classList.toggle('on', link.hash === `#${active}`));
    },
    { rootMargin: '-18% 0px -70% 0px', threshold: 0.01 },
  );
  links.forEach((link) => {
    const el = document.getElementById(link.hash.slice(1));
    if (el) io.observe(el);
  });
}
