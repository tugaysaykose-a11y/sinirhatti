// Klavye, dokunmatik, telefonu eğme ve oyun kolu girdileri.

const KEY_ACTIONS = {
  KeyP: 'gear:P', KeyR: 'gear:R', KeyN: 'gear:N', KeyG: 'gear:D', KeyM: 'gear:M',
  KeyE: 'up', KeyQ: 'down', KeyT: 'sport', KeyV: 'valve', KeyK: 'camera', KeyL: 'lights',
  KeyU: 'highbeam', KeyO: 'wiper', KeyJ: 'window', KeyI: 'engine', KeyZ: 'left', KeyX: 'right',
  KeyF: 'hazard', KeyY: 'assist', KeyC: 'cruise', Digit0: 'radio', Equal: 'cruise+', Minus: 'cruise-',
  NumpadAdd: 'cruise+', NumpadSubtract: 'cruise-', Escape: 'menu',
};

const approach = (v, target, rate, dt) => v + Math.max(-rate * dt, Math.min(rate * dt, target - v));

export class Input {
  constructor({ canvas, onAction, onTap, onToast }) {
    this.onAction = onAction;
    this.onToast = onToast;
    this.keys = new Set();
    this.throttle = 0;
    this.brake = 0;
    this.steer = 0;
    this.handbrake = false;
    this.horn = false;
    this.look = { yaw: 0, pitch: 0, idle: 0 };
    this.touch = { gas: 0, brake: 0, steer: null, horn: false, handbrake: false };
    this.tilt = { on: false, value: 0, got: false };
    this.pad = { prev: [], active: false, pad: null };
    this._keyboard();
    this._pointer(canvas, onTap);
    this._touchControls();
  }

  _keyboard() {
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'SELECT') return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat && KEY_ACTIONS[e.code]) this.onAction(KEY_ACTIONS[e.code]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  _pointer(canvas, onTap) {
    let id = null;
    let sx = 0;
    let sy = 0;
    let lx = 0;
    let ly = 0;
    let moved = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      sx = lx = e.clientX;
      sy = ly = e.clientY;
      moved = false;
      canvas.setPointerCapture(id);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) moved = true;
      if (moved) {
        this.look.yaw = Math.max(-2.4, Math.min(2.4, this.look.yaw + (e.clientX - lx) * 0.004));
        this.look.pitch = Math.max(-0.7, Math.min(0.55, this.look.pitch + (e.clientY - ly) * 0.003));
        this.look.idle = 0;
      }
      lx = e.clientX;
      ly = e.clientY;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.look.dragging = false;
      if (!moved && e.type === 'pointerup') onTap(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('dblclick', () => {
      this.look.yaw = this.look.pitch = 0;
    });
    this.isDragging = () => id !== null && moved;
  }

  _touchControls() {
    // basılı tutulan kontroller; her biri kendi parmağını takip eder
    const hold = (el, move, release) => {
      if (!el) return;
      let id = null;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        id = e.pointerId;
        el.setPointerCapture(id);
        el.classList.add('active');
        move(e, el.getBoundingClientRect(), true);
      });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId === id) move(e, el.getBoundingClientRect(), false);
      });
      const up = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        el.classList.remove('active');
        release();
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    const pedal = (key) => (e, r) => {
      const t = 1 - (e.clientY - r.top) / r.height;
      this.touch[key] = Math.max(0.2, Math.min(1, 0.15 + t * 1.05));
    };
    hold(document.getElementById('pedal-gas'), pedal('gas'), () => (this.touch.gas = 0));
    hold(document.getElementById('pedal-brake'), pedal('brake'), () => (this.touch.brake = 0));

    const wheel = document.getElementById('touch-wheel');
    let startX = 0;
    let base = 0;
    hold(wheel, (e, r, first) => {
      if (first) {
        startX = e.clientX;
        base = 0;
      }
      this.touch.steer = Math.max(-1, Math.min(1, base + (e.clientX - startX) / (r.width * 0.62)));
    }, () => (this.touch.steer = null));

    hold(document.getElementById('btn-horn'), () => (this.touch.horn = true), () => (this.touch.horn = false));
    hold(document.getElementById('btn-hand'), () => (this.touch.handbrake = true), () => (this.touch.handbrake = false));

    for (const el of document.querySelectorAll('[data-action]')) {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.onAction(el.dataset.action);
        el.blur();
      });
    }
  }

  // Telefonu direksiyon gibi çevirme
  async setTilt(on) {
    if (!on) {
      this.tilt.on = false;
      return false;
    }
    try {
      const D = window.DeviceOrientationEvent;
      if (!D) throw new Error('yok');
      if (typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') throw new Error('izin');
      this.tilt.on = true;
      this.tilt.got = false;
      if (!this._tiltBound) {
        this._tiltBound = true;
        addEventListener('deviceorientation', (e) => {
          if (e.beta === null) return;
          this.tilt.got = true;
          const b = (e.beta * Math.PI) / 180;
          const c = (e.gamma * Math.PI) / 180;
          const g = [Math.cos(b) * Math.sin(c), -Math.sin(b)];
          const a = (screen.orientation?.angle ?? window.orientation ?? 0 + 360) % 360;
          let right;
          let up;
          if (a === 90) [right, up] = [-g[1], g[0]];
          else if (a === 270 || a === -90) [right, up] = [g[1], -g[0]];
          else [right, up] = [g[0], g[1]];
          const ang = Math.atan2(right, Math.max(0.15, -up));
          const dead = Math.abs(ang) < 0.03 ? 0 : ang - Math.sign(ang) * 0.03;
          this.tilt.value = Math.max(-1, Math.min(1, dead / 0.55));
        });
      }
      setTimeout(() => {
        if (this.tilt.on && !this.tilt.got) {
          this.tilt.on = false;
          this.onToast('Bu tarayıcı eğim sensörü vermiyor, dokunmatik direksiyon açık.');
          document.body.classList.remove('tilt');
        }
      }, 1800);
      return true;
    } catch {
      this.tilt.on = false;
      this.onToast('Eğim sensörüne izin verilmedi, dokunmatik direksiyon açık.');
      return false;
    }
  }

  _gamepad() {
    let gp = null;
    try {
      gp = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected);
    } catch { /* sayfa izin vermiyor */ }
    this.pad.pad = gp || null;
    if (!gp) return null;
    const btn = (i) => gp.buttons[i]?.value ?? 0;
    const map = { 0: 'valve', 1: 'sport', 2: 'engine', 3: 'camera', 4: 'down', 5: 'up', 8: 'window', 9: 'menu', 12: 'gear:D', 13: 'gear:R', 14: 'left', 15: 'right' };
    for (const i in map) {
      const down = btn(i) > 0.5;
      if (down && !this.pad.prev[i]) this.onAction(map[i]);
      this.pad.prev[i] = down;
    }
    const axis = gp.axes[0] ?? 0;
    const steer = Math.abs(axis) < 0.06 ? 0 : Math.sign(axis) * Math.pow((Math.abs(axis) - 0.06) / 0.94, 1.5);
    if (Math.abs(steer) > 0 || btn(7) > 0.05 || btn(6) > 0.05) this.pad.active = true;
    return { steer, gas: btn(7), brake: btn(6), horn: btn(10) > 0.5 };
  }

  rumble(strength, ms) {
    try {
      this.pad.pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
      if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(Math.min(ms, 80));
    } catch { /* titreşim yok */ }
  }

  update(dt) {
    const k = (...c) => c.some((x) => this.keys.has(x));
    const gp = this._gamepad();
    const padOn = gp && this.pad.active;

    let gas = k('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = k('KeyS', 'ArrowDown') ? 1 : 0;
    // klavyede Shift ile yumuşak gaz/fren
    if (k('ShiftLeft', 'ShiftRight')) {
      gas *= 0.45;
      brake *= 0.45;
    }
    gas = Math.max(gas, this.touch.gas, padOn ? gp.gas : 0);
    brake = Math.max(brake, this.touch.brake, padOn ? gp.brake : 0);
    this.throttle = approach(this.throttle, gas, gas > this.throttle ? 3.2 : 7, dt);
    this.brake = approach(this.brake, brake, brake > this.brake ? 4.5 : 9, dt);

    const kd = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let target = kd;
    let rate = kd === 0 ? 4.5 : Math.sign(kd) !== Math.sign(this.steer) ? 5 : 1.7;
    if (this.touch.steer !== null) {
      target = Math.sign(this.touch.steer) * Math.pow(Math.abs(this.touch.steer), 1.35);
      rate = 7;
    } else if (this.tilt.on && this.tilt.got && kd === 0) {
      target = Math.sign(this.tilt.value) * Math.pow(Math.abs(this.tilt.value), 1.3);
      rate = 6;
    } else if (padOn && kd === 0) {
      target = gp.steer;
      rate = 8;
    }
    this.steer = approach(this.steer, target, rate, dt);
    this.userSteering = Math.abs(target) > 0.04;
    this.handbrake = k('Space') || this.touch.handbrake;
    this.horn = k('KeyH') || this.touch.horn || !!gp?.horn;

    if (!this.isDragging()) {
      this.look.idle += dt;
      if (this.look.idle > 3) {
        this.look.yaw *= Math.max(0, 1 - dt * 3);
        this.look.pitch *= Math.max(0, 1 - dt * 3);
      }
    }
  }
}
