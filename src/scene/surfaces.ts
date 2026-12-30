import * as T from 'three'
import type { Controller } from '../cnc/controller'
import type { Impact } from './flow'
import type { Stock } from '../cnc/stock'
import { clamp } from '../cnc/machine'

// One repeatable, mip-mapped finish texture for the machine. Red is a
// directional grind, green stipple, blue a second independent micro-slope.
function grainTexture() {
  const size = 512
  const data = new Uint8Array(size * size * 4)
  let state = 774
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let row = 0; row < size; row++) {
    const band = rand()
    const phase = rand() * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const i = (row * size + x) * 4
      data[i] = 255 * (0.44 * band + 0.31 * rand() + 0.125 * (1 + Math.sin((2 * Math.PI * x) / 128 + phase)))
      data[i + 1] = 255 * rand()
      data[i + 2] = 255 * rand()
      data[i + 3] = 255
    }
  }
  const map = new T.DataTexture(data, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}
const texture = grainTexture()

// The red channel is retained liquid. Green records short-lived disturbance
// at the individual contacts. Both are in workpiece coordinates and never
// change the stock height field or the volume reported to the controller.
export function coolantFilm(stock: Stock) {
  const {
    blank: { width, depth },
    halfX,
    halfY,
  } = stock
  const cols = Math.ceil(width),
    rows = Math.ceil(depth)
  const data = new Uint8Array(cols * rows * 2)
  const samples = new Uint32Array(cols * rows)
  const spread = new Uint8Array(cols * rows)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      samples[y * cols + x] =
        Math.round(((y + 0.5) * (stock.rows - 1)) / rows) * stock.cols +
        Math.round(((x + 0.5) * (stock.cols - 1)) / cols)
    }
  }
  const map = new T.DataTexture(data, cols, rows, T.RGFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  let last = 0,
    wet = false,
    clean = -1,
    marked = false
  const previous: { x: number; y: number; active: boolean }[] = []
  function mark() {
    if (!marked) map.needsUpdate = true
    marked = true
  }

  // Diffuse the film along each face. A lower neighbour can receive
  // runoff but cannot feed liquid back over the lip of the pocket.
  function neighbour(i: number, level: number, here: number) {
    const drop = stock.heights[samples[i]] - level
    // Each edge contributes the same flux to one cell as it takes from
    // the other. No uphill backflow from a pocket full of coolant.
    return drop < -0.1 ? 0 : drop > 0.1 ? here + spread[i] : spread[i]
  }
  function patch(x: number, y: number, radius: number, liquid: number, energy: number) {
    const cx = ((x + halfX) * cols) / width
    const cy = ((y + halfY) * rows) / depth
    const rx = (radius * cols) / width,
      ry = (radius * rows) / depth
    const endX = Math.min(cols - 1, Math.floor(cx + rx)),
      endY = Math.min(rows - 1, Math.floor(cy + ry))
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= endY; j++) {
      const line = 1 - ((j + 0.5 - cy) / ry) ** 2
      for (let i = Math.max(0, Math.floor(cx - rx)); i <= endX; i++) {
        const reach = line - ((i + 0.5 - cx) / rx) ** 2
        if (reach <= 0) continue
        const pixel = j * cols + i
        if (stock.heights[samples[pixel]] <= -stock.height + 0.0001) continue
        const at = 2 * pixel
        data[at] = Math.min(255, data[at] + Math.round(liquid * reach * reach))
        data[at + 1] = Math.max(data[at + 1], Math.round(energy * reach ** 3))
        if (data[at] || data[at + 1]) wet = true
      }
    }
  }

  return {
    map,
    // Only the winning stock collision calls this. A splash on the vise
    // or the table below a through cut cannot wet the blank above it.
    deposit(x: number, y: number, speed: number, radius: number) {
      const force = clamp(speed / 3200, 0, 1)
      patch(x, y, 1.25 + radius * (1.7 + 3.4 * force), 46 + 82 * force, 25 + 200 * force)
      mark()
    },
    update(s: Controller, hits?: Impact[], now = performance.now()) {
      marked = false
      if (clean !== s.cleanup) {
        clean = s.cleanup
        data.fill(0)
        previous.length = 0
        wet = false
        mark()
      }
      const contacts = hits ?? (s.modal.coolant ? [{ x: 0, y: 0, z: 0, onStock: true }] : [])
      const delta = clamp((now - last) / 1000, 0.001, 1)
      if (!contacts.length) previous.length = 0
      if (!wet && !contacts.length) return false
      if (delta < 0.032 && wet && previous.length === contacts.length) return true
      last = now
      if (wet) {
        wet = false
        const drain = Math.max(1, Math.round(25 * delta))
        const trapped = Math.max(1, Math.round(10 * delta))
        const settle = Math.max(1, Math.round(660 * delta))
        const amount = Math.min(0.23, 3.7 * delta)
        for (let i = 0; i < spread.length; i++) spread[i] = data[2 * i]
        for (let i = 0; i < data.length; i += 2) {
          const j = i / 2
          const h = stock.heights[samples[j]]
          if (h <= -stock.height + 0.0001) data[i] = data[i + 1] = 0
          else {
            const x = j % cols
            const total =
              (x ? neighbour(j - 1, h, spread[j]) : 0) +
              (x + 1 < cols ? neighbour(j + 1, h, spread[j]) : 0) +
              (j >= cols ? neighbour(j - cols, h, spread[j]) : 0) +
              (j + cols < spread.length ? neighbour(j + cols, h, spread[j]) : 0)
            const pooled = Math.round(spread[j] + amount * (total - 4 * spread[j]))
            data[i] = Math.min(255, Math.max(0, pooled - (h < -0.1 ? trapped : drain)))
            data[i + 1] = Math.max(0, data[i + 1] - settle)
          }
          if (data[i] || data[i + 1]) wet = true
        }
        mark()
      }
      // Trace each core separately through table motion. When the tool is
      // above the part only the simulated free droplets leave marks.
      const p = s.physical
      for (let k = 0; k < contacts.length; k++) {
        const h = contacts[k]
        const prev = (previous[k] ??= { x: 0, y: 0, active: false })
        if (!h.onStock || (s.cutter && h.y < -s.cutter.length - 0.15)) {
          prev.active = false
          continue
        }
        const x = p.x + h.x,
          y = p.y - h.z
        const dx = prev.active ? x - prev.x : 0,
          dy = prev.active ? y - prev.y : 0
        const steps = Math.min(32, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4)))
        for (let j = 0; j < steps; j++) {
          patch(
            x - (dx * j) / steps,
            y - (dy * j) / steps,
            12,
            Math.min(255, (delta * 1160) / steps),
            Math.min(85, (delta * 590) / steps),
          )
        }
        prev.x = x
        prev.y = y
        prev.active = true
        mark()
      }
      return wet
    },
  }
}

export const paintWear = { value: 0 }
type Finish = 'rubber' | 'enamel' | 'cast' | 'brushed' | 'blank' | 'cut' | 'layered' | 'side'
export function surface<TMat extends T.MeshStandardMaterial>(
  mat: TMat,
  style: Finish,
  stock?: Stock,
  film?: T.DataTexture,
) {
  const work = !!stock
  const cut = style === 'cut'
  const brush = !['cast', 'rubber', 'enamel'].includes(style)
  mat.customProgramCacheKey = () => 'finish-' + style
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.millWear = paintWear
    shader.uniforms.millGrain = { value: texture }
    if (stock && film) {
      shader.uniforms.millFilm = { value: film }
      shader.uniforms.partSize = { value: new T.Vector2(stock.blank.width, stock.blank.depth) }
    }
    shader.vertexShader =
      'varying vec3 millPos; ' +
      (cut ? 'attribute float groove; varying float striation;' : '') +
      '\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nmillPos=' +
          (style === 'blank' ? 'vec3(position.x,0.,-position.y)' : 'position') +
          ';' +
          (cut ? 'striation=groove;' : ''),
      )
    shader.fragmentShader =
      'uniform float millWear; uniform sampler2D millGrain; varying vec3 millPos; ' +
      (work ? 'uniform sampler2D millFilm; uniform vec2 partSize;' : '') +
      (cut ? 'varying float striation;' : '') +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
    #include <roughnessmap_fragment>
    vec3 coord = millPos;
    vec3 face = abs(cross(dFdx(coord),dFdy(coord)));
    vec2 finishUv=face.y>max(face.x,face.z)?coord.xz:(face.x>face.z?coord.zy:coord.xy);
    vec3 grain=texture2D(millGrain,finishUv/vec2(96.,84.)).rgb-.5;
    float g=${brush ? 'grain.r' : 'grain.g'};
    ${
      style === 'brushed'
        ? `
    float lay=texture2D(millGrain,finishUv/vec2(163.,38.)).r-.5;
    float fine=texture2D(millGrain,finishUv/vec2(120.,12.)).r-.5;
    g=.32*g+.8*lay+.53*fine;
    `
        : style === 'rubber'
          ? 'g*=.32;'
          : style === 'enamel'
            ? 'g=g*.46+.34*(texture2D(millGrain,finishUv/vec2(23.,23.)).g-.5);'
            : ''
    }
    float dampness=0.;
    float track=0.;
    ${
      work
        ? `
    vec2 partUv=.5+vec2(coord.x,-coord.z)/partSize;
    vec2 film=texture2D(millFilm,partUv).rg;
    dampness=film.r;
    // Disturbance is confined to the receiving face. Side walls get
    // tapering rivulets only where the wet footprint reaches an edge.
    float horizontal=step(max(face.x,face.z),face.y);
    float rivulet=texture2D(millGrain,vec2((coord.x+coord.z)/510.,coord.y/7100.)).g;
    dampness*=mix(smoothstep(.18,.92,rivulet+coord.y*.016),1.,horizontal);
    film.g*=horizontal;
    float bubbles=smoothstep(.02,.85,film.g) * (.39+.34*grain.g);
    float wave=dampness*.22+film.g*(.65+.23*grain.b);
    float meniscus=length(vec2(dFdx(dampness),dFdy(dampness)));
    diffuseColor.rgb*=1.+.22*min(1.,meniscus);
    vec2 slope=vec2(dFdx(wave),dFdy(wave))/
      max(vec2(.18),vec2(length(dFdx(coord)),length(dFdy(coord))));
    float mottle=texture2D(millGrain,finishUv/vec2(360.,340.)).g-.5;
    dampness=smoothstep(.01,.93,dampness*(1.16+mottle*.5)+.20*mottle*step(.001,dampness));
    ${
      cut
        ? `
    float footprint=max(length(dFdx(coord)),length(dFdy(coord)));
    track=striation*(1.-smoothstep(.25,1.6,footprint));
    float toolArc=smoothstep(.08,.44,track);
    diffuseColor.rgb*=1.+(toolArc*.15-track*.08)*(1.-dampness*.75);
    `
        : ''
    }
    diffuseColor.rgb*=vec3(1.+.23*g+.045*mottle)*mix(vec3(1.),vec3(.70,.81,.87),dampness);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.83,.87),bubbles);
    vec2 drop=partUv*partSize*.28;
    vec3 seed=texture2D(millGrain,(floor(drop)+.5)/512.).rgb;
    float bead=length(fract(drop)-.5+.5*(seed.gb-.5));
    float gloss = dampness * smoothstep(.64,.8,seed.r)*(1.-smoothstep(.07,.21,bead));
    diffuseColor.rgb*=1.+gloss*(1.-2.*smoothstep(.03,.18,bead));
    grain.gb+=gloss*(fract(drop)-.5)*26.;
    float seam = min(partSize.x*.5-abs(coord.x),partSize.y*.5-abs(coord.z));
    if(coord.y>-.1)diffuseColor.rgb*=1.+.22*(1.-smoothstep(.0,.38,seam));
    roughnessFactor=clamp(roughnessFactor+g*.27+track*.165-dampness*.30+bubbles*.19,.11,.84);
    `
        : `
    diffuseColor.rgb*=1.+g*${brush ? '.21' : '.14'};
    roughnessFactor=clamp(roughnessFactor+g*.26,.08,.9);
    diffuseColor.rgb*=1.+g*grain.b*.18;
    ${
      style === 'cast' || style === 'enamel'
        ? `
      float abrasion=millWear*smoothstep(.28,.47,grain.g+.10*grain.b);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.23,.21),abrasion*.84);
      roughnessFactor=mix(roughnessFactor,.48,abrasion);
      `
        : ''
    }
    ${
      style === 'cast'
        ? `
    float patina=texture2D(millGrain,finishUv/vec2(1500.,1470.)).g-.5;
    float grime=millWear*clamp(.3+patina*1.6+grain.b*.38,0.,1.);
    diffuseColor.rgb*=1.+.12*patina;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.113,.089),grime*.25);
    roughnessFactor+=grime*.14;
    roughnessFactor=clamp(roughnessFactor+.09*patina,.24,.88);
    `
        : ''
    }
    `
    }
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    ${
      work
        ? `metalnessFactor*=1.-.65*bubbles;
    normal=normalize(normal+vec3(-.54*slope,.0));
    vec2 toolSlope=vec2(dFdx(track),dFdy(track))/max(vec2(.3),vec2(length(dFdx(coord)),length(dFdy(coord))));
    normal=normalize(normal+.102*(1.-.7*dampness)*vec3(toolSlope,0.));
`
        : ''
    }
    normal=normalize(normal+vec3(grain.b*${brush ? '.022' : '.054'},g*${brush ? '.105' : '.053'},grain.g*.018));
    `,
        )
  }
  return mat
}
