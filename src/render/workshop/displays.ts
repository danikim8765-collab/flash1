import * as THREE from 'three';
import { drawLogo } from '../../data/logos';
import type { TeamDef } from '../../data/teams';
import type { Rect } from './kit';

export const panel = (i: number): Rect => [(i % 4 + .004) / 4, (Math.floor(i / 4) + .008) / 4, (i % 4 + .996) / 4, (Math.floor(i / 4) + .992) / 4];

/** One mipmapped atlas for the glass, instruments and signwriting in the training room. */
export function displays(t: TeamDef) {
  const { name: team, primary: paint } = t;
  const canvas = document.createElement('canvas');
  canvas.width = 2048; canvas.height = 1024;
  const g = canvas.getContext('2d')!;
  const mint = '#30edc2', red = '#ff5135', white = '#edf6ff';
  const text = (s: string, x: number, y: number, size: number, color = white) => {
    g.fillStyle = color; g.font = '900 italic ' + size + 'px Arial,sans-serif';
    g.fillText(s, x, y, 480 - x);
  };
  const line = (color: string, w: number, f: (x: number) => number) => {
    g.beginPath(); g.strokeStyle = color; g.lineWidth = w;
    for (let x = 0; x <= 512; x += 2) g.lineTo(x, f(x));
    g.stroke();
  };
  for (let i = 0; i < 16; i++) {
    g.save(); g.translate(i % 4 * 512, Math.floor(i / 4) * 256);
    g.beginPath(); g.rect(0, 0, 512, 256); g.clip();
    g.fillStyle = '#070b13'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#202c38';
    for (let x = 0; x < 512; x += 32) g.fillRect(x, 0, 1, 256);
    for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 512, 1);
    if (i === 0) {
      text('INTERVAL   /   CAR 07', 22, 43, 26); text('+0.482', 15, 147, 106, mint);
      line(mint, 5, x => 199 + 22 * Math.sin(x * .037) + 13 * Math.cos(x * .012));
    } else if (i === 1) {
      text('FLOW   /   CFD', 22, 38, 23);
      for (let j = 0; j < 32; j++) line('hsl(' + (175 + j * 4) + ',90%,60%)', 2,
        x => 65 + j * 5.8 + Math.sin(j * .13 + x * .023) * (6 + x * .045) - 25 * Math.exp(-((x - 190) ** 2) / 3800));
    } else if (i === 2 || i === 3) {
      const names = ['AEROVA','VOLTERRA','KYNEX','ORVIAN','NORDRIFT','VELORA','RYDAX','TITANIO','SKYVA'];
      const n = i === 2 ? 1 : 3;
      for (let j = 0; j < n * n; j++) {
        g.save(); g.scale(1/n, 1/n); g.translate(j % n * 512, Math.floor(j/n) * 256);
        g.fillStyle = '#0c111a'; g.fillRect(4, 4, 504, 248);
        g.textAlign = 'center'; g.fillStyle = [mint,white,'#ffa732','#5fcaff',white,'#c788ff',white,'#ff6a92',white][j];
        g.font = (j % 2 ? 'bold ' : 'italic 900 ') + '79px Arial'; g.fillText(names[j], 256, 155, 430); g.restore();
      }
    } else if (i === 4) {
      text('RADAR', 16, 34, 22); text('18°C', 15, 233, 36, mint);
      g.translate(300, 128);
      for (let j = 1; j <= 6; j++) { g.beginPath(); g.strokeStyle = '#296e79'; g.arc(0, 0, j * 22, 0, 7); g.stroke(); }
      for (let j = 0; j < 180; j++) {
        const x = 114 * Math.sin(j * 17.6), y = 37 * Math.sin(x * .04) + Math.cos(j * 31.7) * 27;
        g.fillStyle = j % 5 ? '#12c4a880' : '#ffe0368f'; g.fillRect(x, y, 13, 9);
      }
      g.beginPath(); g.moveTo(0, 0); g.lineTo(90, -90); g.strokeStyle = mint; g.lineWidth = 4; g.stroke();
    } else if (i === 5 || i === 6) {
      text(i === 5 ? 'THERMAL     /     LIVE' : 'TREAD    /    SCAN', 18, 42, 26);
      for (let j = 0; j < 4; j++) {
        text(i === 5 ? [88,87,89,88][j] + '°' : [6,8,5,9][j] + '%', 18 + j * 120, 112, 50, mint);
        for (let r = 0; r < 8; r++) { g.fillStyle = r > 5 ? mint : '#218b88'; g.fillRect(16 + 120 * j, 126 + 13 * r, 90, 9); }
      }
    } else if (i === 7) {
      text('STINT     /     GAP', 12, 36, 24, mint);
      for (let j = 0; j < 6; j++) {
        g.fillStyle = j === 2 ? paint : '#1b2635'; g.fillRect(10, 48 + j * 34, 490, 30);
        text(['01   VAL    M      1:21.346','02   HAY    M       +0.482','03   YOU    S       +0.817','04   VOR    H       +1.634','05   CAI     H       +2.951','06   NEO    M       +4.026'][j], 26, 72 + j * 34, 23);
      }
    } else if (i <= 12) {
      const wet = i === 12, off = i >= 9 && i <= 11 ? (i - 10) * 512 : 0;
      const sky = g.createLinearGradient(0,0,0,154);
      sky.addColorStop(0,wet ? '#475668' : '#3180be'); sky.addColorStop(1,'#f2f6ff');
      g.fillStyle = sky; g.fillRect(0,0,512,160);
      for (let x = 0; x < 512; x++) { const u = x + off; g.fillStyle = '#315365'; g.fillRect(x, 79 + 19*Math.sin(u*.013) + 11*Math.cos(.05*u), 1, 85); }
      g.fillStyle = '#476a3b'; g.fillRect(0,126,512,130);
      for (let x=0;x<512;x++) {
        const u = x+off;
        const h = 11 + 6*Math.sin(u*.034) + Math.sin(u*1.5)*4 + Math.sin(u*.65)*3;
        g.fillStyle = '#1a4636'; g.fillRect(x,126-h,1,h+1);
        g.fillStyle = '#688359'; g.fillRect(x,125,1,3);
      }
      for (let j = 1; j <= 130; j++) {
        const x = 272 - off + 54 * Math.cos(j / 70), w = j * 2.7;
        g.fillStyle = Math.floor(240/(j+5))%2 ? white : red; g.fillRect(x-w*1.13,125+j,w*2.26,1);
        g.fillStyle = wet ? '#84939e' : '#585b5f'; g.fillRect(x-w,125+j,2*w,1);
        for (const s of [-1,1]) {
          g.fillStyle = '#23262c50'; g.fillRect(x+s*w*.43,125+j,w*.108,1);
          g.fillStyle = '#eceeed'; g.fillRect(x+s*w*.97,125+j,w*.028,1);
          g.fillStyle = '#9faaba'; g.fillRect(x+s*w*1.88,125+j,w*.49,1);
          g.fillStyle = '#333740'; g.fillRect(x+s*w*1.88,125+j,w*.08,1);
        }
      }
      for (const side of [-1,1]) for (let j=1;j<=8;j++) {
        const z = 1/j, x = 325-off+side*z*497;
        g.fillStyle = '#414f61'; g.fillRect(x,128-z*72,z*4,z*93);
        g.fillStyle = '#ecf2f5'; g.fillRect(x-4*z,128-z*71,22*z,z*7);
      }
      g.fillStyle = '#132231'; g.fillRect(209-off,91,196,23);
      g.fillStyle = white; g.textAlign = 'center'; g.font = '900 italic 15px Arial';
      g.fillText(team+'   /   RACING',307-off,108); g.textAlign = 'left';
      for (const x of [209,399]) { g.fillStyle = '#414f61'; g.fillRect(x-off,114,6,20); }
      if (i === 8) { g.fillStyle = red; g.fillRect(227,140,90,31); g.fillStyle = '#111'; for (const x of [202,305]) g.fillRect(x,138,35,45); g.fillRect(210,127,121,10); text('REAR CAM', 16, 33, 23); }
      if (wet) for (let j = 0; j < 210; j++) { g.fillStyle = '#ffffff77'; g.fillRect(j * 77 % 512, j*j % 256, 1, 17); }
    } else if (i === 13) {
      g.fillStyle = '#101114'; g.fillRect(0,0,512,256);
      for (let y = 0; y < 256; y += 8) for (let x = 0; x < 512; x += 8) {
        g.fillStyle = ((x+y)/8)%4 < 2 ? '#36393d' : '#1e2023'; g.fillRect(x,y,7,7);
      }
    } else if (i === 14) {
      text('CURE   /   6.2 BAR', 20, 53, 32); text('180°C', 20, 171, 100, '#ff8031'); line(red, 5, x => 235 - 34 * Math.min(1, x / 290));
    } else {
      g.fillStyle = '#080c10'; g.fillRect(0,0,512,256);
      g.scale(1,2.25);
      drawLogo(g,t.id,24,14,86,{primary:t.ui, secondary:t.secondary, accent:t.accent});
      g.fillStyle = white; g.font = '900 78px Arial'; g.fillText(team,132,86,354);
    }
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false; texture.anisotropy = 4;
  return texture;
}
