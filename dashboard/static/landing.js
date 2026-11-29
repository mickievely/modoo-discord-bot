const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function reveal() {
  const items = [...document.querySelectorAll('.reveal')];
  if (!items.length) return;
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const delay = Number(entry.target.dataset.delay || 0);
        setTimeout(() => entry.target.classList.add('in'), delay);
        io.unobserve(entry.target);
      });
    },
    { threshold: 0.14, rootMargin: '0px 0px -6% 0px' },
  );
  items.forEach((el) => io.observe(el));
}

function progress() {
  const bar = document.querySelector('[data-progress]');
  if (!bar) return;
  const tick = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = `${max > 0 ? (window.scrollY / max) * 100 : 0}%`;
  };
  tick();
  window.addEventListener('scroll', tick, { passive: true });
}

async function space() {
  const canvas = document.getElementById('space');
  if (!canvas || reduced) return;

  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, true);
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '0';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 80);
  camera.position.set(0, 0, 8);

  const count = window.innerWidth < 800 ? 900 : 1800;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 28;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 18;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 16;
    const tint = Math.random();
    colors[i * 3] = 0.72 + tint * 0.28;
    colors[i * 3 + 1] = 0.78 + tint * 0.2;
    colors[i * 3 + 2] = 1;
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(
    starsGeo,
    new THREE.PointsMaterial({
      size: 0.035,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  scene.add(stars);

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.05, 1),
    new THREE.MeshBasicMaterial({
      color: 0xc4b5fd,
      wireframe: true,
      transparent: true,
      opacity: 0.7,
    }),
  );
  scene.add(core);

  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 32, 32),
    new THREE.MeshBasicMaterial({
      color: 0x8b9cff,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    }),
  );
  scene.add(glow);

  const ringA = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.012, 8, 120),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  const ringB = new THREE.Mesh(
    new THREE.TorusGeometry(2.7, 0.008, 8, 140),
    new THREE.MeshBasicMaterial({ color: 0x9d8cff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  );
  ringA.rotation.x = Math.PI / 2.4;
  ringB.rotation.x = Math.PI / 1.7;
  ringB.rotation.y = 0.4;
  scene.add(ringA, ringB);

  const pointer = { x: 0, y: 0 };
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  let raf = 0;
  const animate = () => {
    raf = requestAnimationFrame(animate);
    const t = performance.now() * 0.001;
    const scroll = window.scrollY || 0;
    core.rotation.y = t * 0.25;
    core.rotation.x = t * 0.12;
    glow.rotation.y = -t * 0.08;
    ringA.rotation.z = t * 0.18;
    ringB.rotation.z = -t * 0.12;
    stars.rotation.y = t * 0.02 + scroll * 0.00008;
    camera.position.x += (pointer.x * 0.7 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.35 - camera.position.y) * 0.04;
    camera.position.z = 8 + Math.min(scroll * 0.0008, 1.6);
    const isHome = document.body.classList.contains('is-home');
    canvas.style.opacity = isHome
      ? String(1 - Math.min(scroll / 1600, 0.45))
      : '0.72';
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  animate();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else animate();
  });
}

function featShine() {
  document.querySelectorAll('.feat').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - box.left}px`);
      card.style.setProperty('--my', `${e.clientY - box.top}px`);
    });
  });
}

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
    { rootMargin: '-20% 0px -65% 0px', threshold: 0.01 },
  );
  links.forEach((link) => {
    const el = document.getElementById(link.hash.slice(1));
    if (el) io.observe(el);
  });
}

reveal();
progress();
featShine();
docsSpy();
space().catch(() => {});
