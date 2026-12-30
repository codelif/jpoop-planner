// reads the planner dataset, format 1. see build_planner in jiit-planner-cdn

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export function isTimetable(tt) {
  return (
    tt?.format === 1 &&
    typeof tt.version === "string" &&
    Array.isArray(tt.strings) &&
    Array.isArray(tt.events) &&
    tt.events.length > 0 &&
    Array.isArray(tt.courses) &&
    tt.courses.length > 0
  );
}

function clock(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(h % 12 || 12)}:${pad(minutes % 60)} ${h < 12 ? "AM" : "PM"}`;
}

function expand(tt, id) {
  const [day, start, end, subject, code, teacher, venue, type, category, elective, batches] =
    tt.events[id];
  const text = (i) => (i < 0 ? null : tt.strings[i]);
  const item = {
    is_elective: elective === 1,
    start: clock(start),
    end: clock(end),
    day: DAYS[day].toLowerCase(),
    subject: text(subject),
    subjectcode: text(code),
    teacher: text(teacher),
    batches: batches.map(text),
    venue: text(venue),
    type: text(type),
  };
  if (category >= 0) item.category = text(category);
  return item;
}

function findPhase(tt, course, semester, phase) {
  return tt?.courses
    .find((c) => c.id === course)
    ?.semesters.find((s) => s.id === semester)
    ?.phases.find((p) => p.id === phase);
}

/** what the filters list, keyed by course, semester and phase id */
export function filterOptions(tt) {
  const option = ({ id, name }) => ({ id, name });
  const options = {
    courses: tt.courses.map(option),
    semesters: {},
    phases: {},
    batches: {},
  };
  for (const c of tt.courses) {
    options.semesters[c.id] = c.semesters.map(option);
    options.phases[c.id] = {};
    options.batches[c.id] = {};
    for (const s of c.semesters) {
      options.phases[c.id][s.id] = s.phases.map(option);
      options.batches[c.id][s.id] = {};
      for (const p of s.phases) {
        options.batches[c.id][s.id][p.id] = p.batches.map(option);
      }
    }
  }
  return options;
}

/** a batch's classes by day name, every elective included */
export function batchWeek(tt, course, semester, phase, batch) {
  const found = findPhase(tt, course, semester, phase)?.batches.find(
    (b) => b.id === batch,
  );
  const week = {};
  for (const id of found?.events || []) {
    const day = DAYS[tt.events[id][0]];
    (week[day] ||= []).push(expand(tt, id));
  }
  return week;
}

/** elective category to the subjects in it */
export function phaseElectives(tt, course, semester, phase) {
  const categories = {};
  for (const id of findPhase(tt, course, semester, phase)?.electives || []) {
    const { category, subject } = expand(tt, id);
    if (!category || !subject) continue;
    const subjects = (categories[category] ||= []);
    if (!subjects.includes(subject)) subjects.push(subject);
  }
  return categories;
}
