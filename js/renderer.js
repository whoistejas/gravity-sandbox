/**
 * Gravity Sandbox Render Engine
 * Responsible for deep-space stars, dynamic spacetime grid warping,
 * artistic rendering of celestial bodies, glowing atmospheric effects,
 * vector lines, orbital trails, and explosion particle bursts.
 */

import { Vector2D } from './physics.js';

export class Particle {
  constructor(x, y, vx, vy, color, size, life) {
    this.pos = new Vector2D(x, y);
    this.vel = new Vector2D(vx, vy);
    this.color = color;
    this.size = size;
    this.alpha = 1.0;
    this.life = life; // duration in frames
    this.maxLife = life;
  }

  update() {
    this.pos.add(this.vel);
    this.vel.mult(0.96); // drag
    this.life--;
    this.alpha = this.life / this.maxLife;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.shadowBlur = this.size * 2;
    ctx.shadowColor = this.color;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.pos.x, this.pos.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export class SpaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    
    // Starfield for deep space feeling (drawn in screen space)
    this.stars = [];
    this.generateStarfield(150);

    // Particle pool for explosions
    this.particles = [];
  }

  generateStarfield(count) {
    this.stars = [];
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        size: Math.random() * 1.5 + 0.5,
        alpha: Math.random() * 0.7 + 0.3,
        color: ['#ffffff', '#e0f2fe', '#fef3c7', '#fae8ff'][Math.floor(Math.random() * 4)],
        flickerSpeed: Math.random() * 0.02 + 0.005,
        pulse: Math.random() * Math.PI,
      });
    }
  }

  resize() {
    this.canvas.width = this.canvas.clientWidth * window.devicePixelRatio;
    this.canvas.height = this.canvas.clientHeight * window.devicePixelRatio;
  }

  spawnExplosion(pos, color, count = 25, sizeMultiplier = 1) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 4 + 1.5;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      const size = (Math.random() * 3 + 1.5) * sizeMultiplier;
      const life = Math.floor(Math.random() * 40 + 30);
      
      this.particles.push(new Particle(pos.x, pos.y, vx, vy, color, size, life));
    }
  }

  updateParticles() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update();
      if (this.particles[i].life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  /**
   * Main rendering sequence
   */
  draw(state) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    
    // Clear screen
    ctx.fillStyle = '#030306';
    ctx.fillRect(0, 0, width, height);

    // 1. Draw Nebulae & Starfield in background (no camera zoom/pan)
    this.drawNebulaBackground(ctx, width, height);
    this.drawStarfield(ctx, width, height);

    // 2. Begin World Coordinate System Transform
    ctx.save();
    
    // Translate to center of screen, scale by zoom, translate back to camera position
    ctx.translate(width / 2, height / 2);
    ctx.scale(state.camera.zoom, state.camera.zoom);
    ctx.translate(-state.camera.x, -state.camera.y);

    // 3. Draw Warped Spacetime Grid
    if (state.options.showGrid) {
      this.drawSpacetimeGrid(ctx, state.bodies, state.camera, width, height);
    }

    // 4. Draw Trails
    if (state.options.showTrails) {
      this.drawTrails(ctx, state.bodies);
    }

    // 5. Draw Orbit Predictions / Launch Guide Vector
    if (state.launchPreview && state.launchPreview.trajectory) {
      this.drawLaunchPreview(ctx, state.launchPreview);
    }

    // 6. Draw Celestial Bodies
    for (let body of state.bodies) {
      this.drawBody(ctx, body);
    }

    // 7. Draw Force Vectors
    if (state.options.showForceVectors) {
      this.drawForceVectors(ctx, state.bodies, state.G);
    }

    // 8. Draw Collision Particles
    this.updateParticles();
    for (let p of this.particles) {
      p.draw(ctx);
    }

    // 9. Restore Context for Screen Space Elements
    ctx.restore();
    
    // 10. Draw Screen Space overlays (e.g. scale indicator, current tools, etc.)
    this.drawScreenOverlays(ctx, state, width, height);
  }

  /**
   * Draws smooth colorful nebula clouds in the background
   */
  drawNebulaBackground(ctx, w, h) {
    // Left blue nebula
    let grad1 = ctx.createRadialGradient(w * 0.25, h * 0.3, 10, w * 0.25, h * 0.3, Math.max(w, h) * 0.5);
    grad1.addColorStop(0, 'rgba(0, 100, 200, 0.08)');
    grad1.addColorStop(0.5, 'rgba(100, 0, 200, 0.03)');
    grad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad1;
    ctx.fillRect(0, 0, w, h);

    // Right purple/pink nebula
    let grad2 = ctx.createRadialGradient(w * 0.75, h * 0.75, 10, w * 0.75, h * 0.75, Math.max(w, h) * 0.6);
    grad2.addColorStop(0, 'rgba(255, 0, 127, 0.05)');
    grad2.addColorStop(0.5, 'rgba(100, 0, 255, 0.03)');
    grad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad2;
    ctx.fillRect(0, 0, w, h);
  }

  drawStarfield(ctx, w, h) {
    ctx.save();
    for (let star of this.stars) {
      star.pulse += star.flickerSpeed;
      const alpha = star.alpha + Math.sin(star.pulse) * 0.15;
      ctx.globalAlpha = Math.max(0.1, Math.min(1, alpha));
      ctx.fillStyle = star.color;
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Spacetime Grid calculation and rendering
   * Bends grid coordinate lines based on Newtonian mass gravity warping simulation
   */
  drawSpacetimeGrid(ctx, bodies, camera, canvasW, canvasH) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.07)';
    ctx.lineWidth = 1;

    // Determine bounds in world space
    const halfW = canvasW / 2 / camera.zoom;
    const halfH = canvasH / 2 / camera.zoom;
    const minX = camera.x - halfW - 200;
    const maxX = camera.x + halfW + 200;
    const minY = camera.y - halfH - 200;
    const maxY = camera.y + halfH + 200;

    // Grid spacing based on zoom level to prevent lag and clutter
    let gridSpacing = 80;
    if (camera.zoom < 0.25) gridSpacing = 240;
    else if (camera.zoom < 0.6) gridSpacing = 160;

    // Align start lines to the spacing increment
    const startX = Math.floor(minX / gridSpacing) * gridSpacing;
    const startY = Math.floor(minY / gridSpacing) * gridSpacing;

    // Gravity warp displacement calculation
    const warpConstant = 1200; // sensitivity
    const softening = 25;

    const getWarpedPoint = (x, y) => {
      let dxAccum = 0;
      let dyAccum = 0;

      for (let b of bodies) {
        const rx = b.pos.x - x;
        const ry = b.pos.y - y;
        const distSq = rx * rx + ry * ry;
        const dist = Math.sqrt(distSq);

        if (dist === 0) continue;

        // Warp pull represents pulling space towards mass
        // Pull strength: warpConst * Mass / (d^1.5 + eps)
        const pull = (warpConstant * Math.sqrt(b.mass)) / (distSq + softening * softening);
        dxAccum += pull * (rx / dist);
        dyAccum += pull * (ry / dist);
      }

      // Return displaced coordinate (pulling grid towards masses)
      return {
        x: x + dxAccum,
        y: y + dyAccum,
      };
    };

    // Draw horizontal grid lines
    for (let y = startY; y <= maxY; y += gridSpacing) {
      ctx.beginPath();
      // Draw line segment by segment to show warping curve
      let first = true;
      for (let x = startX; x <= maxX; x += gridSpacing / 4) {
        const pt = getWarpedPoint(x, y);
        if (first) {
          ctx.moveTo(pt.x, pt.y);
          first = false;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }

    // Draw vertical grid lines
    for (let x = startX; x <= maxX; x += gridSpacing) {
      ctx.beginPath();
      let first = true;
      for (let y = startY; y <= maxY; y += gridSpacing / 4) {
        const pt = getWarpedPoint(x, y);
        if (first) {
          ctx.moveTo(pt.x, pt.y);
          first = false;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draws historical path of planets using fading glows
   */
  drawTrails(ctx, bodies) {
    ctx.save();
    for (let b of bodies) {
      if (b.trail.length < 2) continue;

      ctx.beginPath();
      ctx.moveTo(b.trail[0].x, b.trail[0].y);
      for (let i = 1; i < b.trail.length; i++) {
        ctx.lineTo(b.trail[i].x, b.trail[i].y);
      }

      // Smooth glow trailing out
      const grad = ctx.createLinearGradient(
        b.trail[0].x, b.trail[0].y,
        b.pos.x, b.pos.y
      );

      // We can also just draw small segments with fading alpha to represent decaying trails
      ctx.lineWidth = Math.min(2.5, b.radius * 0.2);
      ctx.strokeStyle = b.color + '66'; // semi transparent color
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draws a spectacular visual representation of the active launch drag line & orbit prediction
   */
  drawLaunchPreview(ctx, preview) {
    ctx.save();

    // 1. Draw orbit path prediction points
    if (preview.trajectory.length > 1) {
      ctx.beginPath();
      ctx.moveTo(preview.trajectory[0].x, preview.trajectory[0].y);
      for (let i = 1; i < preview.trajectory.length; i++) {
        ctx.lineTo(preview.trajectory[i].x, preview.trajectory[i].y);
      }
      ctx.strokeStyle = '#00f2fe';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.shadowBlur = 8;
      ctx.shadowColor = 'rgba(0, 242, 254, 0.8)';
      ctx.stroke();
    }

    // 2. Draw drag velocity vector line
    ctx.beginPath();
    ctx.moveTo(preview.start.x, preview.start.y);
    ctx.lineTo(preview.end.x, preview.end.y);
    ctx.strokeStyle = '#ff007f';
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.shadowBlur = 10;
    ctx.shadowColor = 'rgba(255, 0, 127, 0.8)';
    ctx.stroke();

    // Arrow head
    const angle = Math.atan2(preview.end.y - preview.start.y, preview.end.x - preview.start.x);
    ctx.beginPath();
    ctx.moveTo(preview.end.x, preview.end.y);
    ctx.lineTo(preview.end.x - 12 * Math.cos(angle - Math.PI / 6), preview.end.y - 12 * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(preview.end.x - 12 * Math.cos(angle + Math.PI / 6), preview.end.y - 12 * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fillStyle = '#ff007f';
    ctx.fill();

    // Draw shadow body circle at launcher origin
    ctx.beginPath();
    ctx.arc(preview.start.x, preview.start.y, preview.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fill();

    ctx.restore();
  }

  /**
   * Celestial shaders: customized, high-fidelity visual representations of each body type
   */
  drawBody(ctx, b) {
    ctx.save();

    const x = b.pos.x;
    const y = b.pos.y;
    const r = b.radius;
    const type = b.type;

    // Glowing setup
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    switch (type) {
      case 'asteroid':
        // Craggy rocky drawing
        ctx.fillStyle = '#78716c';
        ctx.strokeStyle = '#44403c';
        ctx.lineWidth = 2;
        
        ctx.beginPath();
        // Create an irregular craggy shape using noise
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const angle = (i / steps) * Math.PI * 2;
          const cragRadius = r * (0.85 + Math.sin(i * 1.7 + b.id) * 0.15);
          const px = x + Math.cos(angle) * cragRadius;
          const py = y + Math.sin(angle) * cragRadius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crag details
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        ctx.arc(x - r * 0.3, y - r * 0.2, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'moon':
        // Lunar details
        let moonGrad = ctx.createRadialGradient(x - r*0.3, y - r*0.3, r*0.1, x, y, r);
        moonGrad.addColorStop(0, '#f5f5f4');
        moonGrad.addColorStop(0.7, '#d6d3d1');
        moonGrad.addColorStop(1, '#a8a29e');
        ctx.fillStyle = moonGrad;
        
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        // Lunar craters
        ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.beginPath();
        ctx.arc(x - r * 0.4, y + r * 0.2, r * 0.2, 0, Math.PI * 2);
        ctx.arc(x + r * 0.3, y - r * 0.3, r * 0.15, 0, Math.PI * 2);
        ctx.arc(x + r * 0.1, y + r * 0.4, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'planet':
        // Earth-like planet with glowing atmosphere
        // Atmospheric glow outer
        ctx.save();
        ctx.shadowBlur = r * 0.8;
        ctx.shadowColor = 'rgba(0, 242, 254, 0.6)';
        ctx.fillStyle = 'rgba(0, 242, 254, 0.1)';
        ctx.beginPath();
        ctx.arc(x, y, r + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Planet core base (water)
        let oceanGrad = ctx.createRadialGradient(x - r*0.3, y - r*0.3, r*0.1, x, y, r);
        oceanGrad.addColorStop(0, '#00f2fe');
        oceanGrad.addColorStop(0.8, '#0284c7');
        oceanGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = oceanGrad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        // Landmasses (Green/brown shapes)
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip(); // clip drawing inside planet bounds

        ctx.fillStyle = '#22c55e';
        // Draw organic continent shapes
        ctx.beginPath();
        ctx.arc(x - r*0.2, y - r*0.1, r * 0.6, 0, Math.PI * 2);
        ctx.arc(x + r*0.5, y + r*0.3, r * 0.5, 0, Math.PI * 2);
        ctx.fill();

        // Land shade
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.arc(x + r*0.5, y + r*0.3, r * 0.3, 0, Math.PI * 2);
        ctx.fill();

        // Clouds layer (white swirls)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = r * 0.15;
        ctx.beginPath();
        ctx.arc(x, y, r * 0.8, -Math.PI / 4, Math.PI / 2);
        ctx.stroke();

        // 3D Shadow (dark crescent)
        let planetShadow = ctx.createRadialGradient(x - r*0.4, y - r*0.4, r*0.8, x + r*0.2, y + r*0.2, r * 1.1);
        planetShadow.addColorStop(0, 'rgba(0,0,0,0)');
        planetShadow.addColorStop(0.8, 'rgba(0,0,0,0.5)');
        planetShadow.addColorStop(1, 'rgba(0,0,0,0.9)');
        ctx.fillStyle = planetShadow;
        ctx.beginPath();
        ctx.arc(x, y, r + 1, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
        break;

      case 'gas_giant':
        // Banded colorful gas lines
        ctx.save();
        // Glow outline
        ctx.shadowBlur = r * 0.5;
        ctx.shadowColor = b.color;
        
        // Sphere clip
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();

        // Multi-colored stripes
        const stripeColors = ['#9b51e0', '#3b82f6', '#ec4899', '#f43f5e', '#a855f7'];
        const stripeCount = 6;
        const stripeH = (r * 2) / stripeCount;
        for (let i = 0; i < stripeCount; i++) {
          ctx.fillStyle = stripeColors[(i + b.id) % stripeColors.length];
          ctx.fillRect(x - r, y - r + i * stripeH, r * 2, stripeH);
        }

        // Shading overlay
        let gasShade = ctx.createRadialGradient(x - r*0.3, y - r*0.3, r*0.2, x, y, r);
        gasShade.addColorStop(0, 'rgba(255, 255, 255, 0.1)');
        gasShade.addColorStop(0.7, 'rgba(0, 0, 0, 0.4)');
        gasShade.addColorStop(1, 'rgba(0, 0, 0, 0.85)');
        ctx.fillStyle = gasShade;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();

        // Giant Rings!
        ctx.save();
        ctx.strokeStyle = 'rgba(236, 72, 153, 0.45)';
        ctx.lineWidth = r * 0.28;
        
        // Draw slanted planetary rings (ellipse)
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.8, r * 0.4, -Math.PI / 12, 0, Math.PI * 2);
        ctx.stroke();

        // Draw ring layer 2 (inner details)
        ctx.strokeStyle = 'rgba(155, 81, 224, 0.25)';
        ctx.lineWidth = r * 0.12;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.5, r * 0.35, -Math.PI / 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        break;

      case 'star':
        // Vibrant glowing stellar core with flares
        const pulseFactor = 1.0 + Math.sin(b.pulse) * 0.03;
        const glowRadius = r * 1.3 * pulseFactor;

        // Stellar Corona Flares / Pulsing Glow
        ctx.save();
        let starGlow = ctx.createRadialGradient(x, y, r * 0.7, x, y, glowRadius * 2);
        starGlow.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
        starGlow.addColorStop(0.2, 'rgba(242, 201, 76, 0.7)');
        starGlow.addColorStop(0.5, 'rgba(255, 78, 80, 0.3)');
        starGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        ctx.fillStyle = starGlow;
        ctx.beginPath();
        ctx.arc(x, y, glowRadius * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Central Bright Core
        let starCore = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r);
        starCore.addColorStop(0, '#ffffff');
        starCore.addColorStop(0.3, '#fef08a');
        starCore.addColorStop(0.7, '#f59e0b');
        starCore.addColorStop(1, '#ea580c');
        ctx.fillStyle = starCore;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'neutron_star':
        // Pulsar showing hyper intensive aura and magnetic polar jets
        const neutronPulse = 1.0 + Math.sin(b.pulse * 2.5) * 0.05;
        const starRad = r * neutronPulse;

        // 1. Draw polar energy jets!
        ctx.save();
        ctx.translate(x, y);
        // Rotate beams slowly
        ctx.rotate(b.pulse * 0.3);

        const jetLength = r * 8;
        const jetW = r * 0.9;
        const jetGrad = ctx.createLinearGradient(0, -jetLength, 0, jetLength);
        jetGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        jetGrad.addColorStop(0.2, 'rgba(0, 242, 254, 0.6)');
        jetGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.9)');
        jetGrad.addColorStop(0.8, 'rgba(0, 242, 254, 0.6)');
        jetGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        ctx.fillStyle = jetGrad;
        ctx.shadowBlur = r * 2;
        ctx.shadowColor = 'rgba(0, 242, 254, 0.8)';
        
        // Draw vertical polar jet beams
        ctx.beginPath();
        ctx.moveTo(-jetW, -jetLength);
        ctx.lineTo(jetW, -jetLength);
        ctx.lineTo(jetW / 3, 0);
        ctx.lineTo(jetW, jetLength);
        ctx.lineTo(-jetW, jetLength);
        ctx.lineTo(-jetW / 3, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 2. Neon Aura Glow
        ctx.save();
        let neutronGlow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 4);
        neutronGlow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        neutronGlow.addColorStop(0.25, 'rgba(0, 242, 254, 0.65)');
        neutronGlow.addColorStop(0.65, 'rgba(155, 81, 224, 0.15)');
        neutronGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = neutronGlow;
        ctx.beginPath();
        ctx.arc(x, y, r * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3. Compact Blue-white core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, starRad, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'black_hole':
        // A black hole event horizon (pitch black) inside a beautiful swirling accretion disk with gravitational lensing!
        // 1. Accretion Disk (Swirling radial clouds)
        ctx.save();
        ctx.translate(x, y);
        // Accretion disk spinning
        ctx.rotate(-b.pulse * 0.6);

        const outerR = r * 3.4;
        let accretionGrad = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, outerR);
        accretionGrad.addColorStop(0, 'rgba(0, 0, 0, 1)'); // intense black boundary
        accretionGrad.addColorStop(0.12, 'rgba(255, 255, 255, 0.9)'); // bright hot inner border
        accretionGrad.addColorStop(0.25, 'rgba(255, 78, 80, 0.7)'); // red/orange middle
        accretionGrad.addColorStop(0.6, 'rgba(155, 81, 224, 0.25)'); // purple wisps
        accretionGrad.addColorStop(1, 'rgba(0, 0, 0, 0)'); // fade out
        ctx.fillStyle = accretionGrad;

        // Draw swirling accretion shape (oval distorted)
        ctx.beginPath();
        ctx.ellipse(0, 0, outerR, outerR * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 2. Einstein's Lensing ring (bending light from behind)
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 140, 0, 0.35)';
        ctx.lineWidth = r * 0.18;
        ctx.shadowBlur = r * 0.7;
        ctx.shadowColor = 'rgba(255, 78, 80, 0.6)';
        ctx.beginPath();
        ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // 3. Perfect Event Horizon Core
        ctx.fillStyle = '#000000';
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        break;

      default:
        // Generic planet
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Render gravitational forces acting on objects as fine lines
   */
  drawForceVectors(ctx, bodies, G) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;

    for (let i = 0; i < bodies.length; i++) {
      const b1 = bodies[i];
      if (b1.isStatic) continue;

      for (let j = 0; j < bodies.length; j++) {
        if (i === j) continue;
        const b2 = bodies[j];

        const distSq = b1.pos.distSq(b2.pos);
        if (distSq > 400000) continue; // Only draw short/strong force lines to prevent line clutter

        const dist = Math.sqrt(distSq);
        const force = (G * b1.mass * b2.mass) / (distSq + 100);

        // Map force to opacity
        const opacity = Math.min(0.2, force * 0.0001);
        if (opacity < 0.01) continue;

        ctx.strokeStyle = `rgba(255, 255, 255, ${opacity})`;
        ctx.beginPath();
        ctx.moveTo(b1.pos.x, b1.pos.y);
        ctx.lineTo(b2.pos.x, b2.pos.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Interface metrics rendered inside the Canvas
   */
  drawScreenOverlays(ctx, state, w, h) {
    ctx.save();
    ctx.font = '12px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';

    // Camera follow text
    if (state.camera.followId) {
      const followBody = state.bodies.find(b => b.id === state.camera.followId);
      if (followBody) {
        ctx.fillStyle = 'rgba(0, 242, 254, 0.7)';
        ctx.fillText(`CAM FOLLOW: ${followBody.name}`, 20, h - 130);
      }
    }

    // Active tool helper text in screen space
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    let toolHint = 'Left-Click + Drag: Launch body | Wheel: Zoom | Mid-Click/Drag: Pan';
    if (state.activeTool === 'pan') {
      toolHint = 'Left-Click + Drag: Pan the camera view | Wheel: Zoom';
    } else if (state.activeTool === 'orbital_ring') {
      toolHint = 'Click on mass: Spawn a stable ring of particles around it';
    }
    ctx.fillText(toolHint, 20, h - 30);

    // Zoom factor percentage display
    const zoomPct = Math.round(state.camera.zoom * 100);
    ctx.textAlign = 'right';
    ctx.fillText(`Zoom: ${zoomPct}%`, w - 20, h - 30);

    ctx.restore();
  }
}
