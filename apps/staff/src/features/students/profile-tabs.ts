/**
 * The student profile's tabs, in their own small file: the route checks ?tab= against this list before the page loads,
 * and importing it from StudentProfilePage pulled the whole profile (and the report pages it links to) into the file
 * every user downloads at sign-in (audit, 07-Dec-2026).
 */
export type ProfileTab = "enrolment" | "attendance" | "results" | "ledger" | "sms" | "family" | "documents";

export const PROFILE_TABS: ProfileTab[] = ["enrolment", "attendance", "results", "ledger", "sms", "family", "documents"];
