'use strict';
const SCALES = [[0,2,4,5,7,9,11],[0,2,3,5,7,8,10]];
const ROOTS = [55,57,58,60,62,63];
const RECENT_PIECES = [];

let ctx = null, master = null, analyser = null, revWetNode = null, echoWetNode = null, running = false, decoded = false;
let pieceTimer = null, lastRoot = 60, curSec = 0;
const buffers = {};
const activeNodes = new Set();
// [Lesson 1.5] TODO: Define instGains for all 7 instruments
const instBuses = {};

const gainSlider = document.getElementById('gainSlider');
const gainValEl = document.getElementById('gainVal');
const playBtn = document.getElementById('playBtn');
const liveStatus = document.getElementById('liveStatus');
const noteHud = document.getElementById('noteHud');
const NOTE_NAMES = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
function midiName(m){ return NOTE_NAMES[((m%12)+12)%12] + (Math.floor(m/12)-1); }

gainSlider.addEventListener('input', () => {
  const v = Number(gainSlider.value);
  gainValEl.textContent = v + '%';
  if(ctx && master) master.gain.setTargetAtTime(v / 100, ctx.currentTime, 0.05);
});

// --- THREE.JS SPACE SCENE ---
const wrap = document.getElementById('glWrap');
let scene, camera, renderer, sun, planets = [], physWorld = null, galaxy, asteroids = [], camTarget, lookTarget, nextWpTime = 0;
if(window.THREE){
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x03070a, 0.008);
  camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 400);
  camera.position.set(0, 18, 42);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  wrap.appendChild(renderer.domElement);

  const amb = new THREE.AmbientLight(0x33443c, 1.4);
  const pt = new THREE.PointLight(0xffe8a3, 3.2, 120);
  scene.add(amb, pt);

  // 4,000-Star 3D Logarithmic Spiral Galaxy
  const starGeo = new THREE.BufferGeometry();
  const starCount = 4000;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for(let i = 0; i < starCount; i++){
    const r = Math.pow(Math.random(), 0.7) * 95 + 3;
    const arm = (i % 3) * ((Math.PI * 2) / 3);
    const spin = r * 0.14;
    const ang = arm + spin + (Math.random() - 0.5) * 0.55;
    starPos[i*3]   = Math.cos(ang) * r;
    starPos[i*3+1] = (Math.random() - 0.5) * (8 - r * 0.05);
    starPos[i*3+2] = Math.sin(ang) * r;
    const mix = Math.min(1, r / 80);
    starCol[i*3]   = 0.95 * (1 - mix) + 0.36 * mix;
    starCol[i*3+1] = 0.89 * (1 - mix) + 0.85 * mix;
    starCol[i*3+2] = 0.54 * (1 - mix) + 0.95 * mix;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  // Soft circular radial-glow star texture (no squares!)
  const sc = document.createElement('canvas'); sc.width = sc.height = 64;
  const sg = sc.getContext('2d');
  const grd = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,245,220,0.85)');
  grd.addColorStop(0.55, 'rgba(140,220,255,0.18)');
  grd.addColorStop(0.82, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = grd; sg.fillRect(0, 0, 64, 64);
  const starTex = new THREE.CanvasTexture(sc);

  galaxy = new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 1.35, map: starTex, vertexColors: true, transparent: true, opacity: 0.92,
    depthWrite: false, blending: THREE.AdditiveBlending
  }));
  scene.add(galaxy);

  // Background Galaxy Nebula Color Clouds (gold, teal, violet)
  const nebGeo = new THREE.BufferGeometry();
  const nebPos = new Float32Array(180 * 3), nebCol = new Float32Array(180 * 3);
  const nebPalette = [[0.95,0.78,0.35],[0.22,0.85,0.68],[0.55,0.32,0.88]];
  for(let i = 0; i < 180; i++){
    const r = 10 + Math.random() * 85, a = Math.random() * Math.PI * 2;
    nebPos[i*3] = Math.cos(a)*r; nebPos[i*3+1] = (Math.random()-0.5)*10; nebPos[i*3+2] = Math.sin(a)*r;
    const c = nebPalette[i % 3];
    nebCol[i*3] = c[0]; nebCol[i*3+1] = c[1]; nebCol[i*3+2] = c[2];
  }
  nebGeo.setAttribute('position', new THREE.BufferAttribute(nebPos, 3));
  nebGeo.setAttribute('color', new THREE.BufferAttribute(nebCol, 3));
  scene.add(new THREE.Points(nebGeo, new THREE.PointsMaterial({
    size: 16, map: starTex, vertexColors: true, transparent: true, opacity: 0.14,
    depthWrite: false, blending: THREE.AdditiveBlending
  })));

  // 360-degree Deep-Space Background Starfield
  const bgGeo = new THREE.BufferGeometry();
  const bgPos = new Float32Array(1500 * 3);
  for(let i = 0; i < bgPos.length; i++) bgPos[i] = (Math.random() - 0.5) * 260;
  bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
  scene.add(new THREE.Points(bgGeo, new THREE.PointsMaterial({
    size: 0.85, map: starTex, color: 0xd8eef5, transparent: true, opacity: 0.65,
    depthWrite: false, blending: THREE.AdditiveBlending
  })));

  // Cannon.js Zero-G Orbital Physics World

  if(window.CANNON){
    physWorld = new CANNON.World();
    physWorld.gravity.set(0, 0, 0);
  }

  const astGeo = new THREE.DodecahedronGeometry(0.28, 0);
  const astMat = new THREE.MeshStandardMaterial({ color: 0x7b8f84, roughness: 0.85, metalness: 0.25 });
  for(let i = 0; i < 180; i++){
    const am = new THREE.Mesh(astGeo, astMat);
    const ar = 11 + Math.random() * 24, aa = Math.random() * Math.PI * 2;
    am.position.set(Math.cos(aa) * ar, (Math.random() - 0.5) * 4.5, Math.sin(aa) * ar);
    am.scale.setScalar(0.4 + Math.random() * 1.2);
    scene.add(am);
    asteroids.push({ mesh: am, r: ar, a: aa, spd: 0.04 + Math.random() * 0.08, rx: Math.random()*0.02, ry: Math.random()*0.02 });
  }

  // Pure Cosmic Light Orbs (no meaningless wireframe/polyhedral shapes)
  const uCols = [0xff5c8a, 0xa6f0c6, 0xf2e38a, 0x3ad0ff, 0x5cffc0, 0xb07cff, 0x3ecf7a];
  const instNames = ['oboe','flute','harp','horn','cello','celloPizz','contrabass'];
  for(let i = 0; i < 7; i++){
    const col = uCols[i];
    const mesh = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: starTex, color: col, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    mesh.scale.set(7, 7, 1);
    mesh.position.set((Math.random()-0.5)*70, (Math.random()-0.5)*24, (Math.random()-0.5)*70);
    scene.add(mesh);
    let body = null;
    if(physWorld){
      body = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(2.0) });
      body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
      body.velocity.set((Math.random()-0.5)*0.5, (Math.random()-0.5)*0.2, (Math.random()-0.5)*0.5);
      physWorld.addBody(body);
    }
    planets.push({ inst: instNames[i], mesh, body, pulse: 0, rx: 0, ry: 0 });
  }

  // Randomized Universe Exploration Waypoints
  camTarget = new THREE.Vector3(0, 12, 42);
  lookTarget = new THREE.Vector3(0, 0, 0);
  nextWpTime = 0;

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}


if(!window.THREE){
  const fc = document.createElement('canvas');
  fc.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
  wrap.appendChild(fc);
  const fg = fc.getContext('2d');
  const fStars = Array.from({length: 320}, () => ({
    x: (Math.random()-0.5)*2, y: (Math.random()-0.5)*2, z: Math.random()
  }));
  (function drawFallback(){
    requestAnimationFrame(drawFallback);
    fc.width = innerWidth; fc.height = innerHeight;
    fg.fillStyle = '#03070a'; fg.fillRect(0,0,fc.width,fc.height);
    const cx = fc.width/2, cy = fc.height/2;
    fStars.forEach(s => {
      s.z -= 0.002; if(s.z <= 0.02) s.z = 1;
      const px = cx + (s.x / s.z) * cx * 0.6;
      const py = cy + (s.y / s.z) * cy * 0.6;
      const r = (1 - s.z) * 2.5;
      fg.fillStyle = `rgba(210,240,230,${1 - s.z})`;
      fg.beginPath(); fg.arc(px, py, r, 0, Math.PI*2); fg.fill();
    });
  })();
}
function animateGL(now){
  requestAnimationFrame(animateGL);
  if(!renderer) return;
  const t = now * 0.001;
  // [Lesson 5.4] TODO: Declare secEnergy at top of animateGL()

  if(typeof asteroids !== 'undefined') asteroids.forEach(a => {
    a.a += a.spd * 0.004 * secEnergy;
    a.mesh.position.x = Math.cos(a.a) * a.r;
    a.mesh.position.z = Math.sin(a.a) * a.r;
    a.mesh.rotation.x += a.rx; a.mesh.rotation.y += a.ry;
  });
  if(typeof physWorld !== 'undefined' && physWorld) physWorld.step(1/60);
  let amp = 0;
  if(analyser && running){
    const buf = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(buf);
    for(let i = 0; i < buf.length; i++) amp += Math.abs(buf[i] - 128);
    amp = (amp / buf.length) / 32;
  }
  const targetFov = 50 + secEnergy * 10 + amp * 4;
  if(camera && Math.abs(camera.fov - targetFov) > 0.05){
    camera.fov += (targetFov - camera.fov) * 0.03;
    camera.updateProjectionMatrix();
  }
  if(scene && scene.fog) scene.fog.density += ((curSec === 5 ? 0.013 : 0.006) - scene.fog.density) * 0.02;
  if(typeof galaxy !== 'undefined' && galaxy) galaxy.rotation.y += 0.0004 * secEnergy;
  planets.forEach(p => {
    p.mesh.rotation.x += p.rx; p.mesh.rotation.y += p.ry;
    if(p.body && physWorld){
      const dx = -p.body.position.x, dy = -p.body.position.y, dz = -p.body.position.z;
      const d = Math.max(8, Math.sqrt(dx*dx + dy*dy + dz*dz));
      p.body.applyForce(new CANNON.Vec3(dx*0.04/d, dy*0.04/d, dz*0.04/d), p.body.position);
      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
    }
    p.pulse *= 0.91;
    const sc = 7 + p.pulse * (6 + amp * 4);
    p.mesh.scale.set(sc, sc, 1);
  });

  if(t > nextWpTime){
    nextWpTime = t + 7 + Math.random() * 5;
    camTarget.set((Math.random()-0.5)*80, (Math.random()-0.5)*34, (Math.random()-0.5)*80);
    lookTarget.set((Math.random()-0.5)*28, (Math.random()-0.5)*12, (Math.random()-0.5)*28);
  }
  camera.position.lerp(camTarget, 0.012);
  camera.lookAt(lookTarget);
  renderer.render(scene, camera);
}
requestAnimationFrame(animateGL);

// --- AUDIO ENGINE ---
function namedMidi(s){
  const m = /^([A-G])([b#]?)(-?\d+)$/.exec(s);
  if(!m) return 60;
  const pc = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]] + (m[2]==='b'?-1:m[2]==='#'?1:0);
  return (Number(m[3]) + 1) * 12 + pc;
}
// [Lesson 2.1] TODO: Paste namedMidi() & decodeData()
function decodeData(s){
  const text = atob(s.substring(s.indexOf(',') + 1));
  const arr = new Uint8Array(text.length);
  for(let i=0; i<text.length; i++) arr[i] = text.charCodeAt(i);
  return arr.buffer;
}

async function initAudio(){
  if(ctx){ await ctx.resume(); if(decoded) return; }
  else {
    const AC = window.AudioContext || window.webkitAudioContext;
    // [Lesson 2.2] TODO: Initialize AudioContext & master Gain
    master = ctx.createGain();
    for(const k of Object.keys(instGains)){ const b = ctx.createGain(); b.gain.value = instGains[k]; b.connect(master); instBuses[k] = b; }
    master.gain.value = Number(gainSlider.value) / 100;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 2.4; comp.knee.value = 12;
    const limiter = ctx.createDynamicsCompressor();
    // [Lesson 4.3] TODO: Set anti-crackle limiter threshold & ratio
    analyser = ctx.createAnalyser(); analyser.fftSize = 256;

    const con = ctx.createConvolver(), wet = ctx.createGain(); revWetNode = wet;
    wet.gain.value = 0.34;
    const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for(let ch=0; ch<2; ch++){
      const d = ir.getChannelData(ch);
      for(let i=0; i<len; i++) d[i] = (Math.random()*2-1) * Math.pow(1 - i/len, 2.8);
    }
    con.buffer = ir;

    // [Lesson 4.2] TODO: Create 0.38s echo delay
    const echoLp = ctx.createBiquadFilter(); echoLp.type = 'lowpass'; echoLp.frequency.value = 1200;
    const echoFb = ctx.createGain(); echoFb.gain.value = 0.30;
    const echoWet = ctx.createGain(); echoWetNode = echoWet; echoWet.gain.value = 0.28;
    master.connect(echo); echo.connect(echoLp); echoLp.connect(echoWet); echoWet.connect(comp);
    echoLp.connect(echoFb); echoFb.connect(echo);
    // [Lesson 4.1] TODO: Create 42 Hz subClean highpass filter
    master.connect(subClean); subClean.connect(comp);
    master.connect(con); con.connect(wet); wet.connect(comp);
    comp.connect(limiter); limiter.connect(analyser); analyser.connect(ctx.destination);
  }
  if(!decoded){
    await Promise.all(Object.entries(SAMPLES).flatMap(([inst, notes]) =>
      Object.entries(notes).map(async ([name, data]) => {
        const buf = await ctx.decodeAudioData(decodeData(data));
        (buffers[inst] ||= []).push({ midi: namedMidi(name), buf });
      })
    ));
    for(const inst of Object.keys(buffers)) buffers[inst].sort((a,b) => a.midi - b.midi);
    decoded = true;
  }
}

function nearestSample(inst, midi){
  const list = buffers[inst];
  if(!list || !list.length) return null;
  let best = list[0], bestDist = Math.abs(midi - best.midi);
  for(const item of list){
    const d = Math.abs(midi - item.midi);
    if(d < bestDist){ best = item; bestDist = d; }
  }
  return best;
}

function playSample(inst, midi, when, dur, gainVal, panVal){
  if(!ctx || !running || !Number.isFinite(midi) || !Number.isFinite(dur) || gainVal <= 0) return;
  // [Lesson 2.3] TODO: Find nearestSample(inst, midi)
  if(!smp) return;
  const t0 = Math.max(ctx.currentTime + 0.02, when);
  const src = ctx.createBufferSource();
  src.buffer = smp.buf;
  src.playbackRate.setValueAtTime(Math.pow(2, (midi - smp.midi) / 12), t0);

  const safeDur = Math.max(0.85, dur);
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  if(inst === 'cello'){
    tone.frequency.setValueAtTime(950, t0);
    tone.frequency.linearRampToValueAtTime(1450, t0 + safeDur * 0.5);
    tone.frequency.linearRampToValueAtTime(900, t0 + safeDur);
  } else {
    tone.frequency.setValueAtTime(inst === 'harp' ? 3800 : (inst === 'oboe' || inst === 'horn' ? 2400 : 2800), t0);
  }

  const env = ctx.createGain();
  const finalG = gainVal * (instGains[inst] ?? 1);
  env.gain.setValueAtTime(0.0001, t0);
  if(inst === 'cello'){
    const steps = Math.max(4, Math.floor(safeDur / 0.24));
    for(let s = 0; s < steps; s++){
      const st = t0 + (s / steps) * (safeDur - 0.2);
      const swell = (s % 2 === 0) ? finalG * 1.15 : finalG * 0.55;
      env.gain.linearRampToValueAtTime(swell, st + 0.12);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur + 0.18);
  } else {
    env.gain.linearRampToValueAtTime(finalG, t0 + (inst === 'harp' || inst === 'celloPizz' ? 0.02 : 0.18));
    env.gain.setValueAtTime(finalG * 0.85, t0 + safeDur - 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur + 0.15);
  }

  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(panVal, t0);

  src.connect(tone); tone.connect(env); env.connect(pan); pan.connect(instBuses[inst] || master);
  src.start(t0); src.stop(t0 + safeDur + 0.45);
  activeNodes.add(src);
  src.onended = () => activeNodes.delete(src);

  setTimeout(() => {
    const pl = planets.find(x => x.inst === inst);
    if(pl) pl.pulse = 1.0;
    if(running && noteHud) noteHud.textContent = `${inst.toUpperCase()} · ${midiName(Math.round(midi))}`;
  }, Math.max(0, (t0 - ctx.currentTime) * 1000));
}

function scheduleAriaPiece(){
  if(!running || !ctx) return;
  try{
  const baseBpm = 56 + Math.random() * 10;
  let scaleIdx = Math.floor(Math.random() * SCALES.length);
  let root = ROOTS[Math.floor(Math.random() * ROOTS.length)];
  for(let tries = 0; tries < 10; tries++){
    // [Lesson 3.1] TODO: Check RECENT_PIECES uniqueness
    root = ROOTS[Math.floor(Math.random() * ROOTS.length)];
    scaleIdx = Math.floor(Math.random() * SCALES.length);
  }
  RECENT_PIECES.push({ root, scaleIdx });
  if(RECENT_PIECES.length > 5) RECENT_PIECES.shift();

  const scale = SCALES[scaleIdx];
  const prog = [0,3,4,0,5,1,4,0];
  function genMotif(startDeg, len){
    const m = [startDeg];
    for(let i = 1; i < len; i++){
      const step = [-2,-1,1,1,2,-1][Math.floor(Math.random()*6)];
      m.push(Math.max(0, Math.min(7, m[i-1] + step)));
    }
    return m;
  }
  const hookQ = genMotif(0, 6), hookA = genMotif(4, 6), hookB = genMotif(2, 7);
  const secNames = ['INTRO','MAIN THEME','SECOND THEME','PEAK','RETURN','CLOSING'];
  const keyNames = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
  let curTime = ctx.currentTime + 0.4;

  for(let bar = 0; bar < 48; bar++){
    const sec = Math.floor(bar / 8);
    const secTempoMul = [0.96, 1.00, 1.07, 1.11, 0.94, 0.86][sec];
    const barRit = (bar >= 44) ? (1 - (bar - 44) * 0.03) : 1.0;
    const beatSec = 60 / (baseBpm * secTempoMul * barRit);
    const deg = prog[bar % prog.length];
    // [Lesson 3.3] TODO: Set Circle-of-Fifths modShift
    const curRoot = root + modShift;
    const chordRoot = curRoot + scale[deg % scale.length];
    const dyn = [0.65,0.85,0.80,0.95,0.80,0.55][sec] * (bar >= 40 ? Math.max(0.2, 1 - (bar - 40) / 9) : 1);

    setTimeout(() => { if(running){ curSec = sec; liveStatus.textContent = `${keyNames[curRoot % 12]} · ${secNames[sec]} · Chord ${keyNames[chordRoot % 12]}`; } }, Math.max(0, (curTime - ctx.currentTime) * 1000));

    playSample('contrabass', chordRoot - 12, curTime, 4 * beatSec, 0.30 * dyn, 0.0);
    [0, 7, 0, 7].forEach((iv, ci) => {
      let cn = chordRoot - 12 + iv;
      while(cn > 60) cn -= 12; while(cn < 36) cn += 12;
      playSample('cello', cn, curTime + ci * beatSec * 0.95, beatSec * (1.65 + sec * 0.14), 0.25 * dyn, -0.22);
    });
    for(let b = 0; b < 4; b++){
      playSample('celloPizz', chordRoot - 12, curTime + b * beatSec, beatSec, 0.36 * dyn, -0.06);
    }
    if(bar < 46){
      [0, 7, 12, 7].forEach((iv, idx) => {
        let hn = chordRoot + iv;
        while(hn > 67) hn -= 12; while(hn < 48) hn += 12;
        playSample('harp', hn, curTime + idx * beatSec * 0.7, beatSec * 3.5, 0.52 * dyn, 0.25);
      });
    }
    if(bar % 2 === 0 && bar < 47){
      const lead = (sec === 2 || sec === 4) ? 'horn' : 'oboe';
      const motif = (sec === 2) ? hookB : (bar % 4 === 2 ? hookA : (bar > 16 && Math.random() < 0.45 ? genMotif(deg % 5, 5) : hookQ));
      let mOff = 0;
      motif.forEach((st, idx) => {
        let n = curRoot + (lead === 'horn' ? -12 : 0) + scale[(deg + st) % scale.length];
        while(n < 48) n += 12; while(n > 72) n -= 12;
        const stepDur = beatSec * (0.55 + Math.random() * 0.35);
        playSample(lead, n, curTime + mOff, Math.max(0.85, stepDur * 1.6), (0.28 + Math.random() * 0.06) * dyn, -0.05);
        const canonInst = (lead === 'oboe') ? 'horn' : 'flute';
        // [Lesson 3.4] TODO: Compute diatonic harmDeg canon
        let cn2 = curRoot + (canonInst === 'horn' ? -12 : 0) + scale[(deg + harmDeg) % scale.length];
        while(cn2 < 42) cn2 += 12; while(cn2 > 72) cn2 -= 12;
        playSample(canonInst, cn2, curTime + mOff + beatSec * 1.5, Math.max(0.85, stepDur * 1.7), 0.16 * dyn, 0.28);
        mOff += stepDur;
      });
    }
    if(bar % 8 === 7){
      const codaCurves = [[0,2,4,5,4], [4,2,1,2,4], [2,4,5,4,0]];
      const baseCurve = codaCurves[Math.floor(Math.random() * codaCurves.length)];
      const leap = Math.max(0, Math.min(7, baseCurve[baseCurve.length - 1] + (Math.random() < 0.5 ? 2 : -2)));
      const curve = [...baseCurve.slice(0, -1), leap];
      curve.forEach((st, ci) => {
        let fn = curRoot + 12 + scale[st % scale.length];
        while(fn > 79) fn -= 12;
        playSample('flute', fn, curTime + beatSec * (0.8 + ci * 0.58), beatSec * 2.1, 0.22 * dyn, 0.14);
        if(ci % 2 === 0){
          let hn2 = curRoot - 12 + scale[st % scale.length];
          while(hn2 < 42) hn2 += 12;
          playSample('horn', hn2, curTime + beatSec * (0.8 + ci * 0.58), beatSec * 2.3, 0.18 * dyn, -0.14);
        }
      });
      playSample('celloPizz', chordRoot - 12, curTime + beatSec * 3.5, beatSec * 0.9, 0.42 * dyn, 0.0);
    }
    curTime += 4 * beatSec;
  }
  pieceTimer = setTimeout(() => { if(running) scheduleAriaPiece(); }, Math.max(1000, (curTime - ctx.currentTime + 3.0) * 1000));
  }catch(err){ console.error(err); liveStatus.textContent = 'ERR: ' + err.message; }
}

function toggle(){
  if(!running){
    running = true; playBtn.textContent = 'Pause';
    initAudio().then(() => { if(running) scheduleAriaPiece(); }).catch(e => { console.error(e); running = false; playBtn.textContent = 'Play'; });
  } else {
    running = false; playBtn.textContent = 'Play'; liveStatus.textContent = 'PAUSED';
    clearTimeout(pieceTimer);
    for(const n of activeNodes){ try{ n.stop(); }catch(_){} }
    activeNodes.clear();
  }
}
playBtn.addEventListener('click', toggle);

document.querySelectorAll('[data-inst]').forEach(el => {
  el.addEventListener('input', () => { const v = Number(el.value) / 100; instGains[el.dataset.inst] = v; if(ctx && instBuses[el.dataset.inst]) instBuses[el.dataset.inst].gain.setTargetAtTime(v, ctx.currentTime, 0.04); });
});

const revSl = document.getElementById('reverbSlider');
if(revSl) revSl.addEventListener('input', () => { if(ctx && revWetNode) revWetNode.gain.setTargetAtTime(Number(revSl.value)/100, ctx.currentTime, 0.05); });
const echoSl = document.getElementById('echoSlider');
if(echoSl) echoSl.addEventListener('input', () => { if(ctx && echoWetNode) echoWetNode.gain.setTargetAtTime(Number(echoSl.value)/100, ctx.currentTime, 0.05); });
