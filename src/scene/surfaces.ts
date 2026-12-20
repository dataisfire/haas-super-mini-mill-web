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

// The part remains in local millimetres, regardless of table travel. A
// separate film grid covers uncut faces, height fields and remounted solids.
// The controller owns material removal. No render effect changes the stock.
export function coolantFilm(stock: Stock) {
  const {
    blank: { width, depth },
    halfX,
    halfY,
  } = stock
  const cols = Math.ceil(width),
    rows = Math.ceil(depth)
  const data = new Uint8Array(cols * rows)
  const depthAt = new Float32Array(data.length)
  const map = new T.DataTexture(data, cols, rows, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  let last = 0,
    prevX = 0,
    prevY = 0,
    flow = false,
    wet = false,
    clean = -1
  return {
    map,
    update(s: Controller, hits?: Impact[]) {
      const contacts = hits?.filter((h) => h.onStock)
      const spraying = contacts ? contacts.length > 0 : s.modal.coolant
      const now = performance.now()
      if (clean !== s.cleanup) {
        clean = s.cleanup
        data.fill(0)
        map.needsUpdate = true
        flow = wet = false
      }
      if (!wet && !spraying) return false
      const delta = clamp((now - last) / 1000, 0.001, 0.85)
      if (delta < 0.032 && wet && flow === spraying) return true
      last = now
      if (wet) {
        wet = false
        for (let i = 0; i < data.length; i++) {
          if (!data[i]) continue
          data[i] = Math.max(0, data[i] - Math.max(1, Math.round(delta * (depthAt[i] < -0.1 ? 10 : 26))))
          if (data[i]) wet = true
        }
      }
      if (spraying) {
        const p = s.physical
        if (contacts?.length) {
          for (const hit of contacts) {
            p.x += hit.x / contacts.length
            p.y -= hit.z / contacts.length
          }
        }
        const dx = flow ? p.x - prevX : 0,
          dy = flow ? p.y - prevY : 0
        const steps = Math.min(40, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8)))
        for (let k = 0; k < steps; k++) {
          const cx = p.x + halfX - (dx * k) / steps,
            cy = p.y + halfY - (dy * k) / steps
          for (let j = Math.max(0, Math.floor(cy - 23)); j <= Math.min(rows - 1, cy + 23); j++)
            for (let i = Math.max(0, Math.floor(cx - 30)); i <= Math.min(cols - 1, cx + 30); i++) {
              const reach = 1 - ((i + 0.5 - cx) / 30) ** 2 - ((j + 0.5 - cy) / 23) ** 2
              if (reach <= 0) continue
              const a = j * cols + i
              const height =
                stock.heights[
                  Math.round(((j + 0.5) * (stock.rows - 1)) / rows) * stock.cols +
                    Math.round(((i + 0.5) * (stock.cols - 1)) / cols)
                ]
              if (height <= -stock.height + 0.0001) continue
              depthAt[a] = height
              data[a] = Math.min(255, data[a] + Math.round(255 * reach * reach * Math.min(1, 5 * delta)))
              wet = true
            }
        }
        prevX = p.x
        prevY = p.y
      }
      flow = spraying
      map.needsUpdate = true
      return wet
    },
  }
}

type Finish = 'cast' | 'brushed' | 'blank' | 'cut' | 'layered' | 'side'
export function surface<TMat extends T.MeshStandardMaterial>(
  mat: TMat,
  style: Finish,
  stock?: Stock,
  film?: T.DataTexture,
) {
  const work = !!stock
  const cut = style === 'cut'
  const brush = style !== 'cast'
  mat.customProgramCacheKey = () => 'finish-' + style
  mat.onBeforeCompile = (shader) => {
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
      'uniform sampler2D millGrain; varying vec3 millPos; ' +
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
    vec2 finishUv=face.y>max(face.x,face.z) ? coord.xz : vec2(coord.x+coord.z,coord.y);
    vec3 grain=texture2D(millGrain,finishUv/vec2(96.,84.)).rgb-.5;
    float g=${brush ? 'grain.r' : 'grain.g'};
    float dampness=0.;
    float track=0.;
    ${
      work
        ? `
    vec2 partUv=.5+vec2(coord.x,-coord.z)/partSize;
    dampness=texture2D(millFilm,partUv).r;
    float mottle=texture2D(millGrain,finishUv/vec2(360.,340.)).g-.5;
    dampness=smoothstep(.01,.93,dampness*(1.16+mottle*.5)+.20*mottle*step(.001,dampness));
    ${cut ? 'track=striation;' : ''}
    diffuseColor.rgb*=vec3(1.+.23*g+.045*mottle)*mix(vec3(1.),vec3(.73,.88,.96),dampness);
    vec2 drop=partUv*partSize*.28;
    vec3 seed=texture2D(millGrain,(floor(drop)+.5)/512.).rgb;
    float bead=length(fract(drop)-.5+.5*(seed.gb-.5));
    float gloss = dampness * smoothstep(.64,.8,seed.r)*(1.-smoothstep(.07,.21,bead));
    diffuseColor.rgb*=1.+gloss*(1.-2.*smoothstep(.03,.18,bead));
    grain.gb+=gloss*(fract(drop)-.5)*26.;
    float seam = min(partSize.x*.5-abs(coord.x),partSize.y*.5-abs(coord.z));
    if(coord.y>-.1)diffuseColor.rgb*=1.+.22*(1.-smoothstep(.0,.38,seam));
    roughnessFactor=clamp(roughnessFactor+g*.27+track*.092-dampness*.25,.075,.84);
    `
        : `
    diffuseColor.rgb*=1.+g*${brush ? '.21' : '.14'};
    roughnessFactor=clamp(roughnessFactor+g*.24,.08,.9);
    `
    }
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    normal=normalize(normal+vec3(grain.b*${brush ? '.022' : '.054'},g*${brush ? '.105' : '.053'},grain.g*.018));
    `,
        )
  }
  return mat
}
