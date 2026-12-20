import { ShaderWallpaper } from './ShaderWallpaper'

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

export function VortexWallpaper() {
  return <ShaderWallpaper fragment={FRAGMENT} />
}
