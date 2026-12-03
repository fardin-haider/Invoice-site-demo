import { parseUpload } from './parse'
self.onmessage = async (event: MessageEvent<{ name: string; buffer: ArrayBuffer }>) => {
  try { self.postMessage({ sheets: await parseUpload(event.data.name, event.data.buffer) }) }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Could not parse file.' }) }
}
