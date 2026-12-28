export function getGuideGeometry(width, height, template) {
  if (!template?.components?.length) return [];
  const aspect = template.aspectRatio || 1;
  const maxW = Math.min(width * 0.62, 420);
  const maxH = Math.min(height * 0.72, 380);
  let boxW = maxW;
  let boxH = boxW / aspect;
  if (boxH > maxH) {
    boxH = maxH;
    boxW = boxH * aspect;
  }

  const allPoints = template.components.flatMap((c) => c.points);
  const xs = allPoints.map(([x]) => x);
  const ys = allPoints.map(([, y]) => y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const left = (width - boxW) / 2;
  const top = (height - boxH) / 2;

  return template.components.map((component) => ({
    ...component,
    canvasPoints: component.points.map(([nx, ny]) => ({
      x: spanX < 0.01 ? width / 2 : left + nx * boxW,
      y: spanY < 0.01 ? height / 2 : top + ny * boxH,
    })),
  }));
}

function drawArrowHead(context, from, to, arrowSize) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  context.beginPath();
  context.moveTo(to.x, to.y);
  context.lineTo(
    to.x - arrowSize * Math.cos(angle - 0.48),
    to.y - arrowSize * Math.sin(angle - 0.48)
  );
  context.lineTo(
    to.x - arrowSize * Math.cos(angle + 0.48),
    to.y - arrowSize * Math.sin(angle + 0.48)
  );
  context.closePath();
  context.fill();
}

export function drawTracingGuide(context, width, height, template, options = {}) {
  const mapped = getGuideGeometry(width, height, template);
  if (!mapped.length) return;
  const dimmed = Boolean(options.dimmed);
  const side = Math.min(width * 0.66, height * 0.76, 410);
  context.save();
  context.strokeStyle = dimmed ? 'rgba(100, 145, 174, 0.22)' : 'rgba(100, 145, 174, 0.48)';
  context.fillStyle = dimmed ? 'rgba(72, 119, 150, 0.35)' : 'rgba(72, 119, 150, 0.76)';
  context.lineWidth = Math.max(4, side * 0.012);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (dimmed && typeof context.setLineDash === 'function') {
    context.setLineDash([8, 8]);
  }
  for (const [componentIndex, component] of mapped.entries()) {
    const points = component.canvasPoints;
    context.beginPath();
    points.forEach((point, index) =>
      index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)
    );
    context.stroke();
    if (dimmed && typeof context.setLineDash === 'function') {
      context.setLineDash([]);
    }
    const start = points[0];
    const end = points.at(-1);
    context.beginPath();
    context.arc(start.x, start.y, Math.max(5, side * 0.015), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = dimmed ? 'rgba(47, 88, 111, 0.5)' : 'rgba(47, 88, 111, 0.9)';
    context.font = `600 ${Math.max(12, side * 0.035)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(
      String(componentIndex + 1),
      start.x + Math.max(12, side * 0.035),
      start.y - Math.max(12, side * 0.035)
    );
    context.fillStyle = dimmed ? 'rgba(72, 119, 150, 0.35)' : 'rgba(72, 119, 150, 0.76)';
    drawArrowHead(context, points.at(-2) || start, end, Math.max(13, side * 0.045));
    if (dimmed && typeof context.setLineDash === 'function') {
      context.setLineDash([8, 8]);
    }
  }
  context.restore();
}

function interpolatePolyline(points, t) {
  if (points.length <= 1) return { partial: points, tip: points[0] };
  const segLengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segLengths.push(len);
    total += len;
  }
  if (!total) return { partial: [points[0]], tip: points[0] };
  const targetLen = Math.max(0, Math.min(1, t)) * total;
  const partial = [points[0]];
  let acc = 0;
  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    if (acc + segLen <= targetLen) {
      partial.push(points[i + 1]);
      acc += segLen;
    } else {
      const ratio = segLen > 0 ? (targetLen - acc) / segLen : 0;
      const tip = {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
      partial.push(tip);
      return { partial, tip };
    }
  }
  return { partial, tip: points.at(-1) };
}

/**
 * Renders one frame (progress in [0, 1]) of the animated stroke-by-stroke
 * guiding demonstration so the user sees exact stroke order and direction.
 */
export function drawGuidedAnimationFrame(context, width, height, template, progress) {
  const mapped = getGuideGeometry(width, height, template);
  if (!mapped.length) return;

  drawTracingGuide(context, width, height, template, { dimmed: true });

  const clamped = Math.max(0, Math.min(1, progress));
  const strokeCount = mapped.length;
  const scaled = clamped * strokeCount;
  const activeIdx = Math.min(strokeCount - 1, Math.floor(scaled));
  const activeLocalT = Math.min(1, scaled - activeIdx);
  const side = Math.min(width * 0.66, height * 0.76, 410);

  context.save();
  context.lineWidth = Math.max(6, side * 0.018);
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (let i = 0; i < strokeCount; i += 1) {
    const points = mapped[i].canvasPoints;
    if (i < activeIdx) {
      context.strokeStyle = 'rgba(57, 120, 103, 0.85)';
      context.beginPath();
      points.forEach((p, idx) => (idx ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
      context.stroke();
    } else if (i === activeIdx) {
      const { partial, tip } = interpolatePolyline(points, activeLocalT);
      context.strokeStyle = '#2d7a69';
      context.beginPath();
      partial.forEach((p, idx) => (idx ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
      context.stroke();

      if (tip) {
        // Outer halo
        context.fillStyle = 'rgba(45, 122, 105, 0.25)';
        context.beginPath();
        context.arc(tip.x, tip.y, Math.max(13, side * 0.036), 0, Math.PI * 2);
        context.fill();
        // Pen tip core
        context.fillStyle = '#2d7a69';
        context.beginPath();
        context.arc(tip.x, tip.y, Math.max(7, side * 0.019), 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  context.restore();
}
