const samplesPerSecond = 50;

// RMS of short audio windows gives the mouth an opening value for each syllable.
export function measureSpeech(buffer) {
  const samples = buffer.getChannelData(0);
  const windowSize = Math.round(buffer.sampleRate / samplesPerSecond);
  const levels = new Float32Array(Math.ceil(samples.length / windowSize));
  for (let frame = 0; frame < levels.length; frame++) {
    const start = frame * windowSize;
    const end = Math.min(start + windowSize, samples.length);
    let energy = 0;
    for (let i = start; i < end; i++) energy += samples[i] ** 2;
    levels[frame] = Math.sqrt(energy / (end - start));
  }
  const peak = levels.reduce((max, level) => Math.max(max, level), 0);
  const scale = Math.max(.06, peak * .55);
  for (let i = 0; i < levels.length; i++) {
    levels[i] = Math.min(1, Math.max(0, (levels[i] - .01) / scale)) ** .65;
  }
  // Accumulating voiced windows lets captions hold during pauses.
  const activity = new Float32Array(levels.length + 1);
  for (let i = 0; i < levels.length; i++) activity[i+1] = activity[i] + levels[i];
  return {levels, activity, duration: buffer.duration, rate: buffer.sampleRate / windowSize};
}

export function mouthOpening(speech, time) {
  if (!speech || time < 0 || time >= speech.duration) return 0;
  const position = time * speech.rate;
  const frame = Math.floor(position);
  const current = speech.levels[frame] ?? 0;
  const next = speech.levels[frame + 1] ?? 0;
  return current + (next - current) * (position - frame);
}

export function drawAvatar(context, {x, y, radius, time, mouth}) {
  const ellipse = (cx, cy, rx, ry, color) => {
    context.beginPath();
    context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  };
  const skin = '#c98358';
  const shadow = '#a75c40';
  const hair = '#21192a';

  context.save();
  context.translate(x, y);
  context.scale(radius / 100, radius / 100);
  ellipse(0, 0, 103, 103, '#f1ffe3');
  context.beginPath();
  context.arc(0, 0, 100, 0, Math.PI * 2);
  context.clip();
  const backdrop = context.createLinearGradient(-80, -94, 80, 98);
  backdrop.addColorStop(0, '#d0f395');
  backdrop.addColorStop(1, '#67ac91');
  context.fillStyle = backdrop;
  context.fillRect(-105, -105, 210, 210);
  ellipse(10, -6, 70, 70, '#ffffff29');
  ellipse(0, 107, 76, 64, '#283a57');
  ellipse(0, 54, 32, 15, '#1a263d');
  ellipse(0, 43, 17, 20, shadow);

  context.translate(Math.sin(time * 1.7) * 2, Math.sin(time * 2) * 2 + mouth * 1.5);
  context.rotate(Math.sin(time * 1.4) * .029);
  ellipse(0, -20, 48, 58, hair);
  ellipse(-39, 2, 9, 12, skin);
  ellipse(39, 2, 9, 12, skin);
  ellipse(0, -8, 41, 53, skin);
  ellipse(-26, 11, 11, 5, '#bd6a51');
  ellipse(26, 11, 11, 5, '#bd6a51');
  ellipse(1, 9, 5, 3, shadow);

  context.beginPath();
  context.moveTo(-42, -11);
  context.bezierCurveTo(-65, -62, -14, -85, 10, -69);
  context.bezierCurveTo(42, -79, 60, -40, 38, -17);
  context.bezierCurveTo(30, -25, 26, -37, 21, -49);
  context.bezierCurveTo(8, -28, -14, -37, -32, -27);
  context.closePath();
  context.fillStyle = hair;
  context.fill();

  const blink = (time + 1.2) % 3.8;
  const eyeHeight = blink < .16 ? 1 + 4 * Math.abs(blink / .08 - 1) : 5;
  for (const side of [-1, 1]) {
    ellipse(side * 16, -16 - mouth * 1.5, 8, 2.4, hair);
    ellipse(side * 16, -6, 4, eyeHeight, hair);
    if (eyeHeight > 3) ellipse(side * 16 + 1, -7.5, 1, 1, '#fff3de');
  }
  ellipse(0, 24, 9 + mouth * 1.5, 2 + mouth * 10, '#5a291f');
  if (mouth > .2) ellipse(0, 23 - mouth * 4, 6.8, 1.2 + mouth, '#fff4e1');
  ellipse(40, 13, 3.3, 3.3, '#f8db85');
  context.restore();
}
