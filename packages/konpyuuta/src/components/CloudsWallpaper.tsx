import { ShaderWallpaper } from './ShaderWallpaper'

// Two drifting layers of fluffy clouds over a soft sky. Each cloud is lit by comparing its density with
// the density a little toward the sun, so the puffs get bright tops and gentle blue-grey undersides.
const FRAGMENT = `
precision highp float;
uniform vec2 resolution;
uniform float time;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
float fbm(vec2 p){float v=0.,a=.5; for(int i=0;i<6;i++){v+=a*noise(p);p=p*2.02+vec2(3.1,1.7);a*=.5;} return v;}
float density(vec2 p,float t){return fbm(p+vec2(t,0.)+fbm(p*.6+vec2(0.,t*.5))*.7);}
vec4 layer(vec2 uv,float scale,float speed,float cover,float t){
  vec2 p=uv*scale;
  float d=density(p,t*speed);
  float d2=density(p+vec2(-.05,.07),t*speed);
  float body=smoothstep(cover,cover+.14,d);
  float light=clamp(.55+(d-d2)*6.5,0.,1.);
  vec3 col=mix(vec3(.52,.62,.82),vec3(1.,.99,.96),light);
  return vec4(col,body);
}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution.y;
  float h=gl_FragCoord.y/resolution.y;
  float t=time*.05;
  vec3 sky=mix(vec3(.80,.90,.99),vec3(.40,.65,.94),smoothstep(0.,1.1,h));
  vec2 sun=vec2(.28*resolution.x/resolution.y,.9);
  sky+=vec3(.20,.16,.06)*exp(-length(uv-sun)*1.7);
  vec4 far=layer(uv*vec2(1.,1.5)+vec2(7.,2.),3.2,.6,.56,t);
  vec3 col=mix(sky,far.rgb*vec3(.97,.98,1.),far.a*.7);
  vec4 near=layer(uv*vec2(.8,1.25),1.9,1.,.54,t);
  col=mix(col,near.rgb,near.a*.96);
  col=mix(col,vec3(1.),smoothstep(.0,.12,.12-h)*.25);
  gl_FragColor=vec4(col,1.);
}`

export function CloudsWallpaper() {
  return <ShaderWallpaper fragment={FRAGMENT} startTime={12} />
}
