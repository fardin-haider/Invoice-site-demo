import { z } from 'zod'
// Zod's optional JIT probes new Function, which strict CSP blocks even when
// caught. The interpreted validator preserves behavior without JS evaluation.
z.config({ jitless: true })
export { z }
