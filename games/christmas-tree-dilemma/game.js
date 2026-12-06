// Christmas Tree Dilemma
// Starter scene: a snowy night with a Christmas tree. The game itself comes next.

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 380;

const snow = Array.from({ length: 120 }, () => ({
  x: Math.random() * W,
  y: Math.random() * H,
  r: 1 + Math.random() * 2.5,
  speed: 0.4 + Math.random() * 1.2,
  drift: Math.random() * Math.PI * 2,
}));

function drawTree(x, groundY, t) {
  // trunk
  ctx.fillStyle = "#6b3e1f";
  ctx.fillRect(x - 12, groundY - 40, 24, 40);
  // three layers of branches
  ctx.fillStyle = "#2d6a4f";
  for (const [w, top, bottom] of [[150, 170, 345], [120, 125, 270], [90, 85, 200]]) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + w / 2, bottom);
    ctx.lineTo(x - w / 2, bottom);
    ctx.closePath();
    ctx.fill();
  }
  // twinkling lights
  const lights = [[-40, 320], [30, 300], [-15, 260], [45, 330], [-50, 300], [10, 230], [-25, 200], [20, 180], [0, 290]];
  const colors = ["#ff4d6d", "#ffd60a", "#4cc9f0", "#80ed99"];
  lights.forEach(([dx, y], i) => {
    ctx.fillStyle = colors[(i + Math.floor(t / 20)) % colors.length];
    ctx.beginPath();
    ctx.arc(x + dx, y, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  // star
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 9 : 22;
    ctx.lineTo(x + Math.cos(a) * r, 78 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

let t = 0;
function frame() {
  t++;
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, "#0b1d2a");
  sky.addColorStop(1, "#1d3557");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // snowy ground
  ctx.fillStyle = "#e9f5fb";
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  drawTree(W / 2, GROUND_Y, t);

  ctx.fillStyle = "white";
  for (const f of snow) {
    f.y += f.speed;
    f.x += Math.sin(t * 0.01 + f.drift) * 0.4;
    if (f.y > H) { f.y = -5; f.x = Math.random() * W; }
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
