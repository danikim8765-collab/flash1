import { tierColor, type Skill } from '../../data/potential';
import { Kit, S, bend, type V3 } from './kit';
import { panel } from './displays';

const dark = '#171b22', alloy = '#b8bec7', black = '#0b0c10', white = '#e2e7ea', half = Math.PI / 2;
const sides = [-1, 1];
const metal = (k: Kit) => k.use(alloy, .24, .85);
const rubber = (k: Kit) => k.use('#121317', .84);
const team = (k: Kit) => k.use('#fff', .32, .1, S.team);
const light = (k: Kit, color: string) => k.use(color, .3, 0, S.glow, 1.7);
const screen = (k: Kit, i: number, x: number, y: number, z: number, w: number, h = w * .54) => {
  k.use(black, .28, .4).box(x, y, z, w + .055, h + .055, .057, .012);
  k.use('#fff', .16, .08, S.screen).box(x, y, z + .031, w, h, .008, 0, panel(i));
};
const ring = (k: Kit, x: number, y: number, z: number, r: number, tube: number, scale = 1) =>
  k.pipe(Array.from({length: 25}, (_, j): V3 => [x + r * Math.sin(j*Math.PI/12), y + r * scale * Math.cos(j*Math.PI/12), z]), tube, 7, false);

function cabinet(k: Kit, w = 2, depth = .72) {
  rubber(k).box(0,.085,0,w-.09,.17,depth-.08);
  team(k).box(0,.49,0,w,.76,depth,.026);
  for (const s of sides) for (let j = 0; j < 4; j++) {
    const x = s*w*.248, y = .215 + j*.18;
    team(k).box(x,y,depth/2,w*.48,.16,.035,0);
    metal(k).box(x,y+.055,depth/2+.02,w*.44,.019,.032,0);
  }
  metal(k).box(0,.9,0,w+.045,.06,depth+.06,.013);
}
function helmet(k: Kit, x: number, y: number, z: number) {
  k.at(x,y,z,0,-.36,0,1,1,1.13);
  k.use(white,.19,.15).lathe([[0,0],[.135,.01],[.155,.085],[.155,.19],[.13,.26],[.07,.302],[0,.317]],24,true);
  team(k).lathe([[.154,.068],[.161,.127]],24);
  k.use('#1a3241',.09,.7).box(0,.173,.11,.257,.096,.11,.043);
  for (const s of sides) metal(k).pipe([[s*.14,.16,0],[s*.16,.16,0]],.032);
  k.at();
}
/** Formula-style bucket with a reclined spine, head support and six-point harness.
 * The driver faces the screens (-Z), so the seat is offset from a side aisle. */
function cockpit(k: Kit, color: string, moving: boolean) {
  const h = moving ? .41 : .16;
  if (!moving) k.use(dark,.3,.65).box(0,.065,.2,1.28,.13,1.75,.04);
  k.use('#23262c',.24,.7).box(0,h,.2,1.13,.095,1.65,.034);
  for (const s of sides) {
    light(k,color).box(s*.56,h,.18,.015,.024,1.48,0);
    metal(k).pipe([[s*.46,h+.03,-.29],[s*.41,h+.61,-.12],[s*.36,h+.66,0]],.033);
    rubber(k).pipe(bend([[s*.42,h+.09,-.39],[s*.44,h+.34,-.42],[s*.38,h+.58,-.13]]),.012);
    k.at(s*.11,h+.22,-.43,.42);
    metal(k).box(0,0,0,.115,.22,.04,.018);
    for (let q = -2; q <= 2; q++) rubber(k).box(0,q*.033,.022,.091,.009,.01,.002);
    k.at();
    // sculpted side bolsters and shoulder wings
    k.use('#20232a',.38,.28).pipe(bend([[s*.25,h+.24,.12],[s*.26,h+.255,.51],[s*.26,h+.69,.76],[s*.3,h+.83,.79]]),.083,10);
    team(k).pipe([[s*.311,h+.27,.29],[s*.316,h+.38,.58],[s*.327,h+.8,.804]],.019);
  }
  rubber(k).box(0,h+.16,.42,.49,.22,.64,.09);
  k.at(0,h+.63,.77,.38);
  k.use('#18191e',.72).box(0,0,0,.53,.94,.19,.082).box(0,.47,0,.32,.28,.235,.077);
  k.use('#fff',.33,.32,S.print).box(0,.01,.098,.447,.716,.015,.005,panel(13));
  for (const s of sides) {
    rubber(k).box(s*.13,.245,0,.103,.088,.204,.023);
    k.use('#ff4725',.59).box(s*.13,-.048,-.104,.074,.58,.022,.008).box(s*.13,.305,.12,.074,.13,.019,.006);
    metal(k).box(s*.13,.004,-.12,.095,.057,.027,.004);
  }
  k.at();
  // Direct drive motor, quick release, shaped grips, encoders and shift LEDs.
  k.use(dark,.28,.7).box(0,h+.64,-.04,.74,.08,.21);
  metal(k).pipe([[0,h+.673,-.2],[0,h+.66,.105]],.076,18);
  k.use(black,.39).box(0,h+.665,.14,.32,.175,.067,.03);
  for (const s of sides) {
    rubber(k).pipe(bend([[s*.108,h+.737,.136],[s*.18,h+.727,.142],[s*.182,h+.604,.142],[s*.114,h+.59,.136]]),.024);
    for (let j = 0; j < 3; j++) light(k,[color,'#49c4ff','#f24629'][j]).pipe([[s*.111,h+.616+j*.041,.164],[s*.111,h+.616+j*.041,.183]],.012);
  }
  screen(k,0,0,h+.68,.16,.137,.074);
}
/** The actuators and display bridge stay anchored while the upper sled rolls. */
export function movingSled() {
  const k = new Kit();
  cockpit(k,tierColor(9),true);
  return k.build();
}

function miniature(k: Kit) {
  team(k).pipe([[-.58,1.05,.01],[-.22,1.09,.01],[.16,1.112,.01],[.44,1.087,.01]], t => .039 + .074*Math.sin(Math.PI*t),10);
  rubber(k).box(0,1,.01,1.09,.033,.39).box(-.5,1.035,.01,.17,.027,.53);
  team(k).box(.48,1.204,.01,.16,.036,.51).box(.46,1.12,.01,.04,.17,.041);
  for (const x of [-.34,.35]) for (const s of sides) {
    rubber(k).pipe([[x,1.036,s*.16],[x,1.036,s*.255]],.105,18);
    metal(k).pipe([[x,1.036,s*.256],[x,1.036,s*.26]],.056,14);
  }
  rubber(k).pipe([[-.02,1.18,.01],[.041,1.18,.01]],.057);
}
function tools(k: Kit, color: string) {
  for (let i = 0; i < 12; i++) {
    const x = (i%6-2.5)*.28, h = .28+.023*(i%6);
    k.at(x, i<6 ? 1.96 : 1.35, -.18);
    metal(k).box(0,0,0,.042,h,.03,.008);
    if (i<6) {
      ring(k,0,h/2,0,.055,.014);
      metal(k).pipe([[-.052,-h*.5-.044,0],[-.041,-h*.5+.015,0],[.041,-h*.5+.015,0],[.052,-h*.5-.044,0]],.018);
    } else {
      k.use(i%2 ? '#d74123' : dark,.6).pipe([[0,-h/2,0],[0,.027,0]],.049,10);
      if (i>9) rubber(k).box(0,h/2,0,.185,.08,.082,.016);
    }
    light(k,color).box(0,-.29,-.06,.085,.014,.02,0);
  }
  k.at();
}

export function station(key: Skill, n: number) {
  const k = new Kit(2048).shade(0,.55,.48), color = tierColor(n), stage = Math.floor(n/3);
  const led = () => light(k,color);
  if (key === 'crew') {
    for (const s of sides) {
      k.use(dark,.3,.7).box(s*1.93,.016,0,.19,.032,1.41,.01);
      for (let j = 0; j < n; j++) light(k,tierColor(j+1)).box(s*1.93,.035,.56-.14*j,.137,.012,.11,0);
    }
    return k.build();
  }
  // Each bay starts as a working pit bench. Deliver specialised rigs in its place.
  const z = key === 'rescue' || key === 'start' || key === 'rain' ? 1.21 : .76;
  if (n % 3) {
    for (const side of sides) {
      const x = side * 1.04;
      metal(k).box(x,1.54,-.52,.052,1.96,.06,0);
      led().box(x,1.54,-.48,.033,.92*(n%3),.02,0);
    }
    if (n % 3 === 2) led().box(0,2.48,-.49,2.08,.03,.03,0);
  }
  k.use('#171a20',.4,.48).box(0,.023,z,1.22,.044,.151,.012);
  for (let j = 0; j < 9; j++) {
    if (j < n) light(k,tierColor(j+1)); else k.use('#3e4650');
    k.box((j-4)*.129,.048,z,.1,.009,.08,0);
  }
  if (!stage && key !== 'wear' && key !== 'rescue') {
    cabinet(k, key === 'warm' ? 1.6 : 2.18);
    switch (key) {
      case 'mistake':
        k.use(dark).box(0,1.65,-.32,2.16,1.38,.08);
        tools(k,'#74838a');
        break;
      case 'sponsor':
        screen(k,3,0,1.73,-.37,2.2,1.16);
        break;
      case 'chase':
        screen(k,7,0,1.65,-.35,1.62);
        break;
      case 'wake':
        screen(k,1,0,1.78,-.37,1.7,.65);
        helmet(k,-.58,.93,.06);
        break;
      case 'wing':
        // Chargers and sockets for the quick-release nose.
        for (let i = 0; i < 4; i++) {
          const x = i*.43-.645;
          rubber(k).box(x,1.01,0,.32,.16,.33);
          metal(k).pipe([[x,1.14,-.18],[x,1.14,.09]],.072);
          team(k).pipe([[x,1.14,.09],[x,1.14,.18]],.055);
        }
        screen(k,0,0,1.82,-.36,1.48,.66);
        break;
      case 'start':
        // Test lamps above the reaction timer.
        screen(k,0,0,1.43,-.3,1.27);
        for (let j = -2; j <= 2; j++) {
          rubber(k).box(j*.28,2,-.35,.265,.265,.08);
          light(k,'#f84024').pipe([[j*.28,2,-.31],[j*.28,2,-.27]],.09,12);
        }
        break;
      case 'strength':
        k.use(white,.28,.46,S.print).box(0,1.31,-.12,1.32,.76,.04,.012,panel(13));
        break;
      case 'warm':
      case 'rain':
      case 'defence':
        helmet(k,-.42,.93,.05);
        screen(k,key === 'warm' ? 5 : key === 'rain' ? 4 : 8,.38,1.42,-.28,.78);
        metal(k).box(.38,1.08,-.3,.056,.31,.06);
    }
    return k.build();
  }
  switch (key) {
    case 'start':
      if (stage < 3) cabinet(k,1.74);
      else cockpit(k,color,false);
      if (stage === 1) {
        k.use(dark,.32,.45).box(0,1.52,-.235,1.59,1.12,.108,.036);
        for (let i = 0; i < 15; i++) {
          k.at((i%5-2)*.287,1.232+Math.floor(i/5)*.288,-.18,half);
          metal(k).lathe([[.08,0],[.104,.015],[.096,.05],[.075,.05]],16);
          (i%4===1 ? led() : rubber(k)).lathe([[.077,.04],[.072,.069],[0,.074]],16);
        }
        k.at();
      } else {
        for (const s of sides) metal(k).pipe([[s*.8,stage===2?.93:0,-.37],[s*.8,1.92,-.37]],.04);
        metal(k).box(0,1.91,-.37,1.68,.08,.075);
        for (let i = -2; i <= 2; i++) {
          k.use(black,.38).box(i*.286,1.59,-.343,.265,.674,.2,.045);
          for (const y of [1.46,1.73]) {
            k.at(i*.286,y,-.24,half);
            rubber(k).lathe([[.117,0],[.122,.053],[.103,.061],[.1,.02]],18);
            light(k,'#ff2d0d').lathe([[.098,.025],[.085,.05],[0,.06]],18); k.at();
          }
        }
      }
      break;
    case 'chase':
      cabinet(k);
      if (stage === 2) for (const s of sides) screen(k,s<0?0:7,s*.525,1.64,-.31,.964);
      else screen(k,0,0,1.68,-.38,stage===3?2.07:1.88);
      if (stage === 3) screen(k,7,.46,1.075,.126,.5,.234);
      break;
    case 'wake':
      cabinet(k); miniature(k);
      screen(k,1,0,1.989,-.469,stage === 1 ? 1.22 : 1.9,.622);
      if (stage >= 2) for (const s of sides) led().box(s*.91,1.31,.02,.04,.74,.04);
      if (stage === 3) {
        for (const s of sides) {
          k.at(s*.78,1.274,0,0,0,-s*half);
          metal(k).lathe([[.285,-.134],[.285,0],[.369,.146],[.368,.261],[.34,.261],[.34,.15],[.253,.02],[.253,-.134]],28);
          led().lathe([[.373,.158],[.373,.186]],28);
          k.at();
          for (const d of sides) metal(k).box(s*.625,1.266,d*.306,.032,.663,.032);
        }
        metal(k).box(0,1.593,0,1.31,.031,.652);
      }
      break;
    case 'defence':
      screen(k,8,0,1.896,-.48,stage===1?1.24:1.94,.78);
      if (stage >= 2) screen(k,7,0,1.178,-.48,1.49,.478);
      if (stage === 3) {
        cabinet(k,1.84,1.02);
        k.at(0,1.0,.14,-1.38);
        screen(k,7,0,0,0,1.62,.715); k.at();
        led().box(0,.884,.548,1.823,.027,.025);
      }
      break;
    case 'rain':
      metal(k).pipe([[-.94,.02,-.44],[-.94,2.04,-.44],[-.12,2.04,-.44],[-.12,.02,-.44]],.023);
      k.at(-.54,.794,-.397,0,0,0,1,1,.43);
      k.use('#e5b625',.38).lathe([[.244,0],[.258,.034],[.221,.32],[.237,.409],[.25,.697],[.27,.874],[.199,.978],[.119,1.025],[.121,1.087],[.073,1.074]],22,true);
      k.at(); metal(k).pipe([[-.54,1.84,-.403],[-.54,2.095,-.403],[-.581,2.095,-.403],[-.581,2.005,-.403]],.01);
      for (const s of sides) {
        k.use('#e5b625',.36).pipe([[-.54+s*.169,1.708,-.4],[-.54+s*.29,1.59,-.38],[-.54+s*.348,1.058,-.35]],.076);
        k.use(white,.4).box(-.54+s*.114,1.466,-.286,.205,.059,.019);
      }
      rubber(k).box(-.54,1.31,-.279,.016,1.017,.022);
      metal(k).box(.391,1.05,-.312,.77,.053,.45);
      helmet(k,.38,1.08,-.27);
      if (stage >= 2) screen(k,4,.465,1.861,-.419,.956,.59);
      if (stage === 3) {
        k.use('#394652',.1,.38).box(0,.078,.452,1.87,.156,1.14,.036);
        for (let j = 0; j < 11; j++) metal(k).pipe([[-.79,.16,j*.091],[.79,.16,j*.091]],.034,10);
        rubber(k).at(0,.528,.45,0,0,half).lathe([[.22,-.14],[.31,-.14],[.34,-.12],[.34,.12],[.31,.14],[.22,.14],[.22,-.14]],28);
        k.at(); metal(k).pipe([[-.37,.158,.45],[-.37,.53,.45],[.37,.53,.45],[.37,.158,.45]],.042);
        screen(k,12,.68,.66,.39,.47);
      }
      break;
    case 'warm':
    case 'wear': {
      const warm = key === 'warm', cols = warm ? 2 : 4, width = warm ? 1.57 : 2.944;
      const rows = warm && stage === 1 ? 1 : 2;
      for (const s of sides) for (const d of sides) metal(k).box(s*width*.5,rows*.426,d*.255,.048,rows*.852,.05);
      for (let j = 0; j < rows; j++) {
        for (const s of sides) metal(k).pipe([[-width/2,.144+j*.814,s*.18],[width/2,.144+j*.814,s*.18]],.026);
        if (warm) for (let i = 0; i < cols; i++) {
          if (stage === 1 && i) break;
          k.at((i-.5)*.755,.479+j*.814,0,half);
          rubber(k).lathe([[.215,-.185],[.316,-.185],[.365,-.145],[.365,.145],[.316,.185],[.215,.185],[.215,-.185]],28);
          team(k).lathe([[.35,-.18],[.374,-.156],[.374,.156],[.35,.18],[.253,.19]],28);
          for (const s of sides) rubber(k).lathe([[.38,s*.105-.022],[.38,s*.105+.022]],28);
          led().lathe([[.34,.194],[.317,.194]],28); k.at();
          k.use(dark).box((i-.5)*.755,.174+j*.814,.201,.202,.085,.04);
        }
      }
      team(k).box(0,rows*.863,0,width+.065,.087,.595);
      if (!warm) {
        for (const i of [-1,0,1]) screen(k,stage >= 2 ? [5,6,5][i+1] : [0,7,1][i+1],i*.94,2.13,-.2,.88,.53);
        if (stage >= 1) for (const y of [.91,1.73]) led().box(0,y,.305,width,.033,.028,0);
        if (stage >= 2) for (let j=0;j<4;j++) screen(k,6,(j-1.5)*.72,.916,.33,.38,.16);
      }
      if (stage === 3) {
        if (warm) screen(k,5,0,2.123,-.208,1.32,.59);
        if (!warm) {
          metal(k).pipe([[-1.32,.05,.51],[-1.32,1.803,.51],[1.32,1.803,.51],[1.32,.05,.51]],.035);
          led().box(0,1.745,.52,2.57,.028,.052);
          k.use(dark).box(-.629,1.64,.552,.26,.302,.182);
          light(k,'#ee4334').box(-.629,1.066,.465,.009,1.016,.012,0);
        }
      }
      break;
    }
    case 'rescue':
      if (!stage) {
        // Fixed practice seat, then resistance trainer, direct drive and motion platform.
        k.use(dark).box(0,.12,.18,1.34,.24,1.48,.06);
        for (const s of sides) {
          metal(k).pipe([[s*.54,.24,-.38],[s*.54,1.16,-.38]],.028);
          team(k).pipe([[s*.37,.45,.04],[s*.37,.45,.66]],.126,12);
        }
        screen(k,10,0,1.19,-.35,1.6,.64);
        rubber(k).box(0,.35,.34,.56,.22,.73,.09);
        k.at(0,.7,.72,.28);
        rubber(k).box(0,0,0,.57,.87,.25,.115); k.at();
        metal(k).pipe([[0,.24,-.08],[0,.76,-.08]],.042);
        rubber(k); ring(k,0,.78,.02,.158,.025,.8);
      } else if (stage === 1) {
        rubber(k).box(0,.076,.1,1.43,.146,1.55);
        screen(k,10,0,1.42,-.49,1.74,.76);
        led().box(0,1.89,.037,1.12,.024,.02,0);
        for (const s of sides) {
          metal(k).pipe([[s*.584,.15,0],[s*.584,1.889,0],[0,1.889,0]],.034);
          metal(k).pipe([[s*.54,.15,-.53],[s*.54,1.4,-.53]],.032);
          team(k).box(s*.31,.61,.49,.12,.18,.64,.047);
          for (let r=0;r<7;r++) k.use(dark).box(s*.57,.212+r*.056,0,.226,.049,.274);
          rubber(k).pipe([[s*.57,.54,.085],[s*.57,1.687,.085],[s*.179,1.438,.085]],.011);
        }
        ring(k,0,1.408,.086,.152,.034);
        metal(k).pipe([[0,.14,.47],[0,.51,.47]],.075);
        rubber(k).box(0,.524,.47,.56,.136,.68,.05);
        k.at(0,.88,.77,.22);
        rubber(k).box(0,0,0,.54,.86,.19,.08); k.at();
      } else {
        if (stage === 2) cockpit(k,color,false);
        else {
          k.use(dark,.3,.65).box(0,.065,.2,1.28,.13,1.75,.04);
          for (const s of sides) for (const z of [-.42,.24,.82]) {
            const a: V3 = [s*.55,.11,z], b: V3 = [s*.4,.41,z + (z > 0 ? -.16 : .15)];
            metal(k).pipe([a,b],.033,12);
            team(k).pipe([a, [s*.47,.25,(a[2]+b[2])/2]],.061,12);
            rubber(k).pipe([[s*.55,.11,z],[s*.55,.145,z]],.09,12);
          }
        }
        const h = stage===3 ? 1.46 : 1.21;
        for (const s of sides) metal(k).pipe([[s*.57,.04,-.52],[s*.57,h,-.52]],.032);
        screen(k,10,0,h,-.428,1.15,.658);
        if (stage===3) for (const s of sides) {
          k.at(s*.986,h,-.143,0,-s*.629);
          screen(k,10+s,0,0,0,.913,.658); k.at();
          metal(k).pipe([[s*.55,h,-.538],[s*1.07,h,-.18]],.031);
        }
      }
      break;
    case 'mistake':
      cabinet(k);
      if (stage >= 2) {
        k.use(dark,.32,.35).box(0,1.658,-.397,2.04,1.39,.156);
        for (let i = 0; i < 17; i++) metal(k).box((i-8)*.115,1.652,-.312,.009,1.296,.009,0);
        if (stage===3) for(const s of sides) {
          led().box(s*1.012,1.652,-.303,.028,1.395,.04);
          led().box(0,1.652+s*.69,-.303,2.024,.03,.04);
        }
      }
      else k.use(dark).box(0,1.65,-.32,2.16,1.38,.08);
      tools(k,color);
      for (const side of sides) screen(k,side < 0 ? 0 : 7,side*.5,1.19,.16,.79,.39);
      break;
    case 'wing':
      if (stage === 1) screen(k,0,0,1.82,-.36,1.88,.85);
      for (const s of sides) {
        metal(k).box(s*.856,.095,0,.081,.09,1.093);
        metal(k).box(s*.856,stage===1?.34:1.04,-.475,.061,stage===1?.63:2.055,.061);
        for (const z of [-.421,.421]) rubber(k).pipe([[s*.86,.066,z],[s*.912,.066,z]],.067);
        if (stage===3) {
          team(k).box(s*1.023,1.06,.03,.12,2.113,.149);
          led().box(s*1.023,1.06,.108,.037,1.99,.02);
          metal(k).pipe([[s*1.023,.136,.442],[s*1.023,.893,.03]],.043);
        }
      }
      for (let j=0;j<(stage===1?1:3);j++) {
        for (const s of sides) metal(k).pipe([[s*.857,.45+j*.61,-.469],[s*.59,.45+j*.61,-.167],[s*.59,.45+j*.61,.35]],.024);
      }
      break;
    case 'strength':
      if (stage<3) {
        cabinet(k);
        if (stage===1) screen(k,14,0,1.62,-.38,1.55,.83);
        if (stage===2) for (let i = 0; i < 3; i++) {
          k.at((i-1)*.573,1.35,-.168,-.27);
          k.use(white,.26,.44,S.print).box(0,0,0,.526,.826,.03,.006,panel(13)); k.at();
        }
      } else {
        for (const s of sides) metal(k).box(s*.54,.245,0,.184,.49,.866);
        k.at(-.12,1.055,-.041,half);
        metal(k).lathe([[0,-.51],[.767,-.51],[.794,-.42],[.794,.26],[.849,.31],[.849,.384],[.755,.413],[.713,.486],[0,.486]],40);
        k.use(dark,.36,.52).lathe([[.65,.489],[.65,.504],[.457,.51],[.448,.522],[0,.522]],36);
        led().lathe([[.546,.525],[.512,.525]],36); k.at();
        for (let j=0;j<16;j++) {
          const a = j*Math.PI/8, x = -.12 + .748*Math.sin(a), y = 1.055 + .748*Math.cos(a);
          metal(k).pipe([[x,y,.332],[x,y,.426]],.039,6);
        }
        screen(k,14,.841,1.39,.054,.458);
      }
      break;
    case 'sponsor':
      cabinet(k,2.32);
      screen(k,3,0,1.752,-.467,2.396,1.366);
      if (stage===1) screen(k,2,0,1.22,.12,.89,.42);
      if (stage>=2) for (const s of sides) screen(k,s<0?2:7,s*.54,1.22,.12,.95,.42);
      if (stage===3) {
        for (const s of sides) {
          led().box(0,1.752+s*.727,-.445,2.48,.024,.023);
          led().box(s*1.23,1.752,-.445,.024,1.444,.023);
        }
      }
      break;
  }
  // A matching status strip, easy to see from across the bay.
  if (!n) return k.build();
  k.use(dark,.32,.74).box(0,2.564,-.568,1.86,.084,.053);
  for (let j = 0; j < 9; j++) {
    if (j < n) light(k,tierColor(j+1)); else rubber(k);
    k.box(.199*(j-4),2.564,-.534,.174,.043,.018,0);
  }
  return k.build();
}
