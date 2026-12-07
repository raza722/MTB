import { createFileRoute } from "@tanstack/react-router";
import { GeneratePage } from "../../../features/timetable";

/** /timetable/generate — divide the school day into periods from the opening and closing times, period length and breaks. */
export const Route = createFileRoute("/_app/timetable/generate")({ component: GeneratePage });
