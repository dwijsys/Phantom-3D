import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BOXES, BUILDINGS, ZONES } from "../shared/world";
const materials = new Map<string, THREE.MeshStandardMaterial>();
export function material(color: string, emissive = false) {
  const key = color + emissive;
  if (!materials.has(key))
    materials.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.85,
        metalness: emissive ? 0.25 : 0.05,
        emissive: emissive ? color : "#000000",
        emissiveIntensity: emissive ? 1.5 : 0,
      }),
    );
  return materials.get(key)!;
}
const cube = new THREE.BoxGeometry(1, 1, 1),
  sphere = new THREE.IcosahedronGeometry(1, 1),
  cylinder = new THREE.CylinderGeometry(1, 1, 1, 8);
function mesh(
  g: THREE.BufferGeometry,
  m: THREE.Material,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
) {
  const obj = new THREE.Mesh(g, m);
  obj.position.set(x, y, z);
  obj.scale.set(sx, sy, sz);
  obj.castShadow = true;
  obj.receiveShadow = true;
  parent.add(obj);
  return obj;
}
function block(
  parent: THREE.Object3D,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  glow = false,
) {
  return mesh(cube, material(color, glow), parent, x, y, z, w, h, d);
}
export function makeWorld(scene: THREE.Scene) {
  const district = new THREE.Group();
  scene.add(district);
  const colors: Record<string, string> = {
    ground: "#172b35",
    wall: "#435161",
    roof: "#263342",
    crate: "#755d44",
    bench: "#705c4d",
    tree: "#544637",
    stall: "#4a5460",
    boundary: "#243c4c",
  };
  const groups = new Map<string, typeof BOXES>();
  for (const b of BOXES) {
    if (["tree", "bench", "stall", "detail"].includes(b.kind)) continue;
    const list = groups.get(b.kind) ?? [];
    list.push(b);
    groups.set(b.kind, list);
  }
  const dummy = new THREE.Object3D();
  for (const [kind, boxes] of groups) {
    const inst = new THREE.InstancedMesh(
      cube,
      material(colors[kind]),
      boxes.length,
    );
    boxes.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = kind !== "ground";
    inst.receiveShadow = true;
    district.add(inst);
  }
  // Broad streets, raised visual edging and an original radial plaza.
  block(district, "#233b48", 0, 0.015, 0, 18, 0.03, 94);
  block(district, "#233b48", 0, 0.018, 12, 94, 0.03, 10);
  mesh(
    new THREE.CylinderGeometry(10, 10, 0.08, 32),
    material("#3c535d"),
    district,
    0,
    0.045,
    0,
    1,
    1,
    1,
  );
  mesh(
    new THREE.CylinderGeometry(7.5, 7.5, 0.1, 32),
    material("#233a47"),
    district,
    0,
    0.09,
    0,
    1,
    1,
    1,
  );
  const paving = new THREE.InstancedMesh(cube, material("#62717a"), 120);
  for (let i = 0; i < 120; i++) {
    const angle = (i / 120) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 8.7, 0.12, Math.sin(angle) * 8.7);
    dummy.rotation.y = -angle;
    dummy.scale.set(0.15, 0.04, 0.42);
    dummy.updateMatrix();
    paving.setMatrixAt(i, dummy.matrix);
  }
  district.add(paving);
  dummy.rotation.set(0, 0, 0);
  // Architectural layering: plinths, roof cornices, luminous inset windows, door frames.
  BUILDINGS.forEach((b, i) => {
    const facade = ["#526574", "#5b6175", "#46616b"][b.style];
    block(
      district,
      facade,
      b.x,
      b.h - 0.4,
      b.z + b.d / 2 + 0.34,
      b.w + 0.4,
      0.35,
      0.35,
    );
    block(district, "#9c9a87", b.x, b.h + 0.5, b.z, b.w + 1.2, 0.16, b.d + 1.2);
    block(district, "#152b38", b.x, b.h + 0.8, b.z, b.w, 0.5, b.d);
    for (let x = -b.w / 2 + 2; x < b.w / 2 - 1; x += 3) {
      for (let y = 4.5; y < b.h - 1; y += 2.5) {
        block(
          district,
          "#172937",
          b.x + x,
          y,
          b.z + b.d / 2 + 0.34,
          1.7,
          1.85,
          0.12,
        );
        block(
          district,
          i % 3 === 0 ? "#e4af62" : "#789aa2",
          b.x + x,
          y,
          b.z + b.d / 2 + 0.42,
          1.25,
          1.4,
          0.05,
          true,
        );
        block(
          district,
          "#2c3d4c",
          b.x + x,
          y,
          b.z + b.d / 2 + 0.46,
          0.1,
          1.5,
          0.06,
        );
      }
    }
    for (const x of [-1.65, 1.65])
      block(
        district,
        "#9c9a87",
        b.x + x,
        1.5,
        b.z + b.d / 2 + 0.35,
        0.22,
        3,
        0.5,
      );
    block(district, "#bfaa79", b.x, 3.15, b.z + b.d / 2 + 0.35, 3.6, 0.3, 0.5);
    block(district, "#365062", b.x + 2, b.h + 1.3, b.z - 2, 1, 2, 1);
    // Interior storage shelves and visible door swung open.
    block(
      district,
      "#5d4a3b",
      b.x - 1.5,
      1.3,
      b.z + b.d / 2 - 1.1,
      0.12,
      2.6,
      2.2,
    );
    for (let y = 0.4; y < 2.7; y += 0.75)
      block(district, "#8b7656", b.x, y, b.z - b.d / 2 + 1, 5, 0.12, 1);
    for (const x of [-2.3, 2.3])
      block(district, "#2c3940", b.x + x, 1.4, b.z - b.d / 2 + 1, 0.12, 3, 0.8);
    sign(
      district,
      i === 5
        ? "WAREHOUSE"
        : i === 0
          ? "THE RESIDENCES"
          : i === 7
            ? "COURTYARD"
            : i === 2
              ? "NIGHT MARKET"
              : "DISTRICT 07",
      b.x,
      3.65,
      b.z + b.d / 2 + 0.6,
      3.8,
    );
  });
  for (const b of BOXES) {
    if (b.kind === "crate") {
      for (const y of [-0.34, 0.34])
        block(
          district,
          "#aa8b5c",
          b.x,
          b.y + y * b.h,
          b.z + b.d / 2 + 0.03,
          b.w,
          0.12,
          0.06,
        );
      for (const x of [-0.38, 0.38])
        block(
          district,
          "#b09670",
          b.x + x * b.w,
          b.y,
          b.z + b.d / 2 + 0.04,
          0.12,
          b.h,
          0.07,
        );
    }
    if (b.kind === "bench") {
      block(district, "#947451", b.x, 0.7, b.z, 3, 0.15, 0.9);
      block(district, "#947451", b.x, 1.15, b.z - 0.4, 3, 0.7, 0.12);
      for (const x of [-1, 1])
        block(district, "#26333b", b.x + x, 0.35, b.z, 0.15, 0.7, 0.7);
    }
    if (b.kind === "tree") {
      mesh(
        cylinder,
        material("#695546"),
        district,
        b.x,
        1.8,
        b.z,
        0.3,
        3.6,
        0.3,
      );
      for (let i = 0; i < 3; i++)
        mesh(
          sphere,
          material(["#3a6359", "#315c54", "#486f60"][i]),
          district,
          b.x + (i - 1) * 0.6,
          3.6 + i * 0.65,
          b.z,
          2.2,
          2,
          2.2,
        );
    }
    if (b.kind === "stall") {
      block(district, "#866340", b.x, 0.8, b.z, 4, 1.6, 2);
      for (const x of [-1.8, 1.8])
        block(district, "#af9370", b.x + x, 1.7, b.z, 0.12, 3.4, 0.12);
      const canopy = block(district, "#a65f54", b.x, 3.4, b.z, 4.5, 0.15, 2.7);
      canopy.rotation.x = 0.1;
      for (let i = 0; i < 5; i++)
        mesh(
          sphere,
          material(i % 2 ? "#cf9c54" : "#71955a"),
          district,
          b.x - 1.5 + i * 0.65,
          1.75,
          b.z,
          0.25,
          0.2,
          0.25,
        );
    }
  }
  // Lamps, fences, barrels, shrubs and a restrained central landmark.
  for (const [x, z] of [
    [-10, 10],
    [10, 10],
    [-10, -10],
    [10, -10],
    [-39, 14],
    [39, 14],
    [-17, 39],
    [15, 40],
    [-3, -42],
  ]) {
    mesh(cylinder, material("#273441"), district, x, 2.5, z, 0.09, 5, 0.09);
    block(district, "#202f3a", x, 5, z, 0.6, 0.13, 0.6);
    block(district, "#ffc676", x, 4.65, z, 0.38, 0.55, 0.38, true);
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 20),
      new THREE.MeshBasicMaterial({
        color: "#d8a35f",
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.05, z);
    district.add(pool);
  }
  for (let i = 0; i < 14; i++) {
    const x = -40 + i * 1.5;
    block(district, "#53685f", x, 0.65, 39, 0.15, 1.3, 0.15);
    if (i < 13) block(district, "#53685f", x + 0.75, 0.9, 39, 1.5, 0.1, 0.1);
  }
  for (const [x, z] of [
    [-25, 31],
    [-34, 19],
    [-20, 20],
    [-38, 34],
  ])
    mesh(sphere, material("#365b50"), district, x, 0.7, z, 2, 0.9, 1.5);
  for (const [x, z] of [
    [24, 19],
    [23, 20],
    [-24, -22],
    [18, -12],
  ]) {
    mesh(cylinder, material("#634f42"), district, x, 0.65, z, 0.5, 1.3, 0.5);
    for (const y of [0.25, 1.05])
      mesh(cylinder, material("#293d45"), district, x, y, z, 0.52, 0.08, 0.52);
  }
  for (const zone of ZONES)
    sign(district, zone.name.toUpperCase(), zone.x, 2.1, zone.z + 7, 3);
  const tower = new THREE.Group();
  tower.position.set(-44, 0, -43);
  district.add(tower);
  block(tower, "#344a60", 0, 12, 0, 5, 24, 5);
  mesh(
    new THREE.ConeGeometry(4, 7, 4),
    material("#1b304b"),
    tower,
    0,
    27,
    0,
    1,
    1,
    1,
  );
  sign(tower, "07", 0, 20, 2.55, 3);
  const moon = mesh(
    new THREE.SphereGeometry(3, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#bdd5eb" }),
    scene,
    -28,
    52,
    -75,
    1,
    1,
    1,
  );
  const stars = new Float32Array(360);
  for (let i = 0; i < 120; i++) {
    const a = i * 2.399;
    stars.set(
      [
        Math.cos(a) * (65 + (i % 45)),
        35 + (i % 37),
        Math.sin(a) * (65 + (i % 45)),
      ],
      i * 3,
    );
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(stars, 3));
  scene.add(
    new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: "#a7cbe5", size: 0.16 }),
    ),
  ); // Batch static architecture by material to keep draw calls low on integrated GPUs.
  district.updateMatrixWorld(true);
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  district.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !Array.isArray(obj.material) &&
      !obj.material.transparent
    ) {
      const list = batches.get(obj.material) ?? [];
      list.push(obj);
      batches.set(obj.material, list);
    }
  });
  for (const [mat, objects] of batches) {
    if (objects.length < 2) continue;
    const geometries = objects.map((o) => {
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      return g.index ? g.toNonIndexed() : g;
    });
    const merged = mergeGeometries(geometries);
    if (merged) {
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      objects.forEach((o) => o.removeFromParent());
      district.add(m);
    }
    geometries.forEach((g) => g.dispose());
  }
  return { district, moon };
}
function sign(
  parent: THREE.Object3D,
  text: string,
  x: number,
  y: number,
  z: number,
  width: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#152632";
  c.fillRect(0, 0, 512, 96);
  c.strokeStyle = "#9a9d79";
  c.lineWidth = 4;
  c.strokeRect(5, 5, 502, 86);
  c.fillStyle = "#e9dcaf";
  c.font = "600 32px sans-serif";
  c.textAlign = "center";
  c.fillText(text, 256, 58);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, (width * 96) / 512),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  m.position.set(x, y, z);
  parent.add(m);
}
const bodyGeo = new THREE.CapsuleGeometry(0.29, 0.38, 4, 8),
  headGeo = new THREE.SphereGeometry(0.32, 12, 8),
  armGeo = new THREE.CapsuleGeometry(0.09, 0.4, 3, 6),
  legGeo = new THREE.CapsuleGeometry(0.11, 0.36, 3, 6),
  shadowGeo = new THREE.CircleGeometry(0.55, 16),
  shadowMat = new THREE.MeshBasicMaterial({
    color: "#050c15",
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
export function character(role: string) {
  const root = new THREE.Group(),
    color = role === "ghost" ? "#60d7fa" : "#ef7c70",
    cloth = role === "ghost" ? "#224e69" : "#653b45";
  const torso = mesh(bodyGeo, material(cloth), root, 0, 0.1, 0, 1, 1, 1);
  mesh(headGeo, material("#1b2c40"), root, 0, 0.65, 0, 1, 1.05, 1);
  block(root, color, 0, 0.66, -0.285, 0.36, 0.09, 0.08, true);
  const pack = block(root, "#172937", 0, 0.15, 0.27, 0.4, 0.52, 0.18);
  block(root, color, 0, 0.1, -0.3, 0.08, 0.42, 0.05, true);
  const limbs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 0.32, 0);
    root.add(arm);
    mesh(armGeo, material(cloth), arm, 0, -0.25, 0, 1, 1, 1);
    block(arm, color, 0, -0.35, -0.09, 0.13, 0.07, 0.07, true);
    limbs.push(arm);
  }
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, -0.3, 0);
    root.add(leg);
    mesh(legGeo, material("#1b2b3b"), leg, 0, -0.23, 0, 1, 1, 1);
    block(leg, "#15222e", 0, -0.5, -0.06, 0.23, 0.16, 0.35);
    limbs.push(leg);
  }
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.86;
  root.add(shadow);
  return { root, limbs, torso, pack, role, grounded: true, landUntil: 0 };
}
