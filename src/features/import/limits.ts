export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_ROWS = 2000
export const MAX_COLUMNS = 100
export const MAX_EXPANDED_BYTES = 20 * 1024 * 1024
export function checkFile(name: string, size: number) {
  if (!/\.(csv|xlsx)$/i.test(name)) throw new Error('Choose a CSV or XLSX file.')
  if (!size || size > MAX_FILE_BYTES) throw new Error('File must be nonempty and no larger than 5 MiB.')
}
