import reader from 'occt-import-js/dist/occt-import-js.js?raw'
import wasm from 'occt-import-js/dist/occt-import-js.wasm?url'
import { project, type StepMesh } from '../cnc/project'
export async function importPart(file: File) {
  return project(await readMeshes(file), file.name)
}
export async function readMeshes(file: File) {
  if (file.size > 25 * 1024 * 1024) throw Error('STEP limit is 25 MiB.')
  const bytes = await file.arrayBuffer()
  if (!new TextDecoder().decode(bytes.slice(0, 256)).includes('ISO-10303-21'))
    throw Error('Select a STEP Part 21 file.')
  const url = URL.createObjectURL(
    new Blob(
      [
        reader,
        `
 self.onmessage=async({data})=>{
 try{
 const oc=await occtimportjs({wasmBinary:await (await fetch(data.url)).arrayBuffer()})
 const result=oc.ReadStepFile(new Uint8Array(data.bytes),{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:.05,angularDeflection:.3})
 if(!result.success)throw Error()
 self.postMessage(result.meshes.map(({attributes,index})=>({attributes:{position:attributes.position},index})))
 }catch{self.postMessage(null)}
 }`,
      ],
      { type: 'text/javascript' },
    ),
  )
  const worker = new Worker(url)
  let timer = 0
  try {
    const meshes = await new Promise<StepMesh[]>((resolve, reject) => {
      const failed = () => reject(Error('Unable to read STEP. Export one Z-up solid and try again.'))
      timer = window.setTimeout(failed, 45000)
      worker.onerror = failed
      worker.onmessage = (e) => (e.data?.length ? resolve(e.data) : failed())
      worker.postMessage({ bytes, url: new URL(wasm, location.href).href }, [bytes])
    })
    return meshes
  } finally {
    clearTimeout(timer)
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}
