import sharp from 'sharp';
const ids = ['home-alone','polar-express','klaus','arthur-christmas','grinch','santa-clause'];
const W=1200,H=630, pw=157, ph=235;
const bg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a2a1b"/><stop offset="1" stop-color="#3a0d12"/></linearGradient>
<radialGradient id="r" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#f5c55c" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#r)"/>
${Array.from({length:24},(_,i)=>{const x=25+i*50, c=['#e63946','#f5c55c','#2ecc71','#ffd9a0'][i%4];return `<circle cx="${x}" cy="${18+(i%2)*10}" r="7" fill="${c}"/>`}).join('')}
<path d="M0 22 Q300 50 600 22 T1200 22" stroke="#173d2a" stroke-width="3" fill="none"/>
<text x="600" y="150" text-anchor="middle" font-family="Georgia, serif" font-size="30" fill="#f5c55c" letter-spacing="10">FAMILIA FIALLO VARGAS</text>
<text x="600" y="235" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="92" fill="#fff4d6">CINE NAVIDEÑO</text>
<text x="600" y="295" text-anchor="middle" font-family="Georgia, serif" font-size="34" fill="#ffe9b8">¡Tú eliges la película de nuestra noche!</text>
<text x="600" y="598" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#ffd9a0">Sáb 19 dic 2026 · 6:30 PM · Azotea Familia Fiallo Vargas</text>
</svg>`);
const gap = 22, total = ids.length*pw+(ids.length-1)*gap, x0=(W-total)/2;
const layers=[{input:bg,top:0,left:0}];
for (let i=0;i<ids.length;i++){
  const p = await sharp(`public/posters/${ids[i]}.webp`).resize(pw,ph).composite([{input:Buffer.from(`<svg width="${pw}" height="${ph}"><rect width="${pw}" height="${ph}" rx="12" fill="#fff"/></svg>`),blend:'dest-in'}]).png().toBuffer();
  layers.push({input:p,top:308,left:Math.round(x0+i*(pw+gap))});
}
await sharp({create:{width:W,height:H,channels:3,background:'#000'}}).composite(layers).jpeg({quality:86}).toFile('public/og-image.jpg');
console.log('ok');
