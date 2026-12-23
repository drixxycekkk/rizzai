// Obrázek do storky s QR kódem: obloha, maskot, nadpis a kód. Na Blink Blue patří černé písmo. Kreslí se v prohlížeči, na server nic nejde.
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

export async function story({ qr, friend }) {
  const W = 1080, H = 1920;
  const [sky, face, code] = await Promise.all([load('img/nebe-m.webp'), load('img/smich.webp'), load(qr)]);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const k = Math.max(W / sky.width, H / sky.height);
  c.drawImage(sky, (W - sky.width * k) / 2, H - sky.height * k, sky.width * k, sky.height * k);
  c.fillStyle = '#000';
  c.textAlign = 'center';
  const font = getComputedStyle(document.body).fontFamily;
  c.font = `600 118px ${font}`;
  c.letterSpacing = '-4px';
  c.fillText('Nevíš,', W / 2, 330);
  c.fillText('co odepsat?', W / 2, 452);
  c.letterSpacing = '-1px';
  c.font = `500 46px ${font}`;
  c.fillText(`Ode mě máš ${friend} odpovědí navíc.`, W / 2, 545);
  c.save();
  c.fillStyle = '#fff'; c.shadowColor = 'rgba(0,60,85,.35)'; c.shadowBlur = 80; c.shadowOffsetY = 36;
  c.beginPath(); c.roundRect(200, 800, 680, 680, 84); c.fill();
  c.restore();
  c.drawImage(code, 224, 824, 632, 632);
  c.drawImage(face, 430, 606, 220, 220);
  c.font = `600 46px ${font}`;
  c.fillText('blynkr', W / 2, 1580);
  const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
  return new File([blob], 'blynkr-pozvanka.png', { type: 'image/png' });
}
