export function drawTracingGuide(context, width, height, template) {
  if (!template?.components?.length) return;
  const side = Math.min(width * .66, height * .76, 410);
  const left = (width - side) / 2;
  const top = (height - side) / 2;
  context.save();
  context.strokeStyle = 'rgba(100, 145, 174, .48)';
  context.fillStyle = 'rgba(72, 119, 150, .76)';
  context.lineWidth = Math.max(4, side * .012);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const [componentIndex, component] of template.components.entries()) {
    const points = component.points.map(([x, y]) => ({ x: left + x * side, y: top + y * side }));
    context.beginPath();
    points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    context.stroke();
    const start = points[0], end = points.at(-1);
    context.beginPath();
    context.arc(start.x, start.y, Math.max(5, side * .015), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(47, 88, 111, .9)';
    context.font = `600 ${Math.max(12, side * .035)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(componentIndex + 1), start.x + Math.max(12, side * .035), start.y - Math.max(12, side * .035));
    context.fillStyle = 'rgba(72, 119, 150, .76)';
    const angle = Math.atan2(end.y - start.y, end.x - start.x), arrow = Math.max(13, side * .045);
    context.beginPath();
    context.moveTo(end.x, end.y);
    context.lineTo(end.x - arrow * Math.cos(angle - .48), end.y - arrow * Math.sin(angle - .48));
    context.lineTo(end.x - arrow * Math.cos(angle + .48), end.y - arrow * Math.sin(angle + .48));
    context.closePath();
    context.fill();
  }
  context.restore();
}
