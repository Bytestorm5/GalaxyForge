"use client";

import { Graphics, Stage } from "@pixi/react";
import type { Galaxy } from "../lib/types";

type Props = {
  galaxy: Galaxy;
  width?: number;
  height?: number;
};

export function GalaxyCanvas({ galaxy, width = 400, height = 300 }: Props) {
  const scaleX = width / (galaxy.width || 1);
  const scaleY = height / (galaxy.height || 1);
  const scale = Math.min(scaleX, scaleY);

  return (
    <Stage width={width} height={height} options={{ backgroundColor: 0x000000, antialias: true }}>
      <Graphics
        draw={(g) => {
          g.clear();
          g.lineStyle(0.5, 0x1e90ff, 0.35);
          galaxy.hyperlanes.forEach((lane) => {
            const a = galaxy.stars[lane.a];
            const b = galaxy.stars[lane.b];
            if (!a || !b) return;
            g.moveTo(a.x * scale, a.y * scale);
            g.lineTo(b.x * scale, b.y * scale);
          });
          galaxy.stars.forEach((star) => {
            g.beginFill(0xeeeeee, 0.9);
            g.drawCircle(star.x * scale, star.y * scale, 2);
            g.endFill();
          });
        }}
      />
    </Stage>
  );
}
