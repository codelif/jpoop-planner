"use client";

import React from "react";
import { isTimetable } from "@/app/lib/timetable";

const KEY = "timetable";
const RECHECK_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15 * 1000;

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return isTimetable(saved) ? saved : null;
  } catch {
    return null;
  }
}

function save(timetable) {
  // per batch copies from before the whole timetable was one file
  for (const key of Object.keys(localStorage)) {
    if (key === "metadata" || /^(allClasses|electivesDef)_/.test(key)) {
      localStorage.removeItem(key);
    }
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(timetable));
  } catch (err) {
    console.error("Couldn't save the timetable", err);
  }
}

async function download() {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/timetable", {
      cache: "no-cache",
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`timetable answered ${res.status}`);
    const fresh = await res.json();
    if (!isTimetable(fresh)) throw new Error("bad timetable");
    return fresh;
  } finally {
    clearTimeout(timer);
  }
}

/** the whole timetable, from this device first, then checked against the server */
export function useTimetable() {
  const [timetable, setTimetable] = React.useState(null);
  const [status, setStatus] = React.useState("checking");

  React.useEffect(() => {
    let current = readSaved();
    let busy = false;
    let checked = 0;
    let gone = false;
    if (current) setTimetable(current);

    async function check() {
      if (busy || Date.now() - checked < RECHECK_MS) return;
      busy = true;
      setStatus("checking");
      try {
        const fresh = await download();
        if (gone) return;
        checked = Date.now();
        if (fresh.version !== current?.version) {
          current = fresh;
          save(fresh);
          setTimetable(fresh);
        }
        setStatus("");
      } catch (err) {
        if (gone) return;
        console.error("Error fetching the timetable", err);
        // being offline with a saved copy is fine, nothing to report
        setStatus(current && !navigator.onLine ? "" : "error");
      } finally {
        busy = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") check();
    }

    check();
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { timetable, status };
}
