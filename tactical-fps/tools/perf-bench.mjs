#!/usr/bin/env node
// Phase 36 performance bench: the same map, mode, bots, seed, quality and window every run, so a change can be
// compared before / after on one machine. Runs the dev server and Playwright's Chromium like the test suite.
//
//   node tools/perf-bench.mjs [--map seoul] [--mode team] [--quality high] [--width 1280] [--height 720]
//                             [--frames 600] [--live 12] [--profile] [--out file.json]
//
// Two measurements:
//  1. Driven: the real loop is stopped and Game.frame is called with a fixed 1/60 s step (bots, rounds and
//     effects play out the same every run). Per frame: the whole frame's JavaScript, the scene and hand
//     submissions, and gl.finish() after it (the time the GPU process needs to draw the submitted frame; on a
//     software renderer this is the "GPU" cost). Draw calls, triangles, programs, geometries, textures, heap.
//     --profile adds a V8 CPU profile of the measured frames (self time per function).
//  2. Live: the real requestAnimationFrame loop for --live seconds: average FPS, 1% low, p99 / max frame time
//     from the game's own FrameStats, and Chrome's script / style / layout time over that span.
//
// On a machine without a GPU (SwiftShader) the absolute numbers say little about a real GPU; compare runs
// against each other on the same machine only.
import { writeFileSync } from 'node:fs';
import { startEnv, openGame, seededRandomInit } from '../tests/harness.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const opt = {
  map: arg('map', 'seoul'),
  mode: arg('mode', 'team'),
  quality: arg('quality', 'high'),
  width: Number(arg('width', 1280)),
  height: Number(arg('height', 720)),
  frames: Number(arg('frames', 600)),
  live: Number(arg('live', 12)),
  profile: !!arg('profile', false),
  out: arg('out', null),
  // 'sweep': a slow turn across the map; 'bots': the view kept on the bots in front of the player (character cost).
  aim: arg('aim', 'sweep'),
};

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
const r2 = (x) => Math.round(x * 100) / 100;

const env = await startEnv();
const result = { options: opt };
try {
  const page = await openGame(env, { map: opt.map, mode: opt.mode, quality: opt.quality, width: opt.width, height: opt.height, seed: 7, init: seededRandomInit, objective: opt.mode === 'team' ? 'bomb' : null });
  const cdp = await page.context().newCDPSession(page);
  await page.click('.play-button');
  await page.waitForFunction(() => window.game.input.active);
  result.gpu = await page.evaluate(() => {
    const gl = window.game.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  });

  // --- 1. driven ---------------------------------------------------------------------------------------
  await page.evaluate((AIM) => {
    const g = window.game;
    g.loop.stop();
    const gl = g.renderer.getContext();
    const render = g.renderer.render.bind(g.renderer);
    const px = new Uint8Array(4);
    const B = (window.__bench = { t: performance.now(), cur: null, rows: [] });
    g.renderer.render = (scene, camera) => {
      if (B.skipRender) return;
      const t0 = performance.now();
      render(scene, camera);
      const dt = performance.now() - t0;
      if (!B.cur) return;
      const info = g.renderer.info.render;
      if (scene === g.scene) {
        B.cur.scene += dt;
        B.cur.calls += info.calls;
        B.cur.tris += info.triangles;
      } else {
        B.cur.hand += dt;
        B.cur.calls += info.calls;
        B.cur.tris += info.triangles;
      }
    };
    B.skipRender = false;
    const aimBots = AIM === 'bots';
    B.step = (n, measure) => {
      for (let i = 0; i < n; i++) {
        B.t += 1000 / 60;
        // A slow turn: the view sweeps the map (the same sweep every run); or the view on the nearest bots.
        if (g.player && !aimBots) g.player.yaw += 0.004;
        if (g.player && aimBots && g.squad) {
          const p = g.player.position;
          const near = g.squad.bots.filter((b) => b.alive && b.position.distanceTo(p) < 60);
          if (near.length) {
            let x = 0, z = 0;
            for (const b of near) { x += b.position.x - p.x; z += b.position.z - p.z; }
            g.player.yaw = Math.atan2(-x, -z);
            g.player.pitch = -0.05;
          }
        }
        B.cur = measure ? { frame: 0, scene: 0, hand: 0, finish: 0, calls: 0, tris: 0 } : null;
        const t0 = performance.now();
        g.frame(B.t);
        const t1 = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t2 = performance.now();
        if (measure) {
          B.cur.frame = t1 - t0;
          B.cur.finish = t2 - t1;
          B.rows.push(B.cur);
        }
      }
    };
  }, opt.aim);
  // Warm up: past the prep phase into a live round (logic only), then drawn frames (every shader compiled).
  const log = (...a) => console.error('[bench]', ...a);
  log('warm-up');
  await page.evaluate(() => {
    const g = window.game;
    const B = window.__bench;
    B.skipRender = true;
    let n = 0;
    while (n < 3600 && g.teamMatch && g.teamMatch.phase !== 'live') {
      B.step(30, false);
      n += 30;
    }
    B.step(60, false);
    B.skipRender = false;
  });
  for (let i = 0; i < 4; i++) await page.evaluate(() => window.__bench.step(15, false));
  log('measuring');
  await cdp.send('HeapProfiler.collectGarbage');
  const heap = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize;
  const before = { heap: await heap() };
  if (opt.profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  // In chunks so the page never sits in one task for minutes.
  for (let done = 0; done < opt.frames; done += 30) {
    await page.evaluate((n) => window.__bench.step(n, true), Math.min(30, opt.frames - done));
    if (done % 150 === 0) log('frame', done);
  }
  let profile = null;
  if (opt.profile) profile = (await cdp.send('Profiler.stop')).profile;
  const heapNoGc = await heap();
  await cdp.send('HeapProfiler.collectGarbage');
  const driven = await page.evaluate(() => {
    const g = window.game;
    const m = g.renderer.info.memory;
    const sq = g.squad;
    return {
      rows: window.__bench.rows,
      geometries: m.geometries,
      textures: m.textures,
      programs: g.renderer.info.programs?.length ?? 0,
      // A fingerprint of where everyone is: the same on every run means the runs played the same frames.
      state: [g.teamMatch?.phase, g.teamMatch?.round, ...(sq?.bots ?? []).map((b) => `${b.position.x.toFixed(1)},${b.position.z.toFixed(1)}`)].join(' '),
    };
  });
  const rows = driven.rows;
  const col = (k) => rows.map((r) => r[k]);
  const logic = rows.map((r) => r.frame - r.scene - r.hand);
  const total = rows.map((r) => r.frame + r.finish);
  result.driven = {
    frames: rows.length,
    frameMs: { avg: r2(mean(total)), p99: r2(pct(total, 0.99)), max: r2(Math.max(...total)) },
    logicMs: { avg: r2(mean(logic)), p99: r2(pct(logic, 0.99)) },
    sceneSubmitMs: r2(mean(col('scene'))),
    handSubmitMs: r2(mean(col('hand'))),
    gpuFinishMs: { avg: r2(mean(col('finish'))), p99: r2(pct(col('finish'), 0.99)) },
    drawCalls: { avg: r2(mean(col('calls'))), max: Math.max(...col('calls')) },
    trianglesK: r2(mean(col('tris')) / 1000),
    heapMB: { before: r2(before.heap / 1048576), endNoGc: r2(heapNoGc / 1048576), afterGc: r2((await heap()) / 1048576) },
    allocMBPerFrameApprox: r2((heapNoGc - before.heap) / 1048576 / rows.length),
    geometries: driven.geometries,
    textures: driven.textures,
    programs: driven.programs,
    state: driven.state,
  };
  if (profile) {
    // Self time per function (url:line), and inclusive time of the game's own functions; idle time between the
    // bench's calls ("(program)", "(idle)") is left out.
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const parent = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const name = (n) => {
      const f = n.callFrame;
      return `${f.functionName || '(anon)'} ${f.url.replace(/^.*\/src\//, 'src/').replace(/^.*node_modules\/\.vite\/deps\//, 'deps/').replace(/\?.*$/, '')}:${f.lineNumber + 1}`;
    };
    const self = new Map();
    const incl = new Map();
    const dts = profile.timeDeltas;
    let busy = 0;
    profile.samples.forEach((id, i) => {
      const n = byId.get(id);
      if (n.callFrame.functionName === '(program)' || n.callFrame.functionName === '(idle)') return;
      const ms = (dts[i + 1] ?? 0) / 1000;
      busy += ms;
      self.set(name(n), (self.get(name(n)) ?? 0) + ms);
      const seen = new Set();
      for (let x = id; x !== undefined; x = parent.get(x)) {
        const k = name(byId.get(x));
        if (!k.includes('src/') || seen.has(k)) continue;
        seen.add(k);
        incl.set(k, (incl.get(k) ?? 0) + ms);
      }
    });
    const fmt = ([k, ms]) => `${((ms / busy) * 100).toFixed(1).padStart(5)}%  ${(ms / rows.length).toFixed(3)} ms/frame  ${k}`;
    result.profileBusyMsPerFrame = r2(busy / rows.length);
    result.profileSelfTop = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 35).map(fmt);
    result.profileGameInclusiveTop = [...incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).map(fmt);
  }

  // --- 2. live loop ----------------------------------------------------------------------------------------
  if (opt.live > 0) {
    log('live loop');
    await page.evaluate(() => {
      const g = window.game;
      window.__bench.cur = null;
      g.frameStats.reset();
      g.loop.start();
    });
    await cdp.send('Performance.enable');
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    await page.waitForTimeout(opt.live * 1000);
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const fs = await page.evaluate(() => window.game.frameStats.summary());
    if (!fs) log('live: no frame statistics', await page.evaluate(() => ({ visible: document.visibilityState, active: window.game.input.active, player: !!window.game.player })));
    const d = (k) => r2(((m1[k] - m0[k]) * 1000) / (fs?.frames || 1));
    result.live = fs
      ? {
          frames: fs.frames,
          avgFps: r2(fs.avgFps),
          low1Fps: r2(fs.low1Fps),
          p99Ms: r2(fs.p99Ms),
          maxMs: r2(fs.maxMs),
          perFrameMs: { script: d('ScriptDuration'), recalcStyle: d('RecalcStyleDuration'), layout: d('LayoutDuration'), task: d('TaskDuration') },
        }
      : null;
  }
  result.errors = page.errors;
} finally {
  await env.close();
}
const text = JSON.stringify(result, null, 2);
if (opt.out) writeFileSync(opt.out, text + '\n');
console.log(text);
