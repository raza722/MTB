import type { ExamsClassTemplate } from "@mtb/api";
import { formatCount } from "@mtb/domain";
import { buttonClassName, EmptyState, Input, Panel, Segmented, Skeleton } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useCan } from "../../app/session";

const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;

/** A class's papers for one group ("" = every paper), and the marks one student sits: a group's own papers count once. */
function papersOf(t: ExamsClassTemplate, group: string) {
  return t.subjects.filter((s) => !s.groups?.length || !group || s.groups.includes(group));
}
function totalOf(t: ExamsClassTemplate, group: string) {
  const g = group || t.groups?.[0] || "";
  return t.subjects.filter((s) => !s.groups?.length || s.groups.includes(g)).reduce((a, s) => a + s.maxMarks, 0);
}

/**
 * Exams › Exam types: each class's subjects and maximum marks. Classes on the left, the chosen class's papers in a
 * table on the right (design canvas "Subjects and maximum marks by class", option A, 30-Nov-2026). It replaced a grid
 * of boxes that wrote each class as one line of text ("English 100 · Urdu 100 · …").
 */
export function ClassSubjects({ templates, loading }: { templates: ExamsClassTemplate[] | undefined; loading: boolean }) {
  const canSetup = useCan("setup.manage");
  const [picked, setPicked] = useState("");
  const [group, setGroup] = useState("");
  const [q, setQ] = useState("");
  const all = templates ?? [];
  const term = q.trim().toLowerCase();
  const shown = all.filter((t) => !term || t.className.toLowerCase().includes(term) || t.subjects.some((s) => s.name.toLowerCase().includes(term)));
  const cur = shown.find((t) => t.classShort === picked) ?? shown[0];
  const groups = cur?.groups ?? [];
  const g = groups.includes(group) ? group : "";
  const rows = cur ? papersOf(cur, g) : [];

  return (
    <Panel
      id="class-subjects"
      title="Subjects and maximum marks by class"
      description="A new exam copies these; each exam can change a paper's maximum. The lists are shared by every campus."
      rise={1}
      flush
      actions={
        all.length > 0 ? (
          <div className="exm-cs-tools">
            <Input className="exm-cs-search" type="search" icon="search" aria-label="Find a class or subject" placeholder="Find a class or subject" value={q} onChange={(e) => setQ(e.target.value)} />
            {canSetup && (
              <Link to="/setup/subjects" search={(prev: Record<string, unknown>) => prev as never} className={buttonClassName({})}>
                Edit in Setup
              </Link>
            )}
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <div className="p-4">
          <Skeleton height={320} />
        </div>
      ) : all.length === 0 ? (
        <EmptyState icon="building" title="Choose a campus" description="Class subjects are shown for one campus at a time." />
      ) : (
        <div className="exm-cs">
          <div className="exm-cs-list">
            <div className="exm-cs-head">
              <span>Class</span>
              <span>Total marks</span>
            </div>
            <ul aria-label="Classes">
              {shown.map((t) => (
                <li key={t.classShort}>
                  <button
                    type="button"
                    aria-pressed={t === cur}
                    onClick={() => {
                      setPicked(t.classShort);
                      setGroup("");
                    }}
                  >
                    <span className="grid min-w-0 text-left">
                      <b>{t.className}</b>
                      <span>
                        {plural(t.subjects.length, "subject", "subjects")}
                        {t.groups?.length ? ` · ${plural(t.groups.length, "group", "groups")}` : ""}
                      </span>
                    </span>
                    <span className="exm-cs-count mtb-num">{formatCount(totalOf(t, ""))}</span>
                  </button>
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="exm-cs-none">No class or subject matches. Check the spelling.</p>}
          </div>
          {cur && (
            <div className="exm-cs-detail">
              <div className="exm-cs-title">
                <div className="grid min-w-0">
                  <h3>{cur.className}</h3>
                  <span>{groups.length ? `${plural(rows.length, "subject", "subjects")} shown · choose a group to see its papers` : `${plural(cur.subjects.length, "subject", "subjects")} · the same for every section`}</span>
                </div>
                {groups.length > 0 && <Segmented aria-label="Group" value={g} onChange={setGroup} options={[{ value: "", label: "All subjects" }, ...groups.map((x) => ({ value: x, label: x }))]} />}
              </div>
              <div className="exm-cs-table">
                <table>
                  <caption className="sr-only">{cur.className}: subjects and maximum marks</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="is-no">
                        No.
                      </th>
                      <th scope="col">Subject</th>
                      <th scope="col">Taken by</th>
                      <th scope="col" className="is-num">
                        Maximum marks
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s, i) => (
                      <tr key={`${s.name}|${i}`}>
                        <td className="is-no mtb-num">{i + 1}</td>
                        <td>
                          <b>{s.name}</b>
                        </td>
                        <td>{s.groups?.length ? <span className="exm-cs-tag">{s.groups.join(", ")} only</span> : <span className="text-ink-muted">Everyone</span>}</td>
                        <td className="is-num mtb-num">{formatCount(s.maxMarks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="exm-cs-foot">
                <span>{groups.length ? (g ? `Total for the ${g} group.` : "Total for one group: each student sits one group's papers.") : "Total of all papers."}</span>
                <span className="exm-cs-total">
                  <span>Total</span>
                  <b className="mtb-num">{formatCount(totalOf(cur, g))} marks</b>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
