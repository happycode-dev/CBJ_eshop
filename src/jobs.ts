import type { Tab } from "./types";

export type JobInfo = {
  id: Tab;
  title: string;
  blurb: string;
  empty: string;
};

export const JOBS: JobInfo[] = [
  {
    id: "blur",
    title: "Hide text",
    blurb: "Cover labels and logos on product photos.",
    empty: "Choose Automatic or Brush only, then add photos.",
  },
  {
    id: "background",
    title: "Replace background",
    blurb: "Put the product on a new background.",
    empty: "Add photos. Remove the background on each one, pick a scene, then Apply.",
  },
  {
    id: "watermark",
    title: "Watermark",
    blurb: "Add your name or logo on the photos.",
    empty: "Add photos, type text or place a logo, then Apply.",
  },
];

export function jobInfo(id: Tab): JobInfo {
  return JOBS.find((job) => job.id === id) || JOBS[0];
}
