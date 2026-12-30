import { redirect } from "next/navigation";

/** Adverts are part of their job now. Old links land on the list of jobs. */
export default function PostingsPage() {
  redirect("/hiring");
}
