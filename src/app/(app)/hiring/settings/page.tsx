import { redirect } from "next/navigation";
import { HIRING_SETTINGS_HOME } from "./home";

/** `/hiring/settings` is its first tab. */
export default function HiringSettingsPage() {
  redirect(HIRING_SETTINGS_HOME);
}
