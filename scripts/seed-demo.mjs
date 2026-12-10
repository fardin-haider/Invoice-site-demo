import { resetAndSeedDemo } from './demo-data.mjs'

try {
  await resetAndSeedDemo()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Demo seeding failed.')
  process.exitCode = 1
}
