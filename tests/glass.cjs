// Exercise the same optical model as the page, without starting a map.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let pixels;
const context = {
  createImageData: (w,h) => ({data:new Uint8ClampedArray(w*h*4)}),
  putImageData: image => { pixels = image.data; }
};
const document = {
  addEventListener() {},
  createElement: () => ({getContext: () => context, toDataURL: () => pixels})
};
const sandbox = {document};
vm.runInNewContext(fs.readFileSync(require.resolve("../app.js"),"utf8"), sandbox);
const profile = sandbox.glassProfile(9,10);
assert.equal(profile.shift.length,127);
assert.ok(Math.abs(profile.shift[0] - 10 * Math.sqrt(1.5**2 - 1)) < .0001);
assert.equal(profile.shift.at(-1),0);
assert.equal(profile.maximum,Math.max(...profile.shift));
assert.ok(profile.shift.every(Number.isFinite));

for (const [w,h,r] of [[46,46,23],[70,44,22],[410,58,29],[370,460,32]]) {
  const maps = sandbox.glassMaps(w,h,r,{bevel:9,thickness:10,strength:.7,shine:.2});
  assert.equal(maps.scale,profile.maximum*.7);
  const pixel = (x,y) => 4*(y*w+x);
  const left = pixel(0,h/2), right = pixel(w-1,h/2);
  const top = pixel(w/2,0), bottom = pixel(w/2,h-1);
  const center = pixel(w/2,h/2);
  assert.equal(maps.bend[center],128);
  assert.equal(maps.bend[center+1],128);
  assert.equal(maps.light[center+3],0);
  assert.ok(maps.bend[left]>128 && maps.bend[right]<128);
  assert.ok(maps.bend[top+1]>128 && maps.bend[bottom+1]<128);
  assert.equal(maps.bend[left]+maps.bend[right],256);
  assert.ok(maps.light[top+3]>maps.light[bottom+3] && maps.light[bottom+3]>0);
  assert.equal(maps.light[3],0);
}
// The pin is drawn before its 45-degree CSS rotation. The bottom-right
// tip must refract even where a circular button would have no surface.
for (const size of [26,36]) {
  const pin = sandbox.glassMaps(size,size,size/2,{tip:3,bevel:6,thickness:5,strength:.85,shine:.52});
  const at = (x,y) => (y*size+x)*4;
  const tip = at(size-2,size-2);
  assert.ok(pin.bend[tip]<128 && pin.bend[tip+1]<128);
  assert.equal(pin.bend[at(1,1)],128);
  assert.equal(pin.bend[at(size/2,size/2)+1],128);
  const side = at(size-5,size/2+2);
  assert.ok(pin.bend[side]<128);
  assert.equal(pin.bend[side+1],128);
  assert.ok(pin.light[at(size/2,0)+3]>pin.light[at(size/2,size-1)+3]);
}
console.log("Glass profile, circle, pills, pins, tall panel, displacement and light OK");
