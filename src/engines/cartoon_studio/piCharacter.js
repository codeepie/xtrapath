import * as THREE from './vendor/three.module.js';
import { createPerfectStickman, applyLocomotionPose } from './perfectStickmanRig.js';

const TWO_PI = Math.PI * 2;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function blendRot(obj, tx, ty, tz, k = 0.24) {
  obj.rotation.x = lerp(obj.rotation.x, tx, k);
  obj.rotation.y = lerp(obj.rotation.y, ty, k);
  obj.rotation.z = lerp(obj.rotation.z, tz, k);
}

/**
 * Reusable 3D Pi Character Engine
 * Wraps createPerfectStickman with a Center-of-Mass (COM) flip pivot,
 * smooth action library, and 3D 2-bone IK hand reaching.
 */
export function createPiCharacter(options = {}) {
  const { characterId = 'pi', scale = 1.0 } = options;
  const rig = createPerfectStickman({ characterId });
  rig.root.scale.setScalar(scale);

  // Center-of-Mass pivot at pelvis height (1.25 * scale)
  const comOffset = 1.25 * scale;
  const root = new THREE.Group();
  const comPivot = new THREE.Group();
  comPivot.position.set(0, comOffset, 0);
  rig.root.position.set(0, -comOffset, 0);
  comPivot.add(rig.root);
  root.add(comPivot);

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const groundBox = new THREE.Box3();
  const footBoxTmp = new THREE.Box3();

  function snapToGround(groundY = 0) {
    root.updateMatrixWorld(true);
    groundBox.setFromObject(rig.root);
    // groundBox.min.y is in WORLD space, so compare against (root.position.y + groundY)
    rig.root.position.y += (root.position.y + groundY - groundBox.min.y);
    root.updateMatrixWorld(true);
  }

  function snapFeetToGround(groundY = 0) {
    root.updateMatrixWorld(true);
    groundBox.setFromObject(rig.leftLeg.sneaker);
    footBoxTmp.setFromObject(rig.rightLeg.sneaker);
    groundBox.union(footBoxTmp);
    if (Number.isFinite(groundBox.min.y)) {
      rig.root.position.y += (root.position.y + groundY - groundBox.min.y);
      root.updateMatrixWorld(true);
    }
  }

  function setPosition(x, y, z = 0) {
    root.position.set(x, y, z);
  }

  function setFacing(yawRad) {
    rig.root.rotation.y = yawRad;
  }

  function setAction(action, t, dt = 1 / 60, opts = {}) {
    const k = opts.blend ?? 0.24;
    comPivot.rotation.set(0, 0, 0);

    if (action === 'walk' || action === 'run' || action === 'sprint') {
      const isWalk = action === 'walk';
      const isSprint = action === 'sprint';
      const sp = opts.speed ?? 1.0;
      const stride = opts.stride ?? 1.0;
      const freq = (isWalk ? 5.2 : (isSprint ? 10.5 : 8.2)) * sp;
      const phi = t * freq;
      const s = Math.sin(phi);
      const c = Math.cos(phi);

      // Subtle vertical bounce on double-frequency (low at contact, high at passing/flight)
      const bounce = -Math.cos(phi * 2) * (isWalk ? 0.032 : (isSprint ? 0.068 : 0.052));
      rig.pelvis.position.y = 1.25 + bounce;
      rig.root.position.y = -comOffset - 0.16 + (opts.groundY ?? 0);

      // Natural hip & torso counter-twist + athletic forward lean
      const lean = isWalk ? 0.06 : (isSprint ? 0.28 : 0.18);
      const twist = isWalk ? 0.08 : (isSprint ? 0.16 : 0.12);
      rig.pelvis.rotation.set(lean * 0.25, s * twist, c * 0.025);
      rig.torso.rotation.set(lean * 0.75, -s * twist * 1.15, -c * 0.02);
      rig.headGroup.rotation.set(-lean * 0.65, s * twist * 0.15, 0);

      // Natural single-leg gait curve: smooth forward reach, soft stance bend, natural heel recovery
      const legAmp = (isWalk ? 0.52 : (isSprint ? 0.86 : 0.68)) * stride;
      const kneeBase = isWalk ? 0.04 : 0.14;
      const kneeSwing = isWalk ? 0.48 : (isSprint ? 1.48 : 1.18);

      const driveLeg = (leg, phase) => {
        const ps = Math.sin(phase);
        const pc = Math.cos(phase);
        // Thigh: negative X swings forward, positive X pushes back
        const hip = -ps * legAmp;
        // Knee: bends cleanly during swing recovery (when pc > 0) and softens at stance contact
        const swingKnee = Math.max(0, pc) * kneeSwing;
        const stanceKnee = Math.max(0, -pc) * (isWalk ? 0.12 : 0.34);
        const knee = kneeBase + swingKnee + stanceKnee;
        // Ankle: slight dorsiflexion at heel strike, plantarflexion at toe-off
        const foot = -pc * (isWalk ? 0.18 : 0.28) + ps * (isWalk ? 0.12 : 0.18);
        leg.hipJoint.rotation.set(hip, 0, 0);
        leg.kneeJoint.rotation.set(knee, 0, 0);
        leg.footJoint.rotation.set(foot, 0, 0);
      };

      driveLeg(rig.leftLeg, phi);
      driveLeg(rig.rightLeg, phi + Math.PI);

      // Opposite relaxed arm swing with natural elbow bend (bends more on forward swing)
      const armAmp = isWalk ? 0.42 : (isSprint ? 0.88 : 0.68);
      const driveArm = (arm, sideSign, phase) => {
        const ps = Math.sin(phase);
        // Opposite phase to matching leg
        const shX = ps * armAmp;
        const fwdBend = Math.max(0, -shX);
        const elX = isWalk
          ? -0.22 - fwdBend * 0.65
          : -1.18 - fwdBend * 0.32;
        arm.shoulderJoint.rotation.set(shX, sideSign * -0.06, sideSign * (isWalk ? 0.12 : 0.18));
        arm.elbowJoint.rotation.set(elX, 0, 0);
      };

      driveArm(rig.leftArm, -1, phi);
      driveArm(rig.rightArm, 1, phi + Math.PI);
      if (opts.ground !== false) snapFeetToGround(opts.groundY ?? 0);
      return;
    }

    if (action === 'idle') {
      applyLocomotionPose(rig, 'idle', t, dt);
      if (opts.ground !== false) snapToGround(opts.groundY ?? 0);
      return;
    }

    if (action === 'jump') {
      // p in [0, 1] across jump arc
      rig.root.position.y = -comOffset - 0.16 + (opts.groundY ?? 0);
      const p = clamp(opts.progress ?? ((t * 0.8) % 1), 0, 1);
      const tuck = Math.sin(p * Math.PI);
      blendRot(rig.torso, 0.35 * tuck, 0, 0, k);
      blendRot(rig.headGroup, -0.2 * tuck, 0, 0, k);
      blendRot(rig.leftLeg.hipJoint, -1.25 * tuck, 0, -0.04, k);
      blendRot(rig.leftLeg.kneeJoint, 1.45 * tuck, 0, 0, k);
      blendRot(rig.rightLeg.hipJoint, 0.45 * tuck, 0, 0.04, k);
      blendRot(rig.rightLeg.kneeJoint, 0.85 * tuck, 0, 0, k);
      blendRot(rig.leftArm.shoulderJoint, -1.1 * tuck, 0, -0.2, k);
      blendRot(rig.leftArm.elbowJoint, -0.8 * tuck, 0, 0, k);
      blendRot(rig.rightArm.shoulderJoint, -0.9 * tuck, 0, 0.2, k);
      blendRot(rig.rightArm.elbowJoint, -0.9 * tuck, 0, 0, k);
      return;
    }

    if (action === 'flip') {
      rig.root.position.y = -comOffset - 0.16 + (opts.groundY ?? 0);
      const p = clamp(opts.progress ?? ((t * 0.9) % 1), 0, 1);
      const dir = opts.dir ?? -1; // -1 front flip, +1 backflip
      const tuck = Math.sin(p * Math.PI);
      comPivot.rotation.z = dir * p * TWO_PI;
      blendRot(rig.torso, 0.7 * tuck, 0, 0, k);
      blendRot(rig.headGroup, 0.25 * tuck, 0, 0, k);
      blendRot(rig.leftLeg.hipJoint, -1.75 * tuck, 0, -0.05, k);
      blendRot(rig.leftLeg.kneeJoint, 2.0 * tuck, 0, 0, k);
      blendRot(rig.rightLeg.hipJoint, -1.7 * tuck, 0, 0.05, k);
      blendRot(rig.rightLeg.kneeJoint, 1.95 * tuck, 0, 0, k);
      blendRot(rig.leftArm.shoulderJoint, -1.2 * tuck, 0, -0.15, k);
      blendRot(rig.leftArm.elbowJoint, -1.2 * tuck, 0, 0, k);
      blendRot(rig.rightArm.shoulderJoint, -1.2 * tuck, 0, 0.15, k);
      blendRot(rig.rightArm.elbowJoint, -1.2 * tuck, 0, 0, k);
      return;
    }

    if (action === 'slide') {
      blendRot(rig.torso, -0.78, 0, 0, k);
      blendRot(rig.headGroup, 0.44, 0, 0, k);
      blendRot(rig.leftLeg.hipJoint, -1.25, 0, 0, k);
      blendRot(rig.leftLeg.kneeJoint, 0.12, 0, 0, k);
      blendRot(rig.rightLeg.hipJoint, -0.62, 0, 0, k);
      blendRot(rig.rightLeg.kneeJoint, 1.48, 0, 0, k);
      blendRot(rig.leftArm.shoulderJoint, 0.75, 0, -0.25, k);
      blendRot(rig.rightArm.shoulderJoint, -0.85, 0, 0.25, k);
      if (opts.ground !== false) snapToGround(opts.groundY ?? 0);
      return;
    }

    if (action === 'push') {
      blendRot(rig.torso, 0.48, 0, 0, k);
      blendRot(rig.headGroup, -0.25, 0, 0, k);
      blendRot(rig.leftLeg.hipJoint, -0.55, 0, -0.05, k);
      blendRot(rig.leftLeg.kneeJoint, 0.55, 0, 0, k);
      blendRot(rig.rightLeg.hipJoint, 0.65, 0, 0.05, k);
      blendRot(rig.rightLeg.kneeJoint, 0.25, 0, 0, k);
      blendRot(rig.leftArm.shoulderJoint, -1.45, 0, -0.1, k);
      blendRot(rig.leftArm.elbowJoint, -0.2, 0, 0, k);
      blendRot(rig.rightArm.shoulderJoint, -1.45, 0, 0.1, k);
      blendRot(rig.rightArm.elbowJoint, -0.2, 0, 0, k);
      if (opts.ground !== false) snapToGround(opts.groundY ?? 0);
    }
  }

  /**
   * 3D 2-bone IK: aims Pi's left or right hand toward a 3D world position.
   */
  function reachHand(side, targetWorld, upperLen = 0.36 * scale, lowerLen = 0.34 * scale) {
    const arm = side === 'left' ? rig.leftArm : rig.rightArm;
    root.updateMatrixWorld(true);
    arm.shoulderJoint.getWorldPosition(tmpA);
    tmpB.copy(targetWorld).sub(tmpA);

    // Convert world direction into rig.root local space
    const invQ = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    tmpB.applyQuaternion(invQ);

    const d = clamp(tmpB.length(), 0.05, upperLen + lowerLen - 0.01);
    const pitch = Math.atan2(tmpB.z, -tmpB.y); // forward (+Z) is negative shoulder X
    const cosA = clamp((upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d), -1, 1);
    const cosB = clamp((upperLen * upperLen + lowerLen * lowerLen - d * d) / (2 * upperLen * lowerLen), -1, 1);
    const shAng = -pitch - Math.acos(cosA) * 0.5;
    const elAng = -(Math.PI - Math.acos(cosB));

    arm.shoulderJoint.rotation.set(shAng, 0, side === 'left' ? -0.1 : 0.1);
    arm.elbowJoint.rotation.set(elAng, 0, 0);
  }

  function updateEyes(expr = 'happy', t = 0, gazeX = 0, gazeY = 0) {
    const blink = (t % 3.2) > 3.06 ? 1 : 0;
    rig.updateEyebrows(expr, 0);
    rig.renderEyeCanvas(rig.leftEye, gazeX, gazeY, blink, expr);
    rig.renderEyeCanvas(rig.rightEye, gazeX, gazeY, blink, expr);
  }

  return {
    root,
    comPivot,
    rig,
    setPosition,
    setFacing,
    setAction,
    snapToGround: snapFeetToGround,
    reachHand,
    updateEyes,
  };
}

