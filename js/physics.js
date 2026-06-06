/**
 * Gravity Sandbox Physics Engine
 * Newtonian N-body physics solver with custom integrators,
 * collision resolution, and orbital path projection.
 */

export class Vector2D {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  set(x, y) {
    this.x = x;
    this.y = y;
    return this;
  }

  copy(v) {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  clone() {
    return new Vector2D(this.x, this.y);
  }

  add(v) {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  sub(v) {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }

  mult(n) {
    this.x *= n;
    this.y *= n;
    return this;
  }

  div(n) {
    if (n !== 0) {
      this.x /= n;
      this.y /= n;
    }
    return this;
  }

  magSq() {
    return this.x * this.x + this.y * this.y;
  }

  mag() {
    return Math.sqrt(this.magSq());
  }

  distSq(v) {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    return dx * dx + dy * dy;
  }

  dist(v) {
    return Math.sqrt(this.distSq(v));
  }

  normalize() {
    const m = this.mag();
    if (m !== 0) {
      this.div(m);
    }
    return this;
  }

  limit(max) {
    const mSq = this.magSq();
    if (mSq > max * max) {
      this.div(Math.sqrt(mSq)).mult(max);
    }
    return this;
  }

  heading() {
    return Math.atan2(this.y, this.x);
  }
}

// Global ID Counter for celestial bodies
let nextBodyId = 1;

export class CelestialBody {
  constructor({
    x,
    y,
    vx = 0,
    vy = 0,
    mass = 100,
    radius = 10,
    type = 'planet',
    color = '#00f2fe',
    name = '',
    isStatic = false,
  }) {
    this.id = nextBodyId++;
    this.pos = new Vector2D(x, y);
    this.vel = new Vector2D(vx, vy);
    this.acc = new Vector2D(0, 0);
    this.mass = mass;
    this.radius = radius;
    this.type = type;
    this.color = color;
    this.name = name || this.generateName(type);
    this.isStatic = isStatic;
    
    // Trail tracking
    this.trail = [];
    this.maxTrailLength = 200;
    
    // Aesthetic glows and details
    this.glowColor = this.getGlowColor(type, color);
    this.pulse = 0; // used for animating glows
  }

  generateName(type) {
    const prefixes = ['Astra', 'Nova', 'Caelum', 'Vesper', 'Kepler', 'Gliese', 'Titan', 'Zephyr', 'Orion', 'Sirius'];
    const suffixes = ['Alpha', 'Prime', 'Major', 'B', 'IX', 'Minor', 'Nexus', 'Void', 'Epsilon', 'X'];
    const rIdx = () => Math.floor(Math.random() * 10);

    switch (type) {
      case 'asteroid':
        return `Ast-${Math.floor(1000 + Math.random() * 9000)}`;
      case 'moon':
        return `${prefixes[rIdx()]} Moon`;
      case 'planet':
        return `${prefixes[rIdx()]} ${suffixes[rIdx()]}`;
      case 'gas_giant':
        return `Gigant-${prefixes[rIdx()]}`;
      case 'star':
        return `${prefixes[rIdx()]} Solar`;
      case 'neutron_star':
        return `Pulsar ${prefixes[rIdx()]}`;
      case 'black_hole':
        return `Singularity-${suffixes[rIdx()]}`;
      default:
        return 'Celestia';
    }
  }

  getGlowColor(type, color) {
    switch (type) {
      case 'black_hole': return 'rgba(255, 78, 80, 0.4)';
      case 'neutron_star': return 'rgba(0, 242, 254, 0.7)';
      case 'star': return 'rgba(242, 201, 76, 0.5)';
      case 'gas_giant': return 'rgba(155, 81, 224, 0.3)';
      default:
        // Parse color hex and return semi-transparent version
        return color + '4d'; // Add '4d' for 30% alpha in hex
    }
  }

  update(dt) {
    if (this.isStatic) {
      this.acc.set(0, 0);
      this.vel.set(0, 0);
      return;
    }

    // Semi-implicit Euler or Verlet Step
    this.vel.add(this.acc.clone().mult(dt));
    this.pos.add(this.vel.clone().mult(dt));
    this.acc.set(0, 0); // reset acceleration for next frame

    // Save trail history (only every few frames or based on distance to optimize memory)
    this.pulse += 0.05;
  }

  addTrailPoint() {
    this.trail.push(this.pos.clone());
    if (this.trail.length > this.maxTrailLength) {
      this.trail.shift();
    }
  }
}

/**
 * Solves N-body gravity updates and resolves collisions
 * @param {CelestialBody[]} bodies List of all active bodies
 * @param {number} G Gravitational constant
 * @param {number} dt Time step size
 * @param {string} collisionMode 'merge', 'bounce', 'shatter', 'none'
 * @param {number} softening Softening factor to prevent infinity division
 * @returns {Array} List of collision event objects (for spawning explosions/sounds)
 */
export function updatePhysics(bodies, G, dt, collisionMode = 'merge', softening = 10) {
  const n = bodies.length;
  if (n === 0) return [];

  // 1. Calculate Gravitational Accel using Newton's Universal Law of Gravitation
  // O(N^2) direct solver (super fast for up to ~150-200 bodies in modern JS engines)
  for (let i = 0; i < n; i++) {
    const b1 = bodies[i];
    if (b1.isStatic) continue;

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b2 = bodies[j];

      const dx = b2.pos.x - b1.pos.x;
      const dy = b2.pos.y - b1.pos.y;
      
      const distSq = dx * dx + dy * dy;
      const dist = Math.sqrt(distSq);

      if (dist === 0) continue;

      // Softened gravity: force doesn't go to infinity at short distances
      const forceMag = (G * b1.mass * b2.mass) / (distSq + softening * softening);
      
      // Accel on b1: a = F / m = G * m2 / (distSq + eps^2)
      // Vector components: acc_x = Force * dx / dist / m1 = G * m2 * dx / (dist * (distSq + eps^2))
      const accelFactor = (G * b2.mass) / Math.pow(distSq + softening * softening, 1.5);
      
      b1.acc.x += accelFactor * dx;
      b1.acc.y += accelFactor * dy;
    }
  }

  // 2. Perform updates
  for (let i = 0; i < n; i++) {
    bodies[i].update(dt);
  }

  // 3. Collision Detection & Resolution
  const collisions = [];
  const deadBodyIds = new Set();

  if (collisionMode !== 'none') {
    for (let i = 0; i < n; i++) {
      const b1 = bodies[i];
      if (deadBodyIds.has(b1.id)) continue;

      for (let j = i + 1; j < n; j++) {
        const b2 = bodies[j];
        if (deadBodyIds.has(b2.id)) continue;

        const dist = b1.pos.dist(b2.pos);
        const minDist = b1.radius + b2.radius;

        if (dist < minDist) {
          // Collision detected!
          const collisionEvent = handleCollision(b1, b2, dist, collisionMode, deadBodyIds);
          if (collisionEvent) {
            collisions.push(collisionEvent);
          }
        }
      }
    }
  }

  // Remove dead bodies
  if (deadBodyIds.size > 0) {
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (deadBodyIds.has(bodies[i].id)) {
        bodies.splice(i, 1);
      }
    }
  }

  return collisions;
}

/**
 * Handles individual body-to-body collisions
 */
function handleCollision(b1, b2, dist, mode, deadBodyIds) {
  // Identify larger and smaller bodies
  const [larger, smaller] = b1.mass >= b2.mass ? [b1, b2] : [b2, b1];

  if (mode === 'merge') {
    // 1. Inelastic merging: larger swallows smaller
    deadBodyIds.add(smaller.id);

    // Conservations
    const totalMass = larger.mass + smaller.mass;
    
    // Conservation of Momentum: v_final = (m1*v1 + m2*v2) / (m1 + m2)
    const finalVelX = (larger.mass * larger.vel.x + smaller.mass * smaller.vel.x) / totalMass;
    const finalVelY = (larger.mass * larger.vel.y + smaller.mass * smaller.vel.y) / totalMass;
    
    // Shift larger body position towards center of mass slightly
    const cmX = (larger.mass * larger.pos.x + smaller.mass * smaller.pos.x) / totalMass;
    const cmY = (larger.mass * larger.pos.y + smaller.mass * smaller.pos.y) / totalMass;

    larger.mass = totalMass;
    larger.vel.set(finalVelX, finalVelY);
    
    if (!larger.isStatic) {
      larger.pos.set(cmX, cmY);
    }

    // Dynamic radius update (2D area conservation: area = pi * r^2)
    // r_final = sqrt(r1^2 + r2^2)
    const areaRadius = Math.sqrt(larger.radius * larger.radius + smaller.radius * smaller.radius);
    
    // Clamp to make sure things don't grow infinitely large or lag out
    larger.radius = Math.min(areaRadius, 150);

    // If black hole eats something, it turns it redder or dark
    if (larger.type === 'black_hole') {
      larger.radius = Math.min(larger.radius + smaller.radius * 0.1, 200); // Black holes grow slower in visual radius but accumulate mass
    }

    return {
      type: 'merge',
      pos: smaller.pos.clone(),
      mass: smaller.mass,
      radius: smaller.radius,
      color: smaller.color,
      mergedInto: larger,
    };
  }

  if (mode === 'bounce') {
    // 2. Elastic Bouncing (2D vector circle collision resolution)
    const dx = b2.pos.x - b1.pos.x;
    const dy = b2.pos.y - b1.pos.y;
    
    const normalX = dx / dist;
    const normalY = dy / dist;

    // Relative velocity
    const kx = b1.vel.x - b2.vel.x;
    const ky = b1.vel.y - b2.vel.y;

    // Velocity along normal
    const vn = kx * normalX + ky * normalY;

    // Moving away from each other already?
    if (vn < 0) return null;

    // Restitution coefficient (elasticity) - assume 0.8 for space bodies bouncing
    const e = 0.65;
    
    // Scalar impulse
    let impulse = -(1 + e) * vn;
    impulse /= (1 / b1.mass + 1 / b2.mass);

    // Apply impulse to velocities
    if (!b1.isStatic) {
      b1.vel.x += (impulse * normalX) / b1.mass;
      b1.vel.y += (impulse * normalY) / b1.mass;
    }
    if (!b2.isStatic) {
      b2.vel.x -= (impulse * normalX) / b2.mass;
      b2.vel.y -= (impulse * normalY) / b2.mass;
    }

    // Push overlapping circles apart to prevent sticky interpenetration
    const overlap = (b1.radius + b2.radius) - dist;
    const totalInverseMass = (b1.isStatic ? 0 : 1 / b1.mass) + (b2.isStatic ? 0 : 1 / b2.mass);

    if (totalInverseMass > 0) {
      const correctionX = (overlap / totalInverseMass) * 0.8 * normalX; // 80% penetration correction
      const correctionY = (overlap / totalInverseMass) * 0.8 * normalY;

      if (!b1.isStatic) {
        b1.pos.x -= correctionX / b1.mass;
        b1.pos.y -= correctionY / b1.mass;
      }
      if (!b2.isStatic) {
        b2.pos.x += correctionX / b2.mass;
        b2.pos.y += correctionY / b2.mass;
      }
    }

    return {
      type: 'bounce',
      pos: new Vector2D(b1.pos.x + normalX * b1.radius, b1.pos.y + normalY * b1.radius),
      mass: Math.min(b1.mass, b2.mass),
      radius: Math.min(b1.radius, b2.radius),
      color: '#ffffff',
    };
  }

  if (mode === 'shatter') {
    // 3. Explode / Shatter: Merge momentum, but release debris, and if collision force is too high, vaporize!
    // For simplicity: smaller body shatters completely, larger body absorbs 70% mass, 30% becomes debris particles
    deadBodyIds.add(smaller.id);

    const consumedMass = smaller.mass * 0.7;
    const debrisMass = smaller.mass * 0.3;

    larger.mass += consumedMass;
    
    // conservation of momentum for consumed mass
    if (!larger.isStatic) {
      larger.vel.x = (larger.mass * larger.vel.x + consumedMass * smaller.vel.x) / (larger.mass + consumedMass);
      larger.vel.y = (larger.mass * larger.vel.y + consumedMass * smaller.vel.y) / (larger.mass + consumedMass);
    }
    
    larger.radius = Math.min(Math.sqrt(larger.radius * larger.radius + smaller.radius * smaller.radius * 0.7), 180);

    return {
      type: 'shatter',
      pos: smaller.pos.clone(),
      mass: debrisMass,
      radius: smaller.radius,
      color: smaller.color,
      mergedInto: larger,
    };
  }

  return null;
}

/**
 * Runs a shadow integration forward in time to project the orbital path of a body
 * @param {CelestialBody[]} bodies Existing active bodies in the simulation
 * @param {CelestialBody} newBody Shadow body to project
 * @param {number} G Gravitational constant
 * @param {number} steps Number of steps to project forward
 * @param {number} stepSize Integration time step size for projection
 * @returns {Vector2D[]} Array of positions representing the trajectory
 */
export function projectTrajectory(bodies, newBody, G, steps = 180, stepSize = 0.5) {
  // Deep clone all relevant physics states
  const shadowBodies = bodies.map(b => ({
    pos: b.pos.clone(),
    vel: b.vel.clone(),
    acc: new Vector2D(0, 0),
    mass: b.mass,
    isStatic: b.isStatic,
    id: b.id,
    radius: b.radius,
  }));

  // Create active shadow of the testing body
  const testBody = {
    pos: newBody.pos.clone(),
    vel: newBody.vel.clone(),
    acc: new Vector2D(0, 0),
    mass: newBody.mass,
    isStatic: false,
    id: -999, // dummy ID
    radius: newBody.radius,
  };

  const trajectory = [];
  shadowBodies.push(testBody);

  const softening = 10;
  const numBodies = shadowBodies.length;

  for (let step = 0; step < steps; step++) {
    // Gravitational acceleration calculation
    for (let i = 0; i < numBodies; i++) {
      const b1 = shadowBodies[i];
      if (b1.isStatic) continue;

      for (let j = 0; j < numBodies; j++) {
        if (i === j) continue;
        const b2 = shadowBodies[j];

        const dx = b2.pos.x - b1.pos.x;
        const dy = b2.pos.y - b1.pos.y;
        const distSq = dx * dx + dy * dy;

        if (distSq === 0) continue;

        const accelFactor = (G * b2.mass) / Math.pow(distSq + softening * softening, 1.5);
        b1.acc.x += accelFactor * dx;
        b1.acc.y += accelFactor * dy;
      }
    }

    // Update positions and velocities
    for (let i = 0; i < numBodies; i++) {
      const b = shadowBodies[i];
      if (b.isStatic) continue;
      b.vel.x += b.acc.x * stepSize;
      b.vel.y += b.acc.y * stepSize;
      b.pos.x += b.vel.x * stepSize;
      b.pos.y += b.vel.y * stepSize;
      b.acc.set(0, 0);
    }

    // Save testBody position
    trajectory.push(testBody.pos.clone());

    // Stop projection early if it overlaps or gets way too far from everything
    let collisionDetected = false;
    for (let i = 0; i < numBodies - 1; i++) {
      const b = shadowBodies[i];
      if (testBody.pos.distSq(b.pos) < (testBody.radius + b.radius) * (testBody.radius + b.radius)) {
        collisionDetected = true;
        break;
      }
    }
    if (collisionDetected) {
      break;
    }
  }

  return trajectory;
}

/**
 * Calculates velocity needed for a circular orbit around a target body
 * Formula: v = sqrt(G * M / r)
 * Vector is perpendicular to vector from launcher to target
 * @param {CelestialBody} launcher Launcher body
 * @param {CelestialBody} target Host body
 * @param {number} G Gravitational constant
 * @param {boolean} clockwise Orbit direction
 * @returns {Vector2D} Velocity vector
 */
export function calculateCircularOrbitVelocity(launcher, target, G, clockwise = true) {
  const dx = target.pos.x - launcher.pos.x;
  const dy = target.pos.y - launcher.pos.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist === 0) return new Vector2D(0, 0);

  // Orbital speed: sqrt(G * M_host / distance)
  const speed = Math.sqrt((G * target.mass) / dist);

  // Tangential unit vector
  // Normal vector pointing from target to launcher: [ -dx/dist, -dy/dist ]
  // Perpendicular tangential vector: [ -dy/dist, dx/dist ] or [ dy/dist, -dx/dist ]
  let tx, ty;
  if (clockwise) {
    tx = -dy / dist;
    ty = dx / dist;
  } else {
    tx = dy / dist;
    ty = -dx / dist;
  }

  // Circular orbit velocity is host velocity + tangential speed * unit vector
  return new Vector2D(
    target.vel.x + tx * speed,
    target.vel.y + ty * speed
  );
}
