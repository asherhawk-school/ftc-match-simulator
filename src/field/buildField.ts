import * as THREE from 'three';
import type { FieldElement, Part, Season, Vec3 } from '../season/types';
import { TAG_CELLS, tagCells } from './apriltag';

const vec = (v: Vec3) => new THREE.Vector3(v[0], v[1], v[2]);

/** Builds the whole field. One group per element, one mesh per part, in inches. */
export function buildField(season: Season): THREE.Group {
  const field = new THREE.Group();
  field.name = season.id;
  for (const element of season.elements) field.add(buildElement(element));
  field.updateMatrixWorld(true);
  return field;
}

export function buildElement(element: FieldElement): THREE.Group {
  const group = new THREE.Group();
  group.name = element.id;
  group.userData.elementName = element.name;
  if (element.position) group.position.copy(vec(element.position));
  if (element.rotation) {
    group.rotation[element.rotation.axis] = THREE.MathUtils.degToRad(element.rotation.degrees);
  }
  for (const part of element.parts) group.add(buildPart(part, element));
  return group;
}

function buildPart(part: Part, element: FieldElement): THREE.Mesh {
  const mesh = new THREE.Mesh(geometryFor(part), materialFor(part));
  mesh.name = `${element.id}/${part.id}`;
  mesh.userData.partId = part.id;
  mesh.userData.elementId = element.id;
  mesh.userData.elementName = element.name;
  if (part.scoring) mesh.userData.scoring = part.scoring;
  const flat = part.shape.kind === 'sheet' || part.shape.kind === 'tag';
  if (element.solid && !part.scoring && !flat) mesh.userData.solid = true;
  if (part.position) mesh.position.copy(vec(part.position));
  if (part.axes) {
    const x = vec(part.axes[0]).normalize();
    const y = vec(part.axes[1]).normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  }
  const clear = (part.opacity ?? 1) < 1;
  mesh.castShadow = !clear && part.shape.kind !== 'tag';
  mesh.receiveShadow = !clear;
  return mesh;
}

function geometryFor(part: Part): THREE.BufferGeometry {
  const { shape } = part;
  switch (shape.kind) {
    case 'box':
      return new THREE.BoxGeometry(...shape.size);
    case 'ball':
      return new THREE.SphereGeometry(shape.radius, 32, 20);
    case 'tag':
      return new THREE.PlaneGeometry(shape.size, shape.size);
    case 'plate': {
      const outline = new THREE.Shape(shape.outline.map(([x, y]) => new THREE.Vector2(x, y)));
      for (const hole of shape.holes ?? []) {
        outline.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
      }
      return new THREE.ExtrudeGeometry(outline, { depth: shape.thickness, bevelEnabled: false });
    }
    case 'sheet': {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.corners.flatMap((c) => [...c]), 3));
      const index: number[] = [];
      for (let i = 1; i < shape.corners.length - 1; i++) index.push(0, i, i + 1);
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      return geometry;
    }
    case 'tube': {
      const { matrix, length } = alongBar(shape.from, shape.to);
      const geometry = new THREE.CylinderGeometry(shape.radius, shape.radius, length, 20);
      geometry.rotateX(Math.PI / 2);
      return geometry.applyMatrix4(matrix);
    }
    case 'beam': {
      const { matrix, length } = alongBar(shape.from, shape.to, shape.up);
      return new THREE.BoxGeometry(shape.width, shape.height, length).applyMatrix4(matrix);
    }
  }
}

/** A frame whose z runs from one point to the other and whose y leans toward `up`. */
function alongBar(from: Vec3, to: Vec3, up: Vec3 = [0, 0, 1]) {
  const a = vec(from);
  const b = vec(to);
  const z = b.clone().sub(a);
  const length = z.length();
  z.normalize();
  let hint = vec(up);
  if (Math.abs(hint.dot(z)) > 0.999) hint = new THREE.Vector3(1, 0, 0);
  const x = hint.cross(z).normalize();
  const y = z.clone().cross(x);
  const matrix = new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(0.5));
  return { matrix, length };
}

function materialFor(part: Part): THREE.Material {
  const opacity = part.opacity ?? 1;
  if (part.shape.kind === 'tag') {
    return new THREE.MeshBasicMaterial({ map: tagTexture(part.shape.tagId) });
  }
  return new THREE.MeshStandardMaterial({
    color: part.color,
    roughness: part.shape.kind === 'ball' ? 0.45 : 0.75,
    metalness: 0,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    side: part.shape.kind === 'sheet' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function tagTexture(id: number): THREE.Texture {
  const rows = tagCells(id);
  const data = new Uint8Array(TAG_CELLS * TAG_CELLS * 4);
  rows.forEach((row, y) => row.forEach((white, x) => {
    // Texture rows start at the bottom, tag rows at the top.
    const at = ((TAG_CELLS - 1 - y) * TAG_CELLS + x) * 4;
    data.set([white ? 255 : 12, white ? 255 : 12, white ? 255 : 12, 255], at);
  }));
  const texture = new THREE.DataTexture(data, TAG_CELLS, TAG_CELLS);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    const material = node.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
  });
}
