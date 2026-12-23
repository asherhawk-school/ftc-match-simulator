import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { turnBetween } from '../drive/angles';
import type { RobotPose, Season } from '../season/types';
import { chaseView, driverView, freeViewStart, topView, type CameraPose, type ViewName } from './views';

/** Space kept clear around the field in the top view, for the alliance areas. */
const TOP_HALF_WIDTH = 132;
/** The right side only needs room for the field itself when a panel covers the rest. */
const TOP_RIGHT_EDGE = 75;
const TOP_HALF_HEIGHT = 80;
/** Seconds the chase view takes to catch up with most of a turn. */
const CHASE_LAG = 0.12;

/** Owns the cameras. The top view is flat, so distances there are not distorted. */
export class CameraRig {
  readonly perspective = new THREE.PerspectiveCamera(50, 1, 1, 1500);
  readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  view: ViewName = 'free';
  private robot: RobotPose;

  private readonly free: OrbitControls;
  private readonly pan: OrbitControls;
  private size = { width: 1, height: 1, covered: 0, left: 0 };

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
    this.resize();
    this.update();
  }

  /** Tells the chase view where the robot is. It turns a little behind the robot, so spins are easier to follow. */
  follow(robot: RobotPose, seconds: number): void {
    const share = this.view === 'chase' ? 1 - Math.exp(-seconds / CHASE_LAG) : 1;
    this.robot = { ...robot, headingDegrees: this.robot.headingDegrees + turnBetween(this.robot.headingDegrees, robot.headingDegrees) * share };
  }

  /** `covered` and `left` are how many pixels on each side are behind panels. The view centers in what is left. */
  resize({ width, height, covered, left } = this.size): void {
    this.size = { width, height, covered, left };
    const open = Math.max(width / 3, width - covered - left);
    this.perspective.aspect = width / height;
    // Hold the width of the view on narrow windows.
    const wide = THREE.MathUtils.degToRad(this.view.startsWith('driver') ? 88 : 72);
    const needed = 2 * Math.atan((Math.tan(wide / 2) * height) / open);
    this.perspective.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(needed), 42, 82);
    this.perspective.setViewOffset(width, height, (Math.min(covered, width - open) - left) / 2, 0, width, height);

    const least = covered > 0 ? TOP_HALF_WIDTH + TOP_RIGHT_EDGE : 2 * TOP_HALF_WIDTH;
    const inchesPerPixel = Math.max(least / open, (2 * TOP_HALF_HEIGHT) / height);
    const shown = Math.min(2 * TOP_HALF_WIDTH, open * inchesPerPixel);
    const middle = shown / 2 - TOP_HALF_WIDTH;
    this.flat.left = middle - (open / 2 + left) * inchesPerPixel;
    this.flat.right = this.flat.left + width * inchesPerPixel;
    this.flat.top = (height * inchesPerPixel) / 2;
    this.flat.bottom = -this.flat.top;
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
