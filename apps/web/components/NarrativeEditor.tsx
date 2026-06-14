"use client";

import type { TimelineEvent } from "../lib/types";

export const NARRATIVE_EVENT_TYPE = "narrative";

export type NarrativeData = { title?: string; body?: string };

/** Pull the narrative events out of a timeline, paired with their real index. */
export function getNarrativeEntries(
  events: TimelineEvent[] | undefined
): { event: TimelineEvent; index: number }[] {
  return (events || [])
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => event.type === NARRATIVE_EVENT_TYPE)
    .sort((a, b) => a.event.year - b.event.year);
}

type Props = {
  events: TimelineEvent[];
  /** Default year to stamp on a newly-added event. */
  defaultYear: number;
  minYear: number;
  maxYear: number;
  /** Called with the next full events array whenever anything changes. */
  onChange: (events: TimelineEvent[]) => void;
  emptyHint?: string;
};

export function NarrativeEditor({
  events,
  defaultYear,
  minYear,
  maxYear,
  onChange,
  emptyHint = "No history recorded yet.",
}: Props) {
  const entries = getNarrativeEntries(events);

  const clampYear = (y: number) => Math.min(Math.max(y, minYear), maxYear);

  const patch = (index: number, data: NarrativeData, year?: number) => {
    const next = events.map((e, i) =>
      i === index
        ? {
            ...e,
            ...(year !== undefined ? { year } : {}),
            data: { ...(e.data || {}), ...data },
          }
        : e
    );
    onChange(next);
  };

  const remove = (index: number) => {
    onChange(events.filter((_, i) => i !== index));
  };

  const add = () => {
    onChange([
      ...events,
      {
        year: clampYear(defaultYear),
        type: NARRATIVE_EVENT_TYPE,
        data: { title: "", body: "" },
      },
    ]);
  };

  return (
    <div>
      {entries.length === 0 && <div className="event-empty">{emptyHint}</div>}
      {entries.map(({ event, index }) => {
        const data = (event.data || {}) as NarrativeData;
        return (
          <div key={index} className="event-card">
            <div className="event-head">
              <input
                type="number"
                className="field-input event-year"
                min={minYear}
                max={maxYear}
                value={event.year}
                onChange={(e) => {
                  const y = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(y)) patch(index, {}, clampYear(y));
                }}
              />
              <input
                type="text"
                className="field-input event-title"
                placeholder="Event title"
                value={data.title ?? ""}
                onChange={(e) => patch(index, { title: e.target.value })}
              />
              <button
                className="close"
                title="Delete event"
                onClick={() => remove(index)}
              >
                ×
              </button>
            </div>
            <textarea
              className="field-textarea event-body"
              placeholder="What happened?"
              value={data.body ?? ""}
              onChange={(e) => patch(index, { body: e.target.value })}
            />
          </div>
        );
      })}
      <button className="btn btn-sm btn-ghost" style={{ width: "100%" }} onClick={add}>
        + Add history event
      </button>
    </div>
  );
}
