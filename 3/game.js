import * as THREE from "three";

const canvas = document.querySelector("#game");
const playerHpEl = document.querySelector("#player-hp");
const enemyHpEl = document.querySelector("#enemy-hp");
const scoreEl = document.querySelector("#score");
const roundStateEl = document.querySelector("#round-state");
const weaponEl = document.querySelector("#weapon");
const restartButton = document.querySelector("#restart");

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x080a0a, 0.035);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 140);
const cameraTarget = new THREE.Vector3();

const clock = new THREE.Clock();
const keys = new Set();
const pointer = new THREE.Vector2();
const arenaRadius = 18;
const player = makeFighter({
  name: "ALPHA",
  body: 0x42dfc1,
  armor: 0xdadfcb,
  glow: 0x9fffe8,
});
const enemy = makeFighter({
  name: "OMEGA",
  body: 0xff5148,
  armor: 0x33383c,
  glow: 0xffd15c,
});

const state = {
  playerHp: 100,
  enemyHp: 100,
  playerScore: 0,
  enemyScore: 0,
  playerCooldown: 0,
  enemyCooldown: 0,
  hitStop: 0,
  weapon: "blade",
  roundOver: false,
};

const audio = {
  context: null,
  unlocked: false,
};

player.root.position.set(-5, 0, 0);
enemy.root.position.set(5, 0, 0);
scene.add(player.root, enemy.root);

buildWorld();
resetRound();
resize();
animate();

window.addEventListener("resize", resize);
window.addEventListener("keydown", (event) => {
  keys.add(event.code);
  unlockAudio();
  if (event.code === "KeyQ" && !event.repeat) {
    event.preventDefault();
    switchWeapon();
  }
  if (event.code === "KeyK" && !event.repeat) {
    event.preventDefault();
    jump(player);
  }
  if (event.code === "Space" || event.code === "KeyJ") {
    event.preventDefault();
    strike(player, enemy, "player");
  }
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("pointermove", (event) => {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener("pointerdown", () => {
  unlockAudio();
  strike(player, enemy, "player");
});
restartButton.addEventListener("click", resetRound);

function buildWorld() {
  scene.add(new THREE.HemisphereLight(0xd9fff0, 0x15130e, 1.35));

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-8, 16, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -28;
  key.shadow.camera.right = 28;
  key.shadow.camera.top = 28;
  key.shadow.camera.bottom = -28;
  scene.add(key);

  const rim = new THREE.PointLight(0xff4d3c, 80, 52, 1.7);
  rim.position.set(12, 10, -10);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(arenaRadius, arenaRadius, 0.5, 96),
    new THREE.MeshStandardMaterial({
      color: 0x171b1b,
      metalness: 0.7,
      roughness: 0.38,
    }),
  );
  floor.receiveShadow = true;
  floor.position.y = -0.28;
  scene.add(floor);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(arenaRadius, 0.08, 8, 160),
    new THREE.MeshStandardMaterial({
      color: 0xeef35f,
      emissive: 0xd8df3a,
      emissiveIntensity: 1.4,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  scene.add(ring);

  const gridMaterial = new THREE.LineBasicMaterial({
    color: 0x50605c,
    transparent: true,
    opacity: 0.34,
  });
  for (let i = -16; i <= 16; i += 2) {
    const h = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-16, 0.02, i),
      new THREE.Vector3(16, 0.02, i),
    ]);
    const v = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(i, 0.02, -16),
      new THREE.Vector3(i, 0.02, 16),
    ]);
    scene.add(new THREE.Line(h, gridMaterial), new THREE.Line(v, gridMaterial));
  }

  const towerMaterial = new THREE.MeshStandardMaterial({
    color: 0x272d30,
    metalness: 0.8,
    roughness: 0.46,
  });
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const height = 2 + Math.random() * 5;
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, height, 0.65),
      towerMaterial,
    );
    tower.position.set(Math.cos(angle) * 22, height / 2 - 0.2, Math.sin(angle) * 22);
    tower.rotation.y = angle;
    tower.castShadow = true;
    tower.receiveShadow = true;
    scene.add(tower);
  }
}

function makeFighter(colors) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colors.body,
    metalness: 0.78,
    roughness: 0.25,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: colors.armor,
    metalness: 0.88,
    roughness: 0.32,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: colors.glow,
    emissive: colors.glow,
    emissiveIntensity: 1.9,
    metalness: 0.1,
    roughness: 0.18,
  });

  const parts = {};
  parts.torso = box(1.45, 2, 0.82, bodyMat, 0, 2.55, 0);
  parts.chest = box(1.78, 0.72, 0.24, glowMat, 0, 2.9, 0.43);
  parts.head = box(0.82, 0.62, 0.72, armorMat, 0, 3.9, 0);
  parts.eye = box(0.54, 0.12, 0.08, glowMat, 0, 3.95, 0.4);
  parts.leftArm = makeArm(-1, bodyMat, armorMat, glowMat);
  parts.rightArm = makeArm(1, bodyMat, armorMat, glowMat);
  parts.leftLeg = makeLeg(-0.42, bodyMat, armorMat);
  parts.rightLeg = makeLeg(0.42, bodyMat, armorMat);
  parts.blade = makeBlade(glowMat);
  parts.gun = makeGun(armorMat, glowMat);
  parts.gun.visible = false;
  parts.rightArm.add(parts.blade, parts.gun);

  root.add(
    parts.torso,
    parts.chest,
    parts.head,
    parts.eye,
    parts.leftArm,
    parts.rightArm,
    parts.leftLeg,
    parts.rightLeg,
  );

  const flame = new THREE.PointLight(colors.glow, 5, 7);
  flame.position.set(0, 1.5, -0.58);
  root.add(flame);

  return {
    root,
    parts,
    velocity: new THREE.Vector3(),
    jumpHeight: 0,
    jumpVelocity: 0,
    grounded: true,
    punchTime: 0,
    step: 0,
    colors,
  };
}

function makeArm(side, bodyMat, armorMat, glowMat) {
  const arm = new THREE.Group();
  const shoulder = box(0.62, 0.62, 0.74, armorMat, side * 1.15, 3.15, 0);
  const upper = box(0.42, 1.12, 0.46, bodyMat, side * 1.34, 2.42, 0);
  const fist = box(0.72, 0.48, 0.72, glowMat, side * 1.36, 1.66, 0.08);
  arm.add(shoulder, upper, fist);
  return arm;
}

function makeLeg(x, bodyMat, armorMat) {
  const leg = new THREE.Group();
  leg.add(
    box(0.52, 1.25, 0.54, bodyMat, x, 1.0, 0),
    box(0.72, 0.32, 0.98, armorMat, x, 0.16, 0.18),
  );
  return leg;
}

function makeBlade(glowMat) {
  const blade = new THREE.Group();
  const edge = box(0.18, 1.8, 0.22, glowMat, 1.36, 1.48, 0.76);
  edge.rotation.x = -0.35;
  const guard = box(0.78, 0.14, 0.18, glowMat, 1.36, 1.8, 0.4);
  blade.add(edge, guard);
  return blade;
}

function makeGun(armorMat, glowMat) {
  const gun = new THREE.Group();
  gun.add(
    box(0.4, 0.34, 1.4, armorMat, 1.36, 1.68, 0.74),
    box(0.2, 0.22, 0.42, glowMat, 1.36, 1.68, 1.62),
  );
  return gun;
}

function box(width, height, depth, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);
  const slow = state.hitStop > 0 ? 0.18 : 1;
  state.hitStop = Math.max(0, state.hitStop - dt);
  update(dt * slow);
  renderer.render(scene, camera);
}

function update(dt) {
  state.playerCooldown = Math.max(0, state.playerCooldown - dt);
  state.enemyCooldown = Math.max(0, state.enemyCooldown - dt);

  if (!state.roundOver) {
    updatePlayer(dt);
    updateEnemy(dt);
  }

  updateFighter(player, dt);
  updateFighter(enemy, dt);
  faceEachOther();
  updateCamera(dt);
  updateHud();
}

function updatePlayer(dt) {
  const move = new THREE.Vector3();
  if (keys.has("KeyW")) move.z -= 1;
  if (keys.has("KeyS")) move.z += 1;
  if (keys.has("KeyA")) move.x -= 1;
  if (keys.has("KeyD")) move.x += 1;
  if (move.lengthSq() > 0) move.normalize();

  const speed = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 9.2 : 6.4;
  player.velocity.lerp(move.multiplyScalar(speed), 0.18);
  player.root.position.addScaledVector(player.velocity, dt);
  applyJump(player, dt);
  clampToArena(player.root.position);
}

function updateEnemy(dt) {
  const toPlayer = player.root.position.clone().sub(enemy.root.position);
  toPlayer.y = 0;
  const distance = toPlayer.length();
  const desired = toPlayer.normalize().multiplyScalar(distance > 4 ? 4.6 : -2.8);
  enemy.velocity.lerp(desired, distance > 2.6 ? 0.045 : 0.075);
  enemy.root.position.addScaledVector(enemy.velocity, dt);
  applyJump(enemy, dt);
  clampToArena(enemy.root.position);

  if (distance < 3.25 && state.enemyCooldown <= 0) {
    strike(enemy, player, "enemy");
  }
}

function updateFighter(fighter, dt) {
  const speed = fighter.velocity.length();
  fighter.step += speed * dt * 2.4;
  fighter.root.position.y = fighter.jumpHeight + Math.sin(fighter.step) * 0.045;
  fighter.parts.leftLeg.rotation.x = Math.sin(fighter.step) * 0.18;
  fighter.parts.rightLeg.rotation.x = -Math.sin(fighter.step) * 0.18;
  fighter.parts.leftArm.rotation.x = -Math.sin(fighter.step) * 0.12;
  fighter.parts.rightArm.rotation.x = Math.sin(fighter.step) * 0.12;

  fighter.punchTime = Math.max(0, fighter.punchTime - dt * 5.5);
  if (fighter.punchTime > 0) {
    const t = Math.sin(fighter.punchTime * Math.PI);
    fighter.parts.rightArm.position.z = t * 1.15;
    fighter.parts.rightArm.rotation.x = -t * 0.75;
  } else {
    fighter.parts.rightArm.position.z = 0;
  }
}

function strike(attacker, defender, owner) {
  const cooldownKey = owner === "player" ? "playerCooldown" : "enemyCooldown";
  if (state.roundOver || state[cooldownKey] > 0) return;

  const weapon = owner === "player" ? state.weapon : "blade";
  const stats = getWeaponStats(weapon, owner);
  state[cooldownKey] = stats.cooldown;
  attacker.punchTime = 1;
  setWeaponVisual(attacker, weapon);
  playAttackSound(weapon);

  const distance = attacker.root.position.distanceTo(defender.root.position);
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(attacker.root.quaternion);
  const toDefender = defender.root.position.clone().sub(attacker.root.position).normalize();
  const aligned = forward.dot(toDefender) > stats.alignment;

  if (weapon === "gun") {
    spawnBeam(attacker.root.position, forward, distance < stats.range && aligned ? defender.root.position : null);
  }

  if (distance < stats.range && aligned) {
    const damage = stats.damage;
    const knockback = toDefender.multiplyScalar(stats.knockback);
    defender.velocity.add(knockback);
    state.hitStop = weapon === "blade" ? 0.08 : 0.035;
    if (owner === "player") state.enemyHp = Math.max(0, state.enemyHp - damage);
    else state.playerHp = Math.max(0, state.playerHp - damage);
    spawnSparks(defender.root.position, attacker.colors.glow);
    playHitSound(weapon);
    checkRound();
  }
}

function getWeaponStats(weapon, owner) {
  if (weapon === "gun") {
    return {
      range: 15,
      damage: owner === "player" ? 8 : 6,
      cooldown: owner === "player" ? 0.34 : 0.72,
      knockback: 2.1,
      alignment: 0.72,
    };
  }
  return {
    range: 3.75,
    damage: owner === "player" ? 16 : 9,
    cooldown: owner === "player" ? 0.55 : 0.72,
    knockback: owner === "player" ? 5.4 : 3.2,
    alignment: 0.32,
  };
}

function switchWeapon() {
  state.weapon = state.weapon === "blade" ? "gun" : "blade";
  setWeaponVisual(player, state.weapon);
  playSwitchSound();
  updateHud();
}

function setWeaponVisual(fighter, weapon) {
  fighter.parts.blade.visible = weapon === "blade";
  fighter.parts.gun.visible = weapon === "gun";
}

function jump(fighter) {
  if (!fighter.grounded || state.roundOver) return;
  fighter.grounded = false;
  fighter.jumpVelocity = 8.2;
  playJumpSound();
}

function applyJump(fighter, dt) {
  if (fighter.grounded) return;
  fighter.jumpVelocity -= 21 * dt;
  fighter.jumpHeight += fighter.jumpVelocity * dt;
  if (fighter.jumpHeight <= 0) {
    fighter.jumpHeight = 0;
    fighter.jumpVelocity = 0;
    fighter.grounded = true;
  }
}

function spawnSparks(position, color) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.2,
  });
  for (let i = 0; i < 10; i++) {
    const spark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.36), material);
    spark.position.copy(position).add(new THREE.Vector3(
      (Math.random() - 0.5) * 1.2,
      2 + Math.random() * 1.2,
      (Math.random() - 0.5) * 1.2,
    ));
    spark.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    scene.add(spark);
    const born = performance.now();
    const timer = setInterval(() => {
      const age = (performance.now() - born) / 320;
      spark.position.y += 0.025;
      spark.scale.setScalar(Math.max(0.01, 1 - age));
      if (age >= 1) {
        clearInterval(timer);
        scene.remove(spark);
        spark.geometry.dispose();
      }
    }, 16);
  }
}

function spawnBeam(origin, forward, target) {
  const start = origin.clone().add(new THREE.Vector3(0, 2.25, 0)).add(forward.clone().multiplyScalar(1.8));
  const end = target
    ? target.clone().add(new THREE.Vector3(0, 2.2, 0))
    : start.clone().add(forward.clone().multiplyScalar(13));
  const direction = end.clone().sub(start);
  const length = direction.length();
  const material = new THREE.MeshStandardMaterial({
    color: 0xeef35f,
    emissive: 0xeef35f,
    emissiveIntensity: 2.8,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, length, 10), material);
  beam.position.copy(start).lerp(end, 0.5);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  scene.add(beam);
  setTimeout(() => {
    scene.remove(beam);
    beam.geometry.dispose();
    beam.material.dispose();
  }, 120);
}

function unlockAudio() {
  if (!audio.context) {
    audio.context = new AudioContext();
  }
  if (audio.context.state === "suspended") {
    audio.context.resume();
  }
  audio.unlocked = true;
}

function playAttackSound(weapon) {
  if (weapon === "gun") {
    playTone({ frequency: 115, endFrequency: 42, duration: 0.12, type: "sawtooth", gain: 0.08 });
    return;
  }
  playTone({ frequency: 720, endFrequency: 240, duration: 0.11, type: "triangle", gain: 0.07 });
}

function playHitSound(weapon) {
  playTone({
    frequency: weapon === "gun" ? 96 : 160,
    endFrequency: 58,
    duration: 0.09,
    type: "square",
    gain: 0.055,
  });
}

function playJumpSound() {
  playTone({ frequency: 220, endFrequency: 430, duration: 0.16, type: "sine", gain: 0.045 });
}

function playSwitchSound() {
  playTone({ frequency: 380, endFrequency: 760, duration: 0.08, type: "triangle", gain: 0.04 });
}

function playTone({ frequency, endFrequency, duration, type, gain }) {
  if (!audio.unlocked || !audio.context) return;
  const now = audio.context.currentTime;
  const oscillator = audio.context.createOscillator();
  const volume = audio.context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
  volume.gain.setValueAtTime(gain, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(volume);
  volume.connect(audio.context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function faceEachOther() {
  const playerAngle = Math.atan2(
    enemy.root.position.x - player.root.position.x,
    enemy.root.position.z - player.root.position.z,
  );
  const enemyAngle = Math.atan2(
    player.root.position.x - enemy.root.position.x,
    player.root.position.z - enemy.root.position.z,
  );
  player.root.rotation.y = lerpAngle(player.root.rotation.y, playerAngle, 0.18);
  enemy.root.rotation.y = lerpAngle(enemy.root.rotation.y, enemyAngle, 0.18);
}

function lerpAngle(from, to, t) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * t;
}

function updateCamera(dt) {
  cameraTarget.lerp(
    player.root.position.clone().lerp(enemy.root.position, 0.35).add(new THREE.Vector3(0, 2.3, 0)),
    1 - Math.pow(0.02, dt),
  );
  const distance = THREE.MathUtils.clamp(
    player.root.position.distanceTo(enemy.root.position) * 0.72 + 9,
    11,
    18,
  );
  const offset = new THREE.Vector3(pointer.x * 1.2, 7.4 + pointer.y * 0.45, distance);
  camera.position.lerp(cameraTarget.clone().add(offset), 1 - Math.pow(0.018, dt));
  camera.lookAt(cameraTarget);
}

function clampToArena(position) {
  const flat = new THREE.Vector2(position.x, position.z);
  if (flat.length() > arenaRadius - 1.2) {
    flat.setLength(arenaRadius - 1.2);
    position.x = flat.x;
    position.z = flat.y;
  }
}

function checkRound() {
  if (state.enemyHp <= 0 || state.playerHp <= 0) {
    state.roundOver = true;
    if (state.enemyHp <= 0) state.playerScore += 1;
    if (state.playerHp <= 0) state.enemyScore += 1;
    roundStateEl.textContent = state.enemyHp <= 0 ? "ALPHA WINS" : "OMEGA WINS";
    setTimeout(resetRound, 1450);
  }
}

function resetRound() {
  state.playerHp = 100;
  state.enemyHp = 100;
  state.playerCooldown = 0;
  state.enemyCooldown = 0;
  state.roundOver = false;
  player.root.position.set(-5, 0, 0);
  enemy.root.position.set(5, 0, 0);
  player.velocity.set(0, 0, 0);
  enemy.velocity.set(0, 0, 0);
  player.jumpHeight = 0;
  player.jumpVelocity = 0;
  player.grounded = true;
  enemy.jumpHeight = 0;
  enemy.jumpVelocity = 0;
  enemy.grounded = true;
  setWeaponVisual(player, state.weapon);
  setWeaponVisual(enemy, "blade");
  roundStateEl.textContent = "ENGAGE";
  updateHud();
}

function updateHud() {
  playerHpEl.style.width = `${state.playerHp}%`;
  enemyHpEl.style.width = `${state.enemyHp}%`;
  scoreEl.textContent = `${state.playerScore} : ${state.enemyScore}`;
  weaponEl.textContent = state.weapon === "blade" ? "BLADE" : "GUN";
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
