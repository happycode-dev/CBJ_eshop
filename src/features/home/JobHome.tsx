import { JOBS } from "../../jobs";
import type { Tab } from "../../types";

type Props = {
  onPick: (job: Tab) => void;
};

export function JobHome({ onPick }: Props) {
  return (
    <div className="job-home">
      <div className="job-home-inner">
        <h1>What do you want to do?</h1>
        <p>Pick one. Add photos, then Apply. You can do another job after you finish.</p>
        <div className="job-home-cards">
          {JOBS.map((job) => (
            <button key={job.id} className={`job-home-card job-${job.id}`} onClick={() => onPick(job.id)}>
              <strong>{job.title}</strong>
              <span>{job.blurb}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
