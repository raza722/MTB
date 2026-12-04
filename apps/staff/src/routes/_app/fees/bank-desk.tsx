import { createFileRoute } from "@tanstack/react-router";
import { BankDeskPage } from "../../../features/fees/bankdesk/BankDeskPage";

/** /fees/bank-desk — bank deposits, cheques and online transfers entered from the statement (Requirements Revision #01, R2a). */
export const Route = createFileRoute("/_app/fees/bank-desk")({ component: BankDeskPage });
