"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Container, Graphics, Stage, Text } from "@pixi/react";
import { Delaunay } from "d3-delaunay";
import { TextStyle } from "pixi.js";
import type {
  CountryDefinition,
  EditMode,
  Galaxy,
  ResourceDefinition,
  Selection,
  ViewMode,
} from "../lib/types";
import { fallbackPalette, rgbTupleToHex } from "../lib/color";

type Props = {
  galaxy?: Galaxy;
  selection: Selection | undefined;
  onSelect?: (selection: Selection) => void;
  onDeselect?: () => void;
  viewMode: ViewMode;
  editMode: EditMode;
  resourceDefs?: ResourceDefinition[];
  countryDefs?: CountryDefinition[];
  selectedStar?: number;
  onContextMenu?: (type: "empty" | "star" | "lane", clientX: number, clientY: number, id?: number) => void;
  onGalaxyClick?: (type: "empty" | "star" | "lane", shiftKey: boolean, id?: number, position?: { x: number; y: number }) => void;
  onGalaxyKeyDown?: (key: string) => void;
  addingHyperlane?: boolean;
  galaxySelection?: { type: "star" | "lane"; id: number } | null;
  selectedAdminForPaint?: number | null;
  adminFocus?: (number | null)[];
  adminLevelsByStar?: (number | null)[][];
};

type Nameplate = { id: number; name: string; x: number; y: number };
type BodyNameplate = { id: number; name: string; x: number; y: number };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const NAMEPLATE_ZOOM_THRESHOLD = 1.25;
const NAMEPLATE_FONT_SIZE = 15;
const NAMEPLATE_OFFSET_PX = 10;
const SYSTEM_DISTANCE_SCALE = 230;
const BODY_NAMEPLATE_OFFSET_PX = 12;
const NAMEPLATE_STYLE = new TextStyle({
  fontFamily: "Space Grotesk, Sora, DM Sans, sans-serif",
  fontSize: NAMEPLATE_FONT_SIZE,
  fill: 0xd9e2ed,
  fontWeight: "500",
  stroke: 0x06080c,
  strokeThickness: 2,
});

const seededRandom = (seed: number) => {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
};

const distanceToSegment = (
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const clamped = clamp(t, 0, 1);
  const proj = { x: a.x + clamped * dx, y: a.y + clamped * dy };
  return Math.hypot(p.x - proj.x, p.y - proj.y);
};

export function GalaxyViewport({
  galaxy,
  selection,
  onSelect,
  onDeselect,
  viewMode,
  editMode,
  resourceDefs = [],
  countryDefs = [],
  selectedStar,
  onContextMenu,
  onGalaxyClick,
  onGalaxyKeyDown,
  addingHyperlane = false,
  galaxySelection,
  selectedAdminForPaint,
  adminFocus = [],
  adminLevelsByStar,
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const prevViewModeRef = useRef<ViewMode>(viewMode);
  const prevSelectedStarRef = useRef<number | undefined>(selectedStar);
  const galaxyZoomRef = useRef<number>(1);
  const zoomRef = useRef<number>(1);
  const sizeRef = useRef({ width: 0, height: 0 });
  const hasCenteredRef = useRef(false);
  const [size, setSize] = useState({ width: 1200, height: 720 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [startOffset, setStartOffset] = useState({ x: 0, y: 0 });
  const [moved, setMoved] = useState(false);
  const [downPos, setDownPos] = useState({ x: 0, y: 0 });

  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    const syncSize = () => {
      if (!mountRef.current) return;
      setSize({ width: mountRef.current.clientWidth, height: mountRef.current.clientHeight });
    };
    syncSize();
    window.addEventListener("resize", syncSize);
    return () => window.removeEventListener("resize", syncSize);
  }, []);

  const galaxyBounds = useMemo(() => {
    if (!galaxy || galaxy.stars.length === 0) {
      return { minX: 0, maxX: galaxy?.width || 800, minY: 0, maxY: galaxy?.height || 800, width: galaxy?.width || 800, height: galaxy?.height || 800 };
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    galaxy.stars.forEach(star => {
      minX = Math.min(minX, star.x); maxX = Math.max(maxX, star.x);
      minY = Math.min(minY, star.y); maxY = Math.max(maxY, star.y);
    });
    const buffer = 50;
    return { minX: minX - buffer, maxX: maxX + buffer, minY: minY - buffer, maxY: maxY + buffer, width: maxX - minX + 2 * buffer, height: maxY - minY + 2 * buffer };
  }, [galaxy]);

  const baseScale = useMemo(() => {
    if (!galaxy) return 1;
    return Math.min(size.width / galaxyBounds.width, size.height / galaxyBounds.height);
  }, [galaxy, galaxyBounds, size.height, size.width]);

  const scaled = baseScale * zoom;
  const showNameplates = viewMode === "galaxy" && zoom >= NAMEPLATE_ZOOM_THRESHOLD;
  const nameplateScale = scaled > 0 ? 1 / scaled : 1;
  const nameplateOffset = scaled > 0 ? NAMEPLATE_OFFSET_PX / scaled : NAMEPLATE_OFFSET_PX;
  const systemScale = 10 * zoom;
  const showBodyNameplates = viewMode === "system" && selectedStar != null;
  const bodyNameplateScale = systemScale > 0 ? 1 / systemScale : 1;
  const bodyNameplateOffset = systemScale > 0 ? BODY_NAMEPLATE_OFFSET_PX / systemScale : BODY_NAMEPLATE_OFFSET_PX;
  const starNameplate = useMemo(() => {
    if (!galaxy || selectedStar == null) return null;
    const name = galaxy.stars[selectedStar]?.name?.trim();
    if (!name) return null;
    return { name, x: 0, y: 0 };
  }, [galaxy, selectedStar]);
  const nameplates = useMemo<Nameplate[]>(() => {
    if (!galaxy || !showNameplates) return [];
    return galaxy.stars.reduce<Nameplate[]>((acc, star, idx) => {
      const name = star.name?.trim();
      if (name) acc.push({ id: idx, name, x: star.x, y: star.y });
      return acc;
    }, []);
  }, [galaxy, showNameplates]);
  const bodyNameplates = useMemo<BodyNameplate[]>(() => {
    if (!galaxy || !showBodyNameplates || selectedStar == null) return [];
    const star = galaxy.stars[selectedStar];
    if (!star) return [];
    const count = star.bodies.length;
    return star.bodies.reduce<BodyNameplate[]>((acc, body, idx) => {
      const name = body.name?.trim();
      if (!name) return acc;
      const distance = body.distance_au * SYSTEM_DISTANCE_SCALE;
      let x = 0, y = 0;
      if (body.type === "asteroid_belt") { x = 0; y = -distance; }
      else { const angle = count > 0 ? (idx / count) * 2 * Math.PI : 0; x = Math.cos(angle) * distance; y = Math.sin(angle) * distance; }
      acc.push({ id: idx, name, x, y });
      return acc;
    }, []);
  }, [galaxy, selectedStar, showBodyNameplates]);

  const focusActive = editMode === "political" && adminFocus.length > 0;
  const getStarAdminLevels = useCallback(
    (idx: number, star: { admin_levels: (number | null)[] }) =>
      adminLevelsByStar?.[idx] ?? star.admin_levels,
    [adminLevelsByStar]
  );
  const isStarInFocus = useCallback(
    (idx: number, star: { admin_levels: (number | null)[] }) => {
      if (!focusActive) return true;
      const levels = getStarAdminLevels(idx, star);
      for (let i = 0; i < adminFocus.length; i++) {
        const focusId = adminFocus[i];
        if (focusId == null || levels[i] !== focusId) return false;
      }
      return true;
    },
    [adminFocus, focusActive, getStarAdminLevels]
  );

  useEffect(() => {
    if (!galaxy) return;
    const previousViewMode = prevViewModeRef.current;
    const viewModeChanged = previousViewMode !== viewMode;
    const selectedStarChanged = prevSelectedStarRef.current !== selectedStar;
    prevViewModeRef.current = viewMode;
    prevSelectedStarRef.current = selectedStar;
    if (viewMode === "galaxy") {
      if (viewModeChanged) {
        const nextZoom = previousViewMode === "system" ? galaxyZoomRef.current : 1;
        zoomRef.current = nextZoom;
        const nextScaled = baseScale * nextZoom;
        const startX = (size.width - galaxyBounds.width * nextScaled) / 2 - galaxyBounds.minX * nextScaled;
        const startY = (size.height - galaxyBounds.height * nextScaled) / 2 - galaxyBounds.minY * nextScaled;
        setOffset({ x: startX, y: startY });
        sizeRef.current = { width: size.width, height: size.height };
        hasCenteredRef.current = true;
        if (previousViewMode !== "system") galaxyZoomRef.current = 1;
        setZoom(nextZoom);
      }
    } else if (viewMode === "system" && selectedStar !== undefined) {
      if (viewModeChanged && previousViewMode === "galaxy") galaxyZoomRef.current = zoom;
      if (viewModeChanged || selectedStarChanged) {
        const star = galaxy.stars[selectedStar];
        const maxDist = star && star.bodies.length > 0 ? Math.max(...star.bodies.map(b => b.distance_au)) : 1;
        const requiredZoom = (Math.min(size.width, size.height) / 2) / (maxDist * 10);
        setOffset({ x: 0, y: 0 });
        setZoom(clamp(requiredZoom, 0.1, 1));
      }
    }
  }, [galaxy, baseScale, size.height, size.width, viewMode, selectedStar]);

  useEffect(() => {
    if (!galaxy || viewMode !== "galaxy") return;
    const sizeChanged = sizeRef.current.width !== size.width || sizeRef.current.height !== size.height;
    if (!sizeChanged && hasCenteredRef.current) return;
    const currentScaled = baseScale * zoomRef.current;
    const startX = (size.width - galaxyBounds.width * currentScaled) / 2 - galaxyBounds.minX * currentScaled;
    const startY = (size.height - galaxyBounds.height * currentScaled) / 2 - galaxyBounds.minY * currentScaled;
    setOffset({ x: startX, y: startY });
    sizeRef.current = { width: size.width, height: size.height };
    hasCenteredRef.current = true;
  }, [galaxyBounds, baseScale, size.width, size.height, viewMode, galaxy]);

  const voronoiPolys = useMemo(() => {
    if (!galaxy || galaxy.stars.length === 0) return [];
    const points = galaxy.stars.map((s) => [s.x, s.y]);
    const delaunay = Delaunay.from(points as any);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    galaxy.stars.forEach(star => { minX = Math.min(minX, star.x); maxX = Math.max(maxX, star.x); minY = Math.min(minY, star.y); maxY = Math.max(maxY, star.y); });
    const buffer = 100;
    const voronoi = delaunay.voronoi([minX - buffer, minY - buffer, maxX + buffer, maxY + buffer]);
    const polys: (number[][] | undefined)[] = [];
    for (let i = 0; i < points.length; i++) { const cell = voronoi.cellPolygon(i); polys.push(cell ?? undefined); }
    return polys;
  }, [galaxy]);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      if (!mountRef.current) return { x: 0, y: 0 };
      const rect = mountRef.current.getBoundingClientRect();
      return { x: (clientX - rect.left - offset.x) / scaled, y: (clientY - rect.top - offset.y) / scaled };
    },
    [offset.x, offset.y, scaled]
  );

  const handleWheel = useCallback((event: React.WheelEvent) => {
    event.preventDefault();
    if (!mountRef.current) return;
    const rect = mountRef.current.getBoundingClientRect();
    const centerX = viewMode === "system" ? size.width / 2 : 0;
    const centerY = viewMode === "system" ? size.height / 2 : 0;
    const focus = { x: event.clientX - rect.left - centerX, y: event.clientY - rect.top - centerY };
    const minZoom = viewMode === "system" ? 0.1 : 0.25;
    const nextZoom = clamp(zoom * (1 - event.deltaY * 0.001), minZoom, 6);
    const scaleRatio = nextZoom / zoom;
    setOffset(({ x, y }) => ({ x: focus.x - (focus.x - x) * scaleRatio, y: focus.y - (focus.y - y) * scaleRatio }));
    setZoom(nextZoom);
  }, [zoom, viewMode, size]);

  const handleContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!galaxy || viewMode !== "galaxy") return;
    const worldPos = toWorld(event.clientX, event.clientY);
    let type: "empty" | "star" | "lane" = "empty";
    let id: number | undefined;
    for (let i = 0; i < galaxy.stars.length; i++) {
      const star = galaxy.stars[i];
      const dx = star.x - worldPos.x, dy = star.y - worldPos.y;
      if (dx * dx + dy * dy < 25) { type = "star"; id = i; break; }
    }
    if (type === "empty") {
      for (let i = 0; i < galaxy.hyperlanes.length; i++) {
        const lane = galaxy.hyperlanes[i];
        const a = galaxy.stars[lane.a], b = galaxy.stars[lane.b];
        if (distanceToSegment(worldPos, { x: a.x, y: a.y }, { x: b.x, y: b.y }) < 5) { type = "lane"; id = i; break; }
      }
    }
    if (type === "star" && focusActive && id !== undefined) {
      const star = galaxy.stars[id];
      if (star && !isStarInFocus(id, star)) return;
    }
    onContextMenu?.(type, event.clientX, event.clientY, id);
  }, [galaxy, viewMode, toWorld, onContextMenu, focusActive, isStarInFocus]);

  const handleGalaxyClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!galaxy || viewMode !== "galaxy") return;
    const worldPos = toWorld(downPos.x, downPos.y);
    let type: "empty" | "star" | "lane" = "empty";
    let id: number | undefined;
    for (let i = 0; i < galaxy.stars.length; i++) {
      const star = galaxy.stars[i];
      const dx = star.x - worldPos.x, dy = star.y - worldPos.y;
      if (dx * dx + dy * dy < 25) { type = "star"; id = i; break; }
    }
    if (type === "empty") {
      for (let i = 0; i < galaxy.hyperlanes.length; i++) {
        const lane = galaxy.hyperlanes[i];
        const a = galaxy.stars[lane.a], b = galaxy.stars[lane.b];
        if (distanceToSegment(worldPos, { x: a.x, y: a.y }, { x: b.x, y: b.y }) < 5) { type = "lane"; id = i; break; }
      }
    }
    if (type === "star" && focusActive && id !== undefined) {
      const star = galaxy.stars[id];
      if (star && !isStarInFocus(id, star)) return;
    }
    onGalaxyClick?.(type, event.shiftKey, id, type === "empty" ? worldPos : undefined);
  }, [galaxy, viewMode, toWorld, onGalaxyClick, downPos, focusActive, isStarInFocus]);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (viewMode === "galaxy") onGalaxyKeyDown?.(event.key);
  }, [viewMode, onGalaxyKeyDown]);

  const handlePointerDown = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return;
    setDragging(true);
    setDragStart({ x: event.clientX, y: event.clientY });
    setStartOffset(offset);
    setMoved(false);
    setDownPos({ x: event.clientX, y: event.clientY });
  }, [offset]);

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!dragging) return;
    const dx = event.clientX - dragStart.x, dy = event.clientY - dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) setMoved(true);
    setOffset({ x: startOffset.x + dx, y: startOffset.y + dy });
  };

  const handlePointerUp = (event: React.PointerEvent) => {
    setDragging(false);
    if (moved) return;
    if (!galaxy) return;
    const world = toWorld(event.clientX, event.clientY);
    let found: Selection | undefined;
    if (viewMode === "galaxy") {
      const tolerance = 12 / scaled;
      for (let i = 0; i < galaxy.stars.length; i++) {
        const star = galaxy.stars[i];
        if (Math.hypot(world.x - star.x, world.y - star.y) <= tolerance) {
          if (focusActive && !isStarInFocus(i, star)) return;
          found = { type: "star", id: i }; break;
        }
      }
      if (!found) {
        for (let i = 0; i < galaxy.hyperlanes.length; i++) {
          const lane = galaxy.hyperlanes[i];
          const a = galaxy.stars[lane.a], b = galaxy.stars[lane.b];
          if (distanceToSegment(world, a, b) <= tolerance) { found = { type: "lane", id: i }; break; }
        }
      }
    } else if (viewMode === "system" && selectedStar != null) {
      const star = galaxy.stars[selectedStar];
      const tolerance = 20 / scaled;
      for (let i = 0; i < star.bodies.length; i++) {
        const body = star.bodies[i];
        const angleRad = (body.angle_deg * Math.PI) / 180;
        const x = body.distance_au * Math.cos(angleRad), y = body.distance_au * Math.sin(angleRad);
        if (Math.hypot(world.x - x, world.y - y) <= tolerance) { found = { type: "body", starId: selectedStar, bodyIdx: i }; break; }
      }
    }
    if (found) onSelect?.(found);
    else onDeselect?.();
  };

  return (
    <div
      ref={mountRef}
      className="viewport"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => setDragging(false)}
      onContextMenu={handleContextMenu}
      onClick={handleGalaxyClick}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      <Stage
        width={size.width}
        height={size.height}
        options={{ backgroundColor: 0x000000, antialias: true, resolution: 1 }}
        style={{ pointerEvents: "none" }}
      >
        <Container
          position={viewMode === "system" ? [size.width / 2 + offset.x, size.height / 2 + offset.y] : [offset.x, offset.y]}
          scale={viewMode === "system" ? 10 * zoom : scaled}
        >
          <Graphics
            draw={(g) => {
              g.clear();
              if (!galaxy) return;
              if (viewMode === "system" && selectedStar !== undefined) {
                const star = galaxy.stars[selectedStar];
                if (!star) return;
                g.beginFill(0xffffff, 1); g.drawCircle(0, 0, 5); g.endFill();
                star.bodies.forEach((body) => {
                  if (body.type !== "asteroid_belt") {
                    g.lineStyle(1, 0x444444, 0.5); g.drawCircle(0, 0, body.distance_au * SYSTEM_DISTANCE_SCALE); g.lineStyle(0);
                  }
                });
                star.bodies.forEach((body, idx) => {
                  if (body.type === "asteroid_belt") {
                    const beltRadius = body.distance_au * SYSTEM_DISTANCE_SCALE, beltWidth = 0.1 * SYSTEM_DISTANCE_SCALE;
                    for (let i = 0; i < 50; i++) {
                      const seed = (selectedStar || 0) * 10000 + idx * 100 + i;
                      const angle = seededRandom(seed + 1) * 2 * Math.PI;
                      const radius = beltRadius + (seededRandom(seed + 2) - 0.5) * beltWidth;
                      g.beginFill(0x666666, 0.8); g.drawCircle(Math.cos(angle) * radius, Math.sin(angle) * radius, seededRandom(seed + 3) * 1.5 + 0.5); g.endFill();
                    }
                  } else {
                    const angle = (idx / star.bodies.length) * 2 * Math.PI, distance = body.distance_au * SYSTEM_DISTANCE_SCALE;
                    const color = body.color ? rgbTupleToHex(body.color) : 0x888888;
                    g.beginFill(color, 1); g.drawCircle(Math.cos(angle) * distance, Math.sin(angle) * distance, 2); g.endFill();
                  }
                });
              } else {
                galaxy.hyperlanes.forEach((lane, idx) => {
                  const a = galaxy.stars[lane.a], b = galaxy.stars[lane.b];
                  if (!a || !b) return;
                  const isSelected = galaxySelection?.type === "lane" && galaxySelection.id === idx;
                  g.lineStyle(isSelected ? 0.75 : 0.5, isSelected ? 0xeeeeee : 0x55b7ff, isSelected ? 0.8 : 0.5);
                  g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
                });
                galaxy.stars.forEach((star, idx) => {
                  const levels = getStarAdminLevels(idx, star);
                  const inFocus = !focusActive || isStarInFocus(idx, star);
                  const isSelected = inFocus && galaxySelection?.type === "star" && galaxySelection.id === idx;
                  const isHighlighted = addingHyperlane || (editMode === "political" && selectedAdminForPaint != null && inFocus && levels[adminFocus.length] !== selectedAdminForPaint);
                  let fillColor = 0xeeeeee;
                  if (editMode === "political" && inFocus) {
                    const level = adminFocus.length, divId = levels[level];
                    if (divId !== null && divId !== undefined) {
                      let color: [number, number, number] | undefined;
                      if (level === 0) color = countryDefs[divId]?.color;
                      else if (level === 1) { const cId = levels[0]; if (cId !== null) color = countryDefs[cId]?.sectors[divId]?.color; }
                      else if (level === 2) { const cId = levels[0], sId = levels[1]; if (cId !== null && sId !== null) color = countryDefs[cId]?.sectors[sId]?.provinces[divId]?.color; }
                      else if (level === 3) { const cId = levels[0], sId = levels[1], pId = levels[2]; if (cId !== null && sId !== null && pId !== null) color = countryDefs[cId]?.sectors[sId]?.provinces[pId]?.clusters[divId]?.color; }
                      if (color) fillColor = rgbTupleToHex(color);
                    }
                  } else if (editMode === "political" && !inFocus) { fillColor = 0x4a4a4a; }
                  const fillAlpha = focusActive && !inFocus ? 0.35 : (isSelected ? 1 : 0.9);
                  const outlineAlpha = focusActive && !inFocus ? 0 : (isSelected ? 0.9 : (isHighlighted ? 0.8 : 0));
                  g.beginFill(fillColor, fillAlpha);
                  g.lineStyle(isSelected ? 0.45 : 0, isHighlighted ? 0xffff00 : 0xeeeeee, outlineAlpha);
                  g.drawCircle(star.x, star.y, isSelected ? 2.8 : 2.2); g.endFill();
                });
                if (editMode === "view" || editMode === "political") {
                  const zoomLevel = Math.floor(zoom * 2);
                  const displayLevel = Math.min(zoomLevel, 3);
                  voronoiPolys.forEach((poly, idx) => {
                    if (!poly) return;
                    const star = galaxy.stars[idx], levels = getStarAdminLevels(idx, star);
                    const inFocus = !focusActive || isStarInFocus(idx, star);
                    const level = adminFocus.length, divId = levels[level];
                    let color = 0x333333, alpha = 0.1;
                    if (focusActive && !inFocus) { color = 0x2b2b2b; alpha = 0.18; }
                    else if (divId !== null && divId !== undefined) {
                      let col: [number, number, number] | undefined;
                      if (level === 0) col = countryDefs[divId]?.color;
                      else if (level === 1) { const cId = levels[0]; if (cId !== null) col = countryDefs[cId]?.sectors[divId]?.color; }
                      else if (level === 2) { const cId = levels[0], sId = levels[1]; if (cId !== null && sId !== null) col = countryDefs[cId]?.sectors[sId]?.provinces[divId]?.color; }
                      else if (level === 3) { const cId = levels[0], sId = levels[1], pId = levels[2]; if (cId !== null && sId !== null && pId !== null) col = countryDefs[cId]?.sectors[sId]?.provinces[pId]?.clusters[divId]?.color; }
                      if (col) { color = rgbTupleToHex(col); alpha = displayLevel === 0 ? 0.4 : 0.2; }
                    }
                    g.beginFill(color, alpha); g.lineStyle(0.5, color, 0.3);
                    g.moveTo(poly[0][0], poly[0][1]);
                    for (let i = 1; i < poly.length; i++) g.lineTo(poly[i][0], poly[i][1]);
                    g.closePath(); g.endFill();
                  });
                }
              }
            }}
          />
          {showNameplates && viewMode === "galaxy" && nameplates.length > 0 && (
            <Container>
              {nameplates.map((plate) => (
                <Container key={`nameplate-${plate.id}`} position={[plate.x, plate.y + nameplateOffset]} scale={nameplateScale}>
                  <Text text={plate.name} anchor={[0.5, 0]} x={0} y={0} style={NAMEPLATE_STYLE} />
                </Container>
              ))}
            </Container>
          )}
          {showBodyNameplates && viewMode === "system" && (starNameplate || bodyNameplates.length > 0) && (
            <Container>
              {starNameplate && (
                <Container key="star-nameplate" position={[starNameplate.x, starNameplate.y + bodyNameplateOffset]} scale={bodyNameplateScale}>
                  <Text text={starNameplate.name} anchor={[0.5, 0]} x={0} y={0} style={NAMEPLATE_STYLE} />
                </Container>
              )}
              {bodyNameplates.map((plate) => (
                <Container key={`body-nameplate-${plate.id}`} position={[plate.x, plate.y + bodyNameplateOffset]} scale={bodyNameplateScale}>
                  <Text text={plate.name} anchor={[0.5, 0]} x={0} y={0} style={NAMEPLATE_STYLE} />
                </Container>
              ))}
            </Container>
          )}
        </Container>
      </Stage>
    </div>
  );
}
