"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { GalaxyViewport } from "../../../components/GalaxyViewport";
import { NarrativeEditor, getNarrativeEntries } from "../../../components/NarrativeEditor";
import { hexToRgb, rgbToHex } from "../../../lib/color";
import { galaxyApi } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import type {
  CelestialBody,
  CountryDefinition,
  EditMode,
  Galaxy,
  ResourceDefinition,
  Selection,
  Star,
  Timeline,
  TimelineEvent,
  ViewMode,
} from "../../../lib/types";

const POLL_INTERVAL_MS = 2500;
const AUTOSAVE_DEBOUNCE_MS = 700;
const TIMELINE_MIN_YEAR = 2200;
const TIMELINE_MAX_YEAR = 2399;
const ADMIN_EVENT_TYPE = "admin_divisions";
const COUNTRY_PROFILE_EVENT_TYPE = "country_profile";
const EMPTY_ADMIN_LEVELS: (number | null)[] = [null, null, null, null];

type AdminTimelineData = { admin_levels?: (number | null)[] };
type CountryProfileData = { name?: string; color?: [number, number, number] };

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const normalizeAdminLevels = (levels?: (number | null)[]) => {
  const normalized = [...EMPTY_ADMIN_LEVELS];
  if (Array.isArray(levels)) {
    for (let i = 0; i < normalized.length; i++) {
      const value = levels[i];
      normalized[i] = typeof value === "number" ? value : null;
    }
  }
  return normalized;
};

const adminLevelsEqual = (a: (number | null)[], b: (number | null)[]) =>
  a.length === b.length && a.every((value, idx) => value === b[idx]);

const getAdminTimelineEvents = (star: Star): TimelineEvent[] =>
  (star.timeline?.events || [])
    .filter((e) => e.type === ADMIN_EVENT_TYPE && typeof e.year === "number")
    .slice()
    .sort((a, b) => a.year - b.year);

const isBaselineAdminEvent = (event: TimelineEvent) => {
  if (event.year !== 0) return false;
  const data = (event.data || {}) as AdminTimelineData;
  return normalizeAdminLevels(data.admin_levels).every((l) => l == null);
};

const hasOnlyBaselineAdminEvent = (events: TimelineEvent[]) =>
  events.length === 1 && isBaselineAdminEvent(events[0]);

const getAdminLevelsAtYear = (star: Star, year: number) => {
  const events = getAdminTimelineEvents(star);
  if (events.length === 0 || hasOnlyBaselineAdminEvent(events))
    return normalizeAdminLevels(star.admin_levels);
  let current = normalizeAdminLevels();
  for (const event of events) {
    if (event.year > year) break;
    current = normalizeAdminLevels((event.data as AdminTimelineData).admin_levels);
  }
  return current;
};

const ensureStarTimeline = (star: Star): Timeline => {
  const events = Array.isArray(star.timeline?.events) ? [...star.timeline.events] : [];
  if (!events.some((e) => e.type === ADMIN_EVENT_TYPE && e.year === 0)) {
    events.push({ year: 0, type: ADMIN_EVENT_TYPE, data: { admin_levels: [...EMPTY_ADMIN_LEVELS] } });
  }
  return { events };
};

const createDefaultStarTimeline = (): Timeline => ({
  events: [{ year: 0, type: ADMIN_EVENT_TYPE, data: { admin_levels: [...EMPTY_ADMIN_LEVELS] } }],
});

const upsertAdminTimelineEvent = (star: Star, year: number, adminLevels: (number | null)[]) => {
  const timeline = ensureStarTimeline(star);
  const nextLevels = normalizeAdminLevels(adminLevels);
  const events = [...timeline.events];
  const existingIndex = events.findIndex((e) => e.type === ADMIN_EVENT_TYPE && e.year === year);
  if (existingIndex >= 0) {
    events[existingIndex] = { ...events[existingIndex], data: { ...(events[existingIndex].data || {}), admin_levels: nextLevels } };
  } else {
    events.push({ year, type: ADMIN_EVENT_TYPE, data: { admin_levels: nextLevels } });
  }
  return { ...star, timeline: { events } };
};

const getCountryProfileAtYear = (country: CountryDefinition, year: number) => {
  const events = (country.timeline?.events || [])
    .filter((e) => e.type === COUNTRY_PROFILE_EVENT_TYPE && typeof e.year === "number")
    .slice().sort((a, b) => a.year - b.year);
  let profile: CountryProfileData = { name: country.name, color: country.color };
  for (const event of events) {
    if (event.year > year) break;
    const data = (event.data || {}) as CountryProfileData;
    if (typeof data.name === "string") profile.name = data.name;
    if (Array.isArray(data.color)) profile.color = data.color as [number, number, number];
  }
  return profile;
};

const upsertCountryProfileEvent = (country: CountryDefinition, year: number, updates: CountryProfileData) => {
  const events = Array.isArray(country.timeline?.events) ? [...country.timeline.events] : [];
  const existingIndex = events.findIndex((e) => e.type === COUNTRY_PROFILE_EVENT_TYPE && e.year === year);
  const current = getCountryProfileAtYear(country, year);
  const nextData = { ...current, ...updates };
  if (existingIndex >= 0) {
    events[existingIndex] = { ...events[existingIndex], data: { ...(events[existingIndex].data || {}), ...updates } };
  } else {
    events.push({ year, type: COUNTRY_PROFILE_EVENT_TYPE, data: nextData });
  }
  return { ...country, timeline: { events } };
};

const getCountryBorderRecency = (stars: Star[], year: number) => {
  const recency = new Map<number, number>();
  stars.forEach((star) => {
    const events = getAdminTimelineEvents(star);
    if (events.length === 0 || hasOnlyBaselineAdminEvent(events)) {
      const fallbackCountry = normalizeAdminLevels(star.admin_levels)[0];
      if (fallbackCountry != null) {
        recency.set(fallbackCountry, Math.max(recency.get(fallbackCountry) ?? -Infinity, TIMELINE_MIN_YEAR));
      }
      return;
    }
    let previousCountry: number | null = null;
    for (const event of events) {
      if (event.year > year) break;
      const levels = normalizeAdminLevels((event.data as AdminTimelineData).admin_levels);
      const countryId = levels[0];
      if (countryId !== previousCountry) {
        if (previousCountry != null) recency.set(previousCountry, Math.max(recency.get(previousCountry) ?? -Infinity, event.year));
        if (countryId != null) recency.set(countryId, Math.max(recency.get(countryId) ?? -Infinity, event.year));
        previousCountry = countryId;
      }
    }
  });
  return recency;
};

const SAVE_LABELS: Record<string, string> = {
  idle: "Ready",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  saved: "All changes saved",
  error: "Save failed — retrying on next edit",
};

function SaveStatus({ state }: { state: "idle" | "unsaved" | "saving" | "saved" | "error" }) {
  return (
    <span className={`save-status ${state}`} aria-live="polite">
      <span className="dot" />
      {SAVE_LABELS[state]}
    </span>
  );
}

export default function ProjectEditorPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const api = useMemo(() => galaxyApi(projectId), [projectId]);

  const [galaxy, setGalaxy] = useState<Galaxy | undefined>();
  const [selection, setSelection] = useState<Selection | undefined>();
  const [viewMode, setViewMode] = useState<ViewMode>("galaxy");
  const [editMode, setEditMode] = useState<EditMode>("view");
  const [selectedStar, setSelectedStar] = useState<number | undefined>();
  const [editedStar, setEditedStar] = useState<Star | undefined>();
  const [editedBody, setEditedBody] = useState<CelestialBody | undefined>();
  const [resourceDefs, setResourceDefs] = useState<ResourceDefinition[]>([]);
  const [countryDefs, setCountryDefs] = useState<CountryDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "unsaved" | "saving" | "saved" | "error">("idle");
  const [showCodex, setShowCodex] = useState(false);
  const [overviewDraft, setOverviewDraft] = useState("");
  const [adminDraft, setAdminDraft] = useState<Record<number, string>>({});
  const [newDivisionName, setNewDivisionName] = useState("");
  const [newBodyName, setNewBodyName] = useState("");
  const [newBodyType, setNewBodyType] = useState("terrestrial");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; type: "empty" | "star" | "lane"; id?: number } | null>(null);
  const [addingHyperlane, setAddingHyperlane] = useState(false);
  const [hyperlaneFrom, setHyperlaneFrom] = useState<number | null>(null);
  const [galaxySelection, setGalaxySelection] = useState<{ type: "star" | "lane"; id: number } | null>(null);
  const [selectedAdminForPaint, setSelectedAdminForPaint] = useState<number | null>(null);
  const [adminFocus, setAdminFocus] = useState<(number | null)[]>([]);
  const [selectedStarSignature, setSelectedStarSignature] = useState<{ x: number; y: number } | null>(null);
  const [modal, setModal] = useState<{ title: string; message: string } | null>(null);
  const [timelineYear, setTimelineYear] = useState<number>(TIMELINE_MIN_YEAR);
  const [timelineInput, setTimelineInput] = useState<string>(String(TIMELINE_MIN_YEAR));
  const [activeCountryTimeline, setActiveCountryTimeline] = useState<number | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);
  const pollInFlight = useRef(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const suppressAutosaveRef = useRef(false);
  const countriesSaveRef = useRef<NodeJS.Timeout | null>(null);
  const overviewSaveRef = useRef<NodeJS.Timeout | null>(null);

  const adminLevelsByStar = useMemo(() => {
    if (!galaxy) return [];
    return galaxy.stars.map((star) => getAdminLevelsAtYear(star, timelineYear));
  }, [galaxy, timelineYear]);

  const displayCountryDefs = useMemo(() => {
    return countryDefs.map((country) => {
      const profile = getCountryProfileAtYear(country, timelineYear);
      return {
        ...country,
        name: typeof profile.name === "string" ? profile.name : country.name,
        color: Array.isArray(profile.color) ? profile.color : country.color,
      };
    });
  }, [countryDefs, timelineYear]);

  const countryBorderRecency = useMemo(() =>
    getCountryBorderRecency(galaxy?.stars || [], timelineYear), [galaxy, timelineYear]);

  // History markers shown on the timeline for the currently-focused entity.
  const timelineMarkers = useMemo<number[]>(() => {
    let events: TimelineEvent[] = [];
    if (viewMode === "system" && editedStar) {
      events = editedStar.timeline?.events || [];
    } else if (editMode === "political" && activeCountryTimeline != null) {
      events = countryDefs[activeCountryTimeline]?.timeline?.events || [];
    }
    const years = getNarrativeEntries(events).map((e) => e.event.year);
    return Array.from(new Set(years)).filter((y) => y >= TIMELINE_MIN_YEAR && y <= TIMELINE_MAX_YEAR);
  }, [viewMode, editedStar, editMode, activeCountryTimeline, countryDefs]);

  useEffect(() => { setTimelineInput(String(timelineYear)); }, [timelineYear]);
  useEffect(() => { if (!showCodex) setOverviewDraft(galaxy?.overview ?? ""); }, [galaxy?.overview, showCodex]);

  const getDivisionOptions = (level: number, adminLevels: (number | null)[]): string[] => {
    if (level === 0) return displayCountryDefs.map((c) => c.name);
    if (level === 1) { const ci = adminLevels[0]; if (ci != null) return displayCountryDefs[ci].sectors.map((s) => s.name); }
    if (level === 2) { const ci = adminLevels[0], si = adminLevels[1]; if (ci != null && si != null) return displayCountryDefs[ci].sectors[si].provinces.map((p) => p.name); }
    if (level === 3) { const ci = adminLevels[0], si = adminLevels[1], pi = adminLevels[2]; if (ci != null && si != null && pi != null) return displayCountryDefs[ci].sectors[si].provinces[pi].clusters.map((c) => c.name); }
    return [];
  };

  const makeRandomColor = (): [number, number, number] => [
    Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256),
  ];

  const commitTimelineInput = useCallback(() => {
    const parsed = Number.parseInt(timelineInput, 10);
    if (Number.isNaN(parsed)) { setTimelineInput(String(timelineYear)); return; }
    setTimelineYear(clampNumber(parsed, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR));
  }, [timelineInput, timelineYear]);

  const buildEditableStar = useCallback((star?: Star) => {
    if (!star) return undefined;
    const timeline = ensureStarTimeline(star);
    const adminLevels = getAdminLevelsAtYear({ ...star, timeline }, timelineYear);
    return { ...star, timeline, admin_levels: adminLevels };
  }, [timelineYear]);

  const saveCountries = useCallback(async (countries: CountryDefinition[]) => {
    setSaveState("saving");
    try { await api.updateCountries(countries); setSaveState("saved"); }
    catch (err) { console.error(err); setStatus("Failed to save countries."); setSaveState("error"); }
  }, [api]);

  const queueSaveCountries = useCallback((countries: CountryDefinition[]) => {
    setSaveState("unsaved");
    if (countriesSaveRef.current) clearTimeout(countriesSaveRef.current);
    countriesSaveRef.current = setTimeout(() => saveCountries(countries), AUTOSAVE_DEBOUNCE_MS);
  }, [saveCountries]);

  const saveOverview = useCallback(async (overview: string) => {
    setSaveState("saving");
    try { await api.updateOverview(overview); setSaveState("saved"); }
    catch (err) { console.error(err); setStatus("Failed to save codex."); setSaveState("error"); }
  }, [api]);

  const queueSaveOverview = useCallback((overview: string) => {
    setSaveState("unsaved");
    if (overviewSaveRef.current) clearTimeout(overviewSaveRef.current);
    overviewSaveRef.current = setTimeout(() => saveOverview(overview), AUTOSAVE_DEBOUNCE_MS);
  }, [saveOverview]);

  const updateStarOnServer = useCallback(async (starId: number, star: Star, oldGalaxy?: Galaxy) => {
    setSaveState("saving");
    try {
      await api.updateStar(starId, star);
      setSaveState("saved");
    } catch (err) {
      console.error(err); setStatus("Failed to save star."); setSaveState("error");
      if (oldGalaxy) { setGalaxy(oldGalaxy); if (selectedStar === starId) setEditedStar(buildEditableStar(oldGalaxy.stars[starId])); }
    }
  }, [api, selectedStar, buildEditableStar]);

  const saveStar = useCallback(async () => {
    if (!galaxy || selectedStar === undefined || !editedStar) return;
    const oldGalaxy = galaxy;
    const currentStar = galaxy.stars[selectedStar];
    const currentAdminLevels = getAdminLevelsAtYear(currentStar, timelineYear);
    const nextAdminLevels = normalizeAdminLevels(editedStar.admin_levels);
    let starToSave = { ...editedStar, admin_levels: nextAdminLevels, timeline: ensureStarTimeline(editedStar) };
    if (!adminLevelsEqual(currentAdminLevels, nextAdminLevels))
      starToSave = upsertAdminTimelineEvent(starToSave, timelineYear, nextAdminLevels);
    const updatedGalaxy = { ...galaxy, stars: [...galaxy.stars] };
    updatedGalaxy.stars[selectedStar] = starToSave;
    setGalaxy(updatedGalaxy);
    suppressAutosaveRef.current = true;
    setEditedStar(starToSave);
    updateStarOnServer(selectedStar, starToSave, oldGalaxy);
  }, [galaxy, selectedStar, editedStar, timelineYear, updateStarOnServer]);

  useEffect(() => {
    if (suppressAutosaveRef.current) { suppressAutosaveRef.current = false; return; }
    if (!editedStar) return;
    setSaveState("unsaved");
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => { saveStar(); }, AUTOSAVE_DEBOUNCE_MS);
    return () => { if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current); };
  }, [editedStar, saveStar]);

  useEffect(() => { setNewDivisionName(""); }, [adminFocus]);
  useEffect(() => { if (adminFocus.length !== 0 && activeCountryTimeline !== null) setActiveCountryTimeline(null); }, [adminFocus, activeCountryTimeline]);
  useEffect(() => { if (activeCountryTimeline != null && activeCountryTimeline >= countryDefs.length) setActiveCountryTimeline(null); }, [activeCountryTimeline, countryDefs.length]);
  useEffect(() => { if (editMode !== "political" || viewMode !== "galaxy") setActiveCountryTimeline(null); }, [editMode, viewMode]);
  useEffect(() => { setNewBodyName(""); setNewBodyType("terrestrial"); }, [selectedStar]);

  const addStarOnServer = useCallback(async (star: Star, width: number, height: number, oldGalaxy?: Galaxy) => {
    setLoading(true);
    try { await api.addStar(star, width, height); setStatus("Star added."); }
    catch (err) { console.error(err); setStatus("Failed to add star."); if (oldGalaxy) setGalaxy(oldGalaxy); }
    finally { setLoading(false); }
  }, [api]);

  const removeStarOnServer = useCallback(async (starId: number, oldGalaxy?: Galaxy) => {
    setLoading(true);
    try { await api.deleteStar(starId); setStatus("Star removed."); }
    catch (err) { console.error(err); setStatus("Failed to remove star."); if (oldGalaxy) setGalaxy(oldGalaxy); }
    finally { setLoading(false); }
  }, [api]);

  const addHyperlaneOnServer = useCallback(async (a: number, b: number, oldGalaxy?: Galaxy) => {
    setLoading(true);
    try { await api.addHyperlane(a, b); setStatus("Hyperlane added."); }
    catch (err) { console.error(err); setStatus("Failed to add hyperlane."); if (oldGalaxy) setGalaxy(oldGalaxy); }
    finally { setLoading(false); }
  }, [api]);

  const removeHyperlaneOnServer = useCallback(async (laneId: number, oldGalaxy?: Galaxy) => {
    setLoading(true);
    try { await api.deleteHyperlane(laneId); setStatus("Hyperlane removed."); }
    catch (err) { console.error(err); setStatus("Failed to remove hyperlane."); if (oldGalaxy) setGalaxy(oldGalaxy); }
    finally { setLoading(false); }
  }, [api]);

  const handleDeselect = useCallback(() => {
    setSelection(undefined); setViewMode("galaxy"); setSelectedStar(undefined);
    setSelectedStarSignature(null); setEditedStar(undefined); setEditedBody(undefined); setAdminDraft({});
  }, []);

  const refreshGalaxy = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    const hasLocalStarEdits = editedStar && selectedStar !== undefined && galaxy && JSON.stringify(editedStar) !== JSON.stringify(galaxy.stars[selectedStar]);
    const hasLocalEdits = hasLocalStarEdits;
    if (!silent) setLoading(true);
    try {
      const data = await api.get();
      const normalizedGalaxy = {
        ...data.galaxy,
        stars: (data.galaxy?.stars || []).map((star: Star) => ({ ...star, timeline: ensureStarTimeline(star) })),
      };
      setGalaxy(normalizedGalaxy);
      setResourceDefs(data.resources || []);
      const fixedCountryDefs = (data.countries || []).map((country: any) => {
        const fallbackColor = Array.isArray(country.color) ? country.color : [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)];
        const timelineEvents = Array.isArray(country.timeline?.events) ? [...country.timeline.events] : [];
        if (!timelineEvents.some((e: any) => e.type === COUNTRY_PROFILE_EVENT_TYPE)) {
          timelineEvents.push({ year: TIMELINE_MIN_YEAR, type: COUNTRY_PROFILE_EVENT_TYPE, data: { name: country.name, color: fallbackColor } });
        }
        return {
          ...country, color: fallbackColor, timeline: { events: timelineEvents },
          sectors: (Array.isArray(country.sectors) ? country.sectors : []).map((sector: any) => ({
            ...sector, color: sector.color || [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)],
            provinces: sector.provinces.map((province: any) => ({
              ...province, color: province.color || [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)],
              clusters: province.clusters.map((cluster: any) => ({ ...cluster, color: cluster.color || [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)] })),
            })),
          })),
        };
      });
      setCountryDefs(fixedCountryDefs);
      if (!silent) setStatus("Galaxy loaded.");
      if (selectedStar !== undefined) {
        const serverStar = normalizedGalaxy.stars[selectedStar];
        const signature = selectedStarSignature;
        const signatureMismatch = signature && serverStar ? serverStar.x !== signature.x || serverStar.y !== signature.y : false;
        if (!serverStar || signatureMismatch) {
          const matchIndex = signature ? normalizedGalaxy.stars.findIndex((star: Star) => star.x === signature.x && star.y === signature.y) : -1;
          if (matchIndex >= 0) {
            if (selectedStar !== matchIndex) { setSelectedStar(matchIndex); if (selection?.type === "star") setSelection({ type: "star", id: matchIndex }); if (galaxySelection?.type === "star" && galaxySelection.id === selectedStar) setGalaxySelection({ type: "star", id: matchIndex }); }
            if (viewMode === "system" && !hasLocalEdits) { suppressAutosaveRef.current = true; setEditedStar(buildEditableStar(normalizedGalaxy.stars[matchIndex])); }
          } else {
            if (viewMode === "system") setModal({ title: "System deleted", message: "The system you were viewing was removed." });
            handleDeselect();
          }
        } else {
          if (!signature) setSelectedStarSignature({ x: serverStar.x, y: serverStar.y });
          if (viewMode === "system" && !hasLocalEdits) { suppressAutosaveRef.current = true; setEditedStar(buildEditableStar(serverStar)); }
        }
      }
    } catch (err) {
      console.error(err);
      if (!silent) setStatus("Failed to load galaxy.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [api, editedStar, galaxy, galaxySelection, handleDeselect, selectedStar, selectedStarSignature, selection, viewMode, buildEditableStar]);

  useEffect(() => {
    if (!authLoading) {
      if (!user) { router.push("/login"); return; }
      refreshGalaxy();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user]);

  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      if (document.visibilityState !== "visible" || pollInFlight.current) return;
      pollInFlight.current = true;
      refreshGalaxy({ silent: true }).finally(() => { pollInFlight.current = false; });
    }, POLL_INTERVAL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [refreshGalaxy]);

  useEffect(() => {
    if (selection?.type === "body" && editedStar) {
      const current = editedStar.bodies[selection.bodyIdx];
      if (!current) { setSelection({ type: "star", id: selection.starId }); setEditedBody(undefined); return; }
      if (editedBody && JSON.stringify(editedBody) !== JSON.stringify(current)) return;
      setEditedBody({ ...current });
    } else {
      setEditedBody(undefined);
    }
  }, [selection, editedStar, editedBody]);

  const handleContextMenu = useCallback((type: "empty" | "star" | "lane", clientX: number, clientY: number, id?: number) => {
    setContextMenu({ x: clientX, y: clientY, type, id });
  }, []);

  const handleGalaxyClick = useCallback(async (type: "empty" | "star" | "lane", shiftKey: boolean, id?: number, position?: { x: number; y: number }) => {
    if (addingHyperlane && type === "star" && id !== undefined && hyperlaneFrom !== null && id !== hyperlaneFrom) {
      if (!galaxy) return;
      const oldGalaxy = galaxy;
      setGalaxy({ ...galaxy, hyperlanes: [...galaxy.hyperlanes, { a: hyperlaneFrom, b: id }] });
      addHyperlaneOnServer(hyperlaneFrom, id, oldGalaxy);
      setAddingHyperlane(false); setHyperlaneFrom(null);
    } else if (editMode === "political" && selectedAdminForPaint !== null && type === "star" && id !== undefined) {
      if (!galaxy) return;
      const oldGalaxy = galaxy;
      const newStars = [...galaxy.stars];
      const targetStar = newStars[id];
      const currentLevels = normalizeAdminLevels(adminLevelsByStar[id] || targetStar.admin_levels);
      const nextLevels = [...currentLevels];
      nextLevels[adminFocus.length] = selectedAdminForPaint;
      for (let i = adminFocus.length + 1; i < 4; i++) nextLevels[i] = null;
      if (adminLevelsEqual(currentLevels, nextLevels)) return;
      let updatedStar = { ...targetStar, admin_levels: nextLevels };
      updatedStar = upsertAdminTimelineEvent(updatedStar, timelineYear, nextLevels);
      newStars[id] = updatedStar;
      setGalaxy({ ...galaxy, stars: newStars });
      if (selectedStar === id) { suppressAutosaveRef.current = true; setEditedStar(buildEditableStar(updatedStar)); }
      updateStarOnServer(id, updatedStar, oldGalaxy);
    } else if (editMode === "geography" && shiftKey && type === "empty") {
      if (!galaxy || !position) return;
      const oldGalaxy = galaxy;
      const x = Math.round(position.x), y = Math.round(position.y);
      let newWidth = galaxy.width, newHeight = galaxy.height;
      if (x < 0) newWidth = Math.max(newWidth, galaxy.width - x + 100);
      else if (x >= galaxy.width) newWidth = Math.max(newWidth, x + 100);
      if (y < 0) newHeight = Math.max(newHeight, galaxy.height - y + 100);
      else if (y >= galaxy.height) newHeight = Math.max(newHeight, y + 100);
      const tempStar = { x, y, name: "", description: "", star_type: "G" as const, admin_levels: [null, null, null, null], bodies: [], timeline: createDefaultStarTimeline() };
      const tempGalaxy = { ...galaxy, width: newWidth, height: newHeight, stars: [...galaxy.stars, tempStar] };
      try {
        const profile: any = await api.generateSystem(tempGalaxy, galaxy.stars.length);
        const generatedName = typeof profile.name === "string" ? profile.name.trim() : "";
        const newStar: Star = {
          x, y,
          name: generatedName || `Star ${galaxy.stars.length + 1}`,
          description: `A ${profile.classification} type star`,
          star_type: profile.classification,
          admin_levels: [null, null, null, null],
          timeline: createDefaultStarTimeline(),
          bodies: profile.bodies.map((body: any, idx: number) => {
            const rawName = typeof body.name === "string" ? body.name.trim() : "";
            let name = rawName || `Body ${idx + 1}`;
            if (body.type === "asteroid_belt" && !name.endsWith(" Belt")) name = `${name} Belt`;
            return { name, type: body.type, distance_au: body.dist_au, angle_deg: 0.0, radius_km: 1000.0 };
          }),
        };
        setGalaxy({ ...galaxy, width: newWidth, height: newHeight, stars: [...galaxy.stars, newStar] });
        addStarOnServer(newStar, newWidth, newHeight, oldGalaxy);
      } catch {
        const newStar = { x, y, name: `Star ${galaxy.stars.length + 1}`, description: "", star_type: "G" as const, admin_levels: [null, null, null, null], bodies: [], timeline: createDefaultStarTimeline() };
        setGalaxy({ ...galaxy, width: newWidth, height: newHeight, stars: [...galaxy.stars, newStar] });
        addStarOnServer(newStar, newWidth, newHeight, oldGalaxy);
      }
    } else {
      if (type === "star" || type === "lane") setGalaxySelection({ type, id: id! });
      else setGalaxySelection(null);
      setAddingHyperlane(false); setHyperlaneFrom(null);
    }
  }, [addingHyperlane, hyperlaneFrom, editMode, selectedAdminForPaint, adminFocus, galaxy, adminLevelsByStar, timelineYear, buildEditableStar, addHyperlaneOnServer, updateStarOnServer, addStarOnServer, selectedStar, api]);

  const handleGalaxyKeyDown = useCallback((key: string) => {
    if (key === "Delete" && galaxySelection && galaxy) {
      if (galaxySelection.type === "star") {
        const oldGalaxy = galaxy;
        const newGalaxy = { ...galaxy };
        newGalaxy.stars = galaxy.stars.filter((_, i) => i !== galaxySelection.id);
        newGalaxy.hyperlanes = galaxy.hyperlanes.filter((l) => l.a !== galaxySelection.id && l.b !== galaxySelection.id).map((l) => ({ a: l.a > galaxySelection.id ? l.a - 1 : l.a, b: l.b > galaxySelection.id ? l.b - 1 : l.b }));
        setGalaxy(newGalaxy);
        removeStarOnServer(galaxySelection.id, oldGalaxy);
      } else if (galaxySelection.type === "lane") {
        const oldGalaxy = galaxy;
        setGalaxy({ ...galaxy, hyperlanes: galaxy.hyperlanes.filter((_, i) => i !== galaxySelection.id) });
        removeHyperlaneOnServer(galaxySelection.id, oldGalaxy);
      }
      setGalaxySelection(null);
    }
  }, [galaxySelection, galaxy, removeStarOnServer, removeHyperlaneOnServer]);

  const getDivisionName = (level: number, adminLevels: (number | null)[]): string => {
    if (level === 0) { const i = adminLevels[0]; return i != null ? displayCountryDefs[i].name : ""; }
    if (level === 1) { const ci = adminLevels[0], si = adminLevels[1]; return ci != null && si != null ? displayCountryDefs[ci].sectors[si].name : ""; }
    if (level === 2) { const ci = adminLevels[0], si = adminLevels[1], pi = adminLevels[2]; return ci != null && si != null && pi != null ? displayCountryDefs[ci].sectors[si].provinces[pi].name : ""; }
    if (level === 3) { const ci = adminLevels[0], si = adminLevels[1], pi = adminLevels[2], cli = adminLevels[3]; return ci != null && si != null && pi != null && cli != null ? displayCountryDefs[ci].sectors[si].provinces[pi].clusters[cli].name : ""; }
    return "";
  };

  const handleAdminConfirm = useCallback((level: number, value: string) => {
    if (!editedStar) return;
    const options = getDivisionOptions(level, editedStar.admin_levels);
    if (value && options.indexOf(value) === -1) {
      if (confirm(`Create new ${["Country", "Sector", "Province", "Cluster"][level].toLowerCase()} "${value}"?`)) {
        const newDefs = [...countryDefs];
        if (level === 0) {
          const color = makeRandomColor();
          newDefs.push({ name: value, color, sectors: [], timeline: { events: [{ year: timelineYear, type: COUNTRY_PROFILE_EVENT_TYPE, data: { name: value, color } }] } });
          const newLevels = [...editedStar.admin_levels]; newLevels[0] = newDefs.length - 1; newLevels[1] = null; newLevels[2] = null; newLevels[3] = null;
          setEditedStar({ ...editedStar, admin_levels: newLevels });
        } else if (level === 1) {
          const cIdx = editedStar.admin_levels[0];
          if (cIdx != null) { newDefs[cIdx].sectors.push({ name: value, color: makeRandomColor(), provinces: [] }); const newLevels = [...editedStar.admin_levels]; newLevels[1] = newDefs[cIdx].sectors.length - 1; newLevels[2] = null; newLevels[3] = null; setEditedStar({ ...editedStar, admin_levels: newLevels }); }
        } else if (level === 2) {
          const cIdx = editedStar.admin_levels[0], sIdx = editedStar.admin_levels[1];
          if (cIdx != null && sIdx != null) { newDefs[cIdx].sectors[sIdx].provinces.push({ name: value, color: makeRandomColor(), clusters: [] }); const newLevels = [...editedStar.admin_levels]; newLevels[2] = newDefs[cIdx].sectors[sIdx].provinces.length - 1; newLevels[3] = null; setEditedStar({ ...editedStar, admin_levels: newLevels }); }
        } else if (level === 3) {
          const cIdx = editedStar.admin_levels[0], sIdx = editedStar.admin_levels[1], pIdx = editedStar.admin_levels[2];
          if (cIdx != null && sIdx != null && pIdx != null) { newDefs[cIdx].sectors[sIdx].provinces[pIdx].clusters.push({ name: value, color: makeRandomColor() }); const newLevels = [...editedStar.admin_levels]; newLevels[3] = newDefs[cIdx].sectors[sIdx].provinces[pIdx].clusters.length - 1; setEditedStar({ ...editedStar, admin_levels: newLevels }); }
        }
        setCountryDefs(newDefs); saveCountries(newDefs);
      } else {
        const newLevels = [...editedStar.admin_levels]; newLevels[level] = null;
        for (let i = level + 1; i <= 3; i++) newLevels[i] = null;
        setEditedStar({ ...editedStar, admin_levels: newLevels });
      }
    }
    setAdminDraft((d) => { const copy = { ...d }; delete copy[level]; return copy; });
  }, [editedStar, countryDefs, saveCountries, timelineYear]);

  const addAdminDivision = useCallback(() => {
    const name = newDivisionName.trim();
    if (!name) return;
    const level = adminFocus.length;
    const newDefs = [...countryDefs];
    let newIndex: number | null = null;
    if (level === 0) {
      if (displayCountryDefs.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) return;
      const color = makeRandomColor();
      newDefs.push({ name, color, sectors: [], timeline: { events: [{ year: timelineYear, type: COUNTRY_PROFILE_EVENT_TYPE, data: { name, color } }] } });
      newIndex = newDefs.length - 1;
    } else if (level === 1) {
      const cIdx = adminFocus[0]; if (cIdx == null || !newDefs[cIdx]) return;
      newDefs[cIdx].sectors.push({ name, color: makeRandomColor(), provinces: [] }); newIndex = newDefs[cIdx].sectors.length - 1;
    } else if (level === 2) {
      const cIdx = adminFocus[0], sIdx = adminFocus[1]; if (cIdx == null || sIdx == null || !newDefs[cIdx]?.sectors?.[sIdx]) return;
      newDefs[cIdx].sectors[sIdx].provinces.push({ name, color: makeRandomColor(), clusters: [] }); newIndex = newDefs[cIdx].sectors[sIdx].provinces.length - 1;
    } else if (level === 3) {
      const cIdx = adminFocus[0], sIdx = adminFocus[1], pIdx = adminFocus[2]; if (cIdx == null || sIdx == null || pIdx == null || !newDefs[cIdx]?.sectors?.[sIdx]?.provinces?.[pIdx]) return;
      newDefs[cIdx].sectors[sIdx].provinces[pIdx].clusters.push({ name, color: makeRandomColor() }); newIndex = newDefs[cIdx].sectors[sIdx].provinces[pIdx].clusters.length - 1;
    } else return;
    setCountryDefs(newDefs); saveCountries(newDefs);
    if (newIndex != null) setSelectedAdminForPaint(newIndex);
    setNewDivisionName("");
  }, [adminFocus, countryDefs, displayCountryDefs, newDivisionName, saveCountries, timelineYear]);

  const addBodyToStar = useCallback(() => {
    if (!editedStar || selectedStar === undefined) return;
    const name = newBodyName.trim() || `Body ${editedStar.bodies.length + 1}`;
    const maxDistance = editedStar.bodies.reduce((acc, body) => Math.max(acc, body.distance_au), 0);
    const newBody: CelestialBody = { name, type: newBodyType, distance_au: Math.max(0.3, maxDistance + 0.5), angle_deg: 0, radius_km: 1000, lore: "" };
    const newBodies = [...editedStar.bodies, newBody];
    setEditedStar({ ...editedStar, bodies: newBodies });
    syncCanvasStar({ ...editedStar, bodies: newBodies });
    setSelection({ type: "body", starId: selectedStar, bodyIdx: newBodies.length - 1 });
    setNewBodyName("");
  }, [editedStar, selectedStar, newBodyName, newBodyType]);

  // ── Local-only field updaters (persisted by the debounced autosave) ──────────
  // Mirror a structural change onto the galaxy immediately so the canvas stays
  // in sync (text edits stay editedStar-only and flush via autosave).
  const syncCanvasStar = useCallback((nextStar: Star) => {
    setGalaxy((prev) => {
      if (!prev || selectedStar == null) return prev;
      const stars = [...prev.stars];
      stars[selectedStar] = nextStar;
      return { ...prev, stars };
    });
  }, [selectedStar]);

  const patchEditedStar = useCallback((patch: Partial<Star>) => {
    setEditedStar((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const patchEditedBody = useCallback((patch: Partial<CelestialBody>) => {
    if (!editedStar || selection?.type !== "body") return;
    const idx = selection.bodyIdx;
    if (!editedStar.bodies[idx]) return;
    const nextBody = { ...editedStar.bodies[idx], ...patch };
    const bodies = [...editedStar.bodies];
    bodies[idx] = nextBody;
    setEditedBody(nextBody);
    setEditedStar({ ...editedStar, bodies });
  }, [editedStar, selection]);

  const setStarTimelineEvents = useCallback((events: TimelineEvent[]) => {
    setEditedStar((prev) => (prev ? { ...prev, timeline: { events } } : prev));
  }, []);

  const handleSelect = useCallback((sel: Selection) => {
    setSelection(sel);
    if (sel.type === "star") {
      setSelectedStar(sel.id);
      const star = galaxy?.stars[sel.id];
      if (star) setSelectedStarSignature({ x: star.x, y: star.y });
      else setSelectedStarSignature(null);
      if (editMode !== "geography" && editMode !== "political") {
        setViewMode("system");
        suppressAutosaveRef.current = true;
        setEditedStar(buildEditableStar(star));
      }
      setAdminDraft({});
    }
  }, [galaxy, editMode, buildEditableStar]);

  const currentAdminLabel = ["Country", "Sector", "Province", "Cluster"][adminFocus.length] ?? "Division";
  const countrySearchTerm = adminFocus.length === 0 ? newDivisionName.trim().toLowerCase() : "";
  const isDuplicateCountryName = adminFocus.length === 0 && countrySearchTerm.length > 0 && displayCountryDefs.some((c) => c.name.trim().toLowerCase() === countrySearchTerm);
  const canAddDivision = newDivisionName.trim().length > 0 && !(adminFocus.length === 0 && isDuplicateCountryName);
  const activeCountry = activeCountryTimeline != null ? countryDefs[activeCountryTimeline] : undefined;
  const activeCountryDisplay = activeCountryTimeline != null ? displayCountryDefs[activeCountryTimeline] : undefined;
  const activeCountryProfileEvents = useMemo(() => {
    if (activeCountryTimeline == null) return [];
    const country = countryDefs[activeCountryTimeline];
    if (!country) return [];
    return (Array.isArray(country.timeline?.events) ? country.timeline.events : [])
      .map((event, timelineIndex) => ({ event, timelineIndex }))
      .filter(({ event }) => event.type === COUNTRY_PROFILE_EVENT_TYPE)
      .sort((a, b) => a.event.year - b.event.year);
  }, [countryDefs, activeCountryTimeline]);

  const isReadOnly = !user || (galaxy && !['owner', 'write'].includes('write')); // always allow edit if logged in with access

  return (
    <div className="app">
      {/* Top toolbar */}
      <div className="editor-topbar">
        <span className="brand">GalaxyForge</span>
        <Link href="/projects"><button className="btn btn-sm btn-ghost">← Projects</button></Link>
        <Link href={`/projects/${projectId}/settings`}><button className="btn btn-sm btn-ghost">Settings</button></Link>
        <div className="topbar-divider" />
        <div className="seg" role="tablist" aria-label="Edit mode">
          {(["view", "geography", "political"] as EditMode[]).map((mode) => (
            <button
              key={mode}
              className={editMode === mode ? "active" : ""}
              title={mode === "view" ? "Read & explore" : mode === "geography" ? "Place stars & hyperlanes (shift-click to add)" : "Paint political borders"}
              onClick={() => setEditMode(mode)}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
        <button
          className={`btn btn-sm ${showCodex ? "" : "btn-ghost"}`}
          onClick={() => { setShowCodex((s) => !s); if (!showCodex) handleDeselect(); }}
        >
          📖 Codex
        </button>
        <div className="topbar-spacer" />
        <SaveStatus state={saveState} />
      </div>

      {/* Viewport */}
      <div className="editor-stage">
        <GalaxyViewport
          galaxy={galaxy}
          selection={selection}
          onSelect={handleSelect}
          onDeselect={handleDeselect}
          viewMode={viewMode}
          editMode={editMode}
          resourceDefs={resourceDefs}
          countryDefs={displayCountryDefs}
          selectedStar={selectedStar}
          onContextMenu={handleContextMenu}
          onGalaxyClick={handleGalaxyClick}
          onGalaxyKeyDown={handleGalaxyKeyDown}
          addingHyperlane={addingHyperlane}
          galaxySelection={galaxySelection}
          selectedAdminForPaint={selectedAdminForPaint}
          adminFocus={adminFocus}
          adminLevelsByStar={adminLevelsByStar}
        />
      </div>

      {/* Context menu */}
      {contextMenu && (
        <div
          className="ctx-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseLeave={() => setContextMenu(null)}
        >
          {contextMenu.type === "star" && editMode === "geography" && (
            <>
              <button onClick={() => {
                if (!galaxy || contextMenu.id === undefined) return;
                const oldGalaxy = galaxy;
                const newGalaxy = { ...galaxy, stars: galaxy.stars.filter((_, i) => i !== contextMenu.id), hyperlanes: galaxy.hyperlanes.filter((l) => l.a !== contextMenu.id && l.b !== contextMenu.id).map((l) => ({ a: l.a > contextMenu.id! ? l.a - 1 : l.a, b: l.b > contextMenu.id! ? l.b - 1 : l.b })) };
                setGalaxy(newGalaxy); removeStarOnServer(contextMenu.id, oldGalaxy); setContextMenu(null);
              }}>Remove star</button>
              <button onClick={() => { setAddingHyperlane(true); setHyperlaneFrom(contextMenu.id!); setContextMenu(null); }}>Add hyperlane</button>
            </>
          )}
          {contextMenu.type === "lane" && editMode === "geography" && (
            <button onClick={() => {
              if (!galaxy || contextMenu.id === undefined) return;
              const oldGalaxy = galaxy;
              setGalaxy({ ...galaxy, hyperlanes: galaxy.hyperlanes.filter((_, i) => i !== contextMenu.id) });
              removeHyperlaneOnServer(contextMenu.id, oldGalaxy); setContextMenu(null);
            }}>Remove hyperlane</button>
          )}
          {contextMenu.type === "star" && editMode === "political" && (
            <button onClick={() => {
              if (!galaxy || contextMenu.id === undefined) return;
              const oldGalaxy = galaxy;
              const newStars = [...galaxy.stars];
              const targetStar = newStars[contextMenu.id];
              const currentLevels = normalizeAdminLevels(adminLevelsByStar[contextMenu.id] || targetStar.admin_levels);
              const nextLevels = normalizeAdminLevels();
              if (adminLevelsEqual(currentLevels, nextLevels)) { setContextMenu(null); return; }
              let updatedStar = upsertAdminTimelineEvent({ ...targetStar, admin_levels: nextLevels }, timelineYear, nextLevels);
              newStars[contextMenu.id] = updatedStar;
              setGalaxy({ ...galaxy, stars: newStars });
              if (selectedStar === contextMenu.id) { suppressAutosaveRef.current = true; setEditedStar(buildEditableStar(updatedStar)); }
              updateStarOnServer(contextMenu.id, updatedStar, oldGalaxy); setContextMenu(null);
            }}>Unassign admin</button>
          )}
        </div>
      )}

      {/* Modal */}
      {modal && (
        <div className="modal-backdrop">
          <div className="panel" style={{ maxWidth: "380px", width: "90%" }}>
            <h3 style={{ marginBottom: "8px" }}>{modal.title}</h3>
            <p style={{ marginBottom: "16px", color: "var(--muted)" }}>{modal.message}</p>
            <button onClick={() => setModal(null)}>OK</button>
          </div>
        </div>
      )}

      {/* Political editor dock */}
      {viewMode === "galaxy" && editMode === "political" && !showCodex && (
        <div className="dock left">
          <div className="dock-header">
            <div>
              <h3>Political Editor</h3>
              <div className="sub">
                {adminFocus.length === 0 ? "Countries" : `${currentAdminLabel}s`}
                {selectedAdminForPaint !== null && " · click stars to paint"}
              </div>
            </div>
            {adminFocus.length > 0 && <button className="btn btn-sm btn-ghost" onClick={() => setAdminFocus(adminFocus.slice(0, -1))}>↑ Up</button>}
          </div>
          <div className="dock-body">
          <div className="field-row" style={{ marginBottom: "12px" }}>
            <input type="text" className="field-input" value={newDivisionName} placeholder={adminFocus.length === 0 ? "Search or add Country" : `New ${currentAdminLabel}`}
              onChange={(e) => setNewDivisionName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addAdminDivision(); }} />
            <button className="btn btn-sm" onClick={addAdminDivision} disabled={!canAddDivision}>Add</button>
          </div>
          <div>
            {(() => {
              let divisions: any[] = [];
              if (adminFocus.length === 0) {
                divisions = displayCountryDefs.map((c, i) => ({ name: c.name, color: c.color, index: i, hasSub: c.sectors.length > 0, level: 0, recency: countryBorderRecency.get(i) ?? -Infinity }));
                if (countrySearchTerm) divisions = divisions.filter((d) => d.name.toLowerCase().includes(countrySearchTerm));
                divisions.sort((a, b) => b.recency !== a.recency ? b.recency - a.recency : a.name.localeCompare(b.name));
              } else {
                let current: any[] = displayCountryDefs;
                for (let i = 0; i < adminFocus.length; i++) {
                  const idx = adminFocus[i]; if (idx == null) break;
                  if (i === 0) current = displayCountryDefs[idx].sectors;
                  else if (i === 1) current = current[idx].provinces;
                  else if (i === 2) current = current[idx].clusters;
                }
                divisions = current.map((d: any, i: number) => ({ name: d.name, color: d.color, index: i, hasSub: "sectors" in d ? d.sectors.length > 0 : "provinces" in d ? d.provinces.length > 0 : false, level: adminFocus.length }));
              }
              if (divisions.length === 0) return <div className="event-empty">No {currentAdminLabel.toLowerCase()}s yet. Add one above.</div>;
              return divisions.map((div) => (
                <div key={`${div.level}-${div.index}`} className={`list-row ${selectedAdminForPaint === div.index ? "selected" : ""}`}>
                  <span className="grow">{div.name}</span>
                  <input type="color" className="color-swatch" value={rgbToHex(div.color)}
                    onInput={(e) => {
                      const newColor = hexToRgb(e.currentTarget.value);
                      const newDefs = [...countryDefs];
                      if (adminFocus.length === 0) newDefs[div.index] = upsertCountryProfileEvent(newDefs[div.index], timelineYear, { color: newColor });
                      else if (adminFocus.length === 1) newDefs[adminFocus[0] as number].sectors[div.index].color = newColor;
                      else if (adminFocus.length === 2) newDefs[adminFocus[0] as number].sectors[adminFocus[1] as number].provinces[div.index].color = newColor;
                      else if (adminFocus.length === 3) newDefs[adminFocus[0] as number].sectors[adminFocus[1] as number].provinces[adminFocus[2] as number].clusters[div.index].color = newColor;
                      setCountryDefs(newDefs);
                    }}
                    onChange={(e) => {
                      const newColor = hexToRgb(e.target.value);
                      const newDefs = [...countryDefs];
                      if (adminFocus.length === 0) newDefs[div.index] = upsertCountryProfileEvent(newDefs[div.index], timelineYear, { color: newColor });
                      else if (adminFocus.length === 1) newDefs[adminFocus[0] as number].sectors[div.index].color = newColor;
                      else if (adminFocus.length === 2) newDefs[adminFocus[0] as number].sectors[adminFocus[1] as number].provinces[div.index].color = newColor;
                      else if (adminFocus.length === 3) newDefs[adminFocus[0] as number].sectors[adminFocus[1] as number].provinces[adminFocus[2] as number].clusters[div.index].color = newColor;
                      setCountryDefs(newDefs); saveCountries(newDefs);
                    }} />
                  <button className={`btn btn-sm ${selectedAdminForPaint === div.index ? "" : "btn-ghost"}`} onClick={() => setSelectedAdminForPaint((p) => p === div.index ? null : div.index)}>{selectedAdminForPaint === div.index ? "Painting" : "Paint"}</button>
                  {adminFocus.length === 0 && <button className="btn btn-sm btn-ghost" onClick={() => setActiveCountryTimeline((c) => c === div.index ? null : div.index)}>History</button>}
                  {div.hasSub && <button className="btn btn-sm btn-ghost" onClick={() => setAdminFocus([...adminFocus, div.index])}>↳</button>}
                </div>
              ));
            })()}
          </div>
          </div>
        </div>
      )}

      {/* Country detail dock */}
      {viewMode === "galaxy" && editMode === "political" && activeCountry && !showCodex && (
        <div className="dock left" style={{ left: 384 }}>
          <div className="dock-header">
            <div>
              <h3>{activeCountryDisplay?.name ?? activeCountry.name}</h3>
              <div className="sub">Lore &amp; history</div>
            </div>
            <button className="close" onClick={() => setActiveCountryTimeline(null)}>×</button>
          </div>
          <div className="dock-body">
          <div className="field">
            <span className="field-label">Lore</span>
            <textarea className="field-textarea lore" placeholder="Describe this nation — its founding, culture, ambitions…"
              value={activeCountry.lore ?? ""}
              onChange={(e) => {
                if (activeCountryTimeline == null) return;
                const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
                newDefs[activeCountryTimeline] = { ...country, lore: e.target.value };
                setCountryDefs(newDefs); queueSaveCountries(newDefs);
              }} />
          </div>

          <div className="section">
            <div className="section-title">History</div>
            <NarrativeEditor
              events={activeCountry.timeline?.events || []}
              defaultYear={timelineYear}
              minYear={TIMELINE_MIN_YEAR}
              maxYear={TIMELINE_MAX_YEAR}
              emptyHint="No recorded history. Add a founding, a war, a collapse…"
              onChange={(events) => {
                if (activeCountryTimeline == null) return;
                const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
                newDefs[activeCountryTimeline] = { ...country, timeline: { events } };
                setCountryDefs(newDefs); queueSaveCountries(newDefs);
              }}
            />
          </div>

          <div className="section">
            <div className="section-title">Name &amp; Color over time</div>
          {activeCountryProfileEvents.length === 0 && (
            <button className="btn btn-sm btn-ghost" style={{ width: "100%", marginBottom: "12px" }} onClick={() => { if (activeCountryTimeline == null) return; const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return; const events = Array.isArray(country.timeline?.events) ? [...country.timeline.events] : []; const currentProfile = getCountryProfileAtYear(country, timelineYear); events.push({ year: clampNumber(timelineYear, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR), type: COUNTRY_PROFILE_EVENT_TYPE, data: { name: currentProfile.name, color: currentProfile.color } }); newDefs[activeCountryTimeline] = { ...country, timeline: { events } }; setCountryDefs(newDefs); saveCountries(newDefs); }}>
              + Add name/color change
            </button>
          )}
          {activeCountryProfileEvents.map((entry) => {
            const event = entry.event;
            const data = (event.data || {}) as CountryProfileData;
            const resolvedProfile = getCountryProfileAtYear(activeCountry, event.year);
            const nameValue = typeof data.name === "string" ? data.name : (resolvedProfile.name || "");
            const colorValue = Array.isArray(data.color) ? (data.color as [number, number, number]) : (resolvedProfile.color || [255, 255, 255]);
            return (
              <div key={entry.timelineIndex} className="event-card">
                <div className="event-head" style={{ marginBottom: 0 }}>
                  <input type="number" className="field-input event-year" min={TIMELINE_MIN_YEAR} max={TIMELINE_MAX_YEAR} value={event.year}
                    onChange={(e) => {
                      if (activeCountryTimeline == null) return;
                      const nextYear = Number.parseInt(e.target.value, 10);
                      if (Number.isNaN(nextYear)) return;
                      const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
                      const events = Array.isArray(country.timeline?.events) ? [...country.timeline.events] : [];
                      const existing = events[entry.timelineIndex]; if (!existing) return;
                      events[entry.timelineIndex] = { ...existing, year: clampNumber(nextYear, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR) };
                      newDefs[activeCountryTimeline] = { ...country, timeline: { events } }; setCountryDefs(newDefs); queueSaveCountries(newDefs);
                    }} />
                  <input type="text" className="field-input event-title" value={nameValue}
                    onChange={(e) => {
                      if (activeCountryTimeline == null) return;
                      const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
                      const events = [...(Array.isArray(country.timeline?.events) ? country.timeline.events : [])];
                      const existing = events[entry.timelineIndex]; if (!existing) return;
                      events[entry.timelineIndex] = { ...existing, data: { ...(existing.data || {}), name: e.target.value } };
                      newDefs[activeCountryTimeline] = { ...country, timeline: { events } }; setCountryDefs(newDefs); queueSaveCountries(newDefs);
                    }} />
                  <input type="color" className="color-swatch" value={rgbToHex(colorValue)}
                    onChange={(e) => {
                      if (activeCountryTimeline == null) return;
                      const nextColor = hexToRgb(e.target.value);
                      const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
                      const events = [...(Array.isArray(country.timeline?.events) ? country.timeline.events : [])];
                      const existing = events[entry.timelineIndex]; if (!existing) return;
                      events[entry.timelineIndex] = { ...existing, data: { ...(existing.data || {}), color: nextColor } };
                      newDefs[activeCountryTimeline] = { ...country, timeline: { events } }; setCountryDefs(newDefs); saveCountries(newDefs);
                    }} />
                </div>
              </div>
            );
          })}
          {activeCountryProfileEvents.length > 0 && (
            <button className="btn btn-sm btn-ghost" style={{ width: "100%" }} onClick={() => {
              if (activeCountryTimeline == null) return;
              const newDefs = [...countryDefs]; const country = newDefs[activeCountryTimeline]; if (!country) return;
              const events = Array.isArray(country.timeline?.events) ? [...country.timeline.events] : [];
              const currentProfile = getCountryProfileAtYear(country, timelineYear);
              events.push({ year: clampNumber(timelineYear, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR), type: COUNTRY_PROFILE_EVENT_TYPE, data: { name: currentProfile.name, color: currentProfile.color } });
              newDefs[activeCountryTimeline] = { ...country, timeline: { events } }; setCountryDefs(newDefs); saveCountries(newDefs);
            }}>+ Add name/color change</button>
          )}
          </div>
          </div>
        </div>
      )}

      {/* System inspector dock */}
      {viewMode === "system" && editedStar && !showCodex && (
        <div className="dock right">
          {editedBody ? (
            <>
              <div className="dock-header">
                <div>
                  <h3>{editedBody.name || "Celestial Body"}</h3>
                  <div className="sub">{editedBody.type.replace(/_/g, " ")} · in {editedStar.name || "system"}</div>
                </div>
                <button className="btn btn-sm btn-ghost" onClick={() => setSelection({ type: "star", id: selectedStar! })}>← System</button>
              </div>
              <div className="dock-body">
                <div className="field">
                  <span className="field-label">Name</span>
                  <input type="text" className="field-input" value={editedBody.name} onChange={(e) => patchEditedBody({ name: e.target.value })} />
                </div>
                <div className="field">
                  <span className="field-label">Type</span>
                  <select className="field-select" value={editedBody.type} onChange={(e) => patchEditedBody({ type: e.target.value })}>
                    <option value="terrestrial">Terrestrial</option><option value="gas_giant">Gas Giant</option><option value="ice_giant">Ice Giant</option><option value="asteroid_belt">Asteroid Belt</option>
                  </select>
                </div>
                <div className="field">
                  <span className="field-label">Lore</span>
                  <textarea className="field-textarea lore" placeholder="Geography, inhabitants, points of interest…" value={editedBody.lore ?? ""} onChange={(e) => patchEditedBody({ lore: e.target.value })} />
                </div>
                <button className="btn btn-sm btn-danger" style={{ width: "100%" }} onClick={() => {
                  if (!editedStar || selection?.type !== "body") return;
                  if (!confirm(`Delete ${editedBody.name}?`)) return;
                  const newBodies = editedStar.bodies.filter((_, idx) => idx !== selection.bodyIdx);
                  setEditedBody(undefined);
                  setSelection({ type: "star", id: selectedStar! });
                  setEditedStar({ ...editedStar, bodies: newBodies });
                  syncCanvasStar({ ...editedStar, bodies: newBodies });
                }}>Delete body</button>
              </div>
            </>
          ) : (
            <>
              <div className="dock-header">
                <div>
                  <h3>{editedStar.name || "Unnamed System"}</h3>
                  <div className="sub">{editedStar.description || `${editedStar.star_type}-type star`}</div>
                </div>
                <button className="btn btn-sm btn-ghost" onClick={() => setViewMode("galaxy")}>← Galaxy</button>
              </div>
              <div className="dock-body">
              <div className="field-row">
                <div className="field">
                  <span className="field-label">Name</span>
                  <input type="text" className="field-input" value={editedStar.name} onChange={(e) => patchEditedStar({ name: e.target.value })} />
                </div>
                <div className="field" style={{ flex: "0 0 70px" }}>
                  <span className="field-label">Class</span>
                  <select className="field-select" value={editedStar.star_type} onChange={(e) => patchEditedStar({ star_type: e.target.value })}>
                    <option value="O">O</option><option value="B">B</option><option value="A">A</option><option value="F">F</option><option value="G">G</option><option value="K">K</option><option value="M">M</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <span className="field-label">Tagline</span>
                <input type="text" className="field-input" placeholder="A short one-liner" value={editedStar.description} onChange={(e) => patchEditedStar({ description: e.target.value })} />
              </div>
              <div className="field">
                <span className="field-label">Lore</span>
                <textarea className="field-textarea lore" placeholder="Write the story of this system — its peoples, conflicts, and secrets…" value={editedStar.lore ?? ""} onChange={(e) => patchEditedStar({ lore: e.target.value })} />
              </div>

              <div className="section">
                <div className="section-title">Administration</div>
                <datalist id="countries">{displayCountryDefs.map((c, i) => <option key={i} value={c.name} />)}</datalist>
                {[{ level: 0, name: "Country" }, { level: 1, name: "Sector" }, { level: 2, name: "Province" }, { level: 3, name: "Cluster" }]
                  .filter(({ level }) => level === 0 || editedStar.admin_levels[level - 1] != null)
                  .map(({ level, name }) => {
                    const options = getDivisionOptions(level, editedStar.admin_levels);
                    const currentName = getDivisionName(level, editedStar.admin_levels);
                    const displayed = adminDraft[level] ?? currentName;
                    const countryIdx = editedStar.admin_levels[0];
                    const country = level === 0 && countryIdx != null ? countryDefs[countryIdx] : null;
                    return (
                      <div key={level} className="field-row" style={{ marginBottom: "6px" }}>
                        <label style={{ fontSize: "12px", color: "var(--muted)", minWidth: "62px" }}>{name}</label>
                        <input type="text" className="field-input" list={level === 0 ? "countries" : `divisions-${level}`} value={displayed}
                          onChange={(e) => {
                            const value = e.target.value;
                            setAdminDraft((d) => ({ ...d, [level]: value }));
                            const opts = getDivisionOptions(level, editedStar.admin_levels);
                            const idx = opts.indexOf(value);
                            if (value === "") { const newLevels = [...editedStar.admin_levels]; newLevels[level] = null; setEditedStar({ ...editedStar, admin_levels: newLevels }); setAdminDraft((d) => { const copy = { ...d }; delete copy[level]; return copy; }); }
                            else if (idx >= 0) { const newLevels = [...editedStar.admin_levels]; newLevels[level] = idx; setEditedStar({ ...editedStar, admin_levels: newLevels }); setAdminDraft((d) => { const copy = { ...d }; delete copy[level]; return copy; }); }
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") handleAdminConfirm(level, e.currentTarget.value.trim()); }}
                          onBlur={(e) => handleAdminConfirm(level, e.target.value.trim())} />
                        {country && <input type="color" className="color-swatch" value={rgbToHex(country.color)} onInput={(e) => { if (countryIdx != null) { const newDefs = [...countryDefs]; newDefs[countryIdx].color = hexToRgb(e.currentTarget.value); setCountryDefs(newDefs); } }} onChange={(e) => { if (countryIdx != null) { const newDefs = [...countryDefs]; newDefs[countryIdx].color = hexToRgb(e.target.value); setCountryDefs(newDefs); saveCountries(newDefs); } }} />}
                        {level > 0 && <datalist id={`divisions-${level}`}>{options.map((opt, i) => <option key={i} value={opt} />)}</datalist>}
                      </div>
                    );
                  })}
              </div>

              <div className="section">
                <div className="section-title">Celestial Bodies</div>
                <div className="field-row" style={{ marginBottom: "10px" }}>
                  <input type="text" className="field-input" value={newBodyName} placeholder="Body name" onChange={(e) => setNewBodyName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addBodyToStar(); }} />
                  <select className="field-select" style={{ width: "auto" }} value={newBodyType} onChange={(e) => setNewBodyType(e.target.value)}>
                    <option value="terrestrial">Terrestrial</option><option value="gas_giant">Gas Giant</option><option value="ice_giant">Ice Giant</option><option value="asteroid_belt">Belt</option>
                  </select>
                  <button className="btn btn-sm" onClick={addBodyToStar}>Add</button>
                </div>
                {editedStar.bodies.length === 0 && <div className="event-empty">No bodies yet.</div>}
                {editedStar.bodies.map((body, idx) => {
                  const isSelected = selection?.type === "body" && selection.bodyIdx === idx;
                  return (
                    <div key={idx} className={`list-row ${isSelected ? "selected" : ""}`}>
                      <span className="grow">{body.name}</span>
                      <span className="meta">{body.type.replace(/_/g, " ")}</span>
                      <button className="btn btn-sm btn-ghost" onClick={() => setSelection({ type: "body", starId: selectedStar!, bodyIdx: idx })}>Edit</button>
                    </div>
                  );
                })}
              </div>

              <div className="section">
                <div className="section-title">System History</div>
                <NarrativeEditor
                  events={editedStar.timeline?.events || []}
                  defaultYear={timelineYear}
                  minYear={TIMELINE_MIN_YEAR}
                  maxYear={TIMELINE_MAX_YEAR}
                  emptyHint="No recorded events. Add settlements, battles, discoveries…"
                  onChange={setStarTimelineEvents}
                />
              </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Galaxy Codex */}
      {showCodex && (
        <div className="dock codex">
          <div className="dock-header">
            <div>
              <h3>Galaxy Codex</h3>
              <div className="sub">The overarching story of your world</div>
            </div>
            <button className="close" onClick={() => { saveOverview(overviewDraft); setShowCodex(false); }}>×</button>
          </div>
          <div className="dock-body">
            <textarea
              className="field-textarea lore"
              style={{ minHeight: "calc(100vh - 280px)" }}
              placeholder="Write the grand narrative — the ages, the powers, the turning points of your galaxy…"
              value={overviewDraft}
              onChange={(e) => { setOverviewDraft(e.target.value); queueSaveOverview(e.target.value); }}
            />
          </div>
        </div>
      )}

      {/* Bottom timeline bar */}
      <div className="timeline-bar">
        {viewMode === "system" && <button className="btn btn-sm btn-ghost" onClick={() => setViewMode("galaxy")}>← Galaxy</button>}
        <button className="btn btn-sm btn-ghost" onClick={() => refreshGalaxy()} disabled={loading}>{loading ? "Loading…" : "↻ Refresh"}</button>
        <div className="timeline-track">
          <div className="timeline-scale">
            <span>{TIMELINE_MIN_YEAR}</span>
            <span style={{ color: "var(--accent)" }}>Year {timelineYear}</span>
            <span>{TIMELINE_MAX_YEAR}</span>
          </div>
          <div className="timeline-ticks">
            {timelineMarkers.map((y) => (
              <div key={y} className="timeline-tick" title={`Event in ${y}`}
                style={{ left: `${((y - TIMELINE_MIN_YEAR) / (TIMELINE_MAX_YEAR - TIMELINE_MIN_YEAR)) * 100}%` }} />
            ))}
          </div>
          <input type="range" min={TIMELINE_MIN_YEAR} max={TIMELINE_MAX_YEAR} value={timelineYear} onChange={(e) => setTimelineYear(clampNumber(Number(e.target.value), TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR))} style={{ width: "100%" }} />
        </div>
        <div className="year-box">
          <span style={{ fontSize: "12px", color: "var(--muted)" }}>Year</span>
          <input type="text" className="field-input year-input" inputMode="numeric" value={timelineInput} onChange={(e) => setTimelineInput(e.target.value)} onBlur={commitTimelineInput} onKeyDown={(e) => { if (e.key === "Enter") commitTimelineInput(); }} />
        </div>
      </div>
    </div>
  );
}
