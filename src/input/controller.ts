import { MOVEMENT_RULES } from '@sim/rulesets/movement';
import { GyroManager } from './gyro';
import {
  computeGyroLookDelta,
  computeTouchLookDelta,
  type SensitivitySettings,
} from './sensitivity';

export interface FrameControlInput {
  forward: number;
  right: number;
  walk: boolean;
  crouch: boolean;
  jump: boolean;
  fire: boolean;
  defuse?: boolean;
  tapDefuse?: boolean;
  deltaYawDeg: number;
  deltaPitchDeg: number;
}

interface TrackedPointer {
  id: number;
  role: 'aim' | 'fireAim';
  lastX: number;
  lastY: number;
  lastTime: number;
  swipeAccumX: number;
}

/**
 * Unified Multi-Touch + Gyroscope + Desktop PointerLock Input Controller.
 * Supports 4-6 finger claw simultaneously and drag-to-aim while holding Right Fire.
 */
export class UnifiedInputController {
  readonly gyro = new GyroManager();

  private keys = new Set<string>();
  private mouseDown = false;
  private pointerLocked = false;
  private pendingMouseX = 0;
  private pendingMouseY = 0;

  // Touch state
  private joyForward = 0;
  private joyRight = 0;
  private btnFireLeft = false;
  private btnFireRight = false;
  private btnCrouch = false;
  private btnJump = false;
  private btnWalkToggle = false;
  private btnDefuse = false;
  private pendingTapDefuse = false;

  private aimPointers = new Map<number, TrackedPointer>();
  private pendingTouchYaw = 0;
  private pendingTouchPitch = 0;
  private touchLookScale = 1.0;

  private getSensitivity: () => SensitivitySettings;
  private getZoom: () => number;
  private onAction?: (action: 'ads' | 'scope' | 'reload' | 'pause' | 'slot1' | 'slot2' | 'slot3') => void;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onPointerLockChangeBound: () => void;

  constructor(
    getSensitivity: () => SensitivitySettings,
    getZoom: () => number,
    onAction?: (action: 'ads' | 'scope' | 'reload' | 'pause' | 'slot1' | 'slot2' | 'slot3') => void,
  ) {
    this.getSensitivity = getSensitivity;
    this.getZoom = getZoom;
    this.onAction = onAction;

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onPointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement !== null;
    };
  }

  setTouchLookScale(scale: number): void {
    this.touchLookScale = Math.max(0, Math.min(1, scale));
  }

  attach(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.gyro.disable();
    this.resetInputs();
  }

  resetInputs(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.joyForward = 0;
    this.joyRight = 0;
    this.btnFireLeft = false;
    this.btnFireRight = false;
    this.btnCrouch = false;
    this.btnJump = false;
    this.btnWalkToggle = false;
    this.btnDefuse = false;
    this.pendingTapDefuse = false;
    this.aimPointers.clear();
    this.pendingMouseX = 0;
    this.pendingMouseY = 0;
    this.pendingTouchYaw = 0;
    this.pendingTouchPitch = 0;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  // Called by HUD virtual joystick
  setJoystick(right: number, forward: number): void {
    this.joyRight = right;
    this.joyForward = forward;
  }

  setButtonState(
    button: 'fireLeft' | 'fireRight' | 'crouch' | 'jump' | 'walkToggle' | 'defuse',
    pressed: boolean,
  ): void {
    if (button === 'fireLeft') this.btnFireLeft = pressed;
    else if (button === 'fireRight') this.btnFireRight = pressed;
    else if (button === 'crouch') this.btnCrouch = pressed;
    else if (button === 'jump') this.btnJump = pressed;
    else if (button === 'walkToggle' && pressed) this.btnWalkToggle = !this.btnWalkToggle;
    else if (button === 'defuse') this.btnDefuse = pressed;
  }

  triggerTapDefuse(): void {
    this.pendingTapDefuse = true;
  }

  isWalkToggled(): boolean {
    return this.btnWalkToggle;
  }

  // Touch drag-to-aim tracking (works on empty viewport AND right fire button)
  beginAimPointer(pointerId: number, clientX: number, clientY: number, role: 'aim' | 'fireAim'): void {
    this.aimPointers.set(pointerId, {
      id: pointerId,
      role,
      lastX: clientX,
      lastY: clientY,
      lastTime: performance.now(),
      swipeAccumX: 0,
    });
  }

  moveAimPointer(pointerId: number, clientX: number, clientY: number): void {
    const tracked = this.aimPointers.get(pointerId);
    if (!tracked) return;
    const now = performance.now();
    const dx = clientX - tracked.lastX;
    const dy = clientY - tracked.lastY;
    const dt = (now - tracked.lastTime) / 1000;
    tracked.lastX = clientX;
    tracked.lastY = clientY;
    tracked.lastTime = now;
    if (Math.sign(dx) === Math.sign(tracked.swipeAccumX) || tracked.swipeAccumX === 0) {
      tracked.swipeAccumX += dx;
    } else {
      tracked.swipeAccumX = dx;
    }

    const sens = this.getSensitivity();
    const delta = computeTouchLookDelta(sens.touch, {
      deltaX: dx,
      deltaY: dy,
      dtSeconds: dt,
      viewportWidth: window.innerWidth,
      firing: this.isFiring(),
      zoom: this.getZoom(),
      continuousSwipePx: Math.abs(tracked.swipeAccumX),
    });
    this.pendingTouchYaw += delta.yawDeg;
    this.pendingTouchPitch += delta.pitchDeg;
  }

  endAimPointer(pointerId: number): void {
    this.aimPointers.delete(pointerId);
  }

  isFiring(): boolean {
    return this.mouseDown || this.btnFireLeft || this.btnFireRight;
  }

  pollFrame(): FrameControlInput {
    const sens = this.getSensitivity();
    const zoom = this.getZoom();
    const firing = this.isFiring();

    // Combine keyboard WASD + touch joystick
    let forward = this.joyForward;
    let right = this.joyRight;
    if (this.keys.has('KeyW')) forward += 1;
    if (this.keys.has('KeyS')) forward -= 1;
    if (this.keys.has('KeyD')) right += 1;
    if (this.keys.has('KeyA')) right -= 1;
    forward = Math.max(-1, Math.min(1, forward));
    right = Math.max(-1, Math.min(1, right));

    const walk =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.btnWalkToggle;
    const crouch = this.keys.has('ControlLeft') || this.keys.has('KeyC') || this.btnCrouch;
    const jump = this.keys.has('Space') || this.btnJump;

    // Desktop mouse delta (openVaim PC yaw = 0.07 deg/count * sens)
    const scopeScale = zoom > 1.01 ? sens.touch.adsMultiplier : 1.0;
    const mouseYaw = this.pendingMouseX * MOVEMENT_RULES.look.yawDegreesPerCount * sens.mouseSens * scopeScale;
    const mousePitch = this.pendingMouseY * MOVEMENT_RULES.look.yawDegreesPerCount * sens.mouseSens * scopeScale;
    this.pendingMouseX = 0;
    this.pendingMouseY = 0;

    // Touch delta (attenuated or locked during Gyro-Only drills)
    const touchYaw = this.pendingTouchYaw * this.touchLookScale;
    const touchPitch = this.pendingTouchPitch * this.touchLookScale;
    this.pendingTouchYaw = 0;
    this.pendingTouchPitch = 0;

    // Gyro delta (exact integrated physical rotation from Native Android 400Hz / Sensor API / DeviceMotion)
    let gyroYaw = 0;
    let gyroPitch = 0;
    if (this.gyro.isRunning() && sens.gyro.mode !== 'off') {
      const sample = this.gyro.consumeDelta();
      const gDelta = computeGyroLookDelta(sens.gyro, {
        deltaYawDeg: sample.deltaYawDeg,
        deltaPitchDeg: sample.deltaPitchDeg,
        firing,
        zoom,
      });
      gyroYaw = gDelta.yawDeg;
      gyroPitch = gDelta.pitchDeg;
    }

    const defuse = this.keys.has('KeyE') || this.btnDefuse;
    const tapDefuse = this.pendingTapDefuse;
    this.pendingTapDefuse = false;

    return {
      forward,
      right,
      walk,
      crouch,
      jump,
      fire: firing,
      defuse,
      tapDefuse,
      deltaYawDeg: mouseYaw + touchYaw + gyroYaw,
      deltaPitchDeg: mousePitch + touchPitch + gyroPitch,
    };
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);
    if (e.code === 'KeyR') this.onAction?.('reload');
    else if (e.code === 'Digit1') this.onAction?.('slot1');
    else if (e.code === 'Digit2') this.onAction?.('slot2');
    else if (e.code === 'Digit3') this.onAction?.('slot3');
    else if (e.code === 'Escape') this.onAction?.('pause');
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.pointerLocked) return;
    this.pendingMouseX += e.movementX;
    this.pendingMouseY += e.movementY;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.pointerLocked) return;
    if (e.button === 0) this.mouseDown = true;
    if (e.button === 2) this.onAction?.('ads');
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) this.mouseDown = false;
  }
}
