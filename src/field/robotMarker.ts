import * as THREE from 'three';
import type { Alliance, RobotPose, Season } from '../season/types';

/**
 * A box the size of the largest legal robot at the start of a match.
 * It gives the chase view something to follow until stage 2 adds a real robot.
 */
export function robotMarker(season: Season, alliance: Alliance, pose: RobotPose): THREE.Group {
  const [w, l, h] = season.robot.startSize;
  const color = alliance === 'red' ? '#c8202b' : '#1d3fc4';
  const group = new THREE.Group();
  group.name = 'robot-marker';
  const box = new THREE.BoxGeometry(l, w, h);
  const body = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color }));
  body.position.z = edges.position.z = h / 2;
  const arrow = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(6, 0), new THREE.Vector2(-3, 4), new THREE.Vector2(-3, -4)])),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
  );
  arrow.position.z = h + 0.05;
  group.add(body, edges, arrow);
  group.position.set(pose.x, pose.y, 0);
  group.rotation.z = THREE.MathUtils.degToRad(pose.headingDegrees);
  return group;
}
