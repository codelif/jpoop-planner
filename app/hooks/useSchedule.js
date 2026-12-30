"use client";

import React from "react";
import {
  buildDefaultElectiveSelection,
  normalizeElectiveSelection,
  filterWeekByElectives,
  electivesSelStorageKey,
  legacyElectivesSelStorageKey,
} from "@/app/lib/electives";
import {
  batchWeek,
  filterOptions,
  phaseElectives,
} from "@/app/lib/timetable";
import { useTimetable } from "@/app/hooks/useTimetable";

function timeToMinutes(timeStr) {
  const [time, meridiem] = timeStr.split(" ");
  let [hours, minutes] = time.split(":").map(Number);
  if (meridiem?.toUpperCase() === "PM" && hours < 12) hours += 12;
  if (meridiem?.toUpperCase() === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

// NEW: stable sort for classes
function sortClassesByTime(list) {
  const arr = Array.isArray(list) ? [...list] : [];
  arr.sort((a, b) => {
    const s = timeToMinutes(a.start) - timeToMinutes(b.start);
    if (s !== 0) return s;

    const e = timeToMinutes(a.end) - timeToMinutes(b.end);
    if (e !== 0) return e;

    // Stable tie-breakers so duplicates don’t “jump” around
    const sub = (a.subject || "").localeCompare(b.subject || "");
    if (sub !== 0) return sub;
    const code = (a.subjectcode || "").localeCompare(b.subjectcode || "");
    if (code !== 0) return code;
    const teacher = (a.teacher || "").localeCompare(b.teacher || "");
    if (teacher !== 0) return teacher;
    return (a.venue || "").localeCompare(b.venue || "");
  });
  return arr;
}

function getCurrentTimeMin() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

const daysOfWeek = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function useSchedule() {
  const cardRefs = React.useRef([]);

  const [currentTimeMin, setCurrentTimeMin] =
    React.useState(getCurrentTimeMin());

  const { timetable, status: updateStatus } = useTimetable();
  const metadata = React.useMemo(
    () => (timetable ? filterOptions(timetable) : null),
    [timetable],
  );
  // blank in the prebuilt page, it only knows the day it was built on
  const [day, setDay] = React.useState("");
  React.useEffect(() => setDay(daysOfWeek[new Date().getDay()]), []);
  const [course, setCourse] = React.useState("");
  const [semester, setSemester] = React.useState("");
  const [phase, setPhase] = React.useState("");
  const [batch, setBatch] = React.useState("");

  // saved choices that aren't in the timetable any more
  const [missing, setMissing] = React.useState(null);
  // { from, to } when a finished semester was swapped for the next one
  const [moved, setMoved] = React.useState(null);

  // Raw classes (unfiltered)
  const rawAllDaysClasses = React.useMemo(
    () => batchWeek(timetable, course, semester, phase, batch),
    [timetable, course, semester, phase, batch],
  );

  // Filtered view (applies elective selection)
  const [timelineItems, setTimelineItems] = React.useState([]);
  const [uniqueTimes, setUniqueTimes] = React.useState([]);
  const [breaks, setBreaks] = React.useState([]);
  const [allDaysClasses, setAllDaysClasses] = React.useState({});

  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const showSkeleton = !timetable && updateStatus === "checking";
  const [showSwipeHint, setShowSwipeHint] = React.useState(false);
  const [tableMode, setTableMode] = React.useState(false);

  // NEW: electives state
  const electivesByCategory = React.useMemo(
    () => phaseElectives(timetable, course, semester, phase),
    [timetable, course, semester, phase],
  );
  const hasElectives = Object.keys(electivesByCategory).length > 0;
  const [selectedElectives, setSelectedElectives] = React.useState({});
  const [electiveModalOpen, setElectiveModalOpen] = React.useState(false);

  React.useEffect(() => {
    const stored = localStorage.getItem("tableMode");
    if (stored === "true") {
      setTableMode(true);
    }
  }, []);

  function handleToggleTableMode(value) {
    setTableMode(value);
    localStorage.setItem("tableMode", value ? "true" : "false");
  }

  React.useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTimeMin(getCurrentTimeMin());
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Restore saved filters. First visit gets the first of everything, but a saved
  // choice that's gone is left blank so nobody follows the wrong timetable.
  React.useEffect(() => {
    if (!metadata) return;

    let gone = null;
    function restore(name, key, options = []) {
      if (gone) return "";
      const saved = localStorage.getItem(key);
      if (options.some((o) => o.id === saved)) return saved;
      if (!saved) return options[0]?.id ?? "";
      gone = { name, id: saved };
      return "";
    }

    const c = restore("course", "selectedCourse", metadata.courses);
    let s = restore("semester", "selectedSemester", metadata.semesters[c]);
    if (gone?.name === "semester") {
      const next = `sem${Number(gone.id.replace("sem", "")) + 1}`;
      if (metadata.semesters[c].some((o) => o.id === next)) {
        setMoved({ from: gone.id, to: next });
        localStorage.setItem("selectedSemester", next);
        s = next;
        gone = null;
      }
    }
    const p = restore("phase", "selectedPhase", metadata.phases[c]?.[s]);
    const b = restore("batch", "selectedBatch", metadata.batches[c]?.[s]?.[p]);

    setCourse(c);
    setSemester(s);
    setPhase(p);
    setBatch(b);
    setMissing(gone);
    if (gone) setFiltersOpen(true);
  }, [metadata]);

  // Restore the elective picks for this course, semester and phase, or ask.
  React.useEffect(() => {
    if (!hasElectives || !batch) {
      setSelectedElectives({});
      setElectiveModalOpen(false);
      return;
    }

    function readSelection(key) {
      try {
        return JSON.parse(localStorage.getItem(key))?.selectedElectives;
      } catch {
        return null;
      }
    }

    const stored =
      readSelection(electivesSelStorageKey(course, semester, phase)) ||
      readSelection(legacyElectivesSelStorageKey(course, semester, phase));
    const selection = stored
      ? normalizeElectiveSelection(stored, electivesByCategory)
      : buildDefaultElectiveSelection(electivesByCategory);

    setSelectedElectives(selection);
    persistElectiveSelection(selection);
    if (!stored) setElectiveModalOpen(true);
  }, [electivesByCategory, !batch]);

  function persistElectiveSelection(nextSelection) {
    if (!course || !semester || !phase) return;
    const selKey = electivesSelStorageKey(course, semester, phase);

    localStorage.setItem(
      selKey,
      JSON.stringify({
        selectedElectives: nextSelection,
      }),
    );
  }

  function handleElectiveSelect(category, val) {
    setSelectedElectives((prev) => {
      const next = { ...(prev || {}), [category]: val };
      persistElectiveSelection(next);
      return next;
    });
  }

  function openElectiveSelector() {
    if (!hasElectives) return;
    setElectiveModalOpen(true);
  }

  // NEW: Build filtered day/week view whenever raw data OR elective selection OR day changes
  React.useEffect(() => {
    const rawWeek = rawAllDaysClasses || {};
    // 1) Apply electives filtering
    const filteredWeek = filterWeekByElectives(
      rawWeek,
      selectedElectives || {},
    );

    // 2) NEW: sort each day AFTER filtering
    const sortedWeek = {};
    for (const [d, list] of Object.entries(filteredWeek || {})) {
      sortedWeek[d] = sortClassesByTime(list);
    }

    setAllDaysClasses(sortedWeek);

    const classesForDay = sortedWeek?.[day] || [];
    setTimelineItems(classesForDay);

    // Unique times for timeline
    const allTimes = [];
    classesForDay.forEach((item) => {
      if (item?.start) allTimes.push(item.start);
      if (item?.end) allTimes.push(item.end);
    });
    const unique = Array.from(new Set(allTimes));
    unique.sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
    setUniqueTimes(unique);

    // Card refs (must match sorted order)
    cardRefs.current = classesForDay.map(() => React.createRef());

    // Breaks (based on visible classes) — classesForDay is already sorted now
    const gaps = [];
    for (let i = 0; i < classesForDay.length - 1; i++) {
      const currentEndMin = timeToMinutes(classesForDay[i].end);
      const nextStartMin = timeToMinutes(classesForDay[i + 1].start);
      if (nextStartMin > currentEndMin) {
        const durationMin = nextStartMin - currentEndMin;
        if (durationMin >= 60) {
          const hr = Math.floor(durationMin / 60);
          const min = durationMin % 60;
          const durationReadable = [
            hr ? `${hr} hr${hr > 1 ? "s" : ""}` : null,
            min ? `${min} min` : null,
          ]
            .filter(Boolean)
            .join(" ");
          gaps.push({
            start: classesForDay[i].end,
            end: classesForDay[i + 1].start,
            durationMinutes: durationMin,
            durationReadable: durationReadable || "0 min",
          });
        }
      }
    }
    setBreaks(gaps);
  }, [rawAllDaysClasses, selectedElectives, day]);

  function isCardTimeActive(item) {
    const startMin = timeToMinutes(item.start);
    const endMin = timeToMinutes(item.end);
    return (
      currentTimeMin >= startMin &&
      currentTimeMin <= endMin &&
      daysOfWeek[new Date().getDay()] === day
    );
  }

  const courses = metadata?.courses || [];
  const semestersForCourse = course ? metadata?.semesters[course] || [] : [];
  const phasesForCourseSem =
    course && semester ? metadata?.phases?.[course]?.[semester] || [] : [];
  const batchesForCourseSemPhase =
    course && semester && phase
      ? metadata?.batches?.[course]?.[semester]?.[phase] || []
      : [];

  // while a saved choice is missing, only the batch they already had is a safe guess
  function firstBatch(options = []) {
    if (!missing) return options[0]?.id ?? "";
    const saved = localStorage.getItem("selectedBatch");
    return options.some((b) => b.id === saved) ? saved : "";
  }

  function chooseBatch(val) {
    setBatch(val);
    if (val) {
      localStorage.setItem("selectedBatch", val);
      setMissing(null);
    } else if (!missing) {
      localStorage.removeItem("selectedBatch");
    }
  }

  function handleCourseChange(val) {
    setMoved(null);
    setCourse(val);
    localStorage.setItem("selectedCourse", val);
    if (missing) {
      setSemester("");
      setPhase("");
      setBatch("");
      return;
    }

    const firstSem = (metadata?.semesters[val] || [])[0];
    const newSem = firstSem ? firstSem.id : "";
    setSemester(newSem);
    if (newSem) localStorage.setItem("selectedSemester", newSem);
    else localStorage.removeItem("selectedSemester");

    let newPhase = "1";
    if (newSem) {
      const possiblePhases = metadata?.phases?.[val]?.[newSem] || [];
      newPhase = possiblePhases[0]?.id ?? "1";
    }
    setPhase(newPhase);
    localStorage.setItem("selectedPhase", newPhase);

    chooseBatch(firstBatch(metadata?.batches?.[val]?.[newSem]?.[newPhase]));
  }

  function handleSemesterChange(val) {
    setMoved(null);
    setSemester(val);
    localStorage.setItem("selectedSemester", val);

    let newPhase = "1";
    const possiblePhases = metadata?.phases?.[course]?.[val] || [];
    if (possiblePhases.length > 0) {
      newPhase = possiblePhases[0].id;
    }
    setPhase(newPhase);
    localStorage.setItem("selectedPhase", newPhase);

    chooseBatch(firstBatch(metadata?.batches?.[course]?.[val]?.[newPhase]));
  }

  function handlePhaseChange(val) {
    setPhase(val);
    localStorage.setItem("selectedPhase", val);

    chooseBatch(firstBatch(metadata?.batches?.[course]?.[semester]?.[val]));
  }

  function handleBatchChange(val) {
    chooseBatch(val);
  }

  React.useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // the build in the url is what makes a new deploy install a new worker
    navigator.serviceWorker
      .register(`/sw.js?v=${process.env.NEXT_PUBLIC_APP_VERSION}`)
      .catch((err) => console.error("SW registration failed:", err));
  }, []);

  function emptyText() {
    if (!timetable)
      return navigator.onLine
        ? "Couldn't load the timetable. Try again in a bit."
        : "You're offline and there's no saved timetable yet. Open this once with internet and it works offline after that.";
    if (missing) {
      if (semester) return "Pick your batch from the filters above.";
      const what =
        missing.name === "semester"
          ? `Semester ${missing.id.replace("sem", "")}`
          : missing.name === "batch"
            ? `Batch ${missing.id.toUpperCase()}`
            : `Your ${missing.name}`;
      return `${what} isn't in the timetable any more. Pick yours from the filters above.`;
    }
    if (!course) return "";
    return "No classes found for the selected filters.";
  }

  const changeDay = (direction) => {
    const currentIndex = daysOfWeek.indexOf(day);
    const newIndex =
      (currentIndex + direction + daysOfWeek.length) % daysOfWeek.length;
    setSlideDirection(direction);
    setDay(daysOfWeek[newIndex]);
  };

  const [slideDirection, setSlideDirection] = React.useState(0);

  React.useEffect(() => {
    if (tableMode) return;

    const handleKeyDown = (e) => {
      if (e.key === "ArrowLeft") {
        changeDay(-1);
      } else if (e.key === "ArrowRight") {
        changeDay(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [day, tableMode]);

  React.useEffect(() => {
    if (tableMode) return;
    let lastSwipeTime = 0;
    const MIN_SWIPE_DISTANCE = 50;
    const SWIPE_COOLDOWN_MS = 500;

    const handleWheel = (e) => {
      const now = Date.now();
      if (now - lastSwipeTime < SWIPE_COOLDOWN_MS) return;

      const absX = Math.abs(e.deltaX);
      if (absX > Math.abs(e.deltaY) && absX > MIN_SWIPE_DISTANCE) {
        lastSwipeTime = now;

        const flip = localStorage.getItem("scrollSwitch") === "true";
        const base = e.deltaX > 0 ? 1 : -1;
        const direction = flip ? -base : base;

        setSlideDirection(direction);
        setDay((prevDay) => {
          const currentIndex = daysOfWeek.indexOf(prevDay);
          const nextIndex =
            (currentIndex + direction + daysOfWeek.length) % daysOfWeek.length;
          return daysOfWeek[nextIndex];
        });
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: true });
    return () => window.removeEventListener("wheel", handleWheel);
  }, [tableMode]);

  React.useEffect(() => {
    const hasSeenHint = localStorage.getItem("hasSeenSwipeHint");
    if (
      !hasSeenHint &&
      !showSkeleton &&
      timelineItems.length > 0 &&
      !tableMode
    ) {
      setShowSwipeHint(true);
    }
  }, [showSkeleton, timelineItems, tableMode]);

  function dismissHint() {
    setShowSwipeHint(false);
    localStorage.setItem("hasSeenSwipeHint", "true");
  }

  return {
    day,
    setDay,
    course,
    semester,
    phase,
    batch,
    showSkeleton,
    timelineItems,
    uniqueTimes,
    filtersOpen,
    setFiltersOpen,
    updateStatus,
    isCardTimeActive,
    cardRefs,
    courses,
    semestersForCourse,
    phasesForCourseSem,
    batchesForCourseSemPhase,
    handleCourseChange,
    handleSemesterChange,
    handlePhaseChange,
    handleBatchChange,
    slideDirection,
    showSwipeHint,
    dismissHint,
    noScheduleResultsText: showSkeleton ? "" : emptyText(),

    tableMode,
    handleToggleTableMode,
    allDaysClasses,
    breaks,
    metadata,
    timetable,
    moved,
    dismissMoved: () => setMoved(null),

    // electives API + UI hooks
    hasElectives,
    electivesByCategory,
    selectedElectives,
    electiveModalOpen,
    setElectiveModalOpen,
    handleElectiveSelect,
    openElectiveSelector,
    changeDay,
  };
}
