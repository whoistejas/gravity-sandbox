/**
 * Gravity Sandbox Application Entry
 * Initializes global states, maintains the high-frequency game loop,
 * coordinates cameras, and compiles pre-calculated mathematical scenarios.
 */

import { CelestialBody, Vector2D, updatePhysics, calculateCircularOrbitVelocity } from './physics.js';
import { SpaceRenderer } from './renderer.js';
import { UIController } from './ui.js';

export class GravityApp {
  constructor() {
    // 1. Initial State Definition
    this.state = {
      bodies: [],
      G: 0.2, // Default Gravitational Constant
      dt: 1.0, // Speed multiplier
      isPaused: false,
      stepOnce: false,
      activeTool: 'launch', // 'select', 'launch', 'orbital_ring', 'pan'
      selectedBody: null,
      launchPreview: null,
      camera: {
        x: 0,
        y: 0,
        zoom: 1.0,
        followId: null,
      },
      options: {
        showGrid: true,
        showTrails: true,
        showForceVectors: false,
        collisionMode: 'merge', // 'merge', 'bounce', 'shatter', 'none'
      }
    };

    // 2. Initialize Canvas & Renderer
    const canvas = document.getElementById('simulation-canvas');
    this.renderer = new SpaceRenderer(canvas);
    
    // Set initial size
    this.renderer.resize();
    window.addEventListener('resize', () => this.renderer.resize());

    // 3. Initialize User Interface
    this.ui = new UIController(this.state, this.renderer, this);

    // Track frame timing
    this.fps = 60;
    this.lastFrameTime = performance.now();
    this.frameCount = 0;
    this.fpsInterval = setInterval(() => {
      this.fps = this.frameCount;
      this.frameCount = 0;
      this.updateStatsBar();
    }, 1000);

    // Save trail counter
    this.trailFrameInterval = 4;
    this.trailCounter = 0;

    // Load initial Solar System scenario
    this.loadScenario('solar_system');

    // 4. Fire up simulation loop
    this.animate();
  }

  /**
   * Main game loop running at 60 FPS (using requestAnimationFrame)
   */
  animate() {
    this.frameCount++;
    
    // 1. Update Physics (if not paused)
    if (!this.state.isPaused || this.state.stepOnce) {
      const collisions = updatePhysics(
        this.state.bodies, 
        this.state.G, 
        this.state.dt, 
        this.state.options.collisionMode
      );

      // Handle visual effects for collisions
      for (let c of collisions) {
        if (c.type === 'merge') {
          // Swallow explosion
          this.renderer.spawnExplosion(c.pos, c.color, 15, c.radius * 0.15);
          this.ui.showToast(`"${c.mergedInto.name}" swallowed "${c.color}" fragment!`, 'info');
        } else if (c.type === 'bounce') {
          // Bright energy spark
          this.renderer.spawnExplosion(c.pos, '#ffffff', 8, 0.4);
        } else if (c.type === 'shatter') {
          // Large orbital fragment explosion
          this.renderer.spawnExplosion(c.pos, c.color, 35, 1.2);
          this.spawnDebrisField(c.pos, c.mass, c.radius, c.color, c.mergedInto);
          this.ui.showToast(`Shattered body! Orbit filled with debris.`, 'warning');
        }
      }

      // Sync active selection in inspector if it got destroyed or merged
      if (this.state.selectedBody) {
        const stillExists = this.state.bodies.some(b => b.id === this.state.selectedBody.id);
        if (!stillExists) {
          this.state.selectedBody = null;
          this.ui.syncInspectorPanel();
        }
      }

      this.state.stepOnce = false;
    }

    // 2. Trail Tracking (independent of physics updates to save memory/points)
    this.trailCounter++;
    if (this.trailCounter >= this.trailFrameInterval) {
      for (let b of this.state.bodies) {
        b.addTrailPoint();
      }
      this.trailCounter = 0;
    }

    // 3. Camera Lerping (Smooth follow)
    if (this.state.camera.followId) {
      const followedBody = this.state.bodies.find(b => b.id === this.state.camera.followId);
      if (followedBody) {
        // Linear interpolation (lerp) toward target
        const lerpFactor = 0.08;
        this.state.camera.x += (followedBody.pos.x - this.state.camera.x) * lerpFactor;
        this.state.camera.y += (followedBody.pos.y - this.state.camera.y) * lerpFactor;
      } else {
        this.state.camera.followId = null; // target lost/destroyed
        this.ui.syncInspectorPanel();
      }
    }

    // 4. Render Everything
    this.renderer.draw(this.state);

    // Loop
    requestAnimationFrame(() => this.animate());
  }

  /**
   * Spawns physical orbital fragments during a shatter collision event
   */
  spawnDebrisField(pos, mass, radius, color, host) {
    const fragmentCount = Math.min(10, Math.ceil(mass / 15));
    for (let i = 0; i < fragmentCount; i++) {
      const angle = (i / fragmentCount) * Math.PI * 2 + Math.random() * 0.5;
      const dist = radius * (1.2 + Math.random() * 0.8);
      const px = pos.x + Math.cos(angle) * dist;
      const py = pos.y + Math.sin(angle) * dist;

      const shard = new CelestialBody({
        x: px,
        y: py,
        mass: mass / fragmentCount * 0.8,
        radius: Math.max(1.5, radius / fragmentCount * 1.5),
        type: 'asteroid',
        color: color,
      });

      // Eject fragment in orbit velocity + small blast velocity
      const baseOrbit = calculateCircularOrbitVelocity(shard, host, this.state.G, true);
      const ejectSpeed = Math.random() * 1.5;
      shard.vel.set(
        baseOrbit.x + Math.cos(angle) * ejectSpeed,
        baseOrbit.y + Math.sin(angle) * ejectSpeed
      );

      this.state.bodies.push(shard);
    }
  }

  /**
   * Updates screen header metrics
   */
  updateStatsBar() {
    const fpsVal = document.getElementById('fps-val');
    const countVal = document.getElementById('count-val');
    const massVal = document.getElementById('mass-total-val');

    if (fpsVal) fpsVal.innerText = `${this.fps} FPS`;
    if (countVal) countVal.innerText = this.state.bodies.length;
    
    if (massVal) {
      const totalMass = this.state.bodies.reduce((acc, b) => acc + b.mass, 0);
      massVal.innerText = totalMass.toLocaleString(undefined, { maximumFractionDigits: 0 });
    }

    // If an object is active in inspector, re-render to update dynamic values (like velocity)
    if (this.state.selectedBody) {
      this.ui.syncInspectorPanel();
    }
  }

  /**
   * Math compilations for scenario presets
   */
  loadScenario(scenario) {
    this.state.bodies = [];
    this.state.selectedBody = null;
    this.state.camera.followId = null;
    this.renderer.particles = [];
    
    // Reset camera focus and zoom
    this.state.camera.x = 0;
    this.state.camera.y = 0;
    this.state.camera.zoom = 1.0;

    const G = this.state.G;

    switch (scenario) {
      case 'solar_system': {
        this.state.camera.zoom = 0.85;

        // 1. Sun
        const sun = new CelestialBody({
          x: 0, y: 0, mass: 65000, radius: 36, type: 'star', color: '#f59e0b', name: 'Sol', isStatic: true
        });
        this.state.bodies.push(sun);

        // 2. Mercury
        const mercury = new CelestialBody({
          x: 0, y: -100, mass: 8, radius: 4, type: 'asteroid', color: '#a8a29e', name: 'Mercury'
        });
        mercury.vel.copy(calculateCircularOrbitVelocity(mercury, sun, G));
        this.state.bodies.push(mercury);

        // 3. Earth
        const earth = new CelestialBody({
          x: 0, y: -220, mass: 250, radius: 11, type: 'planet', color: '#00f2fe', name: 'Earth'
        });
        earth.vel.copy(calculateCircularOrbitVelocity(earth, sun, G));
        this.state.bodies.push(earth);

        // 4. Moon (orbiting Earth)
        const moon = new CelestialBody({
          x: 0, y: -242, mass: 5, radius: 3.2, type: 'moon', color: '#e2e8f0', name: 'Luna'
        });
        // orbital speed around Earth + Earth's velocity
        const moonOrbitVel = calculateCircularOrbitVelocity(moon, earth, G);
        moon.vel.set(earth.vel.x + moonOrbitVel.x, earth.vel.y + moonOrbitVel.y);
        this.state.bodies.push(moon);

        // 5. Mars
        const mars = new CelestialBody({
          x: 0, y: -340, mass: 120, radius: 8, type: 'planet', color: '#ef4444', name: 'Mars'
        });
        mars.vel.copy(calculateCircularOrbitVelocity(mars, sun, G));
        this.state.bodies.push(mars);

        // 6. Jupiter (Gas Giant)
        const jupiter = new CelestialBody({
          x: 0, y: 500, mass: 2400, radius: 24, type: 'gas_giant', color: '#a855f7', name: 'Jupiter'
        });
        jupiter.vel.copy(calculateCircularOrbitVelocity(jupiter, sun, G));
        this.state.bodies.push(jupiter);

        // Jupiter moon
        const io = new CelestialBody({
          x: 0, y: 546, mass: 10, radius: 4, type: 'moon', color: '#fef08a', name: 'Io'
        });
        const ioOrbit = calculateCircularOrbitVelocity(io, jupiter, G);
        io.vel.set(jupiter.vel.x + ioOrbit.x, jupiter.vel.y + ioOrbit.y);
        this.state.bodies.push(io);
        break;
      }

      case 'binary_star': {
        this.state.camera.zoom = 0.9;
        
        // Equal masses orbiting a barycenter (origin)
        // distance d = 160. Mass M = 35000. Circular orbit velocity v = sqrt(G*M / 4d)
        const d = 160;
        const mass = 35000;
        const orbSpeed = Math.sqrt((G * mass) / (4 * d));

        const starA = new CelestialBody({
          x: -d, y: 0, vx: 0, vy: orbSpeed, mass: mass, radius: 25, type: 'star', color: '#f59e0b', name: 'Star-Alpha'
        });
        const starB = new CelestialBody({
          x: d, y: 0, vx: 0, vy: -orbSpeed, mass: mass, radius: 25, type: 'star', color: '#00f2fe', name: 'Star-Beta'
        });

        this.state.bodies.push(starA, starB);

        // Spawn some shared outer planetary bodies to see binary gravity disruptions
        for (let r of [350, 480]) {
          const planet = new CelestialBody({
            x: 0, y: -r, mass: 80, radius: 8, type: 'planet', color: '#22c55e'
          });
          
          // Estimate orbit around combined central mass (70000)
          const dummyCenter = { pos: new Vector2D(0, 0), vel: new Vector2D(0, 0), mass: mass * 2 };
          planet.vel.copy(calculateCircularOrbitVelocity(planet, dummyCenter, G));
          this.state.bodies.push(planet);
        }
        break;
      }

      case 'lagrange': {
        this.state.camera.zoom = 0.85;

        // Heavy star
        const sun = new CelestialBody({
          x: 0, y: 0, mass: 80000, radius: 38, type: 'star', color: '#f59e0b', name: 'Dominus', isStatic: true
        });
        this.state.bodies.push(sun);

        // Planet
        const r = 320;
        const planet = new CelestialBody({
          x: 0, y: -r, mass: 3500, radius: 20, type: 'gas_giant', color: '#a855f7', name: 'Vanguard'
        });
        planet.vel.copy(calculateCircularOrbitVelocity(planet, sun, G));
        this.state.bodies.push(planet);

        // L4 (60 degrees ahead of the planet)
        // Position rotation: x = R*cos(a), y = R*sin(a)
        // Planet is at (0, -R), angle is -90 degrees.
        // Ahead of planet (CCW) by 60deg means angle is -90 + 60 = -30 degrees.
        const angleL4 = -Math.PI / 6; // -30 deg
        const l4x = r * Math.cos(angleL4);
        const l4y = r * Math.sin(angleL4);
        
        const trojanL4 = new CelestialBody({
          x: l4x, y: l4y, mass: 10, radius: 5, type: 'planet', color: '#e0f2fe', name: 'Trojan-L4'
        });
        // Set circular speed
        trojanL4.vel.copy(calculateCircularOrbitVelocity(trojanL4, sun, G));
        this.state.bodies.push(trojanL4);

        // L5 (60 degrees behind the planet)
        // Angle is -90 - 60 = -150 degrees
        const angleL5 = -5 * Math.PI / 6; // -150 deg
        const l5x = r * Math.cos(angleL5);
        const l5y = r * Math.sin(angleL5);

        const trojanL5 = new CelestialBody({
          x: l5x, y: l5y, mass: 10, radius: 5, type: 'planet', color: '#fca5a5', name: 'Trojan-L5'
        });
        trojanL5.vel.copy(calculateCircularOrbitVelocity(trojanL5, sun, G));
        this.state.bodies.push(trojanL5);

        // Add visual text notification
        break;
      }

      case 'galaxy_collision': {
        this.state.camera.zoom = 0.45;

        // Core 1 (Black hole)
        const core1 = new CelestialBody({
          x: -420, y: -150, vx: 1.8, vy: 0.6, mass: 45000, radius: 15, type: 'black_hole', color: '#ff4e50', name: 'Core-Alpha'
        });
        
        // Core 2 (Black hole)
        const core2 = new CelestialBody({
          x: 420, y: 150, vx: -1.8, vy: -0.6, mass: 45000, radius: 15, type: 'black_hole', color: '#00f2fe', name: 'Core-Beta'
        });

        this.state.bodies.push(core1, core2);

        // Helper to spawn stable star rings around a core
        const spawnSpiralArms = (core, ringCount, color) => {
          for (let rc = 0; rc < ringCount; rc++) {
            const rad = 70 + rc * 55;
            const starCount = 18 + rc * 8;
            
            for (let i = 0; i < starCount; i++) {
              const angle = (i / starCount) * Math.PI * 2;
              const px = core.pos.x + Math.cos(angle) * rad;
              const py = core.pos.y + Math.sin(angle) * rad;

              const star = new CelestialBody({
                x: px,
                y: py,
                mass: 2 + Math.random() * 5,
                radius: 2 + Math.random() * 1.5,
                type: 'asteroid',
                color: color
              });

              // Speed = circular speed around core + core's global speed
              const localOrbit = calculateCircularOrbitVelocity(star, core, G);
              star.vel.set(core.vel.x + localOrbit.x, core.vel.y + localOrbit.y);
              this.state.bodies.push(star);
            }
          }
        };

        // Spawn pink star streams around Core 1
        spawnSpiralArms(core1, 3, '#f472b6');
        // Spawn blue star streams around Core 2
        spawnSpiralArms(core2, 3, '#38bdf8');
        break;
      }

      case 'black_hole_eater': {
        this.state.camera.zoom = 0.7;

        // Heavy central Black Hole
        const blackHole = new CelestialBody({
          x: 0, y: 0, mass: 140000, radius: 24, type: 'black_hole', color: '#ff007f', name: 'Abyss', isStatic: true
        });
        this.state.bodies.push(blackHole);

        // Spawn a system of planets that will orbit and get disrupted
        const planetDistances = [180, 290, 420];
        const planetColors = ['#f43f5e', '#3b82f6', '#10b981'];
        const planetNames = ['Prey-I', 'Prey-II', 'Prey-III'];

        for (let i = 0; i < planetDistances.length; i++) {
          const d = planetDistances[i];
          const planet = new CelestialBody({
            x: 0, y: -d, mass: 200, radius: 10, type: 'planet', color: planetColors[i], name: planetNames[i]
          });
          planet.vel.copy(calculateCircularOrbitVelocity(planet, blackHole, G));
          this.state.bodies.push(planet);
        }

        // Star falling in from eccentric trajectory
        const doomedStar = new CelestialBody({
          x: -600, y: -300, vx: 4.8, vy: -1.2, mass: 12000, radius: 20, type: 'star', color: '#eab308', name: 'Doomed Sol'
        });
        this.state.bodies.push(doomedStar);
        break;
      }

      case 'three_body': {
        this.state.camera.zoom = 1.0;

        // Figure-8 or chaotic dancers
        // Star 1 (Yellow)
        const s1 = new CelestialBody({
          x: -160, y: -40, vx: 1.5, vy: -2.2, mass: 24000, radius: 18, type: 'star', color: '#fbbf24', name: 'Aegis'
        });
        // Star 2 (Cyan)
        const s2 = new CelestialBody({
          x: 160, y: -40, vx: -1.5, vy: -2.2, mass: 24000, radius: 18, type: 'star', color: '#22d3ee', name: 'Boreas'
        });
        // Star 3 (Purple)
        const s3 = new CelestialBody({
          x: 0, y: 100, vx: 0, vy: 4.4, mass: 24000, radius: 18, type: 'star', color: '#c084fc', name: 'Cronus'
        });

        this.state.bodies.push(s1, s2, s3);
        break;
      }
    }

    // Refresh UI sidebar sliders values
    document.getElementById('dt-slider').value = this.state.dt;
    document.getElementById('dt-val').innerText = this.state.dt.toFixed(2);
    document.getElementById('g-slider').value = this.state.G;
    document.getElementById('g-val').innerText = this.state.G;
    document.getElementById('zoom-slider').value = this.state.camera.zoom;
    document.getElementById('zoom-val').innerText = this.state.camera.zoom;

    // Refresh controls toggles
    document.getElementById('toggle-grid').checked = this.state.options.showGrid;
    document.getElementById('toggle-trails').checked = this.state.options.showTrails;
    document.getElementById('toggle-force').checked = this.state.options.showForceVectors;

    this.ui.syncInspectorPanel();
    this.updateStatsBar();
  }
}
