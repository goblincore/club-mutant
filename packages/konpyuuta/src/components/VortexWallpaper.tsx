import { useEffect, useRef } from 'react'

const VERTEX = `attribute vec2 position; void main(){gl_Position=vec4(position,0.,1.);}`
// A slowly turning green galaxy: spiral dust arms from noise, a bright core, and twinkling stars.
const FRAGMENT = `
precision highp float;
uniform vec2 resolution;
uniform float time;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
float fbm(vec2 p){float v=0.,a=.5; for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;} return v;}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*resolution)/min(resolution.x,resolution.y)*1.15;
  float r=length(p), a=atan(p.y,p.x), t=time*.06;
  float twist=a+2.6/(r+.25)-t*3.;
  float n=fbm(vec2(cos(twist),sin(twist))*r*3.2+vec2(t,-t*.5));
  float arms=.5+.5*sin(a*2.+5.5*log(r+.04)-t*6.);
  float core=exp(-r*3.2);
  float dust=smoothstep(.3,.9,n)*(.25+arms*arms);
  vec3 col=vec3(.01,.04,.02);
  col+=vec3(.05,.45,.10)*dust*exp(-r*1.1);
  col+=vec3(.55,1.,.35)*core*(.6+.6*n);
  col+=vec3(0.,.25,.18)*pow(n,3.)*.5;
  vec2 sp=gl_FragCoord.xy/resolution.y*90.;
  float h=hash(floor(sp));
  float star=step(.965,h)*smoothstep(.2,0.,length(fract(sp)-.5))*(.4+h)*(.6+.4*sin(time*2.+h*40.));
  col+=vec3(.8,1.,.8)*star*(1.-core);
  col*=1.-smoothstep(.6,1.4,r)*.6;
  gl_FragColor=vec4(col,1.);
}`

/** Procedural wallpaper: no image. The CSS background is the fallback, and reduced motion draws one still frame. */
export function VortexWallpaper() {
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
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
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
    let frame = 0, last = 0, elapsed = 40, visible = true, lost = false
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
      gl.viewport(0, 0, surface.width, surface.height); resume()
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
  }, [])
  return <div className="lx-wallpaper" aria-hidden="true"><canvas ref={canvas} /></div>
}
