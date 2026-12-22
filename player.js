// You, on foot: running, jumping and turning like a Roblox character, with solid collisions.
import * as THREE from 'three';
import { ground, onLand } from './world.js';
import { DT } from './physics.js';
export function makePlayer(phys) {
  const { R, world } = phys, body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -40, 0)), col = world.createCollider(R.ColliderDesc.capsule(.56, .3).setCollisionGroups(0x00080001), body), cc = world.createCharacterController(.03);
  cc.enableAutostep(.42, .15, true); cc.enableSnapToGround(.35); cc.setApplyImpulsesToDynamicBodies(true); cc.setCharacterMass(75); cc.setMaxSlopeClimbAngle(.9); body.setEnabled(false);
  const S = { on: false, hp: 100, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, grounded: true, phase: 0, move: 0, airT: 0, hurtT: 9, kx: 0, kz: 0, p0: new THREE.Vector3(), p1: new THREE.Vector3(), want: { x: 0, z: 0, jump: false }, dead: 0, fly: null };
  const H = .86;
  return Object.assign(S, {
    enter(x, z, yaw, y) { Object.assign(S, { on: true, x, z, y: y ?? ground(x, z) + .05, yaw, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, move: 0, fly: null }); body.setEnabled(true); body.setTranslation({ x, y: S.y + H, z }, true); S.p0.set(x, S.y, z); S.p1.copy(S.p0); },
    leave() { S.on = false; S.fly = null; body.setEnabled(false); body.setTranslation({ x: 0, y: -40, z: 0 }, true); },
    // Thrown from the car: through the air, down, a moment on the ground, then back up
    launch(vx, vy, vz, dmg) { S.fly = { t: 0, down: 0, dmg, spin: 0 }; S.vx = vx; S.vy = vy; S.vz = vz; S.grounded = false; },
    step() {
      if (!S.on) return; const F = S.fly;
      if (F) { // no steering: walls bounce you back, the ground slows you down
        F.t += DT; S.want.jump = false; S.vy = Math.max(-40, S.vy - 15 * DT); const drag = S.grounded ? 1 - DT * 4.5 : 1 - DT * .15; S.vx *= drag; S.vz *= drag; cc.computeColliderMovement(col, { x: S.vx * DT, y: S.vy * DT, z: S.vz * DT }, R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0075, c => c.parent()?.handle !== body.handle);
        const m = cc.computedMovement(), p = body.translation(), hv = Math.hypot(S.vx, S.vz); if (hv > 1 && (m.x * S.vx + m.z * S.vz) / hv < hv * DT * .4) { S.vx *= -.22; S.vz *= -.22; } S.grounded = cc.computedGrounded(); if (S.grounded && S.vy < 0) S.vy = -1; if (S.grounded && F.t > .15) { if (!F.down && F.dmg) { S.hp -= F.dmg; S.hurtT = 0; F.thud = F.dmg; F.dmg = 0; } F.down += DT; } if (F.down > 2.3 && !S.dead) { S.fly = null; S.vx = S.vz = 0; }
        body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z }); S.p0.copy(S.p1); S.x = p.x + m.x; S.y = p.y + m.y - H - .03; S.z = p.z + m.z; S.p1.set(S.x, S.y, S.z); S.airT = 0; return;
      }
      const k = Math.min(1, DT * (S.grounded ? 14 : 4)), w = S.dead ? { x: 0, z: 0 } : S.want; S.vx += (w.x - S.vx) * k; S.vz += (w.z - S.vz) * k; S.kx *= 1 - DT * 4; S.kz *= 1 - DT * 4;
      if (S.want.jump && S.grounded && !S.dead) { S.vy = 6.6; S.grounded = false; S.jumped = true; } S.vy = Math.max(-40, S.vy - 17 * DT);
      cc.computeColliderMovement(col, { x: (S.vx + S.kx) * DT, y: S.vy * DT, z: (S.vz + S.kz) * DT }, R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0075, c => c.parent()?.handle !== body.handle);
      const m = cc.computedMovement(), p = body.translation(); S.grounded = cc.computedGrounded(); if (S.grounded && S.vy < 0) S.vy = -1; if (S.vy > 0 && m.y < S.vy * DT * .3) S.vy = 0;
      body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z }); S.p0.copy(S.p1); S.x = p.x + m.x; S.y = p.y + m.y - H - .03; S.z = p.z + m.z; S.p1.set(S.x, S.y, S.z); S.airT = S.grounded ? 0 : S.airT + DT;
    },
    hit(dmg, dx = 0, dz = 0, f = 0) { if (!S.on || S.dead) return; S.hp -= dmg; S.hurtT = 0; S.kx += dx * f; S.kz += dz * f; if (f > 5) S.vy = 3; },
    heal(dt) { S.hurtT += dt; if (S.hurtT > 5 && !S.dead) S.hp = Math.min(100, S.hp + dt * 14); },
    wet: () => S.on && (S.y < -1.2 || !onLand(S.x, S.z) && S.y < -.5),
  });
}
