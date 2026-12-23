import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RobotPose, Season } from '../season/types';
import { chaseView, driverView, freeViewStart, topView, type CameraPose, type ViewName } from './views';

/** Space kept clear around the field in the top view, for the alliance areas. */
const TOP_HALF_WIDTH = 132;
const TOP_HALF_HEIGHT = 80;

/** Owns the cameras. The top view is flat, so distances there are not distorted. */
export class CameraRig {
  readonly perspective = new THREE.PerspectiveCamera(50, 1, 1, 1500);
  readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  view: ViewName = 'free';
  robot: RobotPose;

  private readonly free: OrbitControls;
  private readonly pan: OrbitControls;
  private aspect = 1;

  constructor(private readonly season: Season, canvas: HTMLElement) {
    this.robot = season.robot.exampleStart.red;
    this.apply(this.perspective, freeViewStart());
    this.free = new OrbitControls(this.perspective, canvas);
    this.free.target.set(...freeViewStart().target);
    this.free.enableDamping = true;
    this.free.minDistance = 12;
    this.free.maxDistance = 420;
    this.free.maxPolarAngle = Math.PI / 2 - 0.02;

    this.apply(this.flat, topView());
    this.pan = new OrbitControls(this.flat, canvas);
    this.pan.enableRotate = false;
    this.pan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.pan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    this.pan.screenSpacePanning = true;
    this.pan.minZoom = 0.6;
    this.pan.maxZoom = 24;
    this.show('free');
  }

  get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.view === 'top' ? this.flat : this.perspective;
  }

  show(view: ViewName): void {
    // Going back to free keeps the current angle, so you can look around from any view.
    const from = this.view;
    this.view = view;
    this.free.enabled = view === 'free';
    this.pan.enabled = view === 'top';
    if (view === 'top') {
      this.flat.zoom = 1;
      this.apply(this.flat, topView());
      this.pan.target.set(0, 0, 0);
      this.pan.update();
    } else if (view === 'free') {
      if (from === 'top' || from === 'free') {
        this.apply(this.perspective, freeViewStart());
        this.free.target.set(...freeViewStart().target);
      } else {
        this.free.target.copy(this.targetOf(from));
      }
      this.free.update();
    }
    this.resize(this.aspect);
    this.update();
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    this.perspective.aspect = aspect;
    // Hold the width of the view on narrow windows.
    const wide = THREE.MathUtils.degToRad(this.view.startsWith('driver') ? 88 : 72);
    const needed = 2 * Math.atan(Math.tan(wide / 2) / aspect);
    this.perspective.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(needed), 42, 82);
    this.perspective.updateProjectionMatrix();

    const halfHeight = Math.max(TOP_HALF_HEIGHT, TOP_HALF_WIDTH / aspect);
    this.flat.top = halfHeight;
    this.flat.bottom = -halfHeight;
    this.flat.left = -halfHeight * aspect;
    this.flat.right = halfHeight * aspect;
    this.flat.updateProjectionMatrix();
  }

  update(): void {
    if (this.view === 'free') this.free.update();
    else if (this.view === 'top') this.pan.update();
    else this.apply(this.perspective, this.poseOf(this.view));
  }

  private poseOf(view: ViewName): CameraPose {
    if (view === 'driver-red') return driverView(this.season, 'red');
    if (view === 'driver-blue') return driverView(this.season, 'blue');
    if (view === 'chase') return chaseView(this.robot);
    return view === 'top' ? topView() : freeViewStart();
  }

  private targetOf(view: ViewName): THREE.Vector3 {
    return new THREE.Vector3(...this.poseOf(view).target);
  }

  private apply(camera: THREE.Camera, pose: CameraPose): void {
    camera.up.set(...pose.up);
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
    camera.updateMatrixWorld();
  }
}
