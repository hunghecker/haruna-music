import type { Story } from './recapStory';
import type { Recap } from './recap';

export const number = (value: number) => value.toLocaleString('vi-VN');
export const listening = (seconds: number) =>
  seconds < 60 ? [number(seconds), 'giây'] : [number(Math.floor(seconds / 60)), 'phút'];

export function duration(seconds: number) {
  if (seconds < 3600) return listening(seconds).join(' ');
  const minutes = Math.floor(seconds / 60) % 60;
  return number(Math.floor(seconds / 3600)) + ' giờ' + (minutes ? ' ' + minutes + ' phút' : '');
}

function image(url: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 3200);
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

// Render just one 9:16 canvas. The preview is the exact file shared by the listener.
export async function makePoster(recap: Recap, profile?: Story['profile']) {
  const { songs, artists, year } = recap;
  const [cover] = await Promise.all([
    profile ? null : image(songs[0].thumbnail),
    document.fonts.load('900 60px "Inter Variable"', 'Năm âm nhạc của bạn'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas unavailable');
  const ink = '#110d20',
    lime = '#dbff6c',
    white = '#fffaff',
    violet = '#cfbaff';
  function text(value: string, x: number, y: number, size: number, weight = 800, fill = white, width = 936) {
    if (!c) return;
    c.font = weight + ' ' + size + 'px "Inter Variable", Arial, sans-serif';
    c.fillStyle = fill;
    let label = value;
    if (c.measureText(label).width > width) {
      const chars = Array.from(value).slice(0, 100);
      while (chars.length && c.measureText(chars.join('') + '…').width > width) chars.pop();
      label = chars.join('') + '…';
    }
    c.fillText(label, x, y);
  }
  function star(x: number, y: number, radius: number) {
    if (!c) return;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(radius, 0);
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(0.08 * radius, 0.08 * radius, 0, radius);
      c.rotate(Math.PI / 2);
    }
    c.fillStyle = lime;
    c.fill();
    c.restore();
  }

  c.fillStyle = ink;
  c.fillRect(0, 0, 1080, 1920);
  if (profile) {
    const aura = c.createRadialGradient(530, 530, 20, 530, 530, 720);
    aura.addColorStop(0, '#fa578b');
    aura.addColorStop(0.58, '#711d84');
    aura.addColorStop(1, ink);
    c.fillStyle = aura;
    c.fillRect(0, 0, 1080, 1280);
    text('HARUNA  /  MUSIC', 72, 110, 34, 760);
    text('RECAP ' + year, 788, 110, 34, 760, lime, 223);
    c.save();
    c.translate(540, 540);
    c.rotate(-Math.PI / 2);
    c.scale(2, 2);
    c.lineWidth = 3;
    for (let i = 0; i < profile.shape * 4; i++) {
      c.beginPath();
      c.ellipse(
        0,
        0,
        118 + 76 * Math.cos((i * Math.PI) / 4),
        60 + i * 1.5,
        (Math.PI * i) / (profile.shape * 4),
        0,
        Math.PI * 2,
      );
      c.strokeStyle = 'hsl(' + (287 + i * 3) + ',95%,79%)';
      c.fillStyle = '#210b380a';
      c.fill();
      c.stroke();
    }
    c.restore();
    c.beginPath();
    c.arc(540, 540, 100, 0, 2 * Math.PI);
    c.fillStyle = ink;
    c.fill();
    star(540, 540, 72);
    text('GU NGHE CỦA TÔI', 72, 1035, 33, 800, lime);
    text(profile.name, 65, 1160, profile.name.length > 14 ? 97 : 113, 900, white, 950);
    const words = profile.reason.split(' ');
    c.font = '550 44px "Inter Variable",Arial,sans-serif';
    let line = '';
    let row = 0;
    for (const word of words) {
      if (line && c.measureText(line + ' ' + word).width > 928 && row < 2) {
        text(line, 72, 1256 + row * 60, 44, 550, '#e4d5f5');
        line = '';
        row++;
      }
      line += (line ? ' ' : '') + word;
    }
    text(line, 72, 1256 + row * 60, 44, 550, '#e4d5f5');
    c.fillStyle = '#ffffff52';
    c.fillRect(72, 1440, 936, 2);
    text('BÀI HÁT CỦA NĂM', 72, 1518, 32, 740, violet);
    text(songs[0].title, 72, 1617, 76, 870, white);
    text(songs[0].artist, 72, 1695, 45, 600, lime);
  } else {
    const glow = c.createRadialGradient(720, 510, 5, 720, 510, 920);
    glow.addColorStop(0, '#f89fc2');
    glow.addColorStop(0.46, '#7340cd');
    glow.addColorStop(1, ink);
    c.fillStyle = glow;
    c.fillRect(0, 0, 1080, 1480);
    c.lineWidth = 2;
    c.strokeStyle = '#efe4ff40';
    for (let i = 0; i < 15; i++) {
      c.beginPath();
      c.ellipse(540, 570, 770, 140 + i * 12, -0.42, 0, 2 * Math.PI);
      c.stroke();
    }
    text('HARUNA  /  MUSIC', 72, 113, 36, 750);
    text('Recap', 63, 289, 164, 900);
    text(String(year), 584, 289, 164, 900, lime);
    c.save();
    c.translate(707, 600);
    c.beginPath();
    c.arc(0, 0, 252, 0, Math.PI * 2);
    const disc = c.createLinearGradient(-180, -240, 170, 230);
    ['#705ea4', '#b4f2ff', '#ffedfd', '#9186b8', '#fee8cd', '#b2a1ef'].forEach((col, i) =>
      disc.addColorStop(i / 5, col),
    );
    c.fillStyle = disc;
    c.fill();
    c.strokeStyle = '#2a165132';
    for (let r = 66; r < 252; r += 6) {
      c.beginPath();
      c.arc(0, 0, r, 0, 2 * Math.PI);
      c.stroke();
    }
    c.restore();
    c.save();
    c.translate(413, 629);
    c.rotate(-0.14);
    c.fillStyle = ink;
    c.shadowColor = '#100528aa';
    c.shadowBlur = 50;
    c.fillRect(-268, -268, 536, 536);
    c.shadowBlur = 0;
    if (cover) {
      const size = Math.min(cover.width, cover.height);
      c.drawImage(cover, (cover.width - size) / 2, (cover.height - size) / 2, size, size, -265, -265, 530, 530);
    } else {
      for (let i = 0; i < 44; i++) {
        c.rotate(0.079);
        c.beginPath();
        c.ellipse(0, 0, 241, 106 + i * 1.2, 0, 0, Math.PI * 2);
        c.lineWidth = 5;
        c.strokeStyle = 'hsl(' + (240 + i * 2) + ',100%,76%)';
        c.stroke();
      }
      star(0, 0, 127);
    }
    c.lineWidth = 4;
    c.strokeStyle = '#fffc';
    c.strokeRect(-267, -267, 534, 534);
    c.restore();
    star(782, 854, 74);
    star(897, 363, 44);
    star(94, 499, 41);

    const [count, unit] = listening(recap.seconds);
    const stats = [
      [count, unit + ' nghe'],
      [number(songs.length), 'bài hát'],
      [number(artists.length), 'nghệ sĩ'],
    ];
    stats.forEach(([v, label], i) => {
      const x = [72, 448, 754][i];
      text(v, x, 1080, v.length > 6 ? 67 : 86, 900, lime, i ? 276 : 367);
      text(label, x, 1137, 37, 600);
    });
    c.fillStyle = '#ffffff52';
    c.fillRect(72, 1196, 936, 2);
    text('NGHỆ SĨ DẪN ĐẦU', 72, 1270, 30, 750, violet);
    text(artists[0]?.title || songs[0].artist || '—', 72, 1355, 70, 850);
    text('BÀI HÁT NGHE LÂU NHẤT', 72, 1466, 30, 750, violet);
    songs.slice(0, 3).forEach((song, i) => {
      text('0' + (i + 1), 72, 1549 + 86 * i, 42, 700, lime);
      text(song.title, 163, 1549 + 86 * i, 50, 760, white, 840);
    });
  }
  c.fillStyle = '#ffffff52';
  c.fillRect(72, 1780, 936, 2);
  text('Haruna Music', 72, 1863, 46, 840);
  text('qhung.id.vn', 756, 1863, 38, 550, violet);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (!blob) return reject(Error('PNG unavailable'));
      resolve(
        new File([blob], (profile ? 'Haruna-Gu-nghe-' : 'Haruna-Recap-') + year + '.png', { type: 'image/png' }),
      );
    }, 'image/png'),
  );
}
