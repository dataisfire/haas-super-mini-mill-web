import { aimedOutlet } from './swivel'
import * as T from 'three'
import { group } from './parts'
import { SMM } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { flightTime, floodSpeed, gravity, jetAim, outlets, releasePlane, type Impact } from './flow'

// A shared, indexed mesh carries a coherent core, a few narrow strands
// peeling off it and short, detached beads. Each cross section is expressed
// in stream coordinates. Only the end points and clock change per frame.
function jetSurface() {
  const geometry = new T.BufferGeometry()
  const coords: number[] = [],
    ids: number[] = [],
    index: number[] = []
  for (let k = 0; k < outlets.length; k++) {
    for (let strand = 0; strand < 76; strand++) {
      const sides = strand === 0 ? 12 : strand <= 5 ? 6 : 4
      const sections = strand === 0 ? 46 : strand <= 5 ? 22 : 2
      for (let ring = 0; ring <= sections; ring++) {
        const first = coords.length / 3
        for (let j = 0; j < sides; j++) {
          const a = (j / sides) * 2 * Math.PI
          coords.push(Math.cos(a), Math.sin(a), ring / sections)
          ids.push(k, strand)
          if (ring) {
            const i = first + j,
              n = first + ((j + 1) % sides)
            index.push(i - sides, n - sides, i, n - sides, n, i)
          }
        }
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geometry.setAttribute('stream', new T.Float32BufferAttribute(ids, 2))
  geometry.setIndex(index)
  return geometry
}

const vertexShader = `
  attribute vec2 stream;
  uniform vec3 tip[NOZZLES];
  uniform vec4 target[NOZZLES];
  uniform float seconds;
  uniform float pressure;
  varying vec3 wetNormal;
  varying vec3 sight;
  varying vec4 flow;
  float hash(float v) { return fract(sin(v)*43758.5453); }
  void main(){
    int idx = int(stream.x);
    vec3 from = tip[idx];
    vec3 delta = target[idx].xyz-from;
    float arc = target[idx].w;
    float total = length(delta);
    float key = 13.51*stream.x + 1.7;
    float id = stream.y;
    float seed = key+id*8.27;
    float offset = hash(seed);
    float phase = hash(seed+6.83);
    float u = position.z;
    float radius = 1.;
    float spread = 0.;
    float alpha = 1.;
    if (id>5.5) {
      // A faster bead covers more millimetres during the exposure. Fade
      // at both ends and keep the entire streak upstream of the contact.
      float speed = SPEED*(.72+.26*phase);
      float span = min(.08, (1.1+6.*offset)/max(1.,total));
      float t = fract(hash(seed+2.)+seconds*speed/max(1.,total));
      u = .09+t*(.91-span)+span*u;
      spread = (.25+phase*phase*10.)*u*u + 1.15;
      radius = (.11+.36*hash(seed+1.))*(1.-.9*abs(2.*position.z-1.));
      alpha = .76*smoothstep(.07,.45,u)*(1.-smoothstep(.93,1.,u));
    }
    // The same parabola and tangent are used in the CPU contact trace.
    vec3 centre = from + u*delta;
    centre.y += arc*u*(1.-u);
    vec3 tangent = normalize(delta+vec3(0.,arc*(1.-2.*u),0.));
    vec3 side = normalize(cross(tangent,vec3(1.,0.,0.)));
    vec3 up = cross(tangent,side);
    vec2 radial = position.xy;
    float d = u*total;
    float q = d-SPEED*seconds+key*23.;
    float wave = d*.15 - seconds*24. + key;
    float churn = sin(wave)*.55 + sin(.28*q)*.29 + sin(.59*q-key)*.16;
    float twist = q*.081+key+churn*.56;
    float angle = 6.2831853*offset;
    vec2 axis = vec2(cos(angle),sin(angle));
    vec2 bend = vec2(sin(wave*.72),sin(wave*1.1))*.72+vec2(churn,cos(.39*q))*.4;
    // The nozzle pins the inlet. Breakup grows along the free jet but
    // never moves the centre of the stream off its measured landing point.
    vec2 wobble = bend*(.22+.95*u)*smoothstep(0.,.48,u)*(1.-smoothstep(.91,1.,u));
    if (id<.5) {
      vec2 roll = vec2(cos(twist),sin(twist));
      float lobe = 2.*pow(abs(dot(roll,radial)),2.)-1.;
      radius = (1.91-.29*sin(3.14159*u)+.37*u*u)
                *(1.+(.04+.22*u)*churn + lobe*(.035+.17*u));
      alpha = .94-.29*u+.09*churn;
    } else if (id<5.5) {
      float peel = smoothstep(.09+.36*phase,.92,u);
      spread = peel*(1.75+2.5*offset+.8*sin(.18*q+angle)+.58*churn);
      float pulse = smoothstep(-.75,.38,sin(.084*q+angle)+.62*churn);
      radius = (.27+.53*phase)*(.18+.82*pulse);
      alpha = peel*(.24+.54*pulse);
    }
    vec2 dev = wobble+axis*spread*pressure+radial*radius*sqrt(pressure);
    vec3 p = centre + side*dev.x+up*dev.y;
    vec4 view = modelViewMatrix*vec4(p,1.);
    wetNormal = normalMatrix*(side*radial.x+up*radial.y+tangent*(.04+.2*u)*churn);
    sight = -view.xyz;
    flow = vec4(q,u,alpha*smoothstep(0.,.28,pressure),id);
    gl_Position = projectionMatrix*view;
  }
`

const fragmentShader = `
  uniform float lightLevel;
  varying vec3 wetNormal;
  varying vec3 sight;
  varying vec4 flow;
  void main() {
    vec3 v = normalize(sight);
    vec3 n = normalize(wetNormal);
    float q = flow.x, u = flow.y;
    float facing = abs(dot(n,v));
    float rim = pow(1.-min(facing,1.),2.);
    vec3 refl = reflect(-v,n);
    float ripple = sin(.43*q + 2.*n.y + sin(.29*q))*.55 + sin(.73*q + 3.*n.x)*.45;
    float strip = pow(max(0.,1.-abs(refl.y-.65+.16*ripple)),6.);
    float edge = pow(max(0.,1.-abs(refl.x+.52-.12*ripple)),10.);
    float scatter = smoothstep(.25,1.,u)*(.5+.5*ripple);
    vec3 color = mix(vec3(.20,.44,.55),vec3(.77,.94,.97),
                     .24+.49*rim+.44*scatter+.15*ripple);
    color += vec3(.85,.94,1.)*(.78*strip+.47*edge+.18*scatter);
    if (flow.w>5.5) color+=.42;
    gl_FragColor = vec4(color*lightLevel, flow.z*(.75+.23*rim+.08*ripple));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function referenceCoolant(parent: T.Group) {
  const spray = group(parent)
  const tips = outlets.map((o) => new T.Vector3(...o))
  const targets = outlets.map(() => new T.Vector4())
  const material = new T.ShaderMaterial({
    defines: { NOZZLES: outlets.length, SPEED: floodSpeed.toFixed(1) },
    uniforms: {
      tip: { value: tips },
      target: { value: targets },
      pressure: { value: 0 },
      seconds: { value: 0 },
      lightLevel: { value: 1 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(jetSurface(), material)
  mesh.name = 'Flood jets'
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.userData.noCollide = true
  mesh.raycast = () => {}
  spray.add(mesh)
  spray.visible = false
  const coolant = {
    on: false,
    pressure: 0,
    jets: outlets.map(() => ({ from: new T.Vector3(), to: new T.Vector3(), w: 0, blocked: false, arc: 0 })),
  }
  function update(s: Controller, dt: number, hits: Impact[], inspecting = false, pressure = 1) {
    coolant.on = hits.length === tips.length
    coolant.pressure = material.uniforms.pressure.value = coolant.on ? pressure : 0
    spray.visible = coolant.on && !inspecting
    if (!coolant.on) return false
    material.uniforms.seconds.value = (material.uniforms.seconds.value + dt) % 240
    material.uniforms.lightLevel.value = s.light ? 1.17 : 0.57
    const gauge = SMM.tableHeight + releasePlane(s)
    for (let k = 0; k < tips.length; k++) {
      const { length, radius } = jetAim(s, k)
      const start = aimedOutlet(k, s.realism?.nozzle?.[k] ?? 0, tips[k]),
        jet = coolant.jets[k],
        hit = hits[k]
      jet.blocked =
        (s.realism?.nozzle?.[k] ?? 0) < 0 || (!s.cutter && !s.workProbeMounted) || hit.y > -length + 0.15
      jet.w = radius
      if (jet.blocked) jet.to.set(hit.x, hit.y, hit.z)
      else {
        const r = radius / Math.hypot(start.x, start.z)
        jet.to.set(start.x * r, -length, start.z * r)
      }
      const run = Math.hypot(start.x - jet.to.x, start.z - jet.to.z)
      jet.arc = 0.5 * gravity * flightTime(run, start.y - jet.to.y) ** 2
      targets[k].set(jet.to.x, jet.to.y, jet.to.z, jet.arc)
      jet.from.copy(start).y += gauge
      jet.to.y += gauge
    }
    return true
  }
  return { coolant, update }
}
