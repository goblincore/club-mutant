import { useEffect, useRef } from 'react'

const VERTEX = `attribute vec2 position; void main(){gl_Position=vec4(position,0.,1.);}`

/**
 * Full-screen procedural wallpaper. The fragment shader gets `resolution` and `time` uniforms.
 * The CSS background behind it is the fallback; reduced motion draws one still frame at `startTime`.
 */
export function ShaderWallpaper({ fragment, startTime = 40 }: { fragment: string; startTime?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    const gl = surface.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
    if (!gl) return
    const shaders: WebGLShader[] = []
    const program = gl.createProgram(), buffer = gl.createBuffer()
    const release = () => { gl.deleteBuffer(buffer); gl.deleteProgram(program); shaders.forEach((shader) => gl.deleteShader(shader)) }
    if (!program || !buffer) { release(); return }
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)
      if (!shader) { release(); return }
      shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { release(); return }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { release(); return }
    gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    const resolution = gl.getUniformLocation(program, 'resolution'), time = gl.getUniformLocation(program, 'time')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, last = 0, elapsed = startTime, visible = true, lost = false
    const draw = (now: number) => {
      frame = 0
      if (lost || document.hidden || !visible) { last = 0; return }
      if (!last || now - last >= 1000 / 24) {
        if (last && !motion.matches) elapsed += Math.min(now - last, 100) / 1000
        last = now
        gl.uniform2f(resolution, surface.width, surface.height)
        gl.uniform1f(time, elapsed)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); surface.style.opacity = '1'
      }
      if (!motion.matches) frame = requestAnimationFrame(draw)
    }
    const resume = () => { cancelAnimationFrame(frame); last = 0; frame = requestAnimationFrame(draw) }
    const resize = () => {
      const rect = surface.getBoundingClientRect()
      const scale = Math.min(window.devicePixelRatio || 1, 1, 960 / Math.max(rect.width, 1))
      surface.width = Math.max(1, Math.round(rect.width * scale)); surface.height = Math.max(1, Math.round(rect.height * scale))
      gl.viewport(0, 0, surface.width, surface.height); // Resizing clears the canvas: repaint right now so no black frame shows.
      cancelAnimationFrame(frame); last = 0; draw(performance.now())
    }
    const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(surface)
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume() }); intersection.observe(surface)
    const contextLost = () => { lost = true; cancelAnimationFrame(frame); surface.style.opacity = '0' }
    surface.addEventListener('webglcontextlost', contextLost)
    document.addEventListener('visibilitychange', resume); motion.addEventListener('change', resume)
    resize()
    return () => {
      cancelAnimationFrame(frame); resizeObserver.disconnect(); intersection.disconnect()
      surface.removeEventListener('webglcontextlost', contextLost)
      document.removeEventListener('visibilitychange', resume); motion.removeEventListener('change', resume); release()
    }
  }, [fragment, startTime])
  return <div className="lx-wallpaper" aria-hidden="true"><canvas ref={canvas} /></div>
}
