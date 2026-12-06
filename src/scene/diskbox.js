import * as THREE from 'three';
import { canvasTex, sstep } from '../lib/utils.js';
import { TRACKS } from '../data.js';
import { sfx } from '../ui/sound.js';

const N = TRACKS.length;
const K = .5;
const PITCH = .3;
const LEN = (N - 1) * PITCH + .62;
const DEPTH = 2.1;
const HEIGHT = 1.4;
const WALL = .1;
const Y_REST = -.42;
const Y_RISE = 1.55;
// One scroll unit per disk (see diskScroll in lib/timeline.js). Inside a disk's unit t = 0..1:
//   0 .. E_END        eject: rises out of the box and flies to the camera
//   E_END .. R_START  shown: held in front of the camera, label types itself out
//   R_START .. 1      return: flies back over its slot and drops in
// The pose is a pure function of scroll, so scrolling up replays everything in reverse.
const E_END = .28;
const R_START = .72;
const TAU = Math.PI * 2;
const LABEL_W = 1024, LABEL_H = 838;
export const BOX_YAW = .5;
export const BOX_FIT = { w: 3.4, h: 3.4, midY: .15 };

const slotX = (i) => (i - (N - 1) / 2) * PITCH;
const pad = (n) => String(n).padStart(2, '0');
const easeInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const GLYPHS = '▓▒░#%&@$01<>/';
const isDark = (hex) => { const c = new THREE.Color(hex); return c.r * .3 + c.g * .59 + c.b * .11 < .45; };

function wrap(ctx, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function fitFill(ctx, text, x, y, maxW) {
  const w = ctx.measureText(text).width;
  if (w <= maxW) { ctx.fillText(text, x, y); return; }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(maxW / w, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawLabel(ctx, t, i, reveal) {
  const W = LABEL_W, H = LABEL_H, M = 52;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#efe6da';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(120,90,60,.06)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

  ctx.fillStyle = t.stripe;
  ctx.fillRect(0, 0, W, 78);
  const onStripe = isDark(t.stripe) ? '#efe6da' : '#141110';
  ctx.fillStyle = onStripe;
  ctx.font = '600 30px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`TRACK ${pad(i + 1)} / ${pad(N)}`, M, 40);
  ctx.textAlign = 'right';
  ctx.fillText('MF2HD · 1.44 MB', W - M, 40);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const k = Math.max(0, Math.min(1, reveal));
  const titleK = sstep(0, .22, k);
  let title = t.name.toUpperCase();
  if (titleK < 1) {
    let out = '';
    for (let c = 0; c < title.length; c++) out += (c / title.length < titleK || title[c] === ' ') ? title[c] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    title = out;
  }
  let size = 68;
  let titleLines;
  for (; size >= 50; size -= 6) {
    ctx.font = `900 ${size}px "Unbounded", "Arial Black", sans-serif`;
    titleLines = wrap(ctx, title, W - M * 2 - 8);
    if (titleLines.length <= 2 || size === 50) break;
  }
  ctx.fillStyle = '#141110';
  const titleLineHeight = size * 1.12;
  titleLines.forEach((line, lineIndex) => {
    fitFill(ctx, line, M, 108 + size + lineIndex * titleLineHeight, W - M * 2 - 8);
  });

  const tagA = sstep(.18, .34, k);
  ctx.globalAlpha = tagA;
  ctx.fillStyle = '#c43d0c';
  ctx.font = '56px "Brigold", "Unbounded", "Arial Black", sans-serif';
  const titleBottom = 108 + size + (titleLines.length - 1) * titleLineHeight;
  const tagY = titleBottom + 70;
  fitFill(ctx, t.tag, M, tagY, W - M * 2 - 24);
  ctx.globalAlpha = 1;

  const ruleY = tagY + 38;
  ctx.fillStyle = '#141110';
  ctx.fillRect(M, ruleY, (W - M * 2) * sstep(.25, .4, k), 3);

  const chipY = H - 150;
  const descTop = ruleY + 66, descBottom = chipY - 34 - 26;
  let dSize = 36, lines;
  const dFont = () => `500 ${dSize}px "Inter", system-ui, sans-serif`;
  for (;;) {
    ctx.font = dFont();
    lines = wrap(ctx, t.desc, W - M * 2 - 24);
    if (descTop + (lines.length - 1) * dSize * 1.36 <= descBottom || dSize <= 24) break;
    dSize -= 2;
  }
  const lh = dSize * 1.36;
  ctx.fillStyle = '#2a1d16';
  const total = t.desc.length;
  let shown = Math.floor(sstep(.32, .82, k) * total);
  lines.forEach((ln, li) => {
    const part = ln.slice(0, Math.max(0, shown));
    shown -= ln.length + 1;
    ctx.fillText(part, M, descTop + li * lh);
  });
  if (k > .32 && k < .84 && (Date.now() / 300 | 0) % 2 === 0) {
    const li = Math.min(lines.length - 1, lines.findIndex((_, j) => lines.slice(0, j + 1).join(' ').length >= Math.floor(sstep(.32, .82, k) * total)));
    const row = li < 0 ? lines.length - 1 : li;
    const typed = Math.floor(sstep(.32, .82, k) * total) - lines.slice(0, row).join(' ').length - (row ? 1 : 0);
    const x = M + ctx.measureText(lines[row].slice(0, Math.max(0, typed))).width + 4;
    ctx.fillStyle = '#ff5a1f';
    ctx.fillRect(x, descTop + row * lh - dSize * .83, 18, dSize);
  }

  const chips = t.focus.split('·').map(s => s.trim()).filter(Boolean);
  let chipSize = 24;
  let chipPad = 16;
  const chipGap = 12;
  const maxChipRowW = W - M * 2;
  for (; chipSize >= 18; chipSize -= 2) {
    chipPad = chipSize <= 20 ? 12 : 16;
    ctx.font = `600 ${chipSize}px "IBM Plex Mono", ui-monospace, monospace`;
    const totalChipW = chips.reduce((sum, c, idx) => sum + ctx.measureText(c.toUpperCase()).width + chipPad * 2 + (idx ? chipGap : 0), 0);
    if (totalChipW <= maxChipRowW || chipSize === 18) break;
  }
  let x = M;
  ctx.font = `600 ${chipSize}px "IBM Plex Mono", ui-monospace, monospace`;
  chips.forEach((c, ci) => {
    const a = sstep(.62 + ci * .05, .74 + ci * .05, k);
    if (a <= 0) return;
    const label = c.toUpperCase();
    const w = ctx.measureText(label).width + chipPad * 2;
    if (x + w > W - M) return;
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#141110';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, chipY - 34, w, 48);
    ctx.fillStyle = '#141110';
    ctx.fillText(label, x + chipPad, chipY);
    x += w + chipGap;
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#7a6b60';
  ctx.font = '500 24px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText("SENSEHACK '27 · JAN 9–10 · VIT VELLORE", M, H - 48);
  for (let b = 0; b < 22; b++) {
    ctx.fillStyle = '#141110';
    ctx.fillRect(W - M - 170 + b * 8, H - 76, (b * 7) % 3 + 2, 36);
  }
}

function drawBack(ctx, t, i) {
  const W = 512, H = 300;
  ctx.fillStyle = '#efe6da';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = t.stripe;
  ctx.fillRect(0, 0, W, 26);
  ctx.fillStyle = '#141110';
  ctx.font = '900 144px "Unbounded", "Arial Black", sans-serif';
  ctx.fillText(pad(i + 1), 28, 186);
  const backTitle = t.name.toUpperCase();
  let backSize = 22;
  ctx.font = `600 ${backSize}px "IBM Plex Mono", ui-monospace, monospace`;
  let backLines = wrap(ctx, backTitle, W - 64);
  if (backLines.length > 2) {
    backSize = 18;
    ctx.font = `600 ${backSize}px "IBM Plex Mono", ui-monospace, monospace`;
    backLines = wrap(ctx, backTitle, W - 64);
  }
  backLines.slice(0, 2).forEach((ln, li) => {
    ctx.fillText(ln, 32, 228 + li * 26);
  });
}

function makeTrackDisk(t, i) {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: t.color, roughness: .45, metalness: .05, envMapIntensity: .7 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.7, .14), shell));

  const metal = new THREE.MeshStandardMaterial({ color: '#7f7a76', metalness: .6, roughness: .5, envMapIntensity: .35 });
  const dark = new THREE.MeshStandardMaterial({ color: '#141110', roughness: .8 });
  const shutter = new THREE.Group();
  shutter.position.set(.15, 1.4, 0);
  shutter.add(new THREE.Mesh(new THREE.BoxGeometry(1.7, .82, .16), metal));
  for (const z of [.082, -.082]) {
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(.36, .56), dark);
    slot.position.set(.38, 0, z);
    if (z < 0) slot.rotation.y = Math.PI;
    shutter.add(slot);
  }
  g.add(shutter);

  const tex = canvasTex(LABEL_W, LABEL_H, (c) => drawLabel(c, t, i, 1));
  tex.anisotropy = 8;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(3.24, 3.24 * LABEL_H / LABEL_W), new THREE.MeshStandardMaterial({ map: tex, roughness: .85, envMapIntensity: .3 }));
  label.position.set(0, -.36, .072);
  g.add(label);

  const backTex = canvasTex(512, 300, (c) => drawBack(c, t, i));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9 * 300 / 512), new THREE.MeshStandardMaterial({ map: backTex, roughness: .85 }));
  back.position.set(.45, -.95, -.072);
  back.rotation.y = Math.PI;
  g.add(back);
  const hub = new THREE.Mesh(new THREE.CircleGeometry(.4, 40), metal);
  hub.position.set(-.55, .3, -.072);
  hub.rotation.y = Math.PI;
  g.add(hub);

  g.userData = {
    trackIndex: i, label: `Track ${pad(i + 1)} · ${t.name} · click`, shutter, tex, backTex,
    phase: 'in', reveal: 1, typed: 1, peek: 0, spin: 0, spinVel: 0, drawn: 1
  };
  return g;
}

function drawPlate(ctx, w, h) {
  ctx.fillStyle = '#efe6da';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ff5a1f';
  ctx.fillRect(0, 0, w, 16);
  ctx.fillStyle = '#6b5f55';
  ctx.font = '600 38px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText("SENSEHACK '27 · TRACK DISKS", 46, 100);
  ctx.fillStyle = '#24140a';
  ctx.font = '150px "Brigold", "Unbounded", "Arial Black", sans-serif';
  ctx.fillText('07 tracks', 46, 240);
}

export function createDiskBox(scene) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const box = new THREE.Group();
  root.add(box);

  const body = new THREE.MeshStandardMaterial({ color: '#3b3633', roughness: .62, metalness: .12, envMapIntensity: .9 });
  const inner = new THREE.MeshStandardMaterial({ color: '#16120f', roughness: .95, metalness: 0 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#ff5a1f', roughness: .5, metalness: 0, emissive: '#ff5a1f', emissiveIntensity: .25 });
  const part = (w, h, d, x, y, z, mat = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    box.add(m);
    return m;
  };
  part(LEN, HEIGHT, WALL, 0, -HEIGHT / 2, DEPTH / 2 - WALL / 2);
  part(LEN, HEIGHT, WALL, 0, -HEIGHT / 2, -DEPTH / 2 + WALL / 2, inner);
  part(WALL, HEIGHT, DEPTH, -LEN / 2 + WALL / 2, -HEIGHT / 2, 0);
  part(WALL, HEIGHT, DEPTH, LEN / 2 - WALL / 2, -HEIGHT / 2, 0);
  part(LEN - WALL, WALL, DEPTH - WALL, 0, -HEIGHT + WALL / 2, 0, inner);
  part(LEN + .04, .09, .06, 0, -.16, DEPTH / 2 + .03, stripe);

  const plateTex = canvasTex(1024, 330, (c, w, h) => drawPlate(c, w, h));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7 * 330 / 1024), new THREE.MeshStandardMaterial({ map: plateTex, roughness: .85 }));
  plate.position.set(-.1, -.72, DEPTH / 2 + .003);
  box.add(plate);

  const leds = TRACKS.map((t, i) => {
    const led = new THREE.Mesh(new THREE.CircleGeometry(.035, 16), new THREE.MeshBasicMaterial({ color: '#ffa24a', transparent: true, opacity: .15 }));
    led.position.set(slotX(i), -1.18, DEPTH / 2 + .004);
    box.add(led);
    return led;
  });

  const disks = TRACKS.map((t, i) => {
    const d = makeTrackDisk(t, i);
    d.scale.setScalar(K);
    d.position.set(slotX(i), Y_REST, 0);
    d.rotation.set(0, Math.PI / 2, 0);
    root.add(d);
    return d;
  });

  const tmpV = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
  const slotQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  const rootQ = new THREE.Quaternion(), extraQ = new THREE.Quaternion(), workQ = new THREE.Quaternion();
  const extraE = new THREE.Euler();
  const yAxis = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1);
  const pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  const held = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };

  let ds = 0, primed = false, shown = -1, hoverIdx = -1;
  let dragging = false, dragX = 0, dragMoved = 0, dragVel = 0, dragT = 0;

  // Where a disk sits when it is in front of the camera (root-local).
  function presentPose(camera, out) {
    const d = 3.4;
    const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const s = Math.min(.56 * visH / 3.7, .86 * visH * camera.aspect / 3.5);
    camera.getWorldDirection(fwd);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    tmpV.copy(camera.position).addScaledVector(fwd, d).addScaledVector(up, visH * .07);
    root.updateMatrixWorld(true);
    out.pos.copy(root.worldToLocal(tmpV.clone()));
    root.getWorldQuaternion(rootQ);
    out.quat.copy(rootQ).invert().multiply(camera.quaternion);
    out.scale = s / root.scale.x;
    return out;
  }

  // The "shown" pose with hover-parallax, bob and the user's spin. w fades the live motion in/out
  // so the eject and return paths join the shown pose without a jump.
  function heldPose(w, spin, time, mouse, motion) {
    held.pos.copy(pose.pos);
    held.pos.y += Math.sin(time * 1.3) * .05 * motion * w / root.scale.x;
    extraE.set(
      (-mouse.y * .16 + Math.sin(time * .8) * .025) * motion * w,
      mouse.x * .3 * motion * w + spin,
      Math.sin(time * .6) * .02 * motion * w
    );
    extraQ.setFromEuler(extraE);
    held.quat.copy(pose.quat).multiply(extraQ);
  }

  function redrawLabel(d, k) {
    const u = d.userData;
    drawLabel(u.tex.image.getContext('2d'), TRACKS[u.trackIndex], u.trackIndex, k);
    u.tex.needsUpdate = true;
    u.drawn = k;
  }

  const landing = (t) => {
    const r = (t - R_START) / (1 - R_START);
    return sstep(.78, 1, r) * (1 - sstep(1, 1.45, r));
  };

  function setPhase(d, i, phase) {
    const u = d.userData;
    if (u.phase === phase) return;
    const from = u.phase;
    u.phase = phase;
    u.label = phase === 'hold' ? 'Drag to spin · click to twirl' : `Track ${pad(i + 1)} · ${TRACKS[i].name} · click`;
    if (phase === 'eject' && from === 'in') sfx.eject();
    else if (phase === 'hold' && from === 'eject') sfx.click();
    else if (phase === 'return' && from === 'hold') sfx.spin();
    else if (phase === 'in' && from === 'return') sfx.insert();
  }

  function update({ dt, time, ds: target, boxIn, mouse, motion, camera, base }) {
    root.visible = boxIn > .002;
    if (!root.visible || !primed) {
      ds = target;
      primed = true;
      if (!root.visible) return;
    } else if (!motion || Math.abs(target - ds) < .0004) {
      ds = target;
    } else {
      ds += (target - ds) * (1 - Math.exp(-dt * 10));
    }

    const arrive = boxIn * boxIn * (3 - 2 * boxIn);
    let jolt = 0;
    for (let i = 0; i < N; i++) jolt = Math.max(jolt, landing(ds - i));

    root.position.set(base.x, base.y - (1 - arrive) * 1.6, base.z);
    root.scale.setScalar(.2 + .8 * arrive);
    root.rotation.set(0, BOX_YAW + (mouse.x * .1 + Math.sin(time * .3) * .03) * motion, 0);
    box.position.y = -.05 * jolt;
    box.scale.set(1 + .03 * jolt, 1 - .05 * jolt, 1 + .03 * jolt);

    presentPose(camera, pose);
    shown = -1;

    disks.forEach((d, i) => {
      const u = d.userData;
      const t = ds - i;
      const sx = slotX(i);
      const phase = t <= 0 || t >= 1 ? 'in' : t < E_END ? 'eject' : t < R_START ? 'hold' : 'return';
      setPhase(d, i, phase);
      if (phase === 'hold') shown = i;

      const lit = sstep(-.02, .05, t) * (1 - sstep(.97, 1.03, t));
      leds[i].material.opacity = .15 + .85 * lit;

      // The spin the user adds by dragging always settles back to a whole turn.
      if (phase === 'in') {
        u.spin = 0;
        u.spinVel = 0;
      } else if (dragging && phase === 'hold') {
        u.spinVel = 0;
      } else {
        const rest = Math.round(u.spin / TAU) * TAU;
        u.spinVel += (rest - u.spin) * 7 * dt;
        u.spinVel *= Math.exp(-dt * 3);
        u.spin += u.spinVel * dt;
      }

      u.peek += ((i === hoverIdx && phase === 'in' ? 1 : 0) - u.peek) * (1 - Math.exp(-dt * 12));

      if (phase === 'in') {
        d.position.set(sx, Y_REST + u.peek * .32 - .03 * jolt, 0);
        d.quaternion.copy(slotQ);
        d.scale.setScalar(K);
        u.shutter.position.x = .15;
        return;
      }

      if (phase === 'eject') {
        const e = t / E_END;
        const rise = easeInOut(sstep(0, .32, e));
        const fly = easeInOut(sstep(.28, 1, e));
        const turn = easeInOut(sstep(.3, .95, e));
        heldPose(fly, u.spin, time, mouse, motion);
        tmpV.set(sx, Y_REST + (Y_RISE - Y_REST) * rise + Math.sin(e * 40) * .03 * (1 - rise), 0);
        d.position.copy(tmpV).lerp(held.pos, fly);
        workQ.copy(slotQ).slerp(held.quat, fly);
        extraQ.setFromAxisAngle(yAxis, TAU * turn);
        d.quaternion.copy(workQ).multiply(extraQ);
        d.scale.setScalar(K + (pose.scale - K) * outBack(fly));
        u.shutter.position.x = .15 - .62 * sstep(.7, 1, e);
      } else if (phase === 'hold') {
        heldPose(1, u.spin, time, mouse, motion);
        d.position.copy(held.pos);
        d.quaternion.copy(held.quat);
        d.scale.setScalar(pose.scale);
        u.shutter.position.x = .15 - .62;
      } else {
        const r = (t - R_START) / (1 - R_START);
        const back = easeInOut(sstep(0, .66, r));
        const drop = easeInOut(sstep(.56, 1, r));
        const turn = easeInOut(sstep(0, .8, r));
        heldPose(1 - back, u.spin, time, mouse, motion);
        tmpV.set(sx, Y_RISE, 0);
        d.position.copy(held.pos).lerp(tmpV, back);
        d.position.y += (Y_REST - Y_RISE) * drop;
        workQ.copy(held.quat).slerp(slotQ, turn);
        extraQ.setFromAxisAngle(zAxis, Math.sin(turn * Math.PI) * .9);
        d.quaternion.copy(workQ).multiply(extraQ);
        d.scale.setScalar(pose.scale + (K - pose.scale) * back);
        u.shutter.position.x = .15 - .62 * (1 - back);
      }

      // The label writes itself once the disk has cleared the box and never un-writes on return.
      // It types on a timer, but scroll also drives it, so it is always complete by mid-window.
      if (!motion) u.reveal = 1;
      else if (t < .1) u.reveal = u.typed = 0;
      else {
        u.typed = Math.min(1, u.typed + dt / 1.1);
        u.reveal = Math.max(u.typed, sstep(.12, .42, t));
      }
      if (Math.abs(u.reveal - u.drawn) > .004) redrawLabel(d, u.reveal);
    });
  }

  return {
    group: root,
    hoverables: disks,
    update,
    current: () => ds,
    isOut: (i) => i === shown,
    hover(i) { hoverIdx = i; },
    grab(x) { dragging = true; dragX = x; dragMoved = 0; dragVel = 0; dragT = performance.now(); },
    drag(x) {
      if (!dragging || shown < 0) return;
      const dx = x - dragX;
      dragX = x;
      dragMoved += Math.abs(dx);
      const now = performance.now();
      const dts = Math.max(.008, (now - dragT) / 1000);
      dragT = now;
      dragVel = dragVel * .6 + (dx * .014 / dts) * .4;
      disks[shown].userData.spin += dx * .014;
    },
    release() {
      if (!dragging) return;
      dragging = false;
      if (shown < 0) return;
      const u = disks[shown].userData;
      if (dragMoved < 5) {
        u.spinVel += 15;
        sfx.spin();
      } else if (performance.now() - dragT < 120) {
        u.spinVel = Math.max(-16, Math.min(16, dragVel));
        sfx.spin();
      }
    },
    redraw() {
      drawPlate(plateTex.image.getContext('2d'), plateTex.image.width, plateTex.image.height);
      plateTex.needsUpdate = true;
      disks.forEach(d => {
        const u = d.userData;
        if (u.phase === 'in') u.reveal = 1;
        redrawLabel(d, u.reveal);
        drawBack(u.backTex.image.getContext('2d'), TRACKS[u.trackIndex], u.trackIndex);
        u.backTex.needsUpdate = true;
      });
    }
  };
}
