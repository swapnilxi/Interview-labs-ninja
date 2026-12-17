import * as THREE from 'three';

/**
 * Procedural high-DPI CanvasTexture generators for 3D portfolio objects.
 * Supports optional external `imageUrl` textures with deterministic gradient fallback.
 */
export function createProjectSlabTexture(
  title: string,
  subtitle: string,
  grad: [string, string],
  index: number,
  imageUrl?: string,
  onLoaded?: (tex: THREE.Texture) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1022';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const g = ctx.createLinearGradient(0, 0, canvas.width, 280);
    g.addColorStop(0, grad[0]);
    g.addColorStop(1, grad[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, 280);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 280);
      ctx.stroke();
    }
    for (let y = 0; y <= 280; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(5,8,22,0.72)';
    ctx.fillRect(28, 28, 72, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Inter, sans-serif';
    ctx.fillText(`#${String(index + 1).padStart(2, '0')}`, 42, 53);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px Inter, sans-serif';
    const words = (title || 'Project').split(/\s+/);
    let line = '';
    let y = 345;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 448 && line) {
        ctx.fillText(line, 32, y);
        line = w;
        y += 42;
        if (y > 460) break;
      } else {
        line = test;
      }
    }
    if (line && y <= 460) ctx.fillText(line, 32, y);

    if (subtitle) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 22px Inter, sans-serif';
      ctx.fillText(subtitle.slice(0, 42), 32, Math.min(y + 46, 520));
    }

    ctx.fillStyle = grad[0];
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText('Click 3D card to inspect →', 32, 595);

    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  // Optional live image cover painted into the top band when CORS allows.
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!ctx) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, 280);
      ctx.clip();
      const scale = Math.max(canvas.width / img.width, 280 / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (280 - h) / 2, w, h);
      ctx.restore();
      tex.needsUpdate = true;
      onLoaded?.(tex);
    };
    img.src = imageUrl;
  }

  return tex;
}

export function createSkillSpriteTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(10, 15, 34, 0.88)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(4, 8, 248, 48, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 18), 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
