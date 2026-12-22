import * as T from 'three'

// Draw a short exposure along a droplet's measured velocity. The projected
// length goes to zero when the droplet moves straight toward the camera.
// Wall runoff uses the same batch, with a longer trail along the surface.
const vertexShader = `
  attribute vec3 centre;
  attribute vec3 travel;
  attribute vec2 brush;
  varying vec4 bead;
  void main() {
    vec4 eye = modelViewMatrix * vec4(centre,1.);
    vec3 direction = mat3(modelViewMatrix)*travel;
    vec2 path = direction.xy;
    if (projectionMatrix[2][3] < 0.) path -= direction.z*eye.xy/min(-.1,eye.z);
    float distance = length(path);
    vec2 along = distance < .001 ? vec2(0.,1.) : path/distance;
    vec2 across = vec2(along.y,-along.x);
    float r = brush.x;
    float y = mix(-distance-r,r,position.y*.5+.5);
    eye.xy += along*y + across*position.x*r;
    bead = vec4(position.x,y/r,distance/r,brush.y);
    gl_Position = projectionMatrix*eye;
  }
`
const fragmentShader = `
  uniform float lightLevel;
  varying vec4 bead;
  void main() {
    if(bead.w<0.) {
      float d=dot(bead.xy,bead.xy);
      gl_FragColor=vec4(vec3(.69,.83,.87)*lightLevel,-bead.w*pow(max(0.,1.-d),3.));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    float t = clamp(1.+bead.y/max(.01,bead.z),0.,1.);
    float longAxis = bead.y - clamp(bead.y,-bead.z,0.);
    float taper = mix(1.,.52+.48*t,smoothstep(.2,2.,bead.z));
    float x = bead.x/taper;
    float d = length(vec2(x,longAxis));
    float aa = clamp(fwidth(d),.12,.65);
    float coverage = 1.-smoothstep(1.-aa,1.+aa,d);
    float glint = 1.-smoothstep(.0,.59,abs(x+.32)+abs(longAxis-.18)*.35);
    vec3 tint = mix(vec3(.14,.37,.49),vec3(.62,.82,.88),1.-smoothstep(.35,1.,d));
    tint += vec3(.96,.99,1.)*glint*(.44+.65*t);
    float head = mix(1.,.27+.73*t,smoothstep(.25,2.5,bead.z));
    gl_FragColor = vec4(tint*lightLevel,coverage*bead.w*head*.77);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function coolantDrops(root: T.Group, capacity: number) {
  const data = new Float32Array(capacity * 8)
  const buf = new T.InstancedInterleavedBuffer(data, 8).setUsage(T.DynamicDrawUsage)
  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 2, 1, 3])
  geo.setAttribute('centre', new T.InterleavedBufferAttribute(buf, 3, 0))
  geo.setAttribute('travel', new T.InterleavedBufferAttribute(buf, 3, 3))
  geo.setAttribute('brush', new T.InterleavedBufferAttribute(buf, 2, 6))
  geo.instanceCount = 0
  const mat = new T.ShaderMaterial({
    uniforms: { lightLevel: { value: 1 } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.name = 'Coolant splash and runoff'
  mesh.visible = mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.userData.noCollide = true
  mesh.raycast = () => {}
  root.add(mesh)
  let n = 0
  return {
    add(x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number, alpha: number) {
      if (n >= capacity) return
      let k = 8 * n++
      data[k++] = x
      data[k++] = y
      data[k++] = z
      data[k++] = dx
      data[k++] = dy
      data[k++] = dz
      data[k++] = r
      data[k] = alpha
    },
    flush(visible: boolean, light: boolean) {
      geo.instanceCount = n
      mesh.visible = visible && n > 0
      if (mesh.visible) {
        mat.uniforms.lightLevel.value = light ? 1.23 : 0.56
        buf.clearUpdateRanges()
        buf.addUpdateRange(0, n * 8)
        buf.needsUpdate = true
      }
      n = 0
    },
  }
}
