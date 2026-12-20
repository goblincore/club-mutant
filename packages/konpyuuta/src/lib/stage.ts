// The desktop is laid out on a "stage" no bigger than about 800x600 CSS pixels and scaled up to fill larger
// screens, like the main game renders at a capped resolution. Phones and small windows are left alone.
const BASE_WIDTH = 800
const BASE_HEIGHT = 600

export interface Stage { scale: number; width: number; height: number }

export function measureStage(viewportWidth: number, viewportHeight: number): Stage {
  const scale = Math.max(1, Math.min(viewportWidth / BASE_WIDTH, viewportHeight / BASE_HEIGHT))
  return { scale, width: viewportWidth / scale, height: viewportHeight / scale }
}

// Outside a browser (tests) there is no screen to scale for.
let stage: Stage = typeof window === 'undefined' ? { scale: 1, width: 1280, height: 800 } : measureStage(window.innerWidth, window.innerHeight)

/** Current stage size, in the same units windows are positioned in. */
export const getStage = () => stage

export function updateStage(): Stage {
  if (typeof window !== 'undefined') stage = measureStage(window.innerWidth, window.innerHeight)
  return stage
}
