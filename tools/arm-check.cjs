// Run with Vite serving the game: node tools/arm-check.cjs http://127.0.0.1:5200
// Read back the actual WebGL vertex positions, including the shader's packed weights.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/credits.html', process.argv[2]).href);
    const result = await page.evaluate(async () => {
      const { buildBody, RIM, STEER_AXIS, STEER_PIVOT } = await import('/src/render/car/body.ts');
      const { STEERING_GLSL } = await import('/src/render/car/arms.ts');
      const { Part } = await import('/src/render/car/mesh.ts');
      const gl = document.createElement('canvas').getContext('webgl2');
      const program = gl.createProgram();
      function attach(type, src) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, '#version 300 es\nprecision highp float;\n' + src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
      }
      attach(gl.VERTEX_SHADER, `
        layout(location = 0) in vec4 vertex;
        out vec3 posed;
        vec3 rotAx(vec3 v, vec3 k, float a) {
          return v*cos(a) + cross(k,v)*sin(a) + k*dot(k,v)*(1.0-cos(a));
        }
        ${STEERING_GLSL}
        void main() {
          vec3 n = vec3(0.,1.,0.);
          posed = vertex.xyz;
          steerDriver(posed, n, float(gl_InstanceID - 21)*0.1, vertex.w);
          gl_Position = vec4(posed,1.);
        }`);
      attach(gl.FRAGMENT_SHADER, 'out vec4 color; void main(){color=vec4(1.); }');
      gl.transformFeedbackVaryings(program,['posed'],gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.enable(gl.RASTERIZER_DISCARD);
      return [0,1].map(lod => {
        const mesh = buildBody(lod), vertices = [];
        for (let i=0; i<mesh.part.length/4; i++) {
          if (mesh.part[i*4] !== Part.Steer) continue;
          vertices.push(...mesh.position.subarray(i*3,i*3+3), mesh.part[i*4+1]/255);
        }
        const count = vertices.length/4, out = new Float32Array(43*count*3);
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,gl.createBuffer());
        gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,out.byteLength,gl.STREAM_READ);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArraysInstanced(gl.POINTS,0,count,43);
        gl.endTransformFeedback();
        gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,out);
        if (gl.getError()) throw Error('Could not read back the driver');
        let tub = Infinity, wheel = Infinity, elbow = 0, shoulder = 0;
        for (let i=0; i<out.length; i+=3) {
          const j = i/3%count*4, w = Math.round(vertices[j+3]*255);
          const x = out[i], y = out[i+1], z = out[i+2];
          tub = Math.min(tub, .90*RIM(z)-Math.abs(x), y-.30-.12*Math.abs(x)/(.9*RIM(z)));
          if (w === 255) continue; // The palm and fingers touch the rim by design.
          const depth = (y-STEER_PIVOT[1])*STEER_AXIS[1]+(z-STEER_PIVOT[2])*STEER_AXIS[2];
          wheel = Math.min(wheel, depth-.019);
          const moved = Math.hypot(x-vertices[j],y-vertices[j+1],z-vertices[j+2]);
          if (w === 120) elbow = Math.max(elbow,moved);
          if (!w) shoulder = Math.max(shoulder,moved);
        }
        return {lod,count,tub,wheel,elbow,shoulder};
      });
    });
    console.table(result);
    for (const row of result) {
      assert(row.tub > 0 && row.wheel > 0);
      assert(row.elbow > .03 && row.shoulder < .02);
    }
  } finally { await browser.close(); }
})();
