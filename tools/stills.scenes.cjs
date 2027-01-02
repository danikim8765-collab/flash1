/** The scenes for tools/stills.cjs. cars: [metres ahead, metres left of the line, km/h, tyre], the player first. The lettering stands on the left, so everything happens right of the middle */
module.exports = {
  // the car of the menus, in its own room
  car: { garage: 'mirae', shot: { az: .9, el: .09, r: 10.4, fov: 26, ty: .42 } },
  clean: { s: 646, cars: [[0, 0, 235]], shot: { az: .52, el: .05, r: 7.4, fov: 40, x: .4, y: .08 }, roll: .05 },
  launch: { grid: true, run: 9.4, shot: { az: 2.86, el: .12, r: 8, fov: 50, x: .34, y: -.02 }, roll: -.03 },
  traffic: { s: 200, cars: [[0, 2.6, 290], [11, -1.2, 230], [21, 3, 226], [32, -1.6, 225], [44, 1.8, 224], [58, -1, 224], [74, 2, 224], [92, -1, 224]], run: .5, shot: { az: 2.8, el: .2, r: 8.6, fov: 46, x: .34, y: 0 } },
  battery: { s: 420, cars: [[0, 0, 318]], shot: { az: 2.35, el: .05, r: 5.6, fov: 52, x: .36, y: .04 }, hold: 'me.boosting = true', blur: 95, roll: -.05 },
  rival: { s: 300, cars: [[0, 2.2, 280], [-1.6, -2.2, 280]], shot: { az: .3, el: .05, r: 8.6, fov: 36, tx: -1.4, x: .42, y: .02 } },
  rain: { s: 300, cars: [[0, 2.4, 230, 'I'], [13, -1.2, 226, 'I'], [27, 1.8, 226, 'I'], [40, -.5, 226, 'I']], run: 1.4, shot: { az: 2.75, el: .12, r: 8, fov: 46, x: .36, y: 0 }, lens: .3 },
  defend: { s: 760, cars: [[0, 0, 160], [-10, .4, 160], [-19, -.4, 165], [-29, .3, 170], [-40, 0, 180], [-52, 0, 190], [-64, 0, 190]], shot: { az: .24, el: .1, r: 15, fov: 20, tz: -3, x: .32, y: .04 } },
  survive: { s: 900, cars: [[0, 0, 190], [11, 0, 190], [22, 0, 190], [33, 0, 190], [45, 0, 190], [58, 0, 190], [-12, 0, 180]], shot: { az: 2.75, el: .3, r: 13, fov: 46, x: .34, y: 0 } },
  tyres: { s: 700, cars: [[0, 0, 170]], shot: { az: 1.05, el: .05, r: 3, fov: 36, tx: .8, ty: .42, tz: 1.7, x: .4, y: .04 } },
  wound: { s: 300, cars: [[0, 0, 250], [-20, -.8, 250], [-31, .8, 250], [-43, 0, 250]], run: .9, before: 's.injure(me.id, .8)', shot: { az: -.34, el: .1, r: 5.4, fov: 42, tz: 1.2, x: .34, y: .06 }, roll: -.04 },
  pit: { s: 0, cars: [[0, 0, 80]], shot: { az: .42, el: .2, r: 7.6, fov: 42, tz: .6, x: .24, y: .04 }, before: "const L=s.track.length,p=s.track.pit; s.rolling=false; s.setCar(me.id,((p.s0-120)%L+L)%L,0,60,((p.s0-120)%L+L)%L); me.lap=0; s.requestPit(me.id,true,'M'); let k=0; while(me.pit.phase!=='box'&&k++<6000) g.fastForward(1/60);" , run: 1.1 },
  podium: { s: 590, cars: [[0, 0, 240], [11, 2, 230], [22, -1.6, 225], [34, 0, 220]], run: .6, shot: { az: 2.95, el: .13, r: 8, fov: 46, x: .34, y: 0 } },
  shower: { s: 420, cars: [[0, 1.6, 230, 'S'], [-10, -1.8, 235, 'S'], [-22, .6, 230, 'S'], [-34, -1, 230, 'S'], [-47, .4, 230, 'S']], wet: .3, rain: .75, cloud: 1, run: 1.2, shot: { az: .34, el: .09, r: 11, fov: 30, tz: -2, x: .34, y: .04 }, lens: .5 },
  last: { s: 1000, cars: [[0, 1.5, 290], [16, -1.2, 285], [32, 1, 285], [50, -.6, 285], [70, 0, 285]], run: .5, shot: { az: 2.95, el: .1, r: 8.4, fov: 48, x: .34, y: 0 } },
  ace: { s: 200, cars: [[0, 2, 290], [1.4, -2, 290]], shot: { az: .28, el: .05, r: 8, fov: 40, tx: -1.8, x: .3, y: .02 } },
  // the licences: the instructor on the piece of road the lesson is about
  brake: { lesson: 'brake', p: 262, shot: { az: .4, el: .04, r: 5.6, fov: 44, tz: 1.2, x: .34, y: .06 }, roll: .04 },
  line: { lesson: 'line', p: 270, shot: { az: 2.6, el: .5, r: 13, fov: 46, x: .3, y: 0 } },
  exit: { lesson: 'exit', p: 292, shot: { az: -2.5, el: .07, r: 6, fov: 48, x: .34, y: .04 }, roll: .05 },
  pass: { lesson: 'pass', p: 500, shot: { az: -.36, el: .07, r: 9.4, fov: 38, tx: 1.8, tz: .6, x: .36, y: .02 } },
  up: { lesson: 'up', p: 128, shot: { az: -1.95, el: .05, r: 5.4, fov: 46, tz: .3, x: .34, y: .06 }, blur: 90, roll: .04 },
  down: { lesson: 'down', p: 372, shot: { az: 2.86, el: .1, r: 6.4, fov: 48, x: .34, y: .02 }, roll: .04 },
  wet: { lesson: 'wet', p: 262, weather: 'rain', shot: { az: .62, el: .05, r: 7.4, fov: 40, x: .36, y: .06 }, lens: .4 },
  // the open ground and the drive alone
  yard: { practice: 'yard', s: 60, cars: [[0, 0, 80]], before: "const y=s.track.yard; me.x=(y.ax+y.bx)/2; me.z=(y.az+y.bz)/2; me.yaw=2.2;", hold: "me.u=15; me.v=-11; me.r=1.6; me.throttle=1;", run: 1.5, shot: { az: 1.02, el: .06, r: 6.4, fov: 46, tz: -.4, x: .38, y: .02 }, roll: -.04 },
  free: { practice: 'spa', s: 1130, cars: [[0, 0, 290]], shot: { az: 2.9, el: .17, r: 9, fov: 46, x: .34, y: -.04 } },
  // the calendar: every circuit with a field on it; nobody in particular is meant, so the player's car stays out of the picture
  'at-beodeul': { gp: 'beodeul', s: 2830, on: 1, clean: 3, teams: ['ravenne', 'valdren', 'solveig', 'zuri'], cars: [[-90, 0, 230], [0, 1.6, 230], [-2, -1.8, 230], [-13, 0, 230], [-24, 1.2, 230], [-36, -1, 230]], shot: { az: .85, el: .15, r: 11, fov: 54, x: .28, y: -.2 } },
  'at-marea': { gp: 'marea', s: 2470, on: 1, clean: 3, teams: ['kestrel', 'tidewater', 'solveig', 'ravenne'], cars: [[-90, 0, 230], [0, 1.6, 230], [-2, -1.8, 230], [-13, 0, 230], [-24, 1.2, 230], [-36, -1, 230]], shot: { az: 2.75, el: .2, r: 11, fov: 48, x: .25, y: -.25 } },
  'at-hanbit': { gp: 'hanbit', s: 480, on: 1, clean: 3, teams: ['ravenne', 'solveig', 'valdren', 'aurelio'], cars: [[-90, 0, 230], [0, 1.6, 230], [-2, -1.8, 230], [-13, 0, 230], [-24, 1.2, 230], [-36, -1, 230]], shot: { az: .3, el: .04, r: 9, fov: 50, x: .25, y: -.12 } },
  'at-eisental': { gp: 'eisental', s: 3400, on: 1, clean: 3, teams: ['solveig', 'valdren', 'aurelio', 'mirae'], cars: [[-90, 0, 210], [0, 1.6, 210], [-2, -1.8, 210], [-13, 0, 210], [-24, 1.2, 210], [-36, -1, 210]], shot: { az: .2, el: .07, r: 11, fov: 48, x: .25, y: -.17 } },
  'at-sarab': { gp: 'sarab', s: 2314, on: 1, clean: 3, teams: ['tidewater', 'kestrel', 'solveig', 'valdren'], cars: [[-90, 0, 230], [0, 1.6, 230], [-2, -1.8, 230], [-13, 0, 230], [-24, 1.2, 230], [-36, -1, 230]], shot: { az: -.25, el: .05, r: 9, fov: 46, x: .3, y: -.15 } },
  'at-spa': { gp: 'spa', s: 890, on: 1, clean: 3, teams: ['valdren', 'solveig', 'aurelio', 'kestrel', 'mirae', 'ravenne'], cars: [[-90, 0, 230], [0, 0, 230], [10, 1.8, 230], [19, -1.4, 230], [31, 1, 230], [44, -1, 230], [58, .8, 230], [75, 0, 230]], shot: { az: 3, el: .12, r: 11, fov: 44, x: .3, y: -.2 } },
  'at-silverstone': { gp: 'silverstone', s: 300, on: 1, clean: 3, teams: ['kestrel', 'mirae', 'solveig', 'valdren'], cars: [[-90, 0, 230], [0, 1.6, 230], [-2, -1.8, 230], [-13, 0, 230], [-24, 1.2, 230], [-36, -1, 230]], shot: { az: .45, el: .12, r: 12, fov: 48, x: .3, y: -.15 } },
  'at-monza': { gp: 'monza', s: 3245, on: 1, clean: 3, teams: ['aurelio', 'solveig', 'valdren', 'ravenne'], cars: [[-90, 0, 290], [0, 1.6, 290], [-2, -1.8, 290], [-13, 0, 290], [-24, 1.2, 290], [-36, -1, 290]], shot: { az: .45, el: .03, r: 9, fov: 54, x: .28, y: -.2 } },
  'at-suzuka': { gp: 'suzuka', s: 5190, on: 1, clean: 3, teams: ['kestrel', 'solveig', 'aurelio', 'mirae', 'valdren', 'ravenne'], cars: [[-90, 0, 150], [0, 0, 150], [10, 1.4, 150], [19, -1.2, 150], [31, .8, 150], [44, -.8, 150], [58, .6, 150], [75, 0, 150]], shot: { az: 2.8, el: .14, r: 14, fov: 37, x: .22, y: -.22 } },
  'at-interlagos': { gp: 'interlagos', s: 205, on: 1, clean: 3, teams: ['kestrel', 'aurelio', 'solveig', 'valdren', 'ravenne'], cars: [[-90, 0, 175], [0, 0, 175], [12, 1.4, 175], [23, -1.2, 175], [37, .8, 175], [50, 0, 175], [65, 0, 175]], shot: { az: 3.0, el: .22, r: 13, fov: 48, x: .18, y: -.34 } },
  // the start screen and the three lengths
  gp: { gp: 'sarab', from: 20, grid: true, run: 3, on: 1, shot: { az: .3, el: .16, r: 11, fov: 34, x: .3, y: -.2 } },
  half: { gp: 'hanbit', weather: 'rain', s: 300, on: 1, cars: [[-90, 0, 230], [0, 1.2, 230], [-9, -1.6, 230], [-17, 1.4, 230], [-27, -.8, 230], [-38, 1, 230], [-50, -.6, 230], [-64, .6, 230]], wet: .8, rain: .7, cloud: 1, run: 1.4, shot: { az: .3, el: .07, r: 9, fov: 40, x: .3, y: -.06 }, lens: .3 },
  light: { gp: 'beodeul', s: 480, on: 1, cars: [[-90, 0, 290], [0, 2, 290], [-1.4, -1.6, 290], [-9, .4, 290], [-19, 1, 290], [-31, -1, 290]], run: .5, shot: { az: .26, el: .05, r: 7.6, fov: 40, tx: -1.6, x: .32, y: .02 }, roll: -.03 },
};
// the picture of the patch note about the scenery: the woods of Querceto
module.exports.scenery = module.exports['at-monza'];
