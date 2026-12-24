import type { Metadata } from "next";
import { AssistantScreen } from "./assistant-screen";

export const metadata: Metadata = {
  title: "Assistant",
  description:
    "Ask about your company's records and how to do things in ApproveHR.",
};

export default function AssistantPage() {
  return <AssistantScreen />;
}
