import * as THREE from './vendor/three.module.js';

const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function makeFabricTexture(baseHex, grainAlpha = 0.08) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const alt = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = alt
        ? `rgba(255,255,255,${grainAlpha})`
        : `rgba(0,0,0,${grainAlpha * 1.1})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeIrisTexture(accentHex = '#38bdf8') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 58, 12, 64, 64, 60);
  g.addColorStop(0, '#07111e');
  g.addColorStop(0.32, '#0b192c');
  g.addColorStop(0.5, accentHex);
  g.addColorStop(0.88, '#1e293b');
  g.addColorStop(1, '#090d16');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 20, 64 + Math.sin(a) * 20);
    ctx.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.48)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeChestXTexture(accentHex = '#38bdf8') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 30);
  ctx.lineTo(98, 98);
  ctx.moveTo(98, 30);
  ctx.lineTo(30, 98);
  ctx.stroke();
  return new THREE.CanvasTexture(c);
}

function blendRot(obj, tx, ty, tz, k = 0.22) {
  obj.rotation.x = lerp(obj.rotation.x, tx, k);
  obj.rotation.y = lerp(obj.rotation.y, ty, k);
  obj.rotation.z = lerp(obj.rotation.z, tz, k);
}

/**
 * Pure-code stylized-realistic 3D character: Mr. X
 * Built with sculpted LatheGeometry, layered eyes with eyelids,
 * swept hair locks, procedural PBR fabric textures, spring scarf,
 * contact shadow, and expressive mood/action presets.
 */
export function createMrXCharacter(options = {}) {
  const {
    scale = 1.0,
    accentColor = '#38bdf8',
    skinColor = '#e6b89c',
    hairColor = '#161a24',
    jacketColor = '#1b2232',
    pantsColor = '#121620',
    shirtColor = '#f1f5f9',
  } = options;

  const accent = new THREE.Color(accentColor);
  const jacketTex = makeFabricTexture(jacketColor, 0.07);
  const pantsTex = makeFabricTexture(pantsColor, 0.06);
  const irisTex = makeIrisTexture(accentColor);
  const chestXTex = makeChestXTexture(accentColor);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: 0.56,
    metalness: 0.02,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffd6c4'),
    sheenRoughness: 0.7,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.42,
    metalness: 0.12,
  });
  const jacketMat = new THREE.MeshPhysicalMaterial({
    map: jacketTex,
    roughness: 0.68,
    metalness: 0.08,
    sheen: 0.4,
    sheenColor: accent.clone().lerp(new THREE.Color('#cbd5e1'), 0.6),
    sheenRoughness: 0.65,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.8,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsTex,
    roughness: 0.78,
    metalness: 0.05,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.42,
    roughness: 0.25,
    metalness: 0.2,
  });
  const shoeMainMat = new THREE.MeshStandardMaterial({
    color: '#0f131c',
    roughness: 0.4,
    metalness: 0.15,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.62,
    metalness: 0.04,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.28,
    metalness: 0.85,
  });
  const darkDetailMat = new THREE.MeshStandardMaterial({
    color: '#0b0f19',
    roughness: 0.4,
    metalness: 0.1,
  });

  const rigRoot = new THREE.Group();
  rigRoot.name = 'MrX_Rig';

  // --- PELVIS ---
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 1.06, 0);
  rigRoot.add(pelvis);

  const hipMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.12, 8, 18), pantsMat);
  hipMesh.rotation.z = Math.PI / 2;
  hipMesh.scale.set(0.85, 1, 0.78);
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  // Belt + brushed buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.19, 0.048, 22), darkDetailMat);
  belt.scale.set(1.06, 1, 0.74);
  belt.position.set(0, 0.08, 0);
  pelvis.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.03), metalMat);
  buckle.position.set(0, 0.08, 0.135);
  pelvis.add(buckle);

  // --- TORSO (Sculpted V-taper Jacket) ---
  const torso = new THREE.Group();
  torso.position.set(0, 0.1, 0);
  pelvis.add(torso);

  const torsoPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.175, 0.02),
    new THREE.Vector2(0.185, 0.16),
    new THREE.Vector2(0.225, 0.34),
    new THREE.Vector2(0.245, 0.48),
    new THREE.Vector2(0.195, 0.56),
    new THREE.Vector2(0.095, 0.59),
  ];
  const jacketGeo = new THREE.LatheGeometry(torsoPts, 28);
  jacketGeo.scale(1.04, 1.0, 0.72);
  const jacketMesh = new THREE.Mesh(jacketGeo, jacketMat);
  jacketMesh.castShadow = true;
  jacketMesh.receiveShadow = true;
  torso.add(jacketMesh);

  // Inner shirt panel
  const shirtPanel = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.44, 0.08), shirtMat);
  shirtPanel.position.set(0, 0.31, 0.125);
  torso.add(shirtPanel);

  // Signature Mr. X glowing chest emblem
  const xEmblem = new THREE.Mesh(
    new THREE.PlaneGeometry(0.115, 0.115),
    new THREE.MeshBasicMaterial({ map: chestXTex, transparent: true })
  );
  xEmblem.position.set(0, 0.39, 0.168);
  torso.add(xEmblem);

  // Jacket lapels (left & right)
  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.42, 0.045), jacketMat);
    lapel.position.set(s * 0.105, 0.34, 0.145);
    lapel.rotation.z = s * -0.14;
    lapel.rotation.y = s * -0.18;
    lapel.castShadow = true;
    torso.add(lapel);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.4, 0.05), accentMat);
    trim.position.set(s * 0.072, 0.34, 0.155);
    trim.rotation.z = s * -0.14;
    torso.add(trim);
  }

  // Popped collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135, 0.155, 0.09, 24, 1, true, Math.PI * 0.25, Math.PI * 1.5),
    jacketMat
  );
  collar.position.set(0, 0.59, -0.01);
  collar.rotation.y = Math.PI;
  torso.add(collar);

  // Spring-physics scarf tail
  const scarfPivot = new THREE.Group();
  scarfPivot.position.set(0, 0.56, -0.12);
  torso.add(scarfPivot);

  const scarfCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.06, -0.14, -0.08),
    new THREE.Vector3(0.02, -0.32, -0.14),
    new THREE.Vector3(-0.04, -0.48, -0.12),
  ]);
  const scarfMesh = new THREE.Mesh(new THREE.TubeGeometry(scarfCurve, 16, 0.036, 8, false), accentMat);
  scarfMesh.scale.set(1.5, 1, 0.45);
  scarfMesh.castShadow = true;
  scarfPivot.add(scarfMesh);

  // --- NECK & HEAD ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.12, 16), skinMat);
  neck.position.set(0, 0.62, 0.01);
  neck.castShadow = true;
  torso.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0.01);
  torso.add(headGroup);

  // Sculpted head with jawline & subtle cheekbones
  const headPts = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.075, 0.005),
    new THREE.Vector2(0.128, 0.075),
    new THREE.Vector2(0.155, 0.175),
    new THREE.Vector2(0.152, 0.275),
    new THREE.Vector2(0.118, 0.345),
    new THREE.Vector2(0.01, 0.365),
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 32);
  headGeo.scale(0.95, 1.0, 1.02);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 12), skinMat);
    ear.scale.set(0.55, 1.15, 0.78);
    ear.position.set(s * 0.145, 0.165, -0.01);
    headGroup.add(ear);
  }

  // Sculpted nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.058, 12), skinMat);
  nose.position.set(0, 0.145, 0.158);
  nose.rotation.x = Math.PI * 0.38;
  headGroup.add(nose);

  // Layered expressive eyes with eyelids
  const eyePairs = [];
  const browPairs = [];
  for (const s of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(s * 0.058, 0.185, 0.128);
    headGroup.add(eyeGroup);

    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(0.031, 18, 18),
      new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.12, clearcoat: 1.0 })
    );
    sclera.scale.set(1.0, 1.08, 0.85);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.019, 20),
      new THREE.MeshBasicMaterial({ map: irisTex })
    );
    iris.position.set(0, 0, 0.027);
    eyeGroup.add(iris);

    const catchlight = new THREE.Mesh(
      new THREE.CircleGeometry(0.0052, 10),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    catchlight.position.set(0.006, 0.007, 0.0282);
    eyeGroup.add(catchlight);

    const upperLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0335, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      skinMat
    );
    upperLid.scale.set(1.02, 1.08, 0.9);
    upperLid.rotation.x = -0.35;
    eyeGroup.add(upperLid);

    eyePairs.push({ eyeGroup, iris, upperLid, side: s });

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.05, 6, 10), hairMat);
    brow.rotation.z = Math.PI / 2;
    brow.position.set(s * 0.06, 0.236, 0.145);
    headGroup.add(brow);
    browPairs.push({ brow, side: s });
  }

  // Expressive mouth (smirk / smile / talk)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.034, 0.0065, 8, 20, Math.PI * 0.78),
    new THREE.MeshStandardMaterial({ color: '#7c3f38', roughness: 0.45 })
  );
  mouth.position.set(0, 0.105, 0.138);
  mouth.rotation.z = Math.PI * 1.11;
  headGroup.add(mouth);

  // Swept layered stylized hair
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.163, 24, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.position.set(0, 0.205, -0.014);
  hairCap.scale.set(0.99, 1.05, 1.04);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  const lockSpecs = [
    [new THREE.Vector3(-0.08, 0.34, 0.04), new THREE.Vector3(-0.11, 0.32, 0.14), new THREE.Vector3(-0.05, 0.27, 0.175)],
    [new THREE.Vector3(-0.01, 0.355, 0.04), new THREE.Vector3(0.02, 0.345, 0.155), new THREE.Vector3(0.085, 0.285, 0.175)],
    [new THREE.Vector3(0.07, 0.335, 0.02), new THREE.Vector3(0.145, 0.31, 0.10), new THREE.Vector3(0.155, 0.245, 0.125)],
    [new THREE.Vector3(-0.10, 0.32, -0.02), new THREE.Vector3(-0.155, 0.27, -0.05), new THREE.Vector3(-0.14, 0.19, -0.09)],
    [new THREE.Vector3(0.0, 0.35, -0.06), new THREE.Vector3(0.0, 0.28, -0.155), new THREE.Vector3(0.0, 0.15, -0.145)],
  ];
  lockSpecs.forEach((pts, i) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const lock = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, i < 2 ? 0.026 : 0.022, 8, false), hairMat);
    lock.castShadow = true;
    headGroup.add(lock);
  });

  // Subtle accent visor-band glint on hair side
  const hairAccent = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.045, 0.08), accentMat);
  hairAccent.position.set(0.142, 0.255, 0.06);
  hairAccent.rotation.x = 0.2;
  headGroup.add(hairAccent);

  // --- ARMS ---
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.265, 0.49, 0);
    torso.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 8, 14), jacketMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.23, 8, 14), jacketMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.022, 16), accentMat);
    cuff.position.y = -0.24;
    elbow.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 14), skinMat);
    hand.scale.set(0.92, 1.15, 0.72);
    hand.position.y = -0.29;
    hand.castShadow = true;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  }
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS ---
  function buildLeg(side) {
    const hipJoint = new THREE.Group();
    hipJoint.position.set(side * 0.105, -0.02, 0);
    pelvis.add(hipJoint);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 8, 16), pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hipJoint.add(thigh);

    const kneeJoint = new THREE.Group();
    kneeJoint.position.set(0, -0.46, 0);
    hipJoint.add(kneeJoint);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.34, 8, 16), pantsMat);
    shin.position.y = -0.22;
    shin.castShadow = true;
    kneeJoint.add(shin);

    const footJoint = new THREE.Group();
    footJoint.position.set(0, -0.44, 0);
    kneeJoint.add(footJoint);

    const sneaker = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.095, 0.24), shoeMainMat);
    upper.position.set(0, -0.02, 0.045);
    upper.castShadow = true;
    sneaker.add(upper);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.036, 0.255), shoeSoleMat);
    sole.position.set(0, -0.072, 0.045);
    sole.castShadow = true;
    sneaker.add(sole);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.127, 0.014, 0.18), accentMat);
    stripe.position.set(0, -0.048, 0.05);
    sneaker.add(stripe);

    footJoint.add(sneaker);
    return { hipJoint, kneeJoint, footJoint, sneaker };
  }
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- COM PIVOT & ROOT ---
  rigRoot.scale.setScalar(scale);
  const comOffset = 1.06 * scale;
  const root = new THREE.Group();
  root.name = 'MrX_Character';
  const comPivot = new THREE.Group();
  comPivot.position.set(0, comOffset, 0);
  rigRoot.position.set(0, -comOffset, 0);
  comPivot.add(rigRoot);
  root.add(comPivot);

  // Soft grounded contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95 * scale, 0.65 * scale),
    new THREE.MeshBasicMaterial({ map: makeContactShadowTexture(), transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  // Secondary spring state for scarf + blink timer
  let scarfVel = 0;
  let scarfAng = 0;
  let prevPosX = 0;
  let prevPosZ = 0;
  let currentMood = 'confident';
  let blinkPhase = 0;
  let nextBlinkAt = 2.6;

  const MOODS = {
    neutral:   { browY: 0.236, browRot: 0.0,   mouthRot: Math.PI * 1.11, mouthY: 0.105, mouthScale: 1.0 },
    confident: { browY: 0.238, browRot: -0.14, mouthRot: Math.PI * 1.14, mouthY: 0.108, mouthScale: 1.05 },
    focused:   { browY: 0.228, browRot: -0.26, mouthRot: Math.PI * 1.08, mouthY: 0.102, mouthScale: 0.85 },
    happy:     { browY: 0.246, browRot: 0.1,   mouthRot: Math.PI * 1.11, mouthY: 0.112, mouthScale: 1.28 },
    surprised: { browY: 0.258, browRot: 0.18,  mouthRot: Math.PI * 1.11, mouthY: 0.098, mouthScale: 0.65 },
  };

  function setMood(mood = 'confident') {
    currentMood = MOODS[mood] ? mood : 'neutral';
  }

  function setPosition(x, y, z = 0) {
    root.position.set(x, y, z);
  }

  function setFacing(yawRad) {
    rigRoot.rotation.y = yawRad;
  }

  function snapFeetToGround(groundY = 0) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    box.setFromObject(leftLeg.sneaker);
    const rBox = new THREE.Box3().setFromObject(rightLeg.sneaker);
    box.union(rBox);
    if (Number.isFinite(box.min.y)) {
      rigRoot.position.y += (root.position.y + groundY - box.min.y);
      root.updateMatrixWorld(true);
    }
  }

  function updateLife(t, dt, speedMetric = 0, isTalking = false) {
    // Auto blink every ~2.8–4.2s
    if (t >= nextBlinkAt && blinkPhase === 0) {
      blinkPhase = 0.001;
      nextBlinkAt = t + 2.8 + Math.random() * 1.6;
    }
    let lidClose = 0;
    if (blinkPhase > 0) {
      blinkPhase += dt * 7.5;
      if (blinkPhase >= Math.PI) {
        blinkPhase = 0;
        lidClose = 0;
      } else {
        lidClose = Math.sin(blinkPhase);
      }
    }
    eyePairs.forEach(({ upperLid }) => {
      upperLid.rotation.x = lerp(-0.35, 0.55, lidClose);
    });

    // Apply mood smoothly
    const m = MOODS[currentMood];
    browPairs.forEach(({ brow, side }) => {
      brow.position.y = lerp(brow.position.y, m.browY, 0.16);
      brow.rotation.z = lerp(brow.rotation.z, Math.PI / 2 + side * m.browRot, 0.16);
    });
    mouth.position.y = lerp(mouth.position.y, m.mouthY, 0.16);
    mouth.scale.x = lerp(mouth.scale.x, m.mouthScale, 0.16);
    mouth.scale.y = lerp(
      mouth.scale.y,
      isTalking ? (0.85 + Math.abs(Math.sin(t * 14)) * 0.75) : 1.0,
      0.28
    );

    // Damped spring lag on scarf
    const dx = root.position.x - prevPosX;
    const dz = root.position.z - prevPosZ;
    prevPosX = root.position.x;
    prevPosZ = root.position.z;
    const moveMag = clamp(Math.hypot(dx, dz) / Math.max(dt, 1e-3), 0, 8);
    const targetAng = clamp(moveMag * 0.14 + speedMetric * 0.18 + Math.sin(t * 2.1) * 0.06, -0.25, 0.85);
    const force = (targetAng - scarfAng) * 32 - scarfVel * 6.5;
    scarfVel += force * Math.min(dt, 0.05);
    scarfAng += scarfVel * Math.min(dt, 0.05);
    scarfPivot.rotation.x = scarfAng;
    scarfPivot.rotation.z = Math.sin(t * 2.8) * 0.05;
  }

  function setAction(action, t, dt = 1 / 60, opts = {}) {
    const k = opts.blend ?? 0.22;
    comPivot.rotation.set(0, 0, 0);
    let speedMetric = 0;

    if (action === 'walk' || action === 'run') {
      const isWalk = action === 'walk';
      const sp = opts.speed ?? 1.0;
      const phi = t * (isWalk ? 5.2 : 8.4) * sp;
      const s = Math.sin(phi);
      const c = Math.cos(phi);
      speedMetric = isWalk ? 1.0 : 2.2;

      pelvis.position.y = 1.06 + (-Math.cos(phi * 2) * (isWalk ? 0.028 : 0.055));
      blendRot(pelvis, isWalk ? 0.04 : 0.14, s * (isWalk ? 0.08 : 0.14), c * 0.025, k);
      blendRot(torso, isWalk ? 0.05 : 0.16, -s * (isWalk ? 0.1 : 0.17), -c * 0.02, k);
      blendRot(headGroup, isWalk ? -0.04 : -0.1, s * 0.04, 0, k);

      const legAmp = isWalk ? 0.5 : 0.72;
      const driveLeg = (leg, phase) => {
        const ps = Math.sin(phase);
        const pc = Math.cos(phase);
        leg.hipJoint.rotation.set(-ps * legAmp, 0, 0);
        leg.kneeJoint.rotation.set(0.06 + Math.max(0, pc) * (isWalk ? 0.52 : 1.1), 0, 0);
        leg.footJoint.rotation.set(-pc * 0.18 + ps * 0.12, 0, 0);
      };
      driveLeg(leftLeg, phi);
      driveLeg(rightLeg, phi + Math.PI);

      const armAmp = isWalk ? 0.42 : 0.72;
      leftArm.shoulder.rotation.set(s * armAmp, 0, 0.12);
      leftArm.elbow.rotation.set(-0.2 - Math.max(0, -s) * 0.45, 0, 0);
      rightArm.shoulder.rotation.set(-s * armAmp, 0, -0.12);
      rightArm.elbow.rotation.set(-0.2 - Math.max(0, s) * 0.45, 0, 0);
    } else if (action === 'wave') {
      pelvis.position.y = 1.06 + Math.sin(t * 2.2) * 0.015;
      blendRot(pelvis, 0, 0.08, 0, k);
      blendRot(torso, -0.02, -0.08, -0.03, k);
      blendRot(headGroup, 0.02, 0.08, 0.06, k);
      blendRot(leftArm.shoulder, 0.08, 0, 0.14, k);
      blendRot(leftArm.elbow, -0.25, 0, 0, k);
      blendRot(rightArm.shoulder, -0.25, 0, -2.55, k);
      blendRot(rightArm.elbow, 0, 0, -0.35 + Math.sin(t * 9.5) * 0.28, k);
      leftLeg.hipJoint.rotation.set(0, 0, 0);
      rightLeg.hipJoint.rotation.set(0, 0, 0);
      leftLeg.kneeJoint.rotation.set(0.03, 0, 0);
      rightLeg.kneeJoint.rotation.set(0.03, 0, 0);
    } else if (action === 'present') {
      pelvis.position.y = 1.06 + Math.sin(t * 1.9) * 0.012;
      blendRot(torso, 0.03, 0.12, 0, k);
      blendRot(headGroup, 0, -0.08, Math.sin(t * 1.4) * 0.04, k);
      blendRot(rightArm.shoulder, -0.75, 0.25, -0.45, k);
      blendRot(rightArm.elbow, -0.55 + Math.sin(t * 2.4) * 0.08, 0, 0, k);
      blendRot(leftArm.shoulder, 0.08, 0, 0.14, k);
      blendRot(leftArm.elbow, -0.35, 0, 0, k);
    } else if (action === 'hero') {
      pelvis.position.y = 1.06 + Math.sin(t * 1.6) * 0.014;
      blendRot(pelvis, 0, -0.1, 0, k);
      blendRot(torso, -0.05, 0.1, 0, k);
      blendRot(headGroup, -0.06, -0.06, 0, k);
      blendRot(leftArm.shoulder, -0.15, 0, 0.58, k);
      blendRot(leftArm.elbow, -1.25, 0.3, 0, k);
      blendRot(rightArm.shoulder, -0.15, 0, -0.58, k);
      blendRot(rightArm.elbow, -1.25, -0.3, 0, k);
      leftLeg.hipJoint.rotation.set(-0.08, 0, 0.08);
      rightLeg.hipJoint.rotation.set(0.08, 0, -0.08);
      leftLeg.kneeJoint.rotation.set(0.05, 0, 0);
      rightLeg.kneeJoint.rotation.set(0.05, 0, 0);
    } else {
      // Natural breathing idle
      const breath = Math.sin(t * 1.8);
      pelvis.position.y = 1.06 + breath * 0.012;
      blendRot(pelvis, 0, Math.sin(t * 0.6) * 0.04, 0, k);
      blendRot(torso, breath * 0.025, -Math.sin(t * 0.6) * 0.04, 0, k);
      blendRot(headGroup, Math.sin(t * 0.9) * 0.03, Math.sin(t * 0.45) * 0.09, Math.sin(t * 0.7) * 0.025, k);
      blendRot(leftArm.shoulder, 0.05, 0, 0.14 + breath * 0.02, k);
      blendRot(leftArm.elbow, -0.26, 0, 0, k);
      blendRot(rightArm.shoulder, 0.05, 0, -0.14 - breath * 0.02, k);
      blendRot(rightArm.elbow, -0.26, 0, 0, k);
      leftLeg.hipJoint.rotation.set(0, 0, 0.03);
      rightLeg.hipJoint.rotation.set(0, 0, -0.03);
      leftLeg.kneeJoint.rotation.set(0.03, 0, 0);
      rightLeg.kneeJoint.rotation.set(0.03, 0, 0);
      leftLeg.footJoint.rotation.set(0, 0, 0);
      rightLeg.footJoint.rotation.set(0, 0, 0);
    }

    updateLife(t, dt, speedMetric, action === 'talk' || !!opts.talking);
  }

  return {
    root,
    comPivot,
    rig: { root: rigRoot, pelvis, torso, headGroup, leftArm, rightArm, leftLeg, rightLeg },
    setPosition,
    setFacing,
    setMood,
    setAction,
    snapFeetToGround,
    update: (t, dt) => updateLife(t, dt),
  };
}
