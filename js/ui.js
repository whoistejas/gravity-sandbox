/**
 * Gravity Sandbox UI & Interaction Controller
 * Manages pointer events, screen-to-world coordinate transforms,
 * drag-and-launch physics previews, orbital ring generators,
 * sidebar panel synchronization, and custom UI toasts.
 */

import { CelestialBody, Vector2D, projectTrajectory, calculateCircularOrbitVelocity } from './physics.js';

export class UIController {
  constructor(state, renderer, app) {
    this.state = state;
    this.renderer = renderer;
    this.app = app;
    this.canvas = renderer.canvas;

    // Mouse track states
    this.isDragging = false;
    this.dragStartScreen = new Vector2D();
    this.dragStartWorld = new Vector2D();
    this.dragCurrentWorld = new Vector2D();
    this.isPanning = false;
    this.panLastScreen = new Vector2D();

    // Preset celestial values (linked to slider selectors)
    this.customCreator = {
      type: 'planet',
      mass: 500,
      radius: 12,
      color: '#00f2fe',
      isStatic: false,
    };

    // Bind event listeners
    this.initEventListeners();
    this.initSidebarBindings();
    this.showToast('Sandbox Initialized! Drag on canvas to launch bodies.', 'success');
  }

  /**
   * Transforms screen coordinate (pixel) to simulation world coordinate
   */
  screenToWorld(sx, sy) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    
    // Reverse scale and translation
    const wx = (sx - w / 2) / this.state.camera.zoom + this.state.camera.x;
    const wy = (sy - h / 2) / this.state.camera.zoom + this.state.camera.y;
    
    return new Vector2D(wx, wy);
  }

  initEventListeners() {
    const canvas = this.canvas;

    // 1. Mouse Wheel Zoom
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      
      const zoomFactor = 1.15;
      const mouseBefore = this.screenToWorld(e.offsetX * window.devicePixelRatio, e.offsetY * window.devicePixelRatio);
      
      if (e.deltaY < 0) {
        this.state.camera.zoom = Math.min(this.state.camera.zoom * zoomFactor, 25);
      } else {
        this.state.camera.zoom = Math.max(this.state.camera.zoom / zoomFactor, 0.03);
      }

      // Adjust camera position to zoom into mouse cursor position
      const mouseAfter = this.screenToWorld(e.offsetX * window.devicePixelRatio, e.offsetY * window.devicePixelRatio);
      this.state.camera.x += (mouseBefore.x - mouseAfter.x);
      this.state.camera.y += (mouseBefore.y - mouseAfter.y);
      
      // Update UI slider
      const zoomSlider = document.getElementById('zoom-slider');
      if (zoomSlider) zoomSlider.value = this.state.camera.zoom;
    }, { passive: false });

    // 2. Pointer Down
    canvas.addEventListener('pointerdown', (e) => {
      const screenX = e.offsetX * window.devicePixelRatio;
      const screenY = e.offsetY * window.devicePixelRatio;
      const worldPos = this.screenToWorld(screenX, screenY);

      // Check if user is panning (Middle mouse or pan tool selected)
      if (e.button === 1 || this.state.activeTool === 'pan') {
        this.isPanning = true;
        this.panLastScreen.set(screenX, screenY);
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      // Check for inspector selection click
      if (e.button === 0 && this.state.activeTool === 'select') {
        this.handleBodySelection(worldPos);
        return;
      }

      // Spawning / Launching Tool (Left click)
      if (e.button === 0 && this.state.activeTool === 'launch') {
        this.isDragging = true;
        this.dragStartScreen.set(screenX, screenY);
        this.dragStartWorld.copy(worldPos);
        this.dragCurrentWorld.copy(worldPos);
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      // Spawning Orbital Ring
      if (e.button === 0 && this.state.activeTool === 'orbital_ring') {
        this.spawnOrbitalRingBelt(worldPos);
        return;
      }
    });

    // 3. Pointer Move
    canvas.addEventListener('pointermove', (e) => {
      const screenX = e.offsetX * window.devicePixelRatio;
      const screenY = e.offsetY * window.devicePixelRatio;
      const worldPos = this.screenToWorld(screenX, screenY);

      // Handle Panning
      if (this.isPanning) {
        const dx = (screenX - this.panLastScreen.x) / this.state.camera.zoom;
        const dy = (screenY - this.panLastScreen.y) / this.state.camera.zoom;
        this.state.camera.x -= dx;
        this.state.camera.y -= dy;
        this.panLastScreen.set(screenX, screenY);
        
        // Break follow if camera manually panned
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          this.state.camera.followId = null;
          this.syncInspectorPanel();
        }
        return;
      }

      // Handle Launch Preview Vector
      if (this.isDragging) {
        this.dragCurrentWorld.copy(worldPos);
        
        // Calculate velocity (drag is opposite to launching)
        // Drag vector: current_pos - start_pos
        // Velocity: drag_vector * -multiplier
        const dx = this.dragCurrentWorld.x - this.dragStartWorld.x;
        const dy = this.dragCurrentWorld.y - this.dragStartWorld.y;
        
        const speedMultiplier = 0.08; // sensitivity factor
        const vx = -dx * speedMultiplier;
        const vy = -dy * speedMultiplier;

        // Shadow preview body
        const previewBody = new CelestialBody({
          x: this.dragStartWorld.x,
          y: this.dragStartWorld.y,
          vx: vx,
          vy: vy,
          mass: this.customCreator.mass,
          radius: this.customCreator.radius,
          type: this.customCreator.type,
          color: this.customCreator.color,
        });

        // Run path projection
        const trajPoints = projectTrajectory(
          this.state.bodies,
          previewBody,
          this.state.G,
          180, // projection steps
          0.5  // dt step
        );

        this.state.launchPreview = {
          start: this.dragStartWorld,
          end: this.dragCurrentWorld,
          radius: this.customCreator.radius,
          trajectory: trajPoints,
        };
      }
    });

    // 4. Pointer Up
    canvas.addEventListener('pointerup', (e) => {
      if (this.isPanning) {
        this.isPanning = false;
        canvas.releasePointerCapture(e.pointerId);
        return;
      }

      if (this.isDragging) {
        this.isDragging = false;
        this.state.launchPreview = null;
        canvas.releasePointerCapture(e.pointerId);

        // Instantiate new Celestial Body!
        const dx = this.dragCurrentWorld.x - this.dragStartWorld.x;
        const dy = this.dragCurrentWorld.y - this.dragStartWorld.y;
        const speedMultiplier = 0.08;
        const vx = -dx * speedMultiplier;
        const vy = -dy * speedMultiplier;

        // Avoid adding body if click was a tiny tap (intended for selection)
        if (Math.sqrt(dx*dx + dy*dy) < 5 && this.state.bodies.length > 0) {
          // Fall back to selection click
          this.handleBodySelection(this.dragStartWorld);
          return;
        }

        const newBody = new CelestialBody({
          x: this.dragStartWorld.x,
          y: this.dragStartWorld.y,
          vx: vx,
          vy: vy,
          mass: this.customCreator.mass,
          radius: this.customCreator.radius,
          type: this.customCreator.type,
          color: this.customCreator.color,
          isStatic: this.customCreator.isStatic,
        });

        this.state.bodies.push(newBody);
        this.showToast(`Launched celestial body: "${newBody.name}"!`, 'info');
      }
    });
  }

  /**
   * Syncs inspector selection or loads a clicked body
   */
  handleBodySelection(worldPos) {
    let clickedBody = null;
    let bestDist = Infinity;

    for (let b of this.state.bodies) {
      const dist = b.pos.dist(worldPos);
      if (dist < Math.max(b.radius * 1.5, 20) && dist < bestDist) {
        clickedBody = b;
        bestDist = dist;
      }
    }

    this.state.selectedBody = clickedBody;
    this.syncInspectorPanel();
  }

  /**
   * Automatically calculates orbital parameters and spawns an asteroid belt
   */
  spawnOrbitalRingBelt(worldPos) {
    if (this.state.bodies.length === 0) {
      this.showToast('Spawn a central star or massive body first!', 'warning');
      return;
    }

    // Find closest body to click to act as heavy solar gravity center
    let centerBody = null;
    let minDist = Infinity;
    for (let b of this.state.bodies) {
      const d = b.pos.dist(worldPos);
      if (d < minDist) {
        centerBody = b;
        minDist = d;
      }
    }

    if (!centerBody || centerBody.mass < 100) {
      this.showToast('Click further from light bodies, need a central mass!', 'warning');
      return;
    }

    // Radius of spawned ring is distance from centerBody
    const r = centerBody.pos.dist(worldPos);
    if (r < centerBody.radius + 10) {
      this.showToast('Click further out to spawn orbital rings!', 'warning');
      return;
    }

    const count = 35; // particle count
    const debrisColor = '#9ca3af';

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() * 0.15);
      // Small radial deviation for ring thickness
      const deviation = r * (0.95 + Math.random() * 0.1);
      
      const px = centerBody.pos.x + Math.cos(angle) * deviation;
      const py = centerBody.pos.y + Math.sin(angle) * deviation;

      const orbitalDebris = new CelestialBody({
        x: px,
        y: py,
        mass: 1.5 + Math.random() * 2,
        radius: 1.5 + Math.random() * 1.5,
        type: 'asteroid',
        color: debrisColor,
      });

      // Calculate perfect circular orbital velocity
      const orbitVel = calculateCircularOrbitVelocity(orbitalDebris, centerBody, this.state.G, true);
      orbitalDebris.vel.copy(orbitVel);

      this.state.bodies.push(orbitalDebris);
    }

    this.renderer.spawnExplosion(worldPos, '#00f2fe', 15, 0.5);
    this.showToast(`Created orbital belt of ${count} asteroids!`, 'success');
  }

  /**
   * Binds layout triggers, sliders, settings, and sidebar UI elements
   */
  initSidebarBindings() {
    // 1. Simulation controls
    const playPauseBtn = document.getElementById('play-pause');
    if (playPauseBtn) {
      playPauseBtn.addEventListener('click', () => {
        this.state.isPaused = !this.state.isPaused;
        playPauseBtn.innerHTML = this.state.isPaused 
          ? '<i class="fas fa-play"></i> Play' 
          : '<i class="fas fa-pause"></i> Pause';
        this.showToast(this.state.isPaused ? 'Simulation paused.' : 'Simulation resumed!', 'info');
      });
    }

    const stepBtn = document.getElementById('step-frame');
    if (stepBtn) {
      stepBtn.addEventListener('click', () => {
        this.state.stepOnce = true;
        this.state.isPaused = true;
        if (playPauseBtn) playPauseBtn.innerHTML = '<i class="fas fa-play"></i> Play';
      });
    }

    const resetBtn = document.getElementById('clear-all');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.state.bodies = [];
        this.state.selectedBody = null;
        this.state.camera.followId = null;
        this.renderer.particles = [];
        this.syncInspectorPanel();
        this.showToast('Cleared sandbox!', 'warning');
      });
    }

    // 2. Physics parameter adjustments
    this.bindSlider('dt-slider', 'dt-val', (v) => { this.state.dt = parseFloat(v); }, true);
    this.bindSlider('g-slider', 'g-val', (v) => { this.state.G = parseFloat(v); }, false);

    // Zoom slider
    this.bindSlider('zoom-slider', 'zoom-val', (v) => { 
      this.state.camera.zoom = parseFloat(v); 
    }, false);

    // 3. Toggle switches
    this.bindToggle('toggle-grid', 'showGrid');
    this.bindToggle('toggle-trails', 'showTrails');
    this.bindToggle('toggle-force', 'showForceVectors');
    
    // Collision select dropdown / buttons
    const collBtns = document.querySelectorAll('.collision-btn');
    collBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        collBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.state.options.collisionMode = btn.dataset.mode;
        this.showToast(`Collision mode set to "${btn.dataset.mode}"!`, 'info');
      });
    });

    // 4. Custom Creator Sliders
    this.bindSlider('mass-slider', 'mass-val', (v) => {
      this.customCreator.mass = parseFloat(v);
    }, false);

    this.bindSlider('radius-slider', 'radius-val', (v) => {
      this.customCreator.radius = parseFloat(v);
    }, false);

    // Static checkbox
    const staticCheck = document.getElementById('chk-static');
    if (staticCheck) {
      staticCheck.addEventListener('change', (e) => {
        this.customCreator.isStatic = e.target.checked;
      });
    }

    // Tool Selector Grid
    const toolBtns = document.querySelectorAll('.tool-btn');
    toolBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        toolBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.state.activeTool = btn.dataset.tool;
      });
    });

    // Preset object selection (Asteroid, Moon, Planet, Gas Giant, Star, Black hole)
    const presetCards = document.querySelectorAll('.preset-card');
    presetCards.forEach(card => {
      card.addEventListener('click', () => {
        presetCards.forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        
        const type = card.dataset.type;
        const mass = parseFloat(card.dataset.mass);
        const radius = parseFloat(card.dataset.radius);
        const color = card.dataset.color;

        this.customCreator.type = type;
        this.customCreator.mass = mass;
        this.customCreator.radius = radius;
        this.customCreator.color = color;

        // Auto update slider values to match presets
        document.getElementById('mass-slider').value = mass;
        document.getElementById('mass-val').innerText = mass;
        document.getElementById('radius-slider').value = radius;
        document.getElementById('radius-val').innerText = radius;
        
        this.showToast(`Selected Preset: ${type.toUpperCase()}`, 'info');
      });
    });

    // 5. System Presets Loader Grid
    const libCards = document.querySelectorAll('.lib-card');
    libCards.forEach(card => {
      card.addEventListener('click', () => {
        const scenario = card.dataset.scenario;
        this.app.loadScenario(scenario);
        this.showToast(`Loaded Preset System: "${card.querySelector('.lib-title').innerText}"`, 'success');
      });
    });

    // 6. Sidebar collapsibles
    const collHeaders = document.querySelectorAll('.collapsible-trigger');
    collHeaders.forEach(header => {
      header.addEventListener('click', () => {
        header.classList.toggle('collapsed');
      });
    });
  }

  bindSlider(sliderId, valueSpanId, callback, formatFloat = false) {
    const slider = document.getElementById(sliderId);
    const valueSpan = document.getElementById(valueSpanId);
    if (slider && valueSpan) {
      slider.addEventListener('input', (e) => {
        const val = e.target.value;
        valueSpan.innerText = formatFloat ? parseFloat(val).toFixed(2) : val;
        callback(val);
      });
    }
  }

  bindToggle(toggleId, stateKey) {
    const toggle = document.getElementById(toggleId);
    if (toggle) {
      toggle.addEventListener('change', (e) => {
        this.state.options[stateKey] = e.target.checked;
      });
    }
  }

  /**
   * Refreshes or shows inspector selection card
   */
  syncInspectorPanel() {
    const panel = document.getElementById('inspector');
    if (!panel) return;

    const b = this.state.selectedBody;

    if (!b) {
      panel.innerHTML = `<div class="inspector-intro">Click on a celestial body to inspect its gravity features</div>`;
      return;
    }

    // Render inspector content
    const massText = b.mass.toLocaleString(undefined, { maximumFractionDigits: 1 });
    const radiusText = b.radius.toFixed(1);
    const velocityVal = b.vel.mag().toFixed(2);

    const isFollowing = this.state.camera.followId === b.id;

    panel.innerHTML = `
      <div class="inspector-content">
        <div class="inspector-main">
          <div class="inspector-avatar" style="color: ${b.color}; text-shadow: 0 0 10px ${b.color};">
            <i class="fas ${this.getIconForType(b.type)}"></i>
          </div>
          <div class="inspector-title-group">
            <span class="inspector-name">${b.name}</span>
            <span class="inspector-type" style="color: ${b.color}">${b.type.replace('_', ' ')}</span>
          </div>
        </div>

        <div class="inspector-stats">
          <div class="inspector-stat">
            <span class="inspector-lbl">Mass</span>
            <span class="inspector-val">${massText} kg</span>
          </div>
          <div class="inspector-stat">
            <span class="inspector-lbl">Radius</span>
            <span class="inspector-val">${radiusText} km</span>
          </div>
          <div class="inspector-stat">
            <span class="inspector-lbl">Velocity</span>
            <span class="inspector-val">${velocityVal} m/s</span>
          </div>
        </div>

        <div class="inspector-actions">
          <button id="btn-follow" class="btn ${isFollowing ? 'btn-primary' : ''}">
            <i class="fas fa-video"></i> ${isFollowing ? 'Following' : 'Follow'}
          </button>
          <button id="btn-delete-body" class="btn btn-danger">
            <i class="fas fa-trash"></i> Erase
          </button>
        </div>
      </div>
    `;

    // Bind inside buttons
    document.getElementById('btn-follow').addEventListener('click', () => {
      if (isFollowing) {
        this.state.camera.followId = null;
        this.showToast('Stopped following.', 'info');
      } else {
        this.state.camera.followId = b.id;
        this.showToast(`Camera locking on ${b.name}!`, 'success');
      }
      this.syncInspectorPanel();
    });

    document.getElementById('btn-delete-body').addEventListener('click', () => {
      this.state.bodies = this.state.bodies.filter(body => body.id !== b.id);
      this.renderer.spawnExplosion(b.pos, b.color, 20);
      this.state.selectedBody = null;
      if (this.state.camera.followId === b.id) {
        this.state.camera.followId = null;
      }
      this.syncInspectorPanel();
      this.showToast(`Erased ${b.name}!`, 'warning');
    });
  }

  getIconForType(type) {
    switch (type) {
      case 'black_hole': return 'fa-circle-notch';
      case 'neutron_star': return 'fa-atom';
      case 'star': return 'fa-sun';
      case 'gas_giant': return 'fa-globe-europe';
      case 'planet': return 'fa-globe';
      case 'moon': return 'fa-moon';
      default: return 'fa-cubes';
    }
  }

  /**
   * Creates a beautifully animated glassmorphic notification toast
   */
  showToast(message, type = 'info') {
    const container = document.getElementById('toast-box');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconClass = 'fa-info-circle';
    if (type === 'success') iconClass = 'fa-check-circle';
    if (type === 'warning') iconClass = 'fa-exclamation-triangle';

    toast.innerHTML = `
      <i class="fas ${iconClass}"></i>
      <span>${message}</span>
    `;

    container.appendChild(toast);

    // Auto remove toast after animations complete
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }
}
