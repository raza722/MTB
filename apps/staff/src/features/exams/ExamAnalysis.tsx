// Exams › an exam › Analysis (user, 27-Nov-2026: a module page opens the report instead of drawing its own). Subject
// averages and pass rates with grade counts and teachers, the top of the class and who needs a re-sit are reports.
import { ReportLinks } from "../reports/links";
import { useExam } from "./shared";

export function ExamAnalysis() {
  const exam = useExam();
  const classShort = (exam.classes[0] ?? "").split("-")[0] || undefined;
  return (
    <ReportLinks
      id="exam-analysis"
      title="Analysis of this exam"
      description="Each opens in Reports with this exam chosen; pick a section, boys or girls there."
      links={[
        { id: "exam-subject-analysis", f: { exam: exam.id, class: classShort }, note: "Averages, pass rates, highest and lowest marks, grade counts and each subject's teacher." },
        { id: "exam-positions", f: { exam: exam.id, class: classShort, top: "10" } },
        { id: "exam-failed", f: { exam: exam.id, class: classShort } },
        { id: "exam-master-sheet", f: { exam: exam.id, classSection: exam.classes[0] } },
      ]}
    />
  );
}
