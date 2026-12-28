export function getGuideGeometry(width, height, template) {
  if (!template?.components?.length) return [];
  const aspect = template.aspectRatio || 1;
  const maxW = Math.min(width * 0.62, 420);
  const maxH = Math.min(height * 0.72, 360);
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

function tracePolyline(context, points) {
  if (!points.length) return;
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  if (points.length === 2 || typeof context.quadraticCurveTo !== 'function') {
    for (let i = 1; i < points.length; i += 1) {
      context.lineTo(points[i].x, points[i].y);
    }
  } else {
    for (let i = 1; i < points.length - 1; i += 1) {
      const midX = (points[i].x + points[i + 1].x) / 2;
      const midY = (points[i].y + points[i + 1].y) / 2;
      context.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    const last = points.at(-1);
    context.lineTo(last.x, last.y);
  }
  context.stroke();
}

export function drawTracingGuide(context, width, height, template, options = {}) {
  const mapped = getGuideGeometry(width, height, template);
  if (!mapped.length) return;
  const dimmed = Boolean(options.dimmed);
  const side = Math.min(width * 0.66, height * 0.76, 410);
  context.save();
  context.strokeStyle = dimmed ? 'rgba(167, 124, 181, 0.25)' : 'rgba(167, 124, 181, 0.56)';
  context.fillStyle = dimmed ? 'rgba(118, 81, 138, 0.36)' : 'rgba(118, 81, 138, 0.78)';
  context.lineWidth = Math.max(4, side * 0.013);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (dimmed && typeof context.setLineDash === 'function') {
    context.setLineDash([8, 8]);
  }
  for (const [componentIndex, component] of mapped.entries()) {
    const points = component.canvasPoints;
    tracePolyline(context, points);
    if (dimmed && typeof context.setLineDash === 'function') {
      context.setLineDash([]);
    }
    const start = points[0];
    const end = points.at(-1);
    context.beginPath();
    context.arc(start.x, start.y, Math.max(5.5, side * 0.016), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = dimmed ? 'rgba(48, 40, 58, 0.5)' : '#30283A';
    context.font = `700 ${Math.max(12, side * 0.036)}px "DM Sans", system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(
      String(componentIndex + 1),
      start.x + Math.max(13, side * 0.036),
      start.y - Math.max(13, side * 0.036)
    );
    context.fillStyle = dimmed ? 'rgba(118, 81, 138, 0.36)' : 'rgba(118, 81, 138, 0.78)';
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
  context.lineWidth = Math.max(6, side * 0.019);
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (let i = 0; i < strokeCount; i += 1) {
    const points = mapped[i].canvasPoints;
    if (i < activeIdx) {
      context.strokeStyle = 'rgba(118, 81, 138, 0.85)';
      tracePolyline(context, points);
    } else if (i === activeIdx) {
      const { partial, tip } = interpolatePolyline(points, activeLocalT);
      context.strokeStyle = '#76518A';
      tracePolyline(context, partial);

      if (tip) {
        context.fillStyle = 'rgba(167, 124, 181, 0.34)';
        context.beginPath();
        context.arc(tip.x, tip.y, Math.max(14, side * 0.038), 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#76518A';
        context.beginPath();
        context.arc(tip.x, tip.y, Math.max(7, side * 0.019), 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  context.restore();
}
